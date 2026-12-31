import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router, useIsFocused } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Share, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ReelGallery } from "@/components/feed/ReelGallery";
import { ReelCover, ReelSoundtrack } from "@/components/feed/ReelVideo";
import { CommentsSheet } from "@/components/feed/Sheets";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import { FavoriteButton } from "@/components/motion/FavoriteButton";
import { PressableScale } from "@/components/motion/PressableScale";
import { ScrollReveal } from "@/components/motion/ScrollReveal";
import { ReelPager } from "@/components/reel/ReelPager";
import { useScrollReveal } from "@/src/animations/useScrollReveal";
import { apiOrigin, mediaUrl } from "@/src/api";
import { allVideosMixed } from "@/src/video-mix";
import { compactCount, formatMoney } from "@/src/format";
import { mediaList, stillOf } from "@/src/media";
import { aheadIndexes, prefetchImages } from "@/src/media-prefetch";
import {
  bumpComments,
  toggleProductFavorite,
  toggleProductLike,
} from "@/src/product-like";
import { useSession } from "@/src/session";
import { colors } from "@/src/theme";
import { showToast } from "@/src/toast";
import type { Product } from "@/src/types";
import { usePartnerAccount } from "@/src/work-account";
import { ofShop, type ShopKind } from "@/src/shop-words";

type ShopInfo = { name: string; logoUrl?: string | null; verified: boolean; businessType?: ShopKind | null };

/**
 * Catalogue d'une boutique en mode « mur » (comme Pour toi) : une carte
 * produit plein écran par geste, son en lecture automatique. Remonter
 * depuis la 1re carte rend la présentation de la boutique.
 */
