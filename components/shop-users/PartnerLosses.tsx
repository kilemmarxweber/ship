/** Colis perdus ou abîmés de la société : déclarer, suivre, céder le remplacement. */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { FormSection } from "@/components/shop-users/form-parts";
import { Card, EmptyState } from "@/components/shop-users/ui";
import { FormInput } from "@/components/ui/FormInput";
import { ShipButton } from "@/components/ui/ShipButton";
import { api } from "@/src/api";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type Claim = {
  id: string;
  type: "LOST" | "DAMAGED";
  note: string;
  status: "NOTIFIED" | "INVOICED" | "REPLACED" | "REFUNDED";
  dueAt: string;
  currency: string;
  amountCents: number;
  invoiceNumber: string | null;
  order: { quantity: number; product: { title: string }; shop: { name: string } };
  replacementOrder: {
    status: string;
    courierPickedUpAt: string | null;
    deliveryCompanyId: string | null;
    shop: { name: string };
  } | null;
};

type Listing = {
  claims: Claim[];
  debts: { currency: string; principalCents: number; penaltyCents: number; totalCents: number }[];
  orders: { id: string; title: string; courier: string | null; commune: string | null }[];
  canDeclare: boolean;
  companies: { id: string; legalName: string }[];
};

const date = (value: string) =>
  new Date(value).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

