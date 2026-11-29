import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { BRAND } from "@/src/theme";
import { usePrefs } from "@/src/prefs";

export type ShipDealSnippet = {
  id: string;
  token: string;
  status: string;
  publicPriceCents: number;
  negotiatedCents: number;
  discountCents: number;
  discountPercent: number;
  quantity: number;
  shippingCents: number;
  totalCents: number;
  currency: string;
  note?: string | null;
  expiresAt?: string | null;
};

function money(cents: number, currency = "USD") {
  const value = (cents / 100).toFixed(2).replace(/\.00$/, "");
  if (currency === "CDF") return `${value} FC`;
  if (currency === "KW") return `${value} KW`;
  return `${value} $`;
}

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Offre créée",
  COUNTERED: "Contre-proposition",
  ACCEPTED: "Acceptée",
  PAID: "Payée",
  EXPIRED: "Expirée",
  CANCELLED: "Annulée",
  REJECTED: "Refusée",
  DRAFT: "Brouillon",
};

export function ShipDealCard({
  deal,
  isBuyer,
}: {
  deal: ShipDealSnippet;
  isBuyer: boolean;
}) {
  const dark = usePrefs((state) => state.theme) !== "light";
  const unitDiscount = Math.round(
    deal.discountCents / Math.max(1, deal.quantity),
  );
  const open = () => {
    router.push(`/deal/${deal.token}` as Href);
  };

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: dark ? "#0B0B0B" : "#FFFFFF" },
      ]}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: dark ? "#fff" : "#111" }]}>
          ShipDeal privé
        </Text>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>
            {STATUS_LABEL[deal.status] ?? deal.status}
          </Text>
        </View>
      </View>

      <View style={styles.row}>
        <Text style={styles.muted}>Prix initial</Text>
        <Text style={styles.strike}>
          {money(deal.publicPriceCents, deal.currency)}
        </Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.muted}>Réduction</Text>
        <Text style={styles.discount}>
          –{money(unitDiscount, deal.currency)} ({deal.discountPercent} %)
        </Text>
      </View>
      {deal.quantity > 1 ? (
        <View style={styles.row}>
          <Text style={styles.muted}>Quantité</Text>
          <Text style={[styles.value, { color: dark ? "#fff" : "#111" }]}>
            {deal.quantity}
          </Text>
        </View>
      ) : null}
      {deal.shippingCents > 0 ? (
        <View style={styles.row}>
          <Text style={styles.muted}>Livraison</Text>
          <Text style={[styles.value, { color: dark ? "#fff" : "#111" }]}>
            {money(deal.shippingCents, deal.currency)}
          </Text>
        </View>
      ) : null}

      <View
        style={[
          styles.divider,
          {
            backgroundColor: dark
              ? "rgba(255,255,255,0.12)"
              : "rgba(0,0,0,0.08)",
          },
        ]}
      />
      <View style={styles.row}>
        <Text
          style={[styles.negotiatedLabel, { color: dark ? "#fff" : "#111" }]}
        >
          Prix négocié
        </Text>
        <Text style={styles.negotiated}>
          {money(deal.negotiatedCents, deal.currency)}
        </Text>
      </View>

      <Text style={styles.exclusive}>
        Offre réservée exclusivement à cet acheteur
      </Text>

      {(deal.status === "PENDING" || deal.status === "ACCEPTED") && isBuyer ? (
        <Pressable style={styles.cta} onPress={open}>
          <Ionicons name="link" size={16} color={BRAND.green} />
          <Text style={styles.ctaText}>Ouvrir le lien de paiement</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "100%",
    maxWidth: 280,
    borderWidth: 1.5,
    borderColor: BRAND.green,
    borderRadius: 16,
    padding: 12,
    gap: 6,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  title: { fontWeight: "700", fontSize: 14 },
  badge: {
    backgroundColor: "rgba(0,200,83,0.18)",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: { color: BRAND.greenDeep, fontSize: 10, fontWeight: "700" },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  muted: { color: "#8E8E93", fontSize: 12 },
  strike: {
    color: "#8E8E93",
    fontSize: 12,
    textDecorationLine: "line-through",
  },
  discount: { color: BRAND.greenDeep, fontSize: 12, fontWeight: "600" },
  value: { fontSize: 12, fontWeight: "600" },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
  },
  negotiatedLabel: { fontWeight: "600", fontSize: 13 },
  negotiated: { color: BRAND.green, fontSize: 22, fontWeight: "800" },
  exclusive: { color: "#8E8E93", fontSize: 11, marginTop: 2 },
  cta: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
  },
  ctaText: { color: BRAND.greenDeep, fontWeight: "700", fontSize: 13 },
});
