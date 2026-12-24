/** Missions et envois entre villes d'une commande, sous la facture du panier. */
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";

import { formatMoney } from "@/src/format";
import { useColors } from "@/src/use-colors";

export type TrackedMission = {
  id: string;
  reference: string;
  kind: "DELIVERY" | "COLLECT";
  status: string;
  statusLabel: string;
  feeCents: number;
  currency: string;
  refunded: boolean;
  shops: string[];
  courier: { name: string; phone: string | null; vehicle: string | null; company: string | null } | null;
  parcels: number;
  collected: number;
  delivered: number;
  transferPending: boolean;
  etaAt: string | null;
  titles: string[];
  history: { courier: string }[];
};

export type TrackedShipment = {
  id: string;
  statusLabel: string;
  shop: string;
  from: string;
  to: string;
  carrierReference: string | null;
  partner: { name: string; address: string; phone: string | null } | null;
  transportCents: number | null;
  currency: string | null;
  steps: { label: string; at: string }[];
};

export const when = (value: string) =>
  new Date(value).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function CheckoutTracking({ missions, shipments }: { missions: TrackedMission[]; shipments: TrackedShipment[] }) {
  const c = useColors();
  const muted = { color: c.textMuted, fontSize: 12 };
  const text = { color: c.text, fontSize: 12 };
  const card = [styles.card, { backgroundColor: c.card, borderColor: c.cardBorder }];

  return (
    <>
      {missions.length ? (
        <Text style={[styles.section, { color: c.text }]}>
          {missions.length > 1 ? `${missions.length} missions` : "Mission"}
        </Text>
      ) : null}
      {missions.map((mission) => (
        <View key={mission.id} style={card}>
          <View style={styles.row}>
            <Text style={[styles.name, { color: c.text }]}>
              {mission.kind === "COLLECT" ? "Collecte" : "Livraison"} · {mission.shops.join(" → ")}
            </Text>
            <Text style={{ color: mission.status === "INCIDENT" ? c.live : c.primary, fontSize: 11, fontWeight: "800" }}>
              {mission.statusLabel}
            </Text>
          </View>
          <Text style={muted}>{mission.titles.join(", ")}</Text>
          <Text style={text}>
            {mission.kind === "COLLECT"
              ? `${mission.collected}/${mission.parcels} colis pris en boutique · ${mission.delivered}/${mission.parcels} déposé(s)`
              : `${mission.collected}/${mission.parcels} colis collecté(s) · ${mission.delivered}/${mission.parcels} livré(s)`}
          </Text>
          {mission.courier ? (
            <Text style={text}>
              {[mission.courier.name, mission.courier.company, mission.courier.vehicle].filter(Boolean).join(" · ")}
            </Text>
          ) : null}
          {mission.courier?.phone ? (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={`Appeler ${mission.courier.name}`}
              onPress={() => void Linking.openURL(`tel:${mission.courier!.phone}`)}
              hitSlop={8}
            >
              <Text style={{ color: c.primary, fontSize: 13, fontWeight: "700" }}>{mission.courier.phone}</Text>
            </Pressable>
          ) : null}
          {mission.transferPending ? <Text style={muted}>Un colis passe d’un livreur à un autre.</Text> : null}
          {mission.history.length > 1 ? (
            <Text style={muted}>Livreurs successifs : {mission.history.map((turn) => turn.courier).join(" → ")}</Text>
          ) : null}
          <View style={styles.row}>
            <Text style={[muted, { flex: 1 }]}>
              {mission.reference}
              {mission.etaAt ? ` · arrivée estimée ${when(mission.etaAt)}` : ""}
            </Text>
            <Text style={{ color: c.text, fontWeight: "700" }}>
              {formatMoney(mission.feeCents, mission.currency)}
              {mission.refunded ? " (remboursé)" : ""}
            </Text>
          </View>
        </View>
      ))}

      {shipments.length ? <Text style={[styles.section, { color: c.text }]}>Envois entre villes</Text> : null}
      {shipments.map((row) => (
        <View key={row.id} style={card}>
          <Text style={[styles.name, { color: c.text }]}>
            {row.from} → {row.to} · {row.shop}
          </Text>
          <Text style={{ color: c.primary, fontSize: 12 }}>{row.statusLabel}</Text>
          {row.carrierReference ? <Text style={muted}>Référence transporteur : {row.carrierReference}</Text> : null}
          {row.partner ? (
            <Text selectable style={muted}>
              Point de retrait : {[row.partner.name, row.partner.address, row.partner.phone].filter(Boolean).join(" · ")}
            </Text>
          ) : null}
          {row.steps.map((step, index) => (
            <Text key={index} style={text}>
              • {step.label} <Text style={muted}>· {when(step.at)}</Text>
            </Text>
          ))}
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  section: { fontSize: 15, fontWeight: "800" },
  card: { borderRadius: 16, borderWidth: 1, padding: 12, gap: 6 },
  row: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 },
  name: { flex: 1, fontSize: 14, fontWeight: "700" },
});
