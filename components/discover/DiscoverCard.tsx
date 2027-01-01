import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useEffect, type ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";

import { ReelGallery } from "@/components/feed/ReelGallery";
import { ReelSoundtrack } from "@/components/feed/ReelVideo";
import { ProductWallImage } from "@/components/media/ProductWallImage";
import { PressableScale } from "@/components/motion/PressableScale";
import { SCALE } from "@/src/animations/motion.tokens";
import { usePressAnimation } from "@/src/animations/usePressAnimation";
import { isVideoUrl, mediaUrl } from "@/src/api";
import { allVideosMixed } from "@/src/video-mix";
import { compactCount, formatMoney } from "@/src/format";
import { mediaList, productHasAudio, stillOf } from "@/src/media";
import {
  productInStock,
  stockAlertColor,
  stockFraction,
  stockOriginal,
  stockRemaining,
} from "@/src/stock";
import { prefetchImages } from "@/src/media-prefetch";
import { thumbUrl } from "@/src/media-thumb";
import { colors } from "@/src/theme";
import type { Product } from "@/src/types";
import { LARGE_ORANGE, useEcran } from "@/src/useEcran";
import { usePartnerAccount } from "@/src/work-account";

const PROMO_YELLOW = "#FFD600";

/**
 * Image de la carte au repos : miniature à la taille de la case (et non la
 * photo 1080 px). Même URL pour l'affichage et le préchargement du mur.
 * Produit 100 % vidéo : vignette .jpg générée à côté de la vidéo, sinon la
 * carte resterait noire jusqu'à la première image de la vidéo.
 */
export function discoverCardCover(product: Product, width: number) {
  const still = stillOf(product.images);
  return still && !isVideoUrl(still) ? thumbUrl(still, width) : null;
}