export function ShopReel({
  products,
  index,
  onIndexChange,
  onExit,
  onBuy,
  buying,
  shop,
  focusId,
  width,
  height,
}: {
  products: Product[];
  index: number;
  onIndexChange: (index: number) => void;
  onExit: () => void;
  onBuy: (product: Product) => void;
  /** Fiche d'achat ouverte : image et son figés, repris à la fermeture. */
  buying?: boolean;
  shop: ShopInfo;
  focusId?: string;
  width: number;
  height: number;
}) {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [commentProduct, setCommentProduct] = useState<Product | null>(null);
  const reveal = useScrollReveal();
  const queryClient = useQueryClient();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const active = Math.min(index, Math.max(0, products.length - 1));

  // Les photos voisines sont prêtes avant le geste : pas d'écran noir.
  useEffect(() => {
    const order = [
      ...aheadIndexes(active, active, 1, 3, products.length),
      ...aheadIndexes(active, active, -1, 1, products.length),
    ];
    prefetchImages(order.map((i) => stillOf(products[i]?.images)));
  }, [active, products]);

  /** Partenaire de livraison : il consulte, sans acheter. */
  const partner = usePartnerAccount();

  async function like(product: Product) {
    if (!token) {
      openAuth();
      return;
    }
    const ok = await toggleProductLike(queryClient, product, "shop_reel");
    if (!ok) showToast("J'aime non enregistré. Réessaie.", "error");
  }

  async function favorite(product: Product) {
    if (!token) {
      openAuth();
      return;
    }
    const ok = await toggleProductFavorite(queryClient, product);
    if (!ok) showToast("Favori non enregistré. Réessaie.", "error");
  }

  function comment(product: Product) {
    if (!token) {
      openAuth();
      return;
    }
    setCommentProduct(product);
  }

  async function share(product: Product) {
    const url = `${apiOrigin()}/product/${product.id}`;
    try {
      await Share.share({
        message: `${product.title} sur Kwetu Shop\n${url}`,
        url,
      });
    } catch {
      // Partage annulé.
    }
  }

  const bottom = insets.bottom + 16;
  const logo = mediaUrl(shop.logoUrl ?? undefined);

  return (
    <View style={[styles.root, { width, height }]}>
      <ReelPager
        count={products.length}
        index={active}
        onIndexChange={(next) => {
          setPaused(false);
          onIndexChange(next);
        }}
        onPullPastTop={onExit}
        width={width}
        height={height}
        keyOf={(i) => products[i]?.id ?? String(i)}
        renderPage={(i) => {
          const item = products[i];
          if (!item) return null;
          const isActive = i === active;
          const slides = mediaList(item.images);
          const still = stillOf(item.images);
          const playing = isActive && focused && !paused && !buying;
          const compare =
            item.compareAtCents && item.compareAtCents > item.priceCents
              ? item.compareAtCents
              : null;
          const promo =
            item.promoPercent && item.promoPercent > 0
              ? item.promoPercent
              : compare
                ? Math.round((1 - item.priceCents / compare) * 100)
                : null;
          return (
            <View style={[styles.page, { width, height }]}>
              {still ? <ReelCover uri={still} /> : null}
              {isActive && slides.length > 0 ? (
                <ReelGallery
                  urls={slides}
                  playing={playing}
                  muted={muted || (Boolean(item.soundtrack?.audioUrl) && !allVideosMixed(item.images))}
                  width={width}
                  height={height}
                  onTap={() => setPaused((value) => !value)}
                  dotsBottom={bottom + 190}
                  restartToken={item.id}
                  poster={still}
                />
              ) : (
                <Pressable
                  style={StyleSheet.absoluteFill}
                  onPress={() => setPaused((value) => !value)}
                />
              )}
              {item.soundtrack?.audioUrl && !allVideosMixed(item.images) && isActive ? (
                <ReelSoundtrack
                  uri={
                    mediaUrl(item.soundtrack.audioUrl) ??
                    item.soundtrack.audioUrl
                  }
                  playing={playing}
                  muted={muted}
                  startMs={item.soundtrackStartMs ?? 0}
                />
              ) : null}
              <LinearGradient
                colors={["rgba(0,0,0,0.5)", "transparent", "rgba(0,0,0,0.78)"]}
                locations={[0, 0.38, 1]}
                style={StyleSheet.absoluteFill}
                pointerEvents="none"
              />
              {paused && isActive ? (
                <View style={styles.playCatch} pointerEvents="none">
                  <View style={styles.play}>
                    <Ionicons name="play" size={34} color="#fff" />
                  </View>
                </View>
              ) : null}

              <ScrollReveal
                scope={reveal}
                id={item.id}
                visible={isActive}
                from="right"
                delay={80}
                style={[styles.rail, { bottom: bottom + 196 }]}
              >
                <View style={styles.railBtn}>
                  <FavoriteButton
                    liked={item.likedByMe}
                    onToggle={() => like(item)}
                    size={27}
                    diameter={38}
                    likedColor={colors.buyStart}
                  />
                  <AnimatedCounter
                    value={item.likesCount}
                    format={compactCount}
                    style={styles.railLabel}
                  />
                </View>
                <RailButton
                  icon="chatbubble-ellipses"
                  label={compactCount(item.commentsCount)}
                  a11y="Commentaires"
                  onPress={() => comment(item)}
                />
                {partner ? null : (
                  <View style={styles.railBtn}>
                    <FavoriteButton
                      kind="favorite"
                      liked={Boolean(item.favoritedByMe)}
                      onToggle={() => favorite(item)}
                      size={25}
                      diameter={34}
                    />
                    <AnimatedCounter
                      value={item.favoritesCount ?? 0}
                      format={compactCount}
                      style={styles.railLabel}
                    />
                  </View>
                )}
                <RailButton
                  icon="eye"
                  label={compactCount(item.viewsCount ?? 0)}
                  a11y={`${item.viewsCount ?? 0} vues`}
                />
                <RailButton
                  icon="arrow-redo"
                  label={compactCount(item.sharesCount ?? 0)}
                  a11y="Partager"
                  onPress={() => void share(item)}
                />
                <RailButton
                  icon={muted ? "volume-mute" : "volume-high"}
                  label={muted ? "Muet" : "Son"}
                  onPress={() => setMuted((value) => !value)}
                />
              </ScrollReveal>

              <ScrollReveal
                scope={reveal}
                id={item.id}
                visible={isActive}
                style={[styles.meta, { bottom }]}
              >
                {item.id === focusId ? (
                  <View style={styles.focusBadge}>
                    <Text style={styles.focusText}>Article choisi</Text>
                  </View>
                ) : null}
                <Text style={styles.title} numberOfLines={2}>
                  {item.title}
                </Text>
                <View style={styles.priceRow}>
                  <Text style={styles.price}>
                    {formatMoney(item.priceCents, item.currency)}
                  </Text>
                  {compare ? (
                    <Text style={styles.compare}>
                      {formatMoney(compare, item.currency)}
                    </Text>
                  ) : null}
                  {promo ? <Text style={styles.badge}>-{promo}%</Text> : null}
                </View>
                {item.description ? (
                  <Text style={styles.caption} numberOfLines={2}>
                    {item.description.trim()}
                  </Text>
                ) : null}
                <Pressable
                  style={styles.soundRow}
                  onPress={() => setMuted((value) => !value)}
                >
                  <Text style={styles.sound} numberOfLines={1}>
                    ♪ {item.soundtrack?.title ?? `Son original - ${shop.name}`}
                  </Text>
                </Pressable>
                <View style={styles.ctaRow}>
                  <Pressable
                    style={styles.viewBtn}
                    onPress={() =>
                      router.push({
                        pathname: "/product/[id]",
                        params: { id: item.id },
                      })
                    }
                    accessibilityRole="button"
                  >
                    <Ionicons name="eye-outline" size={17} color="#fff" />
                    <Text style={styles.viewText}>Voir l’article</Text>
                  </Pressable>
                  {partner ? null : (
                    <Pressable
                      style={styles.buyHit}
                      onPress={() => onBuy(item)}
                      accessibilityRole="button"
                    >
                      <LinearGradient
                        colors={[colors.buyStart, colors.buyEnd]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={styles.buy}
                      >
                        <Ionicons name="cart" size={17} color="#fff" />
                        <Text style={styles.buyText}>Acheter</Text>
                      </LinearGradient>
                    </Pressable>
                  )}
                </View>
              </ScrollReveal>
            </View>
          );
        }}
      />

      {/* Barre du haut : retour à la présentation, boutique, position. */}
      <View
        style={[styles.top, { paddingTop: insets.top + 8 }]}
        pointerEvents="box-none"
      >
        <Pressable
          onPress={onExit}
          hitSlop={8}
          style={styles.topBtn}
          accessibilityRole="button"
          accessibilityLabel={`Revenir à la présentation ${ofShop(shop.businessType)}`}
        >
          <Ionicons name="chevron-up" size={22} color="#fff" />
        </Pressable>
        <Pressable onPress={onExit} style={styles.shopChip}>
          {logo ? (
            <Image
              source={{ uri: logo }}
              style={styles.logo}
              contentFit="cover"
            />
          ) : (
            <View style={[styles.logo, styles.logoEmpty]}>
              <Ionicons name="storefront" size={14} color="#fff" />
            </View>
          )}
          <Text style={styles.shopName} numberOfLines={1}>
            {shop.name}
          </Text>
          {shop.verified ? (
            <Ionicons
              name="checkmark-circle"
              size={15}
              color={colors.emerald}
            />
          ) : null}
        </Pressable>
        <View style={styles.counter}>
          <Text style={styles.counterText}>
            {active + 1}/{products.length}
          </Text>
        </View>
      </View>

      <CommentsSheet
        product={commentProduct}
        onClose={() => setCommentProduct(null)}
        onPosted={(id) => bumpComments(queryClient, id, 1)}
        onDeleted={(id) => bumpComments(queryClient, id, -1)}
      />
    </View>
  );
}

function RailButton({
  icon,
  label,
  onPress,
  color = "#fff",
  a11y,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress?: () => void;
  color?: string;
  a11y?: string;
}) {
  return (
    <PressableScale
      style={styles.railBtn}
      onPress={onPress}
      disabled={!onPress}
      scaleTo={0.88}
      pressedOpacity={1}
      hitSlop={6}
      accessibilityRole={onPress ? "button" : "text"}
      accessibilityLabel={a11y ?? label}
    >
      <Ionicons name={icon} size={27} color={color} />
      <Text style={styles.railLabel}>{label}</Text>
    </PressableScale>
  );
}

const shadow = {
  textShadowColor: "rgba(0,0,0,0.55)",
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 3,
} as const;

const styles = StyleSheet.create({
  root: { backgroundColor: "#000", overflow: "hidden" },
  page: { backgroundColor: "#000" },
  playCatch: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  play: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "rgba(0,0,0,0.38)",
    alignItems: "center",
    justifyContent: "center",
  },
  rail: { position: "absolute", right: 10, alignItems: "center", gap: 14 },
  railBtn: { alignItems: "center", gap: 3, minWidth: 48 },
  railLabel: { color: "#fff", fontSize: 12, fontWeight: "700", ...shadow },
  meta: { position: "absolute", left: 14, right: 14, gap: 6 },
  focusBadge: {
    alignSelf: "flex-start",
    backgroundColor: "#F5C518",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  focusText: { color: "#14301F", fontSize: 11, fontWeight: "800" },
  title: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "800",
    paddingRight: 64,
    ...shadow,
  },
  priceRow: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  price: { color: "#fff", fontSize: 22, fontWeight: "900", ...shadow },
  compare: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 14,
    textDecorationLine: "line-through",
  },
  badge: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "800",
    backgroundColor: colors.buyStart,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
    overflow: "hidden",
  },
  caption: {
    color: "rgba(255,255,255,0.9)",
    fontSize: 13,
    lineHeight: 18,
    paddingRight: 64,
    ...shadow,
  },
  soundRow: { alignSelf: "flex-start", maxWidth: "80%" },
  sound: { color: "#fff", fontSize: 12, fontWeight: "600", ...shadow },
  ctaRow: { flexDirection: "row", gap: 10, marginTop: 6 },
  viewBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.5)",
    backgroundColor: "rgba(0,0,0,0.3)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  viewText: { color: "#fff", fontSize: 14, fontWeight: "800" },
  buyHit: { flex: 1 },
  buy: {
    height: 46,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  buyText: { color: "#fff", fontSize: 15, fontWeight: "900" },
  top: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  topBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(0,0,0,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  shopChip: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  logo: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1.5,
    borderColor: "#fff",
  },
  logoEmpty: {
    backgroundColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  shopName: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "800",
    flexShrink: 1,
    ...shadow,
  },
  counter: {
    backgroundColor: "rgba(0,0,0,0.4)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  counterText: { color: "#fff", fontSize: 12, fontWeight: "800" },
});
