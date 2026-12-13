import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { formatMoneyShort } from "@/src/format";
import {
  BUYER_STAGE,
  etaLabel,
  SELLER_STAGE,
  variantLabel,
  type PreorderStage,
} from "@/src/shipdeal";
import { BRAND, HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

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
  // ShipDeal 2.0 (précommande)
  mode?: string | null;
  stage?: PreorderStage | null;
  optionColor?: string | null;
  optionSize?: string | null;
  estimatedReadyAt?: string | null;
  orderId?: string | null;
  /** Boutique du deal : le bouton vendeur ouvre la bonne liste. */
  shopId?: string | null;
};

const STATUS_LABEL: Record<string, string> = {
  PENDING: "En attente",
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
  const c = useColors();
  const preorder = deal.mode === "PREORDER";
  const accent = preorder ? BRAND.orange : BRAND.green;
  const unitDiscount = Math.round(deal.discountCents / Math.max(1, deal.quantity));
  const variant = variantLabel(deal);
  const eta = etaLabel(deal.estimatedReadyAt);
  const paid = deal.status === "PAID";
  const badge =
    preorder && paid && deal.stage
      ? isBuyer
        ? BUYER_STAGE[deal.stage].label
        : SELLER_STAGE[deal.stage]
      : (STATUS_LABEL[deal.status] ?? deal.status);
  const open = () => router.push(`/deal/${deal.token}` as Href);
  const payable = deal.status === "PENDING" || deal.status === "ACCEPTED";

  const cta = isBuyer
    ? payable
      ? { label: preorder ? "Voir et précommander" : "Voir et payer", icon: "card" as const, onPress: open }
      : preorder && paid
        ? { label: "Suivre ma précommande", icon: "time" as const, onPress: open }
        : paid && deal.orderId
          ? {
              label: "Voir ma commande",
              icon: "receipt" as const,
              onPress: () => router.push(`/orders/${deal.orderId}` as Href),
            }
          : null
    : preorder && paid
      ? {
          label: "Gérer cette précommande",
          icon: "settings-outline" as const,
          // Bonne boutique, et cette précommande en tête de liste.
          onPress: () =>
            router.push({
              pathname: "/shops/shipdeals",
              params: { deal: deal.id, ...(deal.shopId ? { shop: deal.shopId } : {}) },
            } as Href),
        }
      : null;

  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: accent }]}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Ionicons name={preorder ? "time" : "pricetag"} size={14} color={accent} />
          <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
            {preorder ? "Précommande ShipDeal" : "ShipDeal privé"}
          </Text>
        </View>
        <View style={[styles.badge, { backgroundColor: `${accent}26` }]}>
          <Text style={[styles.badgeText, { color: c.text }]} numberOfLines={1}>
            {badge}
          </Text>
        </View>
      </View>

      <Line label="Prix initial">
        <Text style={[styles.strike, { color: c.textMuted }]}>
          {formatMoneyShort(deal.publicPriceCents, deal.currency)}
        </Text>
      </Line>
      <Line label="Réduction">
        <Text style={[styles.value, { color: c.emerald }]}>
          –{formatMoneyShort(unitDiscount, deal.currency)} ({deal.discountPercent} %)
        </Text>
      </Line>
      {deal.quantity > 1 ? (
        <Line label="Quantité">
          <Text style={[styles.value, { color: c.text }]}>{deal.quantity}</Text>
        </Line>
      ) : null}
      {variant ? (
        <Line label="Variante">
          <Text style={[styles.value, { color: c.text }]}>{variant}</Text>
        </Line>
      ) : null}
      {preorder ? (
        <Line label="Disponibilité">
          <Text style={[styles.value, { color: c.text }]}>
            {eta ? `vers le ${eta}` : "à confirmer"}
          </Text>
        </Line>
      ) : deal.shippingCents > 0 ? (
        <Line label="Livraison">
          <Text style={[styles.value, { color: c.text }]}>
            {formatMoneyShort(deal.shippingCents, deal.currency)}
          </Text>
        </Line>
      ) : null}

      <View style={[styles.divider, { backgroundColor: HAIRLINE }]} />
      <View style={styles.row}>
        <Text style={[styles.negotiatedLabel, { color: c.text }]}>Prix négocié</Text>
        <Text style={[styles.negotiated, { color: accent }]}>
          {formatMoneyShort(deal.negotiatedCents, deal.currency)}
        </Text>
      </View>

      <Text style={[styles.foot, { color: c.textMuted }]}>
        {!preorder
          ? "Offre réservée exclusivement à cet acheteur."
          : isBuyer
            ? "Paiement versé à cette boutique vérifiée pour préparer la commande, remboursé en entier si elle annule ou si le produit est indisponible. Livraison chiffrée quand le colis est prêt."
            : "Le prix net vous est versé dès le paiement, et repris si la précommande est annulée. Livraison chiffrée quand le colis est prêt."}
      </Text>

      {cta ? (
        <Pressable
          style={[styles.cta, { borderColor: accent }]}
          onPress={cta.onPress}
          accessibilityRole="button"
          accessibilityLabel={cta.label}
        >
          {/* Icône dans le texte, texte pleine largeur : jamais coupé. */}
          <Text style={[styles.ctaText, { color: accent }]} numberOfLines={2}>
            <Ionicons name={cta.icon} size={15} color={accent} />
            {"  "}
            {cta.label}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.row}>
      <Text style={[styles.muted, { color: c.textMuted }]}>{label}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "100%",
    maxWidth: 290,
    borderWidth: 1.5,
    borderRadius: 16,
    padding: 12,
    gap: 6,
  },
  header: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: 8,
    rowGap: 4,
    marginBottom: 4,
  },
  // Titre étiré (flex: 1) : un gras ajusté à son contenu est coupé sur
  // certains Android (OnePlus, OPPO…). Le badge passe dessous si besoin.
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6, flex: 1, minWidth: 150 },
  title: { fontWeight: "800", fontSize: 14, flex: 1 },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    // passe à la ligne sous le titre plutôt que d'être tronqué
    flexShrink: 0,
    maxWidth: "100%",
  },
  badgeText: { fontSize: 10, fontWeight: "700" },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  muted: { fontSize: 12 },
  // Valeurs étirées à droite (jamais ajustées à leur contenu).
  strike: { fontSize: 12, textDecorationLine: "line-through", flex: 1, textAlign: "right" },
  value: { fontSize: 12, fontWeight: "700", flex: 1, textAlign: "right" },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
  negotiatedLabel: { fontWeight: "700", fontSize: 13 },
  negotiated: { fontSize: 22, fontWeight: "800", flex: 1, textAlign: "right" },
  foot: { fontSize: 11, lineHeight: 15, marginTop: 2 },
  cta: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    minHeight: 42,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
  },
  ctaText: { flex: 1, textAlign: "center", fontWeight: "800", fontSize: 13.5 },
});
