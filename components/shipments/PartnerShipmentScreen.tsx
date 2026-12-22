import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Href } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PartnerActions } from "@/components/shipments/PartnerActions";
import {
  CallButton,
  LabeledInput,
  Notice,
  Panel,
  PartnerPlace,
  ShipmentHistory,
  ShipmentSteps,
} from "@/components/shipments/parts";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { ShipButton } from "@/components/ui/ShipButton";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { formatWeight } from "@/src/product-measures";
import { useSession } from "@/src/session";
import {
  isShipmentOpen,
  MODE_ICON,
  MODE_LABEL,
  SHIPMENT_STATUS_LABEL,
  type ShipmentDetail,
} from "@/src/shipments";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";
import { useShipmentAction } from "@/src/use-shipment-action";

const MIN_NOTE = 5;

/** Un colis confié au partenaire de destination : l'action attendue d'abord. */
export function PartnerShipmentScreen({ id }: { id: string }) {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const queryKey = ["shipment", id, token ?? "guest"];
  const shipmentQ = useQuery({
    queryKey,
    enabled: Boolean(token),
    queryFn: () => api<{ shipment: ShipmentDetail }>(`/api/shipments/${encodeURIComponent(id)}`),
    // Paiement du client, étapes du livreur : l'écran suit sans être rechargé.
    refetchInterval: (query) => {
      const current = query.state.data?.shipment;
      return current && isShipmentOpen(current.status) ? 10_000 : false;
    },
  });
  const shipment = shipmentQ.data?.shipment;
  const mode = shipment ? (shipment.quote?.mode ?? shipment.preferredMode) : null;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 32 }]}
    >
      <IconBackButton color={c.text} fallback={"/partner" as Href} />
      <View style={styles.head}>
        {mode ? (
          <View style={[styles.icon, { backgroundColor: `${c.primary}26` }]}>
            <Ionicons name={MODE_ICON[mode]} size={20} color={c.primary} />
          </View>
        ) : null}
        <View style={{ flex: 1, minWidth: 0 }} accessibilityLiveRegion="polite">
          <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>
            {shipment ? SHIPMENT_STATUS_LABEL[shipment.status] : "Colis"}
          </Text>
          {shipment ? (
            <Text style={{ color: c.textMuted, fontSize: 13 }}>
              {shipment.from} → {shipment.to} · {shipment.shop.name}
            </Text>
          ) : null}
        </View>
      </View>
      {!token ? (
        <ShipButton label="Se connecter" onPress={openAuth} />
      ) : shipment ? (
        <Parcel shipment={shipment} queryKey={queryKey} />
      ) : shipmentQ.isError ? (
        <>
          <Notice tone="error">{friendlyError(shipmentQ.error, "Colis impossible à charger.")}</Notice>
          <ShipButton label="Réessayer" variant="ghost" onPress={() => void shipmentQ.refetch()} />
        </>
      ) : (
        <ActivityIndicator color={c.primary} style={{ marginTop: 32 }} />
      )}
    </ScrollView>
  );
}

function Parcel({ shipment, queryKey }: { shipment: ShipmentDetail; queryKey: readonly unknown[] }) {
  const c = useColors();
  const queryClient = useQueryClient();
  const { run, busy, failure, clear } = useShipmentAction(shipment.id);
  const [problem, setProblem] = useState<"late" | "problem" | null>(null);
  const [note, setNote] = useState("");
  const { status, recipient, partner, parcel, delivery, orders } = shipment;
  const text = { color: c.text, fontSize: 13, lineHeight: 19 };
  const muted = { color: c.textMuted, fontSize: 12, lineHeight: 17 };

  async function act(body: object, done: string) {
    const updated = await run(body, done);
    if (!updated) return;
    queryClient.setQueryData(queryKey, { shipment: updated });
    setProblem(null);
    setNote("");
  }
  function report(next: "late" | "problem" | null) {
    clear();
    setNote("");
    setProblem(next);
  }

  return (
    <>
      <ShipmentSteps status={status} />
      {failure ? <Notice tone="error">{failure.message}</Notice> : null}

      {problem ? (
        <View style={styles.block}>
          <LabeledInput
            label={problem === "late" ? "Raison du retard et nouvelle date" : "Que se passe-t-il ?"}
            value={note}
            onChangeText={setNote}
            maxLength={300}
            multiline
          />
          <Text style={muted}>Le client reçoit ce message.</Text>
          <ShipButton
            label="Prévenir le client"
            busy={busy}
            disabled={note.trim().length < MIN_NOTE}
            onPress={() => void act({ action: "problem", late: problem === "late", note }, "Le client est prévenu")}
          />
          <ShipButton label="Retour" variant="ghost" disabled={busy} onPress={() => report(null)} />
        </View>
      ) : (
        <View style={styles.block}>
          <PartnerActions
            key={`${status}-${partner?.id ?? ""}`}
            shipment={shipment}
            busy={busy}
            run={(body, done) => void act(body, done)}
          />
        </View>
      )}

      <Panel>
        <View style={{ gap: 4 }}>
          {orders.map((order) => (
            <Text key={order.id} style={[text, { fontWeight: "700" }]}>
              {order.quantity > 1 ? `${order.quantity} × ` : ""}
              {order.title}
            </Text>
          ))}
          <Text style={muted}>
            {[
              MODE_LABEL[shipment.quote?.mode ?? shipment.preferredMode],
              parcel && formatWeight(parcel.weightGrams),
              parcel && parcel.count > 1 ? `${parcel.count} colis` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </View>
        {shipment.carrierReference ? (
          <Text selectable style={text}>
            Référence du transporteur : <Text style={{ fontWeight: "800" }}>{shipment.carrierReference}</Text>
          </Text>
        ) : null}
        {recipient ? (
          <View style={[styles.recipient, { borderTopColor: HAIRLINE }]}>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={muted}>Client</Text>
              <Text style={[text, { fontWeight: "800" }]}>{recipient.name}</Text>
              {recipient.address ? (
                <Text selectable style={muted}>
                  {recipient.address}
                </Text>
              ) : null}
            </View>
            {recipient.phone ? <CallButton phone={recipient.phone} name={recipient.name} /> : null}
          </View>
        ) : null}
        {delivery.paidCents > 0 ? (
          <Text style={[muted, styles.paid, { borderTopColor: HAIRLINE }]}>
            Livraison à domicile payée : {formatMoney(delivery.paidCents, delivery.currency)}. Votre part est versée
            sur le portefeuille de la société quand le client confirme la réception.
          </Text>
        ) : null}
      </Panel>
      {partner ? <PartnerPlace partner={partner} /> : null}

      {!problem && shipment.actions.includes("problem") ? (
        <View style={styles.block}>
          <ShipButton label="Signaler un retard" variant="ghost" disabled={busy} onPress={() => report("late")} />
          <ShipButton label="Signaler un problème" variant="ghost" disabled={busy} onPress={() => report("problem")} />
        </View>
      ) : null}
      <ShipmentHistory events={shipment.events} />
    </>
  );
}

const styles = StyleSheet.create({
  content: { width: "100%", maxWidth: 720, alignSelf: "center", paddingHorizontal: 16, gap: 14 },
  head: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 24, lineHeight: 30, fontWeight: "800" },
  block: { gap: 10 },
  recipient: { flexDirection: "row", alignItems: "flex-start", gap: 12, borderTopWidth: 1, paddingTop: 12 },
  paid: { borderTopWidth: 1, paddingTop: 12 },
});
