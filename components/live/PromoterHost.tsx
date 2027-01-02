import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { api, mediaUrl } from "@/src/api";
import { percentLabel, type PromoLive } from "@/src/creator";
import { creatorGain } from "@/src/creator-link";
import { formatMoney } from "@/src/format";
import { coverOf } from "@/src/media";

/*
 * Vue du promoteur pendant son direct (écran 7 de la maquette). Toujours sombre,
 * comme le reste du live.
 */
const C = {
  sheet: "#0D1410",
  card: "#141E18",
  line: "#22302A",
  tile: "#1E3A2A",
  now: "#1C1510",
  black: "#050806",
  text: "#FFFFFF",
  soft: "#D5E2DA",
  muted: "#A9B8B0",
  orange: "#FF6B00",
  orangeSoft: "#FFB37A",
  green: "#00C853",
  red: "#D92D20",
};

export function usePromoterLive(liveId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["live-promo", liveId],
    enabled,
    retry: false,
    refetchInterval: 8000,
    queryFn: () => api<PromoLive>(`/api/growth/lives/${liveId}/promo`),
  });
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "?";

export function PromoterHeader({
  top,
  name,
  shopName,
  state,
  viewers,
  data,
  onFinish,
  onViewers,
  tool,
}: {
  top: number;
  name: string;
  shopName: string;
  state: "live" | "paused" | "ended";
  viewers: number;
  data?: PromoLive;
  onFinish: () => void;
  onViewers: () => void;
  /** Bouton de caméra, aligné avec « Finir ». */
  tool?: ReactNode;
}) {
  const pending = data?.pending.length
    ? data.pending.map((row) => formatMoney(row.cents, row.currency)).join(" + ")
    : formatMoney(0, "USD");
  return (
    <View style={[styles.header, { paddingTop: top + 8 }]} pointerEvents="box-none">
      <View style={styles.headRow}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials(name)}</Text>
        </View>
        <View style={styles.grow}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          <Text style={styles.sells} numberOfLines={1}>
            vend pour {shopName}
          </Text>
        </View>
        <View style={[styles.badge, state === "paused" && { backgroundColor: C.orange }, state === "ended" && { backgroundColor: C.line }]}>
          <Text style={styles.badgeText}>{state === "live" ? "EN DIRECT" : state === "paused" ? "EN PAUSE" : "FINI"}</Text>
        </View>
        {tool}
        <Pressable
          onPress={onFinish}
          style={styles.finish}
          accessibilityRole="button"
          accessibilityLabel={state === "ended" ? "Live terminé, quitter" : "Terminer le live"}
        >
          <Text style={styles.finishText}>{state === "ended" ? "Quitter" : "Finir"}</Text>
        </Pressable>
      </View>
      <Pressable onPress={onViewers} style={styles.stats} accessibilityRole="button" accessibilityLabel="Voir les spectateurs">
        <Text style={styles.statsText}>
          {viewers} spectateur{viewers > 1 ? "s" : ""} · {data?.orders ?? 0} commande{(data?.orders ?? 0) > 1 ? "s" : ""} ·{" "}
          <Text style={styles.statsPending}>{pending} en attente</Text>
        </Text>
      </Pressable>
    </View>
  );
}

