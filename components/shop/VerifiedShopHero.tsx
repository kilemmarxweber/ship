import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";

import { ShopLiveAvatar } from "@/components/feed/ShopLiveAvatar";
import { trustWords, type ShopKind } from "@/src/shop-words";
import type { Product } from "@/src/types";

/** Palette « boutique vérifiée » : vert confiance, blanc, jaune. */
export const VERIFIED = {
  green: "#137A3D",
  greenDark: "#0D5F2F",
  gold: "#F5B800",
  white: "#FFFFFF",
} as const;

/** Palette « boutique non vérifiée » : gris neutre + orange d'alerte. */
export const UNVERIFIED = {
  slate: "#3A3F47",
  slateDark: "#2B2F35",
  orange: "#FF8A00",
  white: "#FFFFFF",
} as const;

/** Seuils « Top boutique » (5 étoiles), calculés sur le catalogue actif. */
export const TOP_SHOP_MIN_SALES = 20;
export const TOP_SHOP_MIN_PROMO_SHARE = 0.3;

export type ShopTrust = {
  verified: boolean;
  stars: 0 | 3 | 5;
  sales: number;
  promoCount: number;
};

function hasPromo(product: Product) {
  if (product.promoPercent && product.promoPercent > 0) return true;
  return Boolean(
    product.compareAtCents && product.compareAtCents > product.priceCents,
  );
}

/**
 * Non vérifiée : pas d'étoiles.
 * Vérifiée : 3 étoiles.
 * Vérifiée + beaucoup de ventes + beaucoup de réductions : 5 étoiles.
 */
export function shopTrust(verified: boolean, products: Product[]): ShopTrust {
  const sales = products.reduce((sum, p) => sum + (p.soldCount ?? 0), 0);
  const promoCount = products.filter(hasPromo).length;
  const promoShare = products.length ? promoCount / products.length : 0;
  const top =
    sales >= TOP_SHOP_MIN_SALES && promoShare >= TOP_SHOP_MIN_PROMO_SHARE;
  return {
    verified,
    stars: !verified ? 0 : top ? 5 : 3,
    sales,
    promoCount,
  };
}

const AVATAR = 88;

function Stars({ count }: { count: number }) {
  return (
    <View style={styles.stars} accessibilityLabel={`${count} étoiles sur 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Ionicons
          key={n}
          name={n <= count ? "star" : "star-outline"}
          size={28}
          color={n <= count ? VERIFIED.gold : "rgba(255,255,255,0.45)"}
        />
      ))}
    </View>
  );
}

export function VerifiedShopHero({
  name,
  logoUrl,
  live,
  trust,
  kind,
  onAvatarPress,
}: {
  name: string;
  logoUrl?: string | null;
  live: boolean;
  trust: ShopTrust;
  /** Type de Business : le titre le nomme. */
  kind?: ShopKind | null;
  onAvatarPress: () => void;
}) {
  const ok = trust.verified;
  const top = trust.stars === 5;
  const words = trustWords(kind);
  return (
    <View
      style={[
        styles.wrap,
        { backgroundColor: ok ? VERIFIED.green : UNVERIFIED.slate },
      ]}
    >
      <View
        style={[
          styles.band,
          { backgroundColor: ok ? VERIFIED.gold : UNVERIFIED.orange },
        ]}
      />
      <View style={styles.avatarRing}>
        <ShopLiveAvatar
          live={live}
          logoUrl={logoUrl}
          name={name}
          size={AVATAR}
          onPress={onAvatarPress}
        />
      </View>
      <Ionicons
        name={ok ? "shield-checkmark-outline" : "alert-circle-outline"}
        size={64}
        color={ok ? VERIFIED.white : UNVERIFIED.orange}
        style={styles.shield}
      />
      <Text style={styles.title}>
        {ok ? words.verified : words.unverified}
      </Text>
      {ok ? (
        <>
          <Stars count={trust.stars} />
          {top ? (
            <View style={styles.topPill}>
              <Ionicons name="trophy" size={13} color={VERIFIED.greenDark} />
              <Text style={styles.topPillText}>
                Top ventes · Super réductions
              </Text>
            </View>
          ) : null}
          <Text style={styles.caption}>
            {trust.sales} {trust.sales > 1 ? "ventes" : "vente"} ·{" "}
            {trust.promoCount} {trust.promoCount > 1 ? "articles" : "article"}{" "}
            en promo
          </Text>
        </>
      ) : (
        <Text style={styles.warn}>{words.unverifiedWarn}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    paddingBottom: 22,
    paddingHorizontal: 20,
  },
  band: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: AVATAR / 2 + 14,
  },
  avatarRing: {
    marginTop: 14,
    borderRadius: 999,
    borderWidth: 4,
    borderColor: VERIFIED.white,
    backgroundColor: VERIFIED.white,
    shadowColor: "#000",
    shadowOpacity: 0.22,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  shield: { marginTop: 14 },
  title: {
    marginTop: 6,
    color: VERIFIED.white,
    fontSize: 22,
    fontWeight: "900",
    letterSpacing: 0.4,
    textAlign: "center",
  },
  stars: { flexDirection: "row", gap: 4, marginTop: 10 },
  topPill: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: VERIFIED.gold,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  topPillText: { color: VERIFIED.greenDark, fontSize: 12, fontWeight: "900" },
  caption: {
    marginTop: 8,
    color: "rgba(255,255,255,0.9)",
    fontSize: 13,
    fontWeight: "700",
  },
  warn: {
    marginTop: 8,
    color: "rgba(255,255,255,0.85)",
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
    lineHeight: 18,
  },
});
