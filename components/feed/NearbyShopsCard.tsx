import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { mediaUrl } from "@/src/api";
import { formatKm, type NearbyShop } from "@/src/feed-nearby";
import { openShopPage } from "@/src/shop-nav";
import { BRAND } from "@/src/theme";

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
  return (
    <View style={[styles.root, { paddingTop: top + 8, paddingBottom: bottom }]}>
      <View style={styles.head}>
        <Ionicons name="location" size={20} color={BRAND.orange} />
        <Text style={styles.title}>Boutiques près de toi</Text>
      </View>
      <Text style={styles.subtitle}>
        Selon ta position et les articles que tu aimes
      </Text>
      <View style={styles.list}>
        {shops.slice(0, 5).map((shop) => {
          const image = mediaUrl(shop.topProduct?.image ?? shop.logoUrl);
          const hot = (shop.topProduct?.likes ?? 0) >= 12;
          return (
            <Pressable
              key={shop.id}
              style={styles.row}
              accessibilityLabel={`Boutique ${shop.name}`}
              onPress={() => openShopPage(shop, shop.topProduct?.id)}
            >
              <View style={styles.thumb}>
                {image ? (
                  <Image
                    source={{ uri: image }}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                  />
                ) : null}
              </View>
              <View style={styles.info}>
                <Text style={styles.name} numberOfLines={1}>
                  {shop.name}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  à {formatKm(shop.km)} · {shop.productsCount} article
                  {shop.productsCount > 1 ? "s" : ""}
                </Text>
                {shop.topProduct ? (
                  <Text style={styles.product} numberOfLines={1}>
                    {shop.topProduct.title}
                  </Text>
                ) : null}
                {shop.likedByMe > 0 ? (
                  <Text style={styles.badgeLiked}>
                    ♥ {shop.likedByMe} article{shop.likedByMe > 1 ? "s" : ""}{" "}
                    que tu aimes
                  </Text>
                ) : hot ? (
                  <Text style={styles.badgeHot}>🔥 Très aimé</Text>
                ) : null}
              </View>
              <Ionicons name="chevron-forward" size={18} color="#888" />
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.footer}>Glisse pour continuer</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#0B0B10",
    paddingHorizontal: 16,
    justifyContent: "center",
  },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { color: "#fff", fontSize: 22, fontWeight: "900" },
  subtitle: { color: "#aaa", fontSize: 13, marginTop: 4, fontWeight: "600" },
  list: { marginTop: 16, gap: 10 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  thumb: {
    width: 58,
    height: 72,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#1c1c24",
  },
  info: { flex: 1, minWidth: 0 },
  name: { color: "#fff", fontSize: 15, fontWeight: "800" },
  meta: { color: "#bbb", fontSize: 12, marginTop: 2, fontWeight: "600" },
  product: { color: "#ddd", fontSize: 12, marginTop: 2 },
  badgeLiked: {
    color: "#FF5A7A",
    fontSize: 11,
    fontWeight: "800",
    marginTop: 3,
  },
  badgeHot: {
    color: BRAND.orangeHot,
    fontSize: 11,
    fontWeight: "800",
    marginTop: 3,
  },
  footer: {
    color: "#777",
    textAlign: "center",
    marginTop: 16,
    fontSize: 12,
    fontWeight: "700",
  },
});