export function PromoterPanel({
  shopName,
  data,
  loading,
  presentedId,
  bottom,
  onPresent,
  onHeight,
}: {
  shopName: string;
  data?: PromoLive;
  loading: boolean;
  presentedId: string | null;
  bottom: number;
  /** null : ne plus rien montrer. */
  onPresent: (productId: string | null) => void;
  onHeight: (height: number) => void;
}) {
  const { width, height } = useWindowDimensions();
  const products = data?.products ?? [];
  const shown = products.find((row) => row.id === presentedId);
  // Trois articles visibles ; les suivants se font glisser.
  const cardWidth = Math.floor((Math.min(width, 600) - 32 - 16) / 3);
  const photoHeight = height < 720 ? 44 : 64;
  const price = (row: PromoLive["products"][number]) => formatMoney(row.priceCents, row.currency ?? "USD");

  return (
    <View style={[styles.sheet, { paddingBottom: bottom + 14 }]} onLayout={(event) => onHeight(event.nativeEvent.layout.height)}>
      <View style={[styles.now, !shown && { borderColor: C.line, backgroundColor: C.card }]}>
        {shown ? (
          <>
            <Cover images={shown.images} style={styles.nowPhoto} />
            <View style={styles.grow}>
              <Text style={styles.nowLabel}>À l’écran maintenant</Text>
              <Text style={styles.nowName} numberOfLines={1}>
                {shown.title}
              </Text>
              <Text style={styles.small} numberOfLines={1}>
                {shown.creatorCommissionBps > 0
                  ? `Tu gagnes ${formatMoney(creatorGain(shown.priceCents, shown.creatorCommissionBps), shown.currency ?? "USD")} par vente`
                  : "Sans commission sur cet article"}
              </Text>
            </View>
            <Text style={styles.nowPrice}>{price(shown)}</Text>
          </>
        ) : (
          <Text style={[styles.small, styles.nothing]}>Aucun article à l’écran. Touche un article pour le montrer.</Text>
        )}
      </View>

      <View style={styles.titleRow}>
        <Text style={styles.title} numberOfLines={1}>
          Catalogue de {shopName}
        </Text>
        <Text style={styles.small}>{shown ? "Touche à nouveau pour retirer" : "Touche pour montrer"}</Text>
      </View>

      {!products.length ? (
        <Text style={[styles.small, styles.empty]}>{loading ? "Chargement du catalogue…" : "Aucun article à montrer."}</Text>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cards}>
          {products.map((row) => {
            const on = row.id === presentedId;
            return (
              <Pressable
                key={row.id}
                onPress={() => onPresent(on ? null : row.id)}
                style={[styles.card, { width: cardWidth, borderColor: on ? C.orange : C.line }]}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={on ? `Retirer ${row.title} de l’écran` : `Montrer ${row.title}`}
              >
                <Cover images={row.images} style={[styles.photo, { height: photoHeight }]} />
                <Text style={styles.cardName} numberOfLines={1}>
                  {row.title}
                </Text>
                <Text style={styles.small} numberOfLines={1}>
                  {price(row)}
                  {row.creatorCommissionBps > 0 ? (
                    <Text style={styles.percent}> · {percentLabel(row.creatorCommissionBps)}</Text>
                  ) : null}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

function Cover({ images, style }: { images: string[]; style: object | object[] }) {
  const uri = mediaUrl(coverOf(images));
  return (
    <View style={[style, styles.cover]}>
      {uri ? (
        <Image source={{ uri }} style={styles.fill} contentFit="cover" />
      ) : (
        <Ionicons name="image-outline" size={18} color={C.muted} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0, gap: 3 },
  header: { position: "absolute", top: 0, left: 0, right: 0, paddingHorizontal: 16, gap: 10, zIndex: 20, elevation: 28 },
  headRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.orange, alignItems: "center", justifyContent: "center" },
  avatarText: { alignSelf: "stretch", textAlign: "center", color: C.black, fontSize: 14, fontWeight: "700" },
  name: { alignSelf: "stretch", color: C.text, fontSize: 15, fontWeight: "700" },
  sells: { alignSelf: "stretch", color: C.soft, fontSize: 12 },
  badge: { height: 28, borderRadius: 8, backgroundColor: C.red, paddingHorizontal: 10, justifyContent: "center" },
  badgeText: { color: C.text, fontSize: 12, fontWeight: "700", textAlign: "center", paddingHorizontal: 2 },
  finish: { minHeight: 44, borderRadius: 22, backgroundColor: C.black, paddingHorizontal: 12, justifyContent: "center" },
  finishText: { color: C.text, fontSize: 13, fontWeight: "600", textAlign: "center", paddingHorizontal: 4 },
  stats: { alignSelf: "flex-start", maxWidth: "100%", borderRadius: 16, backgroundColor: C.black, paddingHorizontal: 12, paddingVertical: 7 },
  statsText: { color: C.text, fontSize: 12, fontWeight: "500", paddingRight: 2 },
  statsPending: { color: C.orangeSoft, fontWeight: "700" },
  sheet: { marginHorizontal: -12, borderTopLeftRadius: 22, borderTopRightRadius: 22, backgroundColor: C.sheet, paddingHorizontal: 16, paddingTop: 14, gap: 12 },
  now: { minHeight: 74, flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: 14, borderWidth: 2, borderColor: C.orange, backgroundColor: C.now },
  nowPhoto: { width: 52, height: 52, borderRadius: 10 },
  nowLabel: { alignSelf: "stretch", color: C.orangeSoft, fontSize: 12, fontWeight: "600" },
  nowName: { alignSelf: "stretch", color: C.text, fontSize: 15, fontWeight: "600" },
  nowPrice: { color: C.green, fontSize: 20, fontWeight: "700", paddingLeft: 2 },
  nothing: { flex: 1, textAlign: "center" },
  titleRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 },
  title: { flex: 1, minWidth: 0, color: C.text, fontSize: 15, fontWeight: "700" },
  small: { color: C.muted, fontSize: 12, lineHeight: 17 },
  empty: { alignSelf: "stretch", textAlign: "center", paddingVertical: 12 },
  cards: { flexDirection: "row", gap: 8 },
  card: { borderRadius: 14, borderWidth: 2, backgroundColor: C.card, padding: 8, gap: 6 },
  cover: { backgroundColor: C.tile, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  photo: { alignSelf: "stretch", borderRadius: 8 },
  fill: { width: "100%", height: "100%" },
  cardName: { alignSelf: "stretch", color: C.text, fontSize: 13, fontWeight: "600" },
  percent: { color: C.orangeSoft, fontWeight: "700" },
});
