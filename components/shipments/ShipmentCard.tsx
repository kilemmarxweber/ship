import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import {
  LabeledInput,
  Notice,
  Panel,
  QuoteDetails,
  RefundNotice,
  ShipmentHistory,
  ShipmentSteps,
} from "@/components/shipments/parts";
import { ShipButton } from "@/components/ui/ShipButton";
import { formatMoney } from "@/src/format";
import {
  MODE_ICON,
  SHIPMENT_BUYER_LABEL,
  SHIPMENT_STATUS_LABEL,
  type ShipmentAction,
  type ShipmentView,
} from "@/src/shipments";
import { useColors } from "@/src/use-colors";
import { useShipmentAction } from "@/src/use-shipment-action";

/** Colis envoyé vers une autre ville, sur l'écran de la commande. */
export function ShipmentCard({ shipment }: { shipment: ShipmentView }) {
  const c = useColors();
  const { run, busy, failure, clear } = useShipmentAction(shipment.id);
  const [step, setStep] = useState<"main" | "decline" | "receive">("main");
  const [note, setNote] = useState("");
  const { quote, status } = shipment;
  const buyer = shipment.role === "BUYER";
  const can = (action: ShipmentAction) => shipment.actions.includes(action);

  function show(next: typeof step) {
    clear();
    setStep(next);
  }
  async function act(body: object, done: string) {
    if (!(await run(body, done))) return;
    setStep("main");
    setNote("");
  }

  const body = { color: c.text, fontSize: 13, lineHeight: 19 };
  const muted = { color: c.textMuted, fontSize: 13, lineHeight: 19 };
  return (
    <Panel>
      <View style={styles.head} accessibilityLiveRegion="polite">
        <View style={[styles.icon, { backgroundColor: `${c.primary}26` }]}>
          <Ionicons name={MODE_ICON[quote?.mode ?? shipment.preferredMode]} size={20} color={c.primary} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>
            {buyer ? SHIPMENT_BUYER_LABEL[status] : SHIPMENT_STATUS_LABEL[status]}
          </Text>
          <Text style={{ color: c.textMuted, fontSize: 12 }}>
            {shipment.from} → {shipment.to}
            {shipment.orders.length > 1 ? ` · ${shipment.orders.length} articles ensemble` : ""}
          </Text>
        </View>
      </View>

      <ShipmentSteps status={status} />
      <RefundNotice shipment={shipment} />

      {status === "TO_WEIGH" && buyer ? (
        <Text style={muted}>
          Vous recevrez une notification avec le poids et le prix exact du transport. Rien n’est débité sans votre
          accord.
        </Text>
      ) : null}

      {quote && quote.status !== "REFUNDED" && quote.status !== "REFUND_DUE" ? (
        <View style={styles.quote}>
          <QuoteDetails quote={quote} />
          {shipment.paidCents > 0 && quote.status === "ACCEPTED" ? (
            <Text style={{ color: c.emerald, fontSize: 13, fontWeight: "700" }}>
              Transport payé : {formatMoney(shipment.paidCents, quote.currency)}
            </Text>
          ) : null}
        </View>
      ) : null}

      {shipment.carrierReference ? (
        <Text style={body} selectable>
          Référence du transporteur : <Text style={{ fontWeight: "800" }}>{shipment.carrierReference}</Text>
        </Text>
      ) : null}
      {status === "ARRIVED" && buyer ? (
        <Text style={body}>
          Récupérez le colis à {shipment.to} auprès du transporteur
          {shipment.carrierReference ? ", avec cette référence" : ""}.
        </Text>
      ) : null}

      {failure ? (
        <>
          <Notice tone="error">
            {failure.missingCents
              ? `${failure.message} : il manque ${formatMoney(failure.missingCents, quote?.currency)}.`
              : failure.message}
          </Notice>
          {failure.missingCents ? (
            <ShipButton label="Recharger mon portefeuille" icon="wallet" onPress={() => router.push("/wallet" as Href)} />
          ) : null}
        </>
      ) : null}

      {can("accept") && quote ? (
        step === "decline" ? (
          <View style={styles.actions}>
            <LabeledInput
              label="Pourquoi refuser ? (facultatif)"
              hint="La boutique verra ce message."
              value={note}
              onChangeText={setNote}
              maxLength={300}
              multiline
            />
            <ShipButton
              label="Confirmer le refus"
              busy={busy}
              onPress={() =>
                void act({ action: "decline", quoteId: quote.id, note }, "Prix refusé : la boutique est prévenue")
              }
            />
            <ShipButton label="Revenir au prix" variant="ghost" disabled={busy} onPress={() => show("main")} />
          </View>
        ) : (
          <View style={styles.actions}>
            <ShipButton
              label={`Accepter et payer ${formatMoney(quote.dueCents, quote.currency)}`}
              variant="green"
              busy={busy}
              onPress={() =>
                void act(
                  { action: "accept", quoteId: quote.id, dueCents: quote.dueCents },
                  "Transport payé : la boutique peut expédier",
                )
              }
            />
            <ShipButton label="Refuser ce prix" variant="ghost" disabled={busy} onPress={() => show("decline")} />
            <Text style={{ color: c.textMuted, fontSize: 12, lineHeight: 17 }}>
              La somme est versée à la boutique, qui paie le transporteur. Si l’envoi est annulé avant le départ du
              colis, elle vous est rendue en entier.
            </Text>
          </View>
        )
      ) : null}

      {can("receive") ? (
        step === "receive" ? (
          <View style={styles.actions}>
            <Notice tone="success">
              Confirmez seulement si vous avez le colis en main : la boutique sera payée et la commande terminée.
            </Notice>
            <ShipButton
              label="Oui, j’ai le colis"
              variant="green"
              busy={busy}
              onPress={() => void act({ action: "receive" }, "Réception confirmée, merci !")}
            />
            <ShipButton label="Pas encore" variant="ghost" disabled={busy} onPress={() => show("main")} />
          </View>
        ) : (
          <ShipButton label="J’ai reçu mon colis" variant="green" onPress={() => show("receive")} />
        )
      ) : null}

      {buyer ? null : (
        <ShipButton
          label="Gérer l’expédition"
          variant="ghost"
          onPress={() => router.push(`/shops/shipments?id=${shipment.id}` as Href)}
        />
      )}

      <ShipmentHistory events={shipment.events} />
    </Panel>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", gap: 12 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 16, lineHeight: 21, fontWeight: "800" },
  quote: { gap: 8, borderRadius: 12, backgroundColor: "rgba(127,127,140,0.1)", padding: 12 },
  actions: { gap: 10 },
});
