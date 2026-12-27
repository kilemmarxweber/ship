import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";

import type { CartPlan } from "@/src/cart-plan";
import { formatMoney } from "@/src/format";
import { formatDistanceM } from "@/src/tracking";
import { useColors } from "@/src/use-colors";

/** Qui apporte quoi, à quel prix : montré avant de payer. */
export function DeliveryPlanSummary({ plan }: { plan: CartPlan }) {
  const c = useColors();
  const { missions, collects } = plan;
  const several = missions.reduce((sum, mission) => sum + mission.shops.length, 0) > 1;
  if (!several && collects.length === 0) return null;
  const card = [styles.card, { borderColor: c.cardBorder, backgroundColor: c.card }];
  const muted = { color: c.textMuted, fontSize: 12, lineHeight: 17 };
  return (
    <View style={{ gap: 8 }}>
      <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>
        {missions.length > 1 ? `${missions.length} livreurs, un seul code à la réception` : "Votre livraison"}
      </Text>
      {missions.map((mission, index) => (
        <View key={mission.key} style={card}>
          <View style={styles.head}>
            <Ionicons name="bicycle" size={18} color={c.primary} />
            <Text style={[styles.name, { color: c.text }]} numberOfLines={2}>
              {mission.selfDelivery ? "La boutique livre elle-même" : `Livreur ${index + 1}`}
            </Text>
            {mission.feeCents != null && mission.currency ? (
              <Text style={[styles.price, { color: c.text }]}>{formatMoney(mission.feeCents, mission.currency)}</Text>
            ) : null}
          </View>
          <Text style={muted}>
            {mission.shops.map((shop) => shop.name).join(" → ")} → vous · {formatDistanceM(mission.distanceKm * 1000)} à vol d’oiseau · environ{" "}
            {mission.etaMinutes} min
          </Text>
          {mission.feeCents == null ? (
            <Text style={muted}>
              {mission.shops.map((shop) => `${shop.name} : ${formatMoney(shop.feeCents, shop.currency)}`).join(" · ")}
            </Text>
          ) : null}
          {mission.courier || mission.selfDelivery ? null : (
            <Text style={muted}>Aucun livreur libre pour l’instant : il sera choisi dès que possible.</Text>
          )}
        </View>
      ))}
      {collects.map((collect) => (
        <View key={collect.key} style={card}>
          <View style={styles.head}>
            <Ionicons name="git-merge" size={18} color={c.primary} />
            <Text style={[styles.name, { color: c.text }]} numberOfLines={2}>
              Un seul envoi {collect.from} → {collect.to}
            </Text>
            <Text style={[styles.price, { color: c.text }]}>{formatMoney(collect.feeCents, collect.currency)}</Text>
          </View>
          <Text style={muted}>
            Un livreur porte le colis de {collect.shops.join(", ")} chez {collect.lead}, qui expédie le tout. Transport
            évité : environ {formatMoney(collect.savingCents, collect.currency)}.
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 15, fontWeight: "800" },
  card: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 4 },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { flex: 1, fontSize: 14, fontWeight: "700" },
  price: { fontSize: 14, fontWeight: "800" },
});
