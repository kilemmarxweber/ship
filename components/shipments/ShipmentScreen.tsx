import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ParcelLabelSheet, type ParcelLabelOrder } from "@/components/seller/ParcelLabelSheet";
import { PartnerActions } from "@/components/shipments/PartnerActions";
import {
  LabeledInput,
  Notice,
  Panel,
  PartnerPlace,
  QuoteDetails,
  RefundNotice,
  ShipmentHistory,
  ShipmentSteps,
} from "@/components/shipments/parts";
import { WeighForm } from "@/components/shipments/WeighForm";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { ShipButton } from "@/components/ui/ShipButton";
import { api } from "@/src/api";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { useBackLevel } from "@/src/nav/back";
import { useSession } from "@/src/session";
import {
  articleText,
  isShipmentOpen,
  OWN_PURCHASE,
  SHIPMENT_STATUS_LABEL,
  shipmentArticles,
  shipmentParcels,
  type ShipmentAction,
  type ShipmentDetail,
} from "@/src/shipments";
import { useColors } from "@/src/use-colors";
import { useShipmentAction } from "@/src/use-shipment-action";

type PanelName = "weigh" | "late" | "problem" | "refund" | null;
const MIN_NOTE = 5;

/** Une expédition, côté boutique et équipe : l'action attendue d'abord. */
export function ShipmentScreen({ id }: { id: string }) {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const queryKey = ["shipment", id, token ?? "guest"];
  const shipmentQ = useQuery({
    queryKey,
    enabled: Boolean(token),
    queryFn: () => api<{ shipment: ShipmentDetail }>(`/api/shipments/${encodeURIComponent(id)}`),
    refetchInterval: (query) => {
      const current = query.state.data?.shipment;
      return current && isShipmentOpen(current.status) ? 15_000 : false;
    },
  });
  const shipment = shipmentQ.data?.shipment;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 32 }]}
    >
      <IconBackButton color={c.text} fallback={"/shops/shipments" as Href} />
      <View>
        <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>
          {shipment ? SHIPMENT_STATUS_LABEL[shipment.status] : "Expédition"}
        </Text>
        {shipment ? (
          <Text style={{ color: c.textMuted, fontSize: 13 }}>
            {shipment.from} → {shipment.to} · {shipment.shop.name}
          </Text>
        ) : null}
      </View>
      {!token ? (
        <ShipButton label="Se connecter" onPress={openAuth} />
      ) : shipment ? (
        <Manage shipment={shipment} queryKey={queryKey} />
      ) : shipmentQ.isError ? (
        <>
          <Notice tone="error">{friendlyError(shipmentQ.error, "Expédition impossible à charger.")}</Notice>
          <ShipButton label="Réessayer" variant="ghost" onPress={() => void shipmentQ.refetch()} />
        </>
      ) : (
        <ActivityIndicator color={c.primary} style={{ marginTop: 32 }} />
      )}
    </ScrollView>
  );
}

