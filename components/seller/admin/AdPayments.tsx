import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { api } from "@/src/api";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

export type AdPaymentRow = {
  id: string;
  amountCents: number;
  currency: string;
  note: string | null;
  createdAt: string;
};

const newKey = () => `ad_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;

/** Argent réellement reçu pour une campagne : seul lui compte dans les revenus. */
export function AdPayments({
  campaignId,
  receivedCents,
  payments,
  onChange,
}: {
  campaignId: string;
  receivedCents: number;
  payments: AdPaymentRow[];
  onChange: () => void | Promise<unknown>;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  // La même référence est renvoyée si l'envoi est répété : jamais compté deux fois.
  const key = useRef("");

  async function save() {
    const cents = Math.round(Number(amount.replace(",", ".")) * 100);
    if (!Number.isFinite(cents) || cents <= 0) {
      showToast("Indiquez le montant reçu", "error");
      return;
    }
    setBusy(true);
    key.current ||= newKey();
    try {
      await api(`/api/admin/brand-campaigns/${campaignId}/payments`, {
        method: "POST",
        body: JSON.stringify({ amountCents: cents, note, idempotencyKey: key.current }),
      });
      key.current = "";
      setAmount("");
      setNote("");
      setOpen(false);
      showToast("Paiement reçu enregistré", "success");
      await onChange();
    } catch (cause) {
      showToast(cause instanceof Error ? friendlyError(cause) : "Enregistrement impossible", "error");
    } finally {
      setBusy(false);
    }
  }

  async function remove(payment: AdPaymentRow) {
    const ok = await askConfirm({
      title: "Retirer ce paiement des revenus ?",
      message: `${formatMoney(payment.amountCents, payment.currency)} saisi par erreur.`,
      confirmLabel: "Retirer",
      destructive: true,
    });
    if (!ok) return;
    try {
      await api(`/api/admin/brand-campaigns/${campaignId}/payments?paymentId=${payment.id}`, {
        method: "DELETE",
      });
      await onChange();
    } catch (cause) {
      showToast(cause instanceof Error ? friendlyError(cause) : "Retrait impossible", "error");
    }
  }

  return (
    <View style={[styles.wrap, { borderTopColor: HAIRLINE }]}>
      <View style={styles.row}>
        <Text style={[styles.text, { color: c.text }]}>
          Reçu : <Text style={styles.strong}>{formatMoney(receivedCents, "USD")}</Text>
        </Text>
        <Pressable
          hitSlop={8}
          onPress={() => {
            key.current = "";
            setOpen((v) => !v);
          }}
        >
          <Text style={[styles.text, styles.strong, { color: c.primary }]}>
            {open ? "Fermer " : "Noter un paiement reçu "}
          </Text>
        </Pressable>
      </View>
      {payments.map((payment) => (
        <View key={payment.id} style={styles.row}>
          <Text style={[styles.text, styles.grow, { color: c.textMuted }]} numberOfLines={1}>
            {new Date(payment.createdAt).toLocaleDateString("fr-FR")} ·{" "}
            {formatMoney(payment.amountCents, payment.currency)}
            {payment.note ? ` · ${payment.note}` : ""}
          </Text>
          <Pressable hitSlop={8} onPress={() => void remove(payment)}>
            <Text style={[styles.text, { color: "#FF453A" }]}>Retirer </Text>
          </Pressable>
        </View>
      ))}
      {open ? (
        <View style={{ gap: 6 }}>
          <TextInput
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder="Montant reçu en $"
            placeholderTextColor={c.textMuted}
            style={[styles.input, { color: c.text }]}
          />
          <TextInput
            value={note}
            onChangeText={setNote}
            maxLength={200}
            placeholder="Note (facultatif)"
            placeholderTextColor={c.textMuted}
            style={[styles.input, { color: c.text }]}
          />
          <Pressable
            disabled={busy}
            onPress={() => void save()}
            style={[styles.button, { backgroundColor: c.primary, opacity: busy ? 0.5 : 1 }]}
          >
            <Text style={[styles.strong, { color: c.primaryForeground }]}>Enregistrer </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderTopWidth: 1, paddingTop: 8, marginTop: 8, gap: 6 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  grow: { flex: 1 },
  text: { fontSize: 11 },
  strong: { fontWeight: "800" },
  input: {
    borderRadius: 12,
    minHeight: 40,
    paddingHorizontal: 12,
    fontSize: 14,
    backgroundColor: "rgba(127,127,140,0.12)",
  },
  button: { borderRadius: 12, minHeight: 40, alignItems: "center", justifyContent: "center" },
});