function statusText(claim: Claim) {
  switch (claim.status) {
    case "NOTIFIED":
      return `Débit prévu le ${date(claim.dueAt)}`;
    case "INVOICED":
      return `Facture ${claim.invoiceNumber} à payer`;
    case "REPLACED":
      return `Racheté chez ${claim.replacementOrder?.shop.name ?? "le Business"}`;
    case "REFUNDED":
      return "Acheteur remboursé en entier";
  }
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      style={[styles.chip, { backgroundColor: on ? c.primary : c.fieldBg, borderColor: on ? c.primary : c.fieldBorder }]}
    >
      <Text style={{ color: on ? c.primaryForeground : c.text, fontSize: 13, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}

export function PartnerLosses({ companyId }: { companyId: string }) {
  const c = useColors();
  const token = useSession((state) => state.token);
  const queryClient = useQueryClient();
  const url = `/api/partners/${encodeURIComponent(companyId)}/losses`;
  const query = useQuery({
    queryKey: ["partner-losses", companyId],
    enabled: Boolean(token),
    queryFn: () => api<Listing>(url),
    refetchInterval: 30_000,
  });

  async function send(path: string, body: object, done: string) {
    let ok = false;
    try {
      await api(path, { method: "POST", body: JSON.stringify(body) });
      showToast(done, "success");
      ok = true;
    } catch (cause) {
      showToast(friendlyError(cause, "Action impossible"), "error");
    }
    await queryClient.invalidateQueries({ queryKey: ["partner-losses", companyId] });
    return ok;
  }

  if (!query.data) {
    return query.isError ? (
      <Text style={{ color: c.textMuted }}>Dossiers indisponibles.</Text>
    ) : (
      <ActivityIndicator color={c.primary} />
    );
  }
  const { claims, debts, orders, canDeclare, companies } = query.data;
  const muted = { color: c.textMuted, fontSize: 12, lineHeight: 17 };
  return (
    <>
      {debts.map((debt) => (
        <Card key={debt.currency} style={{ gap: 4 }}>
          <Text style={[styles.title, { color: c.text }]}>
            Société suspendue : {formatMoney(debt.totalCents, debt.currency)} à payer à Kuetu Shop pour reprendre
          </Text>
          <Text style={muted}>
            {formatMoney(debt.principalCents, debt.currency)} avancés par Kuetu Shop + amende de{" "}
            {formatMoney(debt.penaltyCents, debt.currency)} (50 %).
          </Text>
        </Card>
      ))}
      {canDeclare && orders.length > 0 ? (
        <DeclareForm orders={orders} onSend={(body) => send(url, body, "Perte déclarée")} />
      ) : null}
      {claims.length === 0 ? <EmptyState icon="cube" title="Aucun colis perdu ou abîmé" /> : null}
      {claims.map((claim) => (
        <Card key={claim.id} style={{ gap: 6 }}>
          <View style={styles.head}>
            <Text style={[styles.title, { color: c.text }]}>
              {claim.order.product.title}
              {claim.order.quantity > 1 ? ` × ${claim.order.quantity}` : ""}
            </Text>
            <Text style={[styles.amount, { color: c.text }]}>{formatMoney(claim.amountCents, claim.currency)}</Text>
          </View>
          <Text style={muted}>
            {claim.type === "LOST" ? "Perdu" : "Abîmé"} · {claim.order.shop.name}
          </Text>
          <Text style={{ color: c.text, fontSize: 13 }}>{claim.note}</Text>
          <Text style={{ color: c.primary, fontSize: 12, fontWeight: "800" }}>{statusText(claim)}</Text>
          <CedeForm
            claim={claim}
            companyId={companyId}
            companies={companies}
            onSend={(target) => send(`${url}/${claim.id}`, { action: "cede", companyId: target }, "Course cédée")}
          />
        </Card>
      ))}
    </>
  );
}

function DeclareForm({
  orders,
  onSend,
}: {
  orders: Listing["orders"];
  onSend: (body: object) => Promise<boolean>;
}) {
  const c = useColors();
  const [orderId, setOrderId] = useState("");
  const [type, setType] = useState<"LOST" | "DAMAGED">("LOST");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const muted = { color: c.textMuted, fontSize: 12, fontWeight: "800" as const };

  async function declare() {
    setBusy(true);
    if (await onSend({ orderId, type, note })) {
      setOrderId("");
      setNote("");
    }
    setBusy(false);
  }

  async function confirm() {
    const sure = await askConfirm({
      title: "Déclarer ce colis ?",
      message:
        "Le remplacement ou le remboursement sera à la charge de la société dans 24 h. Cette déclaration ne peut pas être annulée.",
      confirmLabel: "Déclarer",
    });
    if (sure) await declare();
  }

  return (
    <Card>
      <FormSection
        title="Déclarer un colis perdu ou abîmé"
        hint="Le remplacement ou le remboursement est à la charge de la société."
      >
        <Text style={muted}>Quel colis ?</Text>
        <View style={styles.wrap} accessibilityRole="radiogroup">
          {orders.map((order) => (
            <Chip
              key={order.id}
              label={[order.title, order.courier, order.commune].filter(Boolean).join(" · ")}
              on={orderId === order.id}
              onPress={() => setOrderId(order.id)}
            />
          ))}
        </View>
        <Text style={muted}>Que s’est-il passé ?</Text>
        <View style={styles.wrap} accessibilityRole="radiogroup">
          <Chip label="Perdu" on={type === "LOST"} onPress={() => setType("LOST")} />
          <Chip label="Abîmé" on={type === "DAMAGED"} onPress={() => setType("DAMAGED")} />
        </View>
        <FormInput
          label="Détails *"
          placeholder="Où, quand et comment"
          maxLength={500}
          multiline
          value={note}
          onChangeText={setNote}
        />
        <ShipButton label="Déclarer" busy={busy} disabled={!orderId || note.trim().length < 3} onPress={confirm} />
      </FormSection>
    </Card>
  );
}

function CedeForm({
  claim,
  companyId,
  companies,
  onSend,
}: {
  claim: Claim;
  companyId: string;
  companies: Listing["companies"];
  onSend: (companyId: string) => Promise<boolean>;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const next = claim.replacementOrder;
  const movable =
    next &&
    !next.courierPickedUpAt &&
    next.deliveryCompanyId === companyId &&
    ["PAID", "ASSIGNED", "FULFILLING"].includes(next.status);
  if (!movable || companies.length === 0) return null;

  async function choose(target: Listing["companies"][number]) {
    const sure = await askConfirm({
      title: "Céder la livraison ?",
      message: `Les frais de livraison iront à ${target.legalName}.`,
      confirmLabel: "Céder",
      destructive: false,
    });
    if (!sure) return;
    setBusy(true);
    void onSend(target.id).finally(() => setBusy(false));
  }

  return (
    <View style={{ gap: 8 }}>
      <Pressable onPress={() => setOpen((on) => !on)} accessibilityRole="button" style={styles.toggle}>
        <Text style={{ color: c.primary, fontWeight: "800", fontSize: 13 }}>
          {open ? "Fermer" : "Céder la livraison"}
        </Text>
      </Pressable>
      {open ? (
        <View style={styles.wrap}>
          {companies.map((company) => (
            <Chip key={company.id} label={company.legalName} on={false} onPress={() => (busy ? undefined : choose(company))} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  title: { flex: 1, fontSize: 14, fontWeight: "800" },
  amount: { fontSize: 14, fontWeight: "800" },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  // Titre long : le texte passe à la ligne au lieu de sortir de l'écran.
  chip: { maxWidth: "100%", borderWidth: 1, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8 },
  toggle: { paddingVertical: 4 },
});