export function DiscoverCard({
  product,
  width,
  height,
  playing,
  muted,
  paused,
  videoBadge,
  onFocus,
  onMute,
  onBuy,
  onOpen,
}: {
  product: Product;
  width: number;
  height: number;
  playing: boolean;
  muted: boolean;
  /** Fiche d'achat ouverte : image et son figés, repris au même endroit. */
  paused?: boolean;
  videoBadge?: boolean;
  onFocus: () => void;
  onMute: () => void;
  onBuy: () => void;
  /** Tap sur la carte : ouvre le catalogue de la boutique. */
  onOpen: () => void;
}) {
  const urls = mediaList(product.images);
  const cover = urls.find((url) => !isVideoUrl(url)) ?? urls[0];
  const wallCover = discoverCardCover(product, width);
  // Carte du mur : photos à la taille de la case (vidéos inchangées).
  const galleryUrls = urls.map((url) => thumbUrl(url, width) ?? url);
  const galleryKey = galleryUrls.join("|");
  // Dès que la carte joue, les photos suivantes de sa galerie partent.
  useEffect(() => {
    if (playing) prefetchImages(galleryKey.split("|"));
  }, [playing, galleryKey]);
  const partner = usePartnerAccount();
  const { large } = useEcran();
  const audio = productHasAudio(product);
  const hasVideo = urls.some((url) => isVideoUrl(url));
  const inStock = productInStock(product);
  const compare =
    product.compareAtCents && product.compareAtCents > product.priceCents
      ? product.compareAtCents
      : null;
  const promo =
    product.promoPercent && product.promoPercent > 0
      ? product.promoPercent
      : compare
        ? Math.round((1 - product.priceCents / compare) * 100)
        : null;
  const remaining = stockRemaining(product);
  const stockPct = Math.max(
    6,
    Math.min(100, Math.round((remaining / stockOriginal(product)) * 100)),
  );
  const stockTint = stockAlertColor(product);
  const logo = mediaUrl(product.shop.logoUrl);
  // Toute la carte réagit au toucher (scale léger + ressort).
  const press = usePressAnimation({ scaleTo: SCALE.card });
  const openArticle = () =>
    router.push({ pathname: "/product/[id]", params: { id: product.id } });

  return (
    <Animated.View style={[styles.wrap, { width, height }, press.style]}>
      <Pressable
        style={[StyleSheet.absoluteFill, !inStock && styles.soldOut]}
        onPress={onOpen}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        accessibilityRole="button"
        accessibilityLabel={`Voir ${product.title} dans le Business ${product.shop.name}`}
      >
        {hasVideo ? (
          // Fond de secours si la vignette manque ou charge encore.
          <LinearGradient
            colors={["#1E2433", "#10141D", "#07090D"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        {wallCover ? (
          <ProductWallImage
            uri={wallCover}
            style={StyleSheet.absoluteFill}
            recyclingKey={`discover-${product.id}-${width}`}
            // Reflet de chargement (comme le catalogue du profil) au lieu
            // d'une carte noire ; vignette absente : dégradé + ▶.
            loader
          />
        ) : null}
      </Pressable>
      {playing && urls.length > 0 ? (
        <ReelGallery
          // Carte du mur : photos à la taille de la case (vidéos inchangées).
          urls={galleryUrls}
          playing={!paused}
          muted={muted || (Boolean(product.soundtrack?.audioUrl) && !allVideosMixed(product.images))}
          width={width}
          height={height}
          onTap={onOpen}
          dotsBottom={12}
          restartToken={product.id}
          poster={wallCover ?? cover}
        />
      ) : null}
      {product.soundtrack?.audioUrl && !allVideosMixed(product.images) && playing ? (
        <ReelSoundtrack
          uri={
            mediaUrl(product.soundtrack.audioUrl) ?? product.soundtrack.audioUrl
          }
          playing={!paused}
          muted={muted}
          startMs={product.soundtrackStartMs ?? 0}
        />
      ) : null}
      {hasVideo && !playing ? (
        <View style={styles.playWrap} pointerEvents="none">
          <View style={styles.playCircle}>
            <Ionicons
              name="play"
              size={26}
              color="#fff"
              style={styles.playIcon}
            />
          </View>
        </View>
      ) : null}
      <LinearGradient
        colors={["rgba(0,0,0,0.45)", "transparent"]}
        style={styles.topShade}
        pointerEvents="none"
      />
      <LinearGradient
        colors={["transparent", "rgba(0,0,0,0.78)", "rgba(0,0,0,0.96)"]}
        locations={[0, 0.4, 1]}
        style={styles.shade}
        pointerEvents="none"
      />

      <View style={styles.badges} pointerEvents="none">
        {!inStock ? (
          <View style={[styles.pill, styles.pillSold]}>
            <Ionicons name="close-circle" size={11} color="#fff" />
            <Text style={styles.pillText}>Rupture</Text>
          </View>
        ) : promo ? (
          <View style={[styles.pill, styles.pillPromo]}>
            <Ionicons name="flash" size={11} color="#000" />
            <Text style={[styles.pillText, styles.pillPromoText]}>
              -{promo}%
            </Text>
          </View>
        ) : null}
        {videoBadge || audio ? (
          <View style={styles.pill}>
            <Ionicons name="play" size={10} color="#fff" />
            <Text style={styles.pillText}>Vidéo</Text>
          </View>
        ) : null}
      </View>

      {audio ? (
        <Pressable
          onPress={() => {
            onFocus();
            onMute();
          }}
          hitSlop={8}
          style={styles.sound}
          accessibilityRole="button"
          accessibilityLabel={
            muted || !playing ? "Activer le son" : "Couper le son"
          }
        >
          <Ionicons
            name={muted || !playing ? "volume-mute" : "volume-high"}
            size={16}
            color="#fff"
          />
        </Pressable>
      ) : null}

      <View style={styles.meta} pointerEvents="box-none">
        <View style={styles.shopRow} pointerEvents="none">
          {logo ? (
            <Image source={{ uri: logo }} style={styles.logo} />
          ) : (
            <View style={[styles.logo, styles.logoEmpty]}>
              <Text style={styles.logoText}>
                {product.shop.name.slice(0, 1).toUpperCase()}
              </Text>
            </View>
          )}
          <Text style={styles.shopName} numberOfLines={1}>
            {product.shop.name}
          </Text>
          {product.shop.verified ? (
            <Ionicons
              name="checkmark-circle"
              size={13}
              color={colors.emerald}
            />
          ) : null}
        </View>

        <Text style={styles.title} numberOfLines={2} pointerEvents="none">
          {product.title}
        </Text>

        <View style={styles.stats} pointerEvents="none">
          <Stat
            icon={product.likedByMe ? "heart" : "heart-outline"}
            tint={product.likedByMe ? colors.buyStart : undefined}
            value={compactCount(product.likesCount)}
          />
          <Stat
            icon="chatbubble-outline"
            value={compactCount(product.commentsCount)}
          />
          {typeof product.viewsCount === "number" ? (
            <Stat icon="eye-outline" value={compactCount(product.viewsCount)} />
          ) : null}
        </View>

        {inStock ? (
          <View style={styles.stockRow} pointerEvents="none">
            <View style={styles.stockTrack}>
              <View
                style={[
                  styles.stockFill,
                  { width: `${stockPct}%`, backgroundColor: stockTint },
                ]}
              />
            </View>
            <Text style={[styles.stockText, { color: stockTint }]}>
              {remaining <= 3
                ? `Plus que ${remaining}`
                : `Stock ${stockFraction(product)}`}
            </Text>
          </View>
        ) : null}

        <View style={styles.priceRow} pointerEvents="none">
          <Text style={styles.price} numberOfLines={1}>
            {formatMoney(product.priceCents, product.currency)}
          </Text>
          {compare ? (
            <Text style={styles.compare} numberOfLines={1}>
              {formatMoney(compare, product.currency)}
            </Text>
          ) : null}
        </View>

        <View style={styles.actions}>
          <PressableScale
            onPress={openArticle}
            style={styles.view}
            accessibilityRole="button"
            accessibilityLabel={`Voir l'article ${product.title}`}
          >
            <Ionicons name="eye-outline" size={15} color="#fff" />
            <Text style={styles.viewText}>Voir</Text>
          </PressableScale>
          {partner && inStock ? null : inStock ? (
            <PressableScale
              onPress={onBuy}
              haptic="tap"
              style={styles.buy}
              accessibilityRole="button"
              accessibilityLabel={`Acheter ${product.title}`}
            >
              <LinearGradient
                colors={
                  large
                    ? [LARGE_ORANGE, LARGE_ORANGE]
                    : [colors.buyStart, colors.buyEnd]
                }
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={styles.buyFill}
              >
                <Ionicons name="bag-handle" size={15} color="#000" />
                <Text style={styles.buyText}>Acheter</Text>
              </LinearGradient>
            </PressableScale>
          ) : (
            <View style={styles.soldBtn}>
              <Ionicons
                name="time-outline"
                size={14}
                color="rgba(255,255,255,0.7)"
              />
              <Text style={styles.soldBtnText}>Épuisé</Text>
            </View>
          )}
        </View>
      </View>
    </Animated.View>
  );
}

function Stat({
  icon,
  value,
  tint,
}: {
  icon: ComponentProps<typeof Ionicons>["name"];
  value: string;
  tint?: string;
}) {
  return (
    <View style={styles.stat}>
      <Ionicons name={icon} size={12} color={tint ?? "rgba(255,255,255,0.8)"} />
      <Text style={styles.statText}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    overflow: "hidden",
    borderRadius: 22,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.12)",
  },
  playWrap: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    paddingBottom: "35%",
  },
  playCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.45)",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.85)",
  },
  /** Le triangle paraît décentré : léger décalage optique vers la droite. */
  playIcon: { marginLeft: 3 },
  topShade: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    height: 70,
  },
  shade: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 250,
  },
  badges: {
    position: "absolute",
    top: 10,
    left: 10,
    flexDirection: "row",
    gap: 6,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.18)",
  },
  pillText: { color: "#fff", fontSize: 10, fontWeight: "800" },
  pillPromo: { backgroundColor: PROMO_YELLOW, borderColor: PROMO_YELLOW },
  pillPromoText: { color: "#000" },
  pillSold: {
    backgroundColor: "rgba(200,16,46,0.92)",
    borderColor: "rgba(200,16,46,0.92)",
  },
  sound: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(0,0,0,0.5)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  meta: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 12,
    gap: 5,
  },
  shopRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  logo: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.6)",
  },
  logoEmpty: {
    backgroundColor: colors.emeraldDeep,
    alignItems: "center",
    justifyContent: "center",
  },
  logoText: { color: "#fff", fontSize: 10, fontWeight: "900" },
  shopName: {
    flexShrink: 1,
    color: "rgba(255,255,255,0.88)",
    fontSize: 11,
    fontWeight: "700",
  },
  title: { color: "#fff", fontWeight: "800", fontSize: 15, lineHeight: 19 },
  stats: { flexDirection: "row", alignItems: "center", gap: 12 },
  stat: { flexDirection: "row", alignItems: "center", gap: 4 },
  statText: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 11,
    fontWeight: "700",
  },
  stockRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  stockTrack: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.18)",
    overflow: "hidden",
  },
  stockFill: { height: 4, borderRadius: 2 },
  stockText: { fontSize: 10, fontWeight: "800" },
  priceRow: { flexDirection: "row", alignItems: "baseline", gap: 7 },
  price: { color: colors.emerald, fontWeight: "900", fontSize: 18 },
  compare: {
    color: "rgba(255,255,255,0.55)",
    fontSize: 12,
    fontWeight: "600",
    textDecorationLine: "line-through",
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 3,
  },
  view: {
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 999,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.3)",
  },
  viewText: { color: "#fff", fontSize: 12, fontWeight: "800" },
  /** Produit indisponible : visuel atténué. */
  soldOut: { opacity: 0.72 },
  buy: {
    flex: 1,
    height: 40,
    borderRadius: 999,
    overflow: "hidden",
    shadowColor: "#FF6600",
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  buyFill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  buyText: { color: "#000", fontSize: 13, fontWeight: "900" },
  soldBtn: {
    flex: 1,
    height: 40,
    borderRadius: 999,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  soldBtnText: {
    color: "rgba(255,255,255,0.75)",
    fontWeight: "800",
    fontSize: 12,
  },
});