function Manage({ shipment, queryKey }: { shipment: ShipmentDetail; queryKey: readonly unknown[] }) {
  const c = useColors();
  const queryClient = useQueryClient();
  const { run, busy, failure, clear } = useShipmentAction(shipment.id);
  const [panel, setPanel] = useState<PanelName>(null);
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [labelOrder, setLabelOrder] = useState<ParcelLabelOrder | null>(null);
  const { status, recipient, quote, paidCents } = shipment;
  const can = (action: ShipmentAction) => shipment.actions.includes(action);
  // Peser est l'étape attendue ; sinon, c'est une correction demandée.
  const weighing = can("quote") && (status === "TO_WEIGH" || status === "DECLINED" || panel === "weigh");
  const noted = note.trim().length >= MIN_NOTE;
  const text = { color: c.text, fontSize: 13, lineHeight: 19 };
  const muted = { color: c.textMuted, fontSize: 13, lineHeight: 19 };

  function show(next: PanelName) {
    setPanel(next);
    setNote("");
    clear();
  }
  useBackLevel(panel !== null, () => show(null), { dirty: Boolean(note.trim()), busy });
  async function act(body: object, done: string) {
    const updated = await run(body, done);
    if (!updated) return;
    queryClient.setQueryData(queryKey, { shipment: updated });
    setPanel(null);
    setNote("");
  }

  const back = <ShipButton label="Retour" variant="ghost" disabled={busy} onPress={() => show(null)} />;
  const noteInput = (label: string) => (
    <LabeledInput label={label} value={note} onChangeText={setNote} maxLength={300} multiline />
  );

  function actions() {
    if (shipment.role === "BUYER") {
      return (
        <>
          <Text style={text}>{OWN_PURCHASE}</Text>
          <ShipButton
            label="Voir ma commande"
            onPress={() => router.push(`/orders/${shipment.orders[0]?.id}` as Href)}
          />
        </>
      );
    }
    if (weighing) {
      return (
        <>
          {status === "DECLINED" ? (
            <Text style={text}>
              Le client a refusé {quote ? formatMoney(quote.dueCents, quote.currency) : "le prix"}. Propose un autre
              transport, ou annule la commande depuis « Commandes ».
            </Text>
          ) : null}
          <WeighForm
            key={`${status}-${quote?.id ?? "new"}`}
            shipment={shipment}
            busy={busy}
            onSubmit={(body) => void act(body, "Prix envoyé au client")}
          />
          {panel === "weigh" ? back : null}
        </>
      );
    }
    if (panel === "late" || panel === "problem") {
      return (
        <>
          {noteInput(panel === "late" ? "Raison du retard et nouvelle date" : "Que se passe-t-il ?")}
          <Text style={muted}>Le client reçoit ce message.</Text>
          <ShipButton
            label="Prévenir le client"
            busy={busy}
            disabled={!noted}
            onPress={() => void act({ action: "problem", late: panel === "late", note }, "Le client est prévenu")}
          />
          {back}
        </>
      );
    }
    if (panel === "refund") {
      return (
        <>
          <Notice tone="warning">
            {`Le transport (${formatMoney(paidCents, quote?.currency)}) sera repris à la boutique et rendu au client. Cette décision ne peut pas être annulée.`}
          </Notice>
          {noteInput("Motif (gardé dans le journal)")}
          <ShipButton
            label="Rembourser le transport"
            busy={busy}
            disabled={!noted}
            onPress={() => void act({ action: "refund", note }, "Décision enregistrée")}
          />
          {back}
        </>
      );
    }
    return (
      <>
        {can("hand_over") ? (
          <>
            <LabeledInput
              label="Référence ou numéro de reçu du transporteur (facultatif)"
              hint="Le client la verra pour retirer le colis."
              value={reference}
              onChangeText={setReference}
              maxLength={80}
              autoCorrect={false}
            />
            {noteInput("Message au client (facultatif)")}
            <Text style={muted}>
              Après le départ, le client ne peut plus annuler et le transport n’est plus remboursé.
            </Text>
            <ShipButton
              label="Colis remis au transporteur"
              variant="green"
              busy={busy}
              onPress={() =>
                void act({ action: "hand_over", reference, note }, "Colis en route : le client est prévenu")
              }
            />
          </>
        ) : null}
        {can("arrive") ? (
          <ShipButton
            label={`Le colis est arrivé à ${shipment.to}`}
            variant="green"
            busy={busy}
            onPress={() => void act({ action: "arrive" }, "Arrivée signalée au client")}
          />
        ) : null}
        {status === "QUOTED" ? (
          <Text style={muted}>
            Le client doit accepter et payer ce prix. Tu seras prévenu, et l’argent sera sur ton portefeuille.
          </Text>
        ) : null}
        <PartnerActions
          key={`${status}-${shipment.partner?.id ?? ""}`}
          shipment={shipment}
          busy={busy}
          run={(body, done) => void act(body, done)}
        />
        {["ARRIVED", "AT_PARTNER", "TO_DELIVER", "DELIVERING"].includes(status) ? (
          <Text style={muted}>
            Le client confirme la réception dans Kwetu Shop : tu es alors payé pour les articles.
          </Text>
        ) : null}
        {can("quote") ? (
          <ShipButton
            label={status === "READY" ? "Le transport coûte plus cher" : "Corriger le poids ou le prix"}
            variant="ghost"
            disabled={busy}
            onPress={() => show("weigh")}
          />
        ) : null}
        {can("withdraw") ? (
          <ShipButton
            label="Retirer ce prix"
            variant="ghost"
            disabled={busy}
            onPress={() =>
              void askConfirm({
                title: "Retirer ce prix ?",
                message: "Le client ne pourra plus l’accepter.",
                confirmLabel: "Retirer",
              }).then((sure) => {
                if (sure) void act({ action: "withdraw" }, "Prix retiré");
              })
            }
          />
        ) : null}
        {can("problem") ? (
          <>
            <ShipButton label="Signaler un retard" variant="ghost" disabled={busy} onPress={() => show("late")} />
            <ShipButton label="Signaler un problème" variant="ghost" disabled={busy} onPress={() => show("problem")} />
          </>
        ) : null}
        {can("refund") ? (
          <ShipButton
            label="Rembourser le transport (équipe)"
            variant="ghost"
            disabled={busy}
            onPress={() => show("refund")}
          />
        ) : null}
      </>
    );
  }

  return (
    <>
      <ShipmentSteps status={status} />
      <RefundNotice shipment={shipment} />
      {shipment.role === "SHOP" && shipment.freeRun && status !== "RECEIVED" && status !== "CANCELLED" ? (
        <Notice tone="success">
          {`Colis à renvoyer : il remplace un colis perdu ou abîmé. Ne demande rien au client ; ${
            shipment.partner ? `${shipment.partner.name} refait la course à ses frais` : "vois le départ avec l’équipe Kwetu Shop"
          }.`}
        </Notice>
      ) : null}
      {shipment.role === "SHOP" && shipment.issue ? (
        <Notice tone="warning">
          {`Le client signale un problème. ${shipment.issue.note}\nTu n’es pas payé tant que ce n’est pas réglé. Vérifie que le colis est resté au point de retrait, puis envoie un remplacement ou annule la commande de l’article (le transport n’est pas rendu).`}
        </Notice>
      ) : null}
      {shipment.role === "SHOP" && shipment.codeChecked ? (
        <Notice tone="success">Code du client vérifié au retrait : il reste à confirmer la réception.</Notice>
      ) : null}
      <Panel>
        {shipmentArticles(shipment.orders).map((line) => (
          <Pressable
            key={line.id}
            onPress={() => router.push(`/orders/${line.id}` as Href)}
            accessibilityRole="link"
            accessibilityLabel={`Voir la commande : ${line.title}`}
          >
            <Text style={[text, { fontWeight: "700" }]}>{articleText(line)}</Text>
          </Pressable>
        ))}
        {shipment.role !== "BUYER" && isShipmentOpen(status)
          ? shipmentParcels(shipment.orders).map((parcel) => (
              <ShipButton
                key={parcel.orderId}
                label={parcel.label}
                icon="qr-code-outline"
                variant="ghost"
                onPress={() => setLabelOrder({ id: parcel.orderId, productTitle: parcel.contents })}
              />
            ))
          : null}
        <ParcelLabelSheet
          order={labelOrder}
          onClose={() => {
            setLabelOrder(null);
            void queryClient.invalidateQueries({ queryKey });
          }}
        />
        {recipient ? (
          <Text selectable style={muted}>
            À écrire sur le colis : {[recipient.name, recipient.phone, recipient.address].filter(Boolean).join(" · ")}
          </Text>
        ) : null}
        {recipient?.phone ? (
          <ShipButton
            label="Appeler le client"
            icon="call"
            variant="ghost"
            onPress={() => void Linking.openURL(`tel:${recipient.phone}`)}
          />
        ) : null}
      </Panel>
      {quote && !weighing ? (
        <Panel>
          <QuoteDetails quote={quote} />
          {paidCents > 0 ? (
            <Text style={{ color: c.emerald, fontSize: 13, lineHeight: 19, fontWeight: "700" }}>
              {formatMoney(paidCents, quote.currency)} payés par le client et versés sur le portefeuille de la boutique
            </Text>
          ) : null}
        </Panel>
      ) : null}
      {shipment.carrierReference ? (
        <Text selectable style={text}>
          Référence du transporteur : {shipment.carrierReference}
        </Text>
      ) : null}
      {shipment.partner && isShipmentOpen(status) ? (
        <PartnerPlace partner={shipment.partner}>
          <Text style={{ color: c.textMuted, fontSize: 12 }}>Reçoit le colis à {shipment.to}</Text>
        </PartnerPlace>
      ) : null}
      {failure ? <Notice tone="error">{failure.message}</Notice> : null}
      <View style={{ gap: 10 }}>{actions()}</View>
      <ShipmentHistory events={shipment.events} />
    </>
  );
}

const styles = StyleSheet.create({
  content: { width: "100%", maxWidth: 720, alignSelf: "center", paddingHorizontal: 16, gap: 14 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: "800" },
});
