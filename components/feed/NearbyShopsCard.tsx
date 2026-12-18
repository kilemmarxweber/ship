import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { mediaUrl } from "@/src/api";
import { formatKm, type NearbyShop } from "@/src/feed-nearby";
import { coverOf } from "@/src/media";
import { thumbUrl } from "@/src/media-thumb";
import { openShopPage } from "@/src/shop-nav";
import { BRAND } from "@/src/theme";

/*
 * Texte : jamais ajusté à son contenu (colonne étirée ou `flex: 1` en ligne).
 * Certains Android (OnePlus, OPPO, realme…) mesurent le gras plus étroit
 * qu'ils ne le dessinent et coupaient le dernier mot. Les pastilles posées
 * sur les photos n'ont qu'une icône ou un nombre.
 */

const PINK = "#FF5A7A";
/** En-tête (titre + sous-titre) et pied « Glisse pour continuer ». */
const HEAD_H = 66;
const FOOT_H = 34;
const ROW_H = 76;
const GAP = 10;
/** Infos sous la mosaïque de la vitrine (nom sur 1 ligne / sur 2 lignes). */
const HERO_INFO_H = 64;
const HERO_INFO_2_LINES = 86;

type Photo = { id?: string; uri: string };

/** Photos d'une boutique (vignette .jpg pour une vidéo, jamais le .mp4). */
function photosOf(shop: NearbyShop): Photo[] {
  const source = shop.previews?.length
    ? shop.previews
    : shop.topProduct?.image
      ? [{ id: shop.topProduct.id, image: shop.topProduct.image }]
      : [];
  const seen = new Set<string>();
  const out: Photo[] = [];
  for (const item of source) {
    const uri = coverOf([item.image]);
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    out.push({ id: item.id, uri });
  }
  return out;
}

function initialOf(name: string) {
  return name.trim().charAt(0).toUpperCase() || "S";
}

function articles(count: number) {
  return `${count} article${count > 1 ? "s" : ""}`;
}

/** Carte plein écran du fil : boutiques proches, classées pour l'acheteur. */
export function NearbyShopsCard({
  shops,
  top,
  bottom,
}: {
  shops: NearbyShop[];
  /** Zone libre (sous l'en-tête / au-dessus de la barre d'onglets). */
  top: number;
  bottom: number;
}) {
  const { height } = useWindowDimensions();
  // Hauteur réelle de la page (mesurée) ; la fenêtre en attendant.
  const [pageH, setPageH] = useState(0);
  const [first, ...rest] = shops;
  if (!first) return null;

  // La carte est une page du fil vertical : pas de liste qui défile dedans.
  // La vitrine grandit avec la place, puis autant de lignes que ça tient.
  const room = (pageH || height) - top - 8 - bottom - HEAD_H - GAP;
  const mosaicH = Math.round(Math.min(190, Math.max(104, room * 0.3)));
  const heroH =
    mosaicH + (first.name.length > 24 ? HERO_INFO_2_LINES : HERO_INFO_H);
  const rows = Math.max(
    0,
    Math.min(4, Math.floor((room - heroH - GAP - FOOT_H) / (ROW_H + GAP))),
  );

  return (
    <View
      style={[styles.root, { paddingTop: top + 8, paddingBottom: bottom }]}
      onLayout={(event) => setPageH(Math.round(event.nativeEvent.layout.height))}
    >
      <View style={styles.head}>
        <View style={styles.headIcon}>
          <Ionicons name="location" size={18} color="#fff" />
        </View>
        <View style={styles.headText}>
          <Text style={styles.title}>Boutiques près de toi</Text>
          <Text style={styles.subtitle}>
            Selon ta position et les articles que tu aimes
          </Text>
        </View>
      </View>

      <HeroShop shop={first} mosaicH={mosaicH} />

      {rest.slice(0, rows).map((shop) => (
        <ShopRow key={shop.id} shop={shop} />
      ))}

      <View style={styles.footer}>
        <Text style={styles.footerText}>Glisse pour continuer</Text>
        <Ionicons name="chevron-down" size={16} color="#6B6B78" />
      </View>
    </View>
  );
}

