import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import {
  CallButton,
  LabeledInput,
  Notice,
  Panel,
  PartnerPlace,
  QuoteDetails,
  RefundNotice,
  ShipmentHistory,
  ShipmentSteps,
} from "@/components/shipments/parts";
import { ParcelArrival } from "@/components/shipments/ParcelArrival";
import { PickupIssueForm } from "@/components/shipments/PickupIssueForm";
import { QrCard } from "@/components/orders/QrCard";
import { ShipButton } from "@/components/ui/ShipButton";
import { formatMoney } from "@/src/format";
import { useBackLevel } from "@/src/nav/back";
import {
  MODE_ICON,
  SHIPMENT_BUYER_LABEL,
  SHIPMENT_STATUS_LABEL,
  type OrderShipment,
  type ShipmentAction,
} from "@/src/shipments";
import { useColors } from "@/src/use-colors";
import { useShipmentAction } from "@/src/use-shipment-action";

type Step = "main" | "decline" | "receive" | "delivery" | "cancel" | "issue";

const PICKUP_STEPS = ["Le partenaire scanne ce QR", "Vous vérifiez le colis", "Vous confirmez la réception"];

/**
 * Colis envoyé vers une autre ville, sur l'écran de la commande. `onTrack` :
 * ouvre la carte du livreur quand le partenaire a lancé la livraison à domicile.
 */
