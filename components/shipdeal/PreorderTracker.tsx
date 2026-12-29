import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { CityPicker } from "@/components/ui/CityPicker";
import { PhoneField } from "@/components/ui/PhoneField";
import { ShipButton } from "@/components/ui/ShipButton";
import { api } from "@/src/api";
import { NO_CITY, type CityChoice } from "@/src/cities";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import { formatMoneyShort } from "@/src/format";
import {
  activeFulfillment,
  BUYER_STAGE,
  buyerCanRequestCancel,
  etaLabel,
  isExitStage,
  preorderAction,
  PREORDER_STEPS,
  preorderStep,
  type ShipDealDetail,
} from "@/src/shipdeal";
import { BRAND, HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

const E164 = /^\+[0-9]{8,20}$/;

/**
 * Suivi acheteur d'une précommande payée : étape, date estimée (jamais une
 * garantie), puis — colis prêt — retrait ou livraison payée à part.
 */
export function PreorderTracker({
  deal,
  onChanged,
}: {
  deal: ShipDealDetail;
  onChanged: (deal: ShipDealDetail) => void;
}) {
  const c = useColors();
  const stage = deal.stage ?? "SUPPLY_PENDING";
  const info = BUYER_STAGE[stage];
  const step = preorderStep(stage);
  const exit = isExitStage(stage);
  const eta = etaLabel(deal.estimatedReadyAt);
  // Annulée, mais la boutique doit d'abord rendre l'avance reçue avant le remboursement.
  const refundPending =
    (stage === "CANCELLED" || stage === "UNAVAILABLE") && Boolean(deal.refundDueAt) && !deal.refundedCents;
  const dueDate = etaLabel(deal.refundDueDeadline);
  const fulfillment = activeFulfillment(deal);
  const allocated = deal.allocatedQty ?? 0;

  const [busy, setBusy] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [choice, setChoice] = useState<"PICKUP" | "DELIVERY">("PICKUP");
  const [city, setCity] = useState<CityChoice>(NO_CITY);
  const [commune, setCommune] = useState("");
  const [quartier, setQuartier] = useState("");
  const [avenue, setAvenue] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  // Téléphone joignable du profil (jamais le numéro WhatsApp temporaire).
  useEffect(() => {
    let alive = true;
    void api<{ user?: { phone?: string | null } }>("/api/profile")
      .then((data) => {
        const own = data.user?.phone?.trim();
        if (alive && own && E164.test(own)) setPhone((prev) => prev || own);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  async function run(
    key: string,
    action: Parameters<typeof preorderAction>[1],
    done: string,
    pin?: Parameters<typeof preorderAction>[2],
  ) {
    setBusy(key);
    try {
      const result = await preorderAction(deal.id, action, pin);
      showToast(done, "success");
      onChanged(result.deal);
      return result;
    } catch (cause) {
      showToast(friendlyError(cause, "Action impossible"), "error");
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function confirmHandover() {
    if (!E164.test(phone)) {
      showToast("Indique un téléphone joignable", "error");
      return;
    }
    if (choice === "PICKUP") {
      const result = await run(
        "pickup",
        { action: "pickup", contactPhone: phone },
        "Retrait confirmé : ton QR de remise est prêt",
      );
      if (result?.orderId) router.push(`/orders/${result.orderId}` as Href);
      return;
    }
    if (!city.name) {
      showToast("Choisis la ville de livraison", "error");
      return;
    }
    await run(
      "delivery",
      {
        action: "delivery",
        contactPhone: phone,
        address: {
          city: city.name,
          commune: commune.trim() || null,
          quartier: quartier.trim() || null,
          avenue: avenue.trim() || null,
        },
      },
      "Demande envoyée : la boutique calcule les frais",
    );
  }

  const field = [
    styles.input,
    { backgroundColor: c.card, color: c.text, borderColor: HAIRLINE },
  ];
  const feeCurrency = fulfillment?.currency || deal.currency;

  return (
    <View style={styles.wrap}>
      <View style={[styles.status, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
        <View style={styles.statusHead}>
          <Ionicons
            name={exit ? "return-down-back" : stage === "READY" ? "gift" : "time"}
            size={18}
            color={exit ? c.textMuted : BRAND.orange}
          />
          <Text style={[styles.statusTitle, { color: c.text }]}>{info.label}</Text>
        </View>
        <Text style={[styles.statusHint, { color: c.textMuted }]}>
          {refundPending
            ? `Remboursement en attente : la boutique doit d'abord rendre l'avance reçue${dueDate ? `, au plus tard le ${dueDate}` : ""}. Tu seras remboursé en entier, automatiquement, sur ton portefeuille. Passé ce délai, la boutique est suspendue et le support Kwetu Shop suit ton dossier.`
            : info.hint}
        </Text>
        {!exit && step < 3 ? (
          <Text style={[styles.meta, { color: c.text }]}>
            Disponibilité estimée : {eta || "à confirmer"}
            <Text style={{ color: c.textMuted }}> (estimation)</Text>
          </Text>
        ) : null}
        {deal.delayedAt && !exit && step < 3 ? (
          <Text style={[styles.meta, { color: BRAND.orange }]}>
            Retard signalé{deal.delayReason ? ` : ${deal.delayReason}` : ""}
          </Text>
        ) : null}
        {deal.quantity > 1 && step >= 1 && step < 3 ? (
          <Text style={[styles.meta, { color: c.textMuted }]}>
            {allocated}/{deal.quantity} unités reçues pour toi
          </Text>
        ) : null}
        {stage === "CANCEL_REQUESTED" && deal.cancelReason ? (
          <Text style={[styles.meta, { color: c.textMuted }]}>
            Ta demande : {deal.cancelReason}
          </Text>
        ) : null}
        {(stage === "REFUNDED" || stage === "UNAVAILABLE" || stage === "CANCELLED") &&
        deal.refundedCents ? (
          <Text style={[styles.meta, { color: c.emerald }]}>
            Remboursé : {formatMoneyShort(deal.refundedCents, deal.currency)}
            {deal.refundedAt ? ` le ${etaLabel(deal.refundedAt)}` : ""}
          </Text>
        ) : null}
      </View>

      {!exit ? (
        <View style={styles.steps} accessibilityLabel={`Étape ${step + 1} sur 5 : ${info.label}`}>
          {PREORDER_STEPS.map((label, index) => {
            const done = index <= step;
            return (
              <View key={label} style={styles.step}>
                <View style={styles.stepTrack}>
                  <View
                    style={[
                      styles.bar,
                      { backgroundColor: index === 0 ? "transparent" : done ? BRAND.orange : HAIRLINE },
                    ]}
                  />
                  <View
                    style={[
                      styles.dot,
                      done
                        ? { backgroundColor: BRAND.orange, borderColor: BRAND.orange }
                        : { backgroundColor: c.background, borderColor: HAIRLINE },
                    ]}
                  >
                    {done ? <Ionicons name="checkmark" size={10} color="#000" /> : null}
                  </View>
                  <View
                    style={[
                      styles.bar,
                      {
                        backgroundColor:
                          index === PREORDER_STEPS.length - 1
                            ? "transparent"
                            : index < step
                              ? BRAND.orange
                              : HAIRLINE,
                      },
                    ]}
                  />
                </View>
                <Text
                  style={[styles.stepLabel, { color: done ? c.text : c.textMuted }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                >
                  {label}
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}

      {stage === "READY" ? (
        <View style={[styles.box, { backgroundColor: c.card, borderColor: BRAND.orange }]}>
          <Text style={[styles.boxTitle, { color: c.text }]}>Comment veux-tu le récupérer ?</Text>
          <View style={styles.choices}>
            {(
              [
                ["PICKUP", "Retrait en boutique", "storefront-outline", "Gratuit · QR de remise"],
                ["DELIVERY", "Livraison", "bicycle-outline", "Frais calculés puis payés à part"],
              ] as const
            ).map(([key, label, icon, sub]) => {
              const on = choice === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => setChoice(key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={[
                    styles.choice,
                    {
                      borderColor: on ? BRAND.orange : HAIRLINE,
                      backgroundColor: on ? "rgba(255,102,0,0.10)" : "transparent",
                    },
                  ]}
                >
                  <Ionicons name={icon} size={20} color={on ? BRAND.orange : c.textMuted} />
                  <Text style={[styles.choiceTitle, { color: c.text }]}>{label}</Text>
                  <Text style={[styles.choiceSub, { color: c.textMuted }]}>{sub}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={[styles.label, { color: c.textMuted }]}>Téléphone joignable</Text>
          <PhoneField value={phone} onChange={setPhone} palette={c} accentColor={BRAND.orange} />
          {choice === "DELIVERY" ? (
            <>
              <Text style={[styles.label, { color: c.textMuted }]}>Ville</Text>
              <CityPicker value={city} onChange={setCity} palette={c} />
              <View style={styles.row2}>
                <TextInput
                  style={[...field, styles.half]}
                  value={commune}
                  onChangeText={setCommune}
                  placeholder="Commune"
                  placeholderTextColor={c.textMuted}
                />
                <TextInput
                  style={[...field, styles.half]}
                  value={quartier}
                  onChangeText={setQuartier}
                  placeholder="Quartier"
                  placeholderTextColor={c.textMuted}
                />
              </View>
              <TextInput
                style={field}
                value={avenue}
                onChangeText={setAvenue}
                placeholder="Avenue, numéro, repère"
                placeholderTextColor={c.textMuted}
              />
              <Text style={[styles.help, { color: c.textMuted }]}>
                Rien n’est débité maintenant : tu verras les frais avant de les accepter.
              </Text>
            </>
          ) : null}
          <ShipButton
            label={choice === "PICKUP" ? "Confirmer le retrait" : "Demander la livraison"}
            icon={choice === "PICKUP" ? "qr-code" : "bicycle"}
            busy={busy === "pickup" || busy === "delivery"}
            onPress={() => void confirmHandover()}
            style={{ marginTop: 10 }}
          />
        </View>
      ) : null}

      {stage === "DELIVERY_REQUESTED" ? (
        <ShipButton
          label="Retirer ma demande de livraison"
          variant="ghost"
          busy={busy === "withdraw"}
          onPress={() =>
            void askConfirm({ title: "Retirer ta demande de livraison ?", confirmLabel: "Retirer" }).then((sure) => {
              if (sure) void run("withdraw", { action: "withdraw_delivery" }, "Demande de livraison retirée");
            })
          }
        />
      ) : null}

      {stage === "DELIVERY_FEE_PENDING" && fulfillment?.feeCents != null ? (
        <View style={[styles.box, { backgroundColor: c.card, borderColor: BRAND.orange }]}>
          <Text style={[styles.boxTitle, { color: c.text }]}>Frais de livraison</Text>
          <Text style={[styles.fee, { color: c.text }]}>
            {formatMoneyShort(fulfillment.feeCents, feeCurrency)}
          </Text>
          <Text style={[styles.help, { color: c.textMuted }]}>
            Payés à part, depuis ton portefeuille. Le produit est déjà payé : il n’est jamais
            facturé deux fois.
          </Text>
          <ShipButton
            label={`Accepter et payer ${formatMoneyShort(fulfillment.feeCents, feeCurrency)}`}
            icon="checkmark-circle"
            busy={busy === "fee"}
            onPress={() =>
              void run(
                "fee",
                {
                  action: "accept_fee",
                  fulfillmentId: fulfillment.id,
                  expectedFeeCents: fulfillment.feeCents ?? 0,
                },
                "Frais payés : la livraison est lancée",
                {
                  title: "Payer la livraison",
                  amounts: [{ currency: deal.currency, cents: fulfillment.feeCents ?? 0 }],
                },
              ).then((result) => {
                if (result?.orderId) router.push(`/orders/${result.orderId}` as Href);
              })
            }
            style={{ marginTop: 10 }}
          />
          <ShipButton
            label="Refuser et choisir le retrait"
            variant="ghost"
            busy={busy === "withdraw"}
            onPress={() =>
              void askConfirm({ title: "Refuser ces frais de livraison ?", confirmLabel: "Refuser" }).then((sure) => {
                if (sure) void run("withdraw", { action: "withdraw_delivery" }, "Frais refusés : choisis le retrait");
              })
            }
          />
        </View>
      ) : null}

      {(stage === "FULFILLMENT_SELECTED" || stage === "COMPLETED") && deal.orderId ? (
        <ShipButton
          label={stage === "COMPLETED" ? "Voir ma commande" : "Voir ma remise (QR, suivi)"}
          variant="green"
          icon="receipt"
          onPress={() => router.push(`/orders/${deal.orderId}` as Href)}
        />
      ) : null}

      {buyerCanRequestCancel(stage) ? (
        cancelOpen ? (
          <View style={[styles.box, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
            <Text style={[styles.boxTitle, { color: c.text }]}>Demander l’annulation</Text>
            <Text style={[styles.help, { color: c.textMuted }]}>
              Le vendeur accepte ou refuse. Acceptée, tu es remboursé du prix payé.
            </Text>
            <TextInput
              style={[...field, styles.area]}
              multiline
              value={cancelReason}
              onChangeText={setCancelReason}
              placeholder="Motif (obligatoire)"
              accessibilityLabel="Motif de l’annulation"
              placeholderTextColor={c.textMuted}
              maxLength={500}
            />
            <View style={styles.row2}>
              <ShipButton
                label="Garder"
                variant="ghost"
                onPress={() => setCancelOpen(false)}
                style={{ flex: 1 }}
              />
              <ShipButton
                label="Envoyer"
                variant="ink"
                busy={busy === "cancel"}
                disabled={cancelReason.trim().length < 3}
                onPress={() =>
                  void run(
                    "cancel",
                    { action: "request_cancel", reason: cancelReason.trim() },
                    "Demande d’annulation envoyée",
                  ).then((result) => {
                    if (result) setCancelOpen(false);
                  })
                }
                style={{ flex: 1 }}
              />
            </View>
          </View>
        ) : (
          <Pressable
            onPress={() => setCancelOpen(true)}
            accessibilityRole="button"
            style={styles.cancelLink}
          >
            <Text style={[styles.cancelText, { color: c.textMuted }]}>Demander l’annulation</Text>
          </Pressable>
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  status: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 6 },
  statusHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  // Étiré (flex: 1) : un gras ajusté à son contenu est coupé sur certains Android.
  statusTitle: { fontSize: 16, fontWeight: "800", flex: 1 },
  statusHint: { fontSize: 13, lineHeight: 18 },
  meta: { fontSize: 13, fontWeight: "600" },
  steps: { flexDirection: "row" },
  step: { flex: 1, alignItems: "center", gap: 6 },
  stepTrack: { flexDirection: "row", alignItems: "center", alignSelf: "stretch" },
  bar: { flex: 1, height: 2 },
  dot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  stepLabel: { fontSize: 10.5, fontWeight: "700", paddingHorizontal: 2 },
  box: { borderWidth: 1.5, borderRadius: 16, padding: 14, gap: 6 },
  boxTitle: { fontSize: 15, fontWeight: "800" },
  choices: { flexDirection: "row", gap: 8, marginTop: 4 },
  choice: { flex: 1, borderWidth: 1.5, borderRadius: 14, padding: 10, gap: 3 },
  choiceTitle: { fontSize: 13, fontWeight: "800" },
  choiceSub: { fontSize: 11, lineHeight: 14 },
  label: { fontSize: 12, fontWeight: "600", marginTop: 8 },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
  },
  area: { minHeight: 70, textAlignVertical: "top" },
  // Sur le web, un champ a une largeur propre : sans minWidth il déborde.
  half: { flex: 1, minWidth: 0 },
  row2: { flexDirection: "row", gap: 8, marginTop: 6 },
  help: { fontSize: 12, lineHeight: 17 },
  fee: { fontSize: 26, fontWeight: "800" },
  cancelLink: { alignSelf: "center", padding: 10, minHeight: 44, justifyContent: "center" },
  cancelText: { fontSize: 13, fontWeight: "700", textDecorationLine: "underline" },
});