/** Boutique la mieux classée : vitrine en mosaïque, chaque photo ouvre son article. */
function HeroShop({ shop, mosaicH }: { shop: NearbyShop; mosaicH: number }) {
  const photos = photosOf(shop).slice(0, 3);
  const logo = thumbUrl(mediaUrl(shop.logoUrl), 40);
  const where = formatKm(shop.km);
  const hot = (shop.topProduct?.likes ?? 0) >= 12;
  const open = (productId?: string) =>
    openShopPage(shop, productId ?? shop.topProduct?.id);

  return (
    <View style={styles.hero}>
      <View style={[styles.mosaic, { height: mosaicH }]}>
        {photos.length === 0 ? (
          <Pressable style={styles.tileEmpty} onPress={() => open()}>
            <Ionicons name="storefront" size={34} color={BRAND.orange} />
          </Pressable>
        ) : (
          <>
            <Tile
              photo={photos[0]!}
              width={photos.length > 1 ? 240 : 480}
              style={photos.length > 2 ? styles.tileMain : styles.tileHalf}
              onPress={open}
            />
            {photos.length === 2 ? (
              <Tile
                photo={photos[1]!}
                width={240}
                style={styles.tileHalf}
                onPress={open}
              />
            ) : null}
            {photos.length > 2 ? (
              <View style={styles.tileColumn}>
                {photos.slice(1, 3).map((photo) => (
                  <Tile
                    key={photo.uri}
                    photo={photo}
                    width={120}
                    style={styles.tileSmall}
                    onPress={open}
                  />
                ))}
              </View>
            ) : null}
          </>
        )}

        <LinearGradient
          pointerEvents="none"
          colors={["transparent", "rgba(0,0,0,0.78)"]}
          style={styles.band}
        >
          <Ionicons name="navigate" size={13} color="#fff" />
          <Text style={styles.bandText} numberOfLines={1}>
            <Text style={styles.bandStrong}>à {where}</Text>
            {`  ·  ${articles(shop.productsCount)}`}
          </Text>
        </LinearGradient>

        {shop.likedByMe > 0 ? (
          <View style={styles.flag} pointerEvents="none">
            <Ionicons name="heart" size={13} color={PINK} />
            <Text style={styles.flagText}>{shop.likedByMe}</Text>
          </View>
        ) : hot ? (
          <View style={styles.flag} pointerEvents="none">
            <Ionicons name="flame" size={14} color={BRAND.orangeHot} />
          </View>
        ) : null}
      </View>

      <Pressable
        style={({ pressed }) => [styles.heroInfo, pressed && styles.pressed]}
        onPress={() => open()}
        accessibilityRole="button"
        accessibilityLabel={`${shop.name}, à ${where}, ${articles(shop.productsCount)}`}
      >
        <Avatar name={shop.name} uri={logo} size={40} />
        <View style={styles.grow}>
          <Text style={styles.heroName} numberOfLines={2}>
            {shop.name}
          </Text>
          {shop.likedByMe > 0 ? (
            <Text style={[styles.heroSub, { color: PINK }]} numberOfLines={1}>
              {articles(shop.likedByMe)} que tu aimes
            </Text>
          ) : shop.topProduct ? (
            <Text style={styles.heroSub} numberOfLines={1}>
              {hot ? "Très aimé · " : ""}
              {shop.topProduct.title}
            </Text>
          ) : null}
        </View>
        <View style={styles.go}>
          <Ionicons name="arrow-forward" size={16} color="#fff" />
        </View>
      </Pressable>
    </View>
  );
}

function Tile({
  photo,
  width,
  style,
  onPress,
}: {
  photo: Photo;
  width: number;
  style: StyleProp<ViewStyle>;
  onPress: (productId?: string) => void;
}) {
  return (
    <Pressable
      style={style}
      onPress={() => onPress(photo.id)}
      accessibilityRole="imagebutton"
      accessibilityLabel="Voir l'article"
    >
      <Image
        source={{ uri: thumbUrl(photo.uri, width) ?? photo.uri }}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        cachePolicy="memory-disk"
        transition={150}
      />
    </Pressable>
  );
}

function Avatar({
  name,
  uri,
  size,
}: {
  name: string;
  uri: string | null;
  size: number;
}) {
  const box = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={[styles.avatar, box]}>
      {/* Initiale dessous : reste visible si la photo ne charge pas. */}
      <Text style={[styles.initial, { fontSize: size * 0.42 }]}>
        {initialOf(name)}
      </Text>
      {uri ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
        />
      ) : null}
    </View>
  );
}