export function ShipmentCard({ shipment, onTrack }: { shipment: OrderShipment; onTrack?: () => void }) {
  const c = useColors();
  const { run, busy, failure, clear } = useShipmentAction(shipment.id);
  const [step, setStep] = useState<Step>("main");
  const [note, setNote] = useState("");
  /** Devise du dernier paiement tenté : pour dire ce qu'il manque. */
  const [payCurrency, setPayCurrency] = useState<string | undefined>(undefined);
  const { quote, status, partner, delivery, offer } = shipment;
  const buyer = shipment.role === "BUYER";
  const can = (action: ShipmentAction) => shipment.actions.includes(action);
  const closed = status === "RECEIVED" || status === "CANCELLED";
  const { codeChecked, issue, pickupCode } = shipment;
  // Au point de retrait, le code se vérifie avant la confirmation ; un problème la met en attente.
  const notYet = Boolean(issue) || (status === "AT_PARTNER" && Boolean(pickupCode) && !codeChecked);

  function show(next: Step) {
    clear();
    setStep(next);
  }
  useBackLevel(step !== "main", () => show("main"), { busy });
  async function act(body: object, done: string, currency?: string, cents?: number) {
    setPayCurrency(currency);
    const pin = currency && cents ? { title: "Payer le transport", amounts: [{ currency, cents }] } : undefined;
    if (!(await run(body, done, pin))) return;
    setStep("main");
    setNote("");
  }

  const body = { color: c.text, fontSize: 13, lineHeight: 19 };
  const muted = { color: c.textMuted, fontSize: 13, lineHeight: 19 };
  const small = { color: c.textMuted, fontSize: 12, lineHeight: 17 };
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

      {shipment.group ? (
        <Text style={muted}>
          {shipment.group.leadShop
            ? `Envoi groupé : ce colis voyage avec celui de ${shipment.group.leadShop}, qui gère le transport.${buyer ? "" : " Préparez son étiquette : le livreur la scanne en venant le chercher."}`
            : `Envoi groupé avec ${shipment.group.members
                .map((member) => (member.received ? member.shop : `${member.shop} (colis attendu)`))
                .join(", ")}.`}
        </Text>
      ) : null}
      {!buyer && shipment.group?.members.some((member) => !member.received) ? <ParcelArrival /> : null}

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

      {shipment.carrierReference && (!partner || status === "IN_TRANSIT") ? (
        <Text style={body} selectable>
          Référence du transporteur : <Text style={{ fontWeight: "800" }}>{shipment.carrierReference}</Text>
        </Text>
      ) : null}
      {status === "ARRIVED" && buyer ? (
        <Text style={body}>
          {partner
            ? `${partner.name} va recevoir votre colis. Vous serez prévenu dès que vous pourrez le retirer.`
            : `Récupérez le colis à ${shipment.to} auprès du transporteur${
                shipment.carrierReference ? ", avec cette référence" : ""
              }.`}
        </Text>
      ) : null}

      {partner && (status === "AT_PARTNER" || !buyer) && !closed ? (
        <PartnerPlace partner={partner}>
          {buyer ? (
            <Text style={small}>Ayez votre téléphone avec vous : vous confirmez la réception sur place.</Text>
          ) : null}
        </PartnerPlace>
      ) : null}

      {shipment.freeRun && buyer && !closed ? (
        <Notice tone="success">
          Nouvel envoi offert : il remplace votre colis perdu ou abîmé. Vous n’avez rien à payer, ni l’article ni le transport.
        </Notice>
      ) : null}
      {issue && !closed ? (
        <Notice tone="warning">
          {buyer
            ? `Problème signalé. ${issue.note}\nLe colis reste au point de retrait et la boutique n’est pas payée. Confirmez la réception seulement quand c’est réglé.`
            : `Le client signale un problème. ${issue.note}\nLa boutique n’est pas payée. Vérifiez que le colis est resté au point de retrait, puis envoyez un remplacement ou annulez la commande de l’article (le transport n’est pas rendu).`}
        </Notice>
      ) : null}
      {codeChecked && buyer ? (
        <Notice tone="success">
          Code vérifié par le partenaire. Ouvrez votre colis, puis confirmez la réception ou signalez un problème.
        </Notice>
      ) : null}
      {pickupCode && !codeChecked ? (
        <QrCard
          payload={pickupCode.qrPayload}
          code={pickupCode.code}
          hint="Montrez-le au point de retrait pour recevoir votre colis."
          steps={PICKUP_STEPS}
        />
      ) : null}

      {delivery.paidCents > 0 && status === "TO_DELIVER" ? (
        <Text style={body}>
          Livraison à domicile payée : {formatMoney(delivery.paidCents, delivery.currency)}.
          {buyer ? ` ${partner?.name ?? "Le partenaire"} choisit un livreur, vous serez prévenu.` : ""}
        </Text>
      ) : null}

      {delivery.courier && status === "DELIVERING" ? (
        <View style={styles.quote}>
          <View style={styles.courier}>
            <Ionicons name="bicycle" size={20} color={c.primary} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[body, { fontWeight: "800" }]}>{delivery.courier.name}</Text>
              <Text style={muted}>{delivery.courier.stageLabel}</Text>
            </View>
            {delivery.courier.phone ? (
              <CallButton phone={delivery.courier.phone} name={delivery.courier.name} />
            ) : null}
          </View>
          {buyer && delivery.courier.stage !== "DELIVERED" ? (
            <>
              {onTrack ? <ShipButton label="Suivre le livreur" icon="map" variant="ghost" onPress={onTrack} /> : null}
              <ShipButton
                label="Montrer le QR au livreur"
                icon="qr-code"
                variant="ghost"
                onPress={() => router.push(`/orders/ticket/${shipment.handoverId}` as Href)}
              />
            </>
          ) : null}
        </View>
      ) : null}

      {failure ? (
        <>
          <Notice tone="error">
            {failure.missingCents
              ? `${failure.message} : il manque ${formatMoney(failure.missingCents, payCurrency)}.`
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
                  quote.currency,
                  quote.dueCents,
                )
              }
            />
            <ShipButton label="Refuser ce prix" variant="ghost" disabled={busy} onPress={() => show("decline")} />
            <Text style={small}>
              La somme est versée à la boutique, qui paie le transporteur. Si l’envoi est annulé avant le départ du
              colis, elle vous est rendue en entier.
            </Text>
          </View>
        )
      ) : null}

      {can("cancel_delivery") && buyer && step === "cancel" ? (
        <View style={styles.actions}>
          <Notice tone="warning">
            {`${formatMoney(delivery.paidCents, delivery.currency)} reviennent sur votre portefeuille. Vous retirez alors le colis${
              partner ? ` chez ${partner.name}, ${partner.address}` : ""
            }.`}
          </Notice>
          <ShipButton
            label="Annuler la livraison"
            busy={busy}
            onPress={() => void act({ action: "cancel_delivery" }, "Livraison annulée et remboursée")}
          />
          <ShipButton label="Garder la livraison" variant="ghost" disabled={busy} onPress={() => show("main")} />
        </View>
      ) : null}

      {can("request_delivery") && offer && step === "delivery" ? (
        <View style={[styles.offer, { borderColor: `${c.primary}59`, backgroundColor: `${c.primary}14` }]}>
          <Text style={body}>
            Livraison à : <Text style={{ fontWeight: "800" }}>{delivery.address ?? offer.commune}</Text>
          </Text>
          <Text style={small}>
            Tarif {offer.commune}. La somme est gardée par Kwetu Shop et versée au livreur quand vous avez le colis.
            {offer.covers?.length ? ` Ce prix couvre aussi le colis de ${offer.covers.join(", ")}.` : ""}
            {offer.later?.length
              ? ` Le colis de ${offer.later.join(", ")} arrive encore : attendez-le pour ne payer qu'une livraison.`
              : ""}
          </Text>
          <ShipButton
            label={`Payer ${formatMoney(offer.cents, offer.currency)}`}
            variant="green"
            busy={busy}
            onPress={() =>
              void act(
                { action: "request_delivery", cents: offer.cents, currency: offer.currency },
                "Livraison payée : un livreur va être choisi",
                offer.currency,
                offer.cents,
              )
            }
          />
          <ShipButton label="Je viens le chercher" variant="ghost" disabled={busy} onPress={() => show("main")} />
        </View>
      ) : can("request_delivery") && offer && step === "main" ? (
        <ShipButton
          label={`Me faire livrer · ${formatMoney(offer.cents, offer.currency)}`}
          icon="bicycle"
          onPress={() => show("delivery")}
        />
      ) : null}

      {can("receive") && (step === "main" || step === "receive" || step === "decline") ? (
        step === "receive" ? (
          <View style={styles.actions}>
            <Notice tone={issue ? "warning" : "success"}>
              Confirmez seulement si vous avez le colis en main et qu’il est en bon état : la boutique sera payée et la
              commande terminée.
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
          <ShipButton label="J’ai reçu mon colis" variant={notYet ? "ghost" : "green"} onPress={() => show("receive")} />
        )
      ) : null}

      {can("report_issue") ? (
        step === "issue" ? (
          <PickupIssueForm
            busy={busy}
            onSend={(body) => void act(body, "Signalement envoyé")}
            onCancel={() => show("main")}
          />
        ) : step === "main" ? (
          <ShipButton label="Signaler un problème" variant="ghost" onPress={() => show("issue")} />
        ) : null
      ) : null}

      {can("cancel_delivery") && buyer && step === "main" ? (
        <ShipButton label="Annuler la livraison à domicile" variant="ghost" onPress={() => show("cancel")} />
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
  courier: { flexDirection: "row", alignItems: "center", gap: 10 },
  offer: { gap: 10, borderRadius: 12, borderWidth: 1, padding: 12 },
  actions: { gap: 10 },
});
