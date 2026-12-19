import { useInfiniteQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconBackButton } from "@/components/ui/IconBackButton";
import { api, mediaUrl } from "@/src/api";
import { formatMoney } from "@/src/format";
import { stillOf } from "@/src/media";
import { safeBack } from "@/src/nav";
import { useSession } from "@/src/session";
import type { FeedPage, Product } from "@/src/types";
import { useColors } from "@/src/use-colors";

const COLS = 3;
const GAP = 2;

const LISTS = {
  liked: {
    title: "J’aime",
    queryKey: "liked-products",
    param: "liked",
    empty: "Les articles que tu aimes (♥) apparaîtront ici.",
  },
  favorites: {
    title: "Favoris",
    queryKey: "favorite-products",
    param: "favorites",
    empty:
      "Touche le signet d’un article pour le garder ici. Toi seul vois cette liste.",
  },
} as const;

/** Articles aimés (♥) ou gardés en favori (signet), les plus récents d'abord. */
export function LikedProductsScreen({
  list = "liked",
}: {
  list?: keyof typeof LISTS;
}) {
  const spec = LISTS[list];
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const token = useSession((state) => state.token);
  const tile = (width - GAP * (COLS - 1)) / COLS;

  const liked = useInfiniteQuery({
    queryKey: [spec.queryKey, token ?? "guest"],
    enabled: Boolean(token),
    initialPageParam: "",
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ [spec.param]: "1", limit: "30" });
      if (pageParam) params.set("cursor", pageParam);
      return api<FeedPage>(`/api/products?${params.toString()}`);
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const products: Product[] =
    liked.data?.pages.flatMap((page) => page.products ?? []) ?? [];

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <IconBackButton color={c.text} onPress={() => safeBack()} />
        <Text style={[styles.title, { color: c.text }]}>{spec.title}</Text>
      </View>
      {liked.isLoading ? (
        <ActivityIndicator color={c.primary} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={products}
          numColumns={COLS}
          keyExtractor={(item) => item.id}
          columnWrapperStyle={{ gap: GAP }}
          contentContainerStyle={{ gap: GAP, paddingBottom: insets.bottom + 24 }}
          onEndReached={() => {
            if (liked.hasNextPage && !liked.isFetchingNextPage) {
              void liked.fetchNextPage();
            }
          }}
          onEndReachedThreshold={0.5}
          ListEmptyComponent={
            <Text style={[styles.empty, { color: c.textMuted }]}>
              {spec.empty}
            </Text>
          }
          ListFooterComponent={
            liked.isFetchingNextPage ? (
              <ActivityIndicator color={c.primary} style={{ margin: 16 }} />
            ) : undefined
          }
          renderItem={({ item }) => {
            const image = mediaUrl(stillOf(item.images));
            return (
              <Pressable
                accessibilityLabel={item.title}
                onPress={() =>
                  router.push({
                    pathname: "/product/[id]",
                    params: { id: item.id },
                  } as Href)
                }
                style={{ width: tile, height: tile * 1.33 }}
              >
                {image ? (
                  <Image
                    source={{ uri: image }}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                  />
                ) : (
                  <View style={[StyleSheet.absoluteFill, { backgroundColor: c.card }]} />
                )}
                <View style={styles.price}>
                  <Text style={styles.priceText} numberOfLines={1}>
                    {formatMoney(item.priceCents, item.currency ?? "USD")}
                  </Text>
                </View>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 12, gap: 10 },
  title: { fontSize: 28, fontWeight: "800", paddingHorizontal: 12 },
  empty: { textAlign: "center", marginTop: 60, paddingHorizontal: 32, fontSize: 14 },
  price: {
    position: "absolute",
    left: 4,
    bottom: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  priceText: { color: "#fff", fontSize: 11, fontWeight: "800" },
});