/** Boutiques suivantes : ligne compacte. */
function ShopRow({ shop }: { shop: NearbyShop }) {
  const photo = photosOf(shop)[0]?.uri ?? null;
  const cover = thumbUrl(photo ?? mediaUrl(shop.logoUrl), 56);
  const where = formatKm(shop.km);
  const hot = (shop.topProduct?.likes ?? 0) >= 12;

  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${shop.name}, à ${where}, ${articles(shop.productsCount)}`}
      onPress={() => openShopPage(shop, shop.topProduct?.id)}
    >
      <View style={styles.thumb}>
        <Text style={[styles.initial, { fontSize: 24 }]}>
          {initialOf(shop.name)}
        </Text>
        {cover ? (
          <Image
            source={{ uri: cover }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={150}
            recyclingKey={shop.id}
          />
        ) : null}
      </View>

      <View style={styles.grow}>
        <Text style={styles.name} numberOfLines={1}>
          {shop.name}
        </Text>
        <View style={styles.line}>
          <Ionicons name="navigate" size={12} color={BRAND.orange} />
          <Text style={styles.meta} numberOfLines={1}>
            <Text style={styles.distance}>{where}</Text>
            {`  ·  ${articles(shop.productsCount)}`}
          </Text>
        </View>
        {shop.likedByMe > 0 ? (
          <View style={styles.line}>
            <Ionicons name="heart" size={12} color={PINK} />
            <Text style={[styles.badge, { color: PINK }]} numberOfLines={1}>
              {articles(shop.likedByMe)} que tu aimes
            </Text>
          </View>
        ) : shop.topProduct ? (
          <View style={styles.line}>
            {hot ? (
              <Ionicons name="flame" size={12} color={BRAND.orangeHot} />
            ) : null}
            <Text style={styles.product} numberOfLines={1}>
              {shop.topProduct.title}
            </Text>
          </View>
        ) : null}
      </View>

      <Ionicons name="chevron-forward" size={18} color="#6B6B78" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#0B0B10",
    paddingHorizontal: 16,
    justifyContent: "center",
    gap: GAP,
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: HEAD_H - 14,
    marginBottom: 4,
  },
  headIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: BRAND.orange,
  },
  headText: { flex: 1 },
  title: { color: "#fff", fontSize: 23, lineHeight: 29, fontWeight: "900" },
  subtitle: {
    color: "#9A9AA8",
    fontSize: 13,
    lineHeight: 18,
    marginTop: 1,
    fontWeight: "600",
  },
  hero: {
    borderRadius: 22,
    overflow: "hidden",
    backgroundColor: "#16161D",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.10)",
  },
  mosaic: { flexDirection: "row", gap: 2, backgroundColor: "#0B0B10" },
  tileMain: { flex: 2, backgroundColor: "#1F1F28" },
  tileHalf: { flex: 1, backgroundColor: "#1F1F28" },
  tileColumn: { flex: 1, gap: 2 },
  tileSmall: { flex: 1, backgroundColor: "#1F1F28" },
  tileEmpty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,102,0,0.12)",
  },
  band: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingTop: 28,
    paddingBottom: 9,
  },
  bandText: { flex: 1, color: "#E8E8EE", fontSize: 13, fontWeight: "600" },
  bandStrong: { color: "#fff", fontWeight: "900" },
  flag: {
    position: "absolute",
    top: 10,
    right: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    height: 26,
    borderRadius: 13,
    backgroundColor: "rgba(0,0,0,0.62)",
  },
  flagText: { color: "#fff", fontSize: 12, fontWeight: "900" },
  heroInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: HERO_INFO_H,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  avatar: {
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,102,0,0.16)",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.14)",
  },
  initial: { color: BRAND.orange, fontWeight: "900" },
  grow: { flex: 1, minWidth: 0, gap: 3 },
  heroName: { color: "#fff", fontSize: 17, lineHeight: 22, fontWeight: "900" },
  heroSub: { color: "#A8A8B6", fontSize: 12.5, fontWeight: "700" },
  go: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: BRAND.orange,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: ROW_H,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
  pressed: { backgroundColor: "rgba(255,255,255,0.10)" },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: 14,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,102,0,0.14)",
  },
  name: { color: "#fff", fontSize: 15, lineHeight: 20, fontWeight: "800" },
  line: { flexDirection: "row", alignItems: "center", gap: 5 },
  meta: { flex: 1, color: "#9A9AA8", fontSize: 12, fontWeight: "600" },
  distance: { color: BRAND.orange, fontWeight: "800" },
  product: { flex: 1, color: "#C9C9D3", fontSize: 12 },
  badge: { flex: 1, fontSize: 12, fontWeight: "800" },
  footer: { alignItems: "center", gap: 2, marginTop: 4 },
  footerText: {
    alignSelf: "stretch",
    color: "#6B6B78",
    textAlign: "center",
    fontSize: 12,
    fontWeight: "700",
  },
});
