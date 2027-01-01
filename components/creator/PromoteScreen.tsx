import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ShareEarnSheet } from "@/components/creator/ShareEarnSheet";
import { BackCircle, MButton, useMaquette } from "@/components/maquette/kit";
import { PagedMore } from "@/components/ui/PagedMore";
import { api, ApiError, mediaUrl } from "@/src/api";
import { percentLabel, type PromoProduct, type ShareableProduct, PROMO_NAME } from "@/src/creator";
import { creatorGain, setCreatorCode } from "@/src/creator-link";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { coverOf } from "@/src/media";
import { useSession } from "@/src/session";
import { categoryLabel } from "@/src/theme";
import { usePaged } from "@/src/use-paged";

/** « Partage et gagne » : les articles dont le Business partage le prix avec le promoteur. */
export function PromoteScreen() {
  const insets = useSafeAreaInsets();
  const m = useMaquette();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const [category, setCategory] = useState("");
  const [sharing, setSharing] = useState<ShareableProduct | null>(null);
  const query = useQuery({
    queryKey: ["creator-products", token],
    enabled: Boolean(token),
    retry: false,
    queryFn: async () => {
      const data = await api<{ code?: string | null; products?: PromoProduct[] }>("/api/growth/creator/products");
      // Profil pas encore lu : le code vient aussi avec la liste.
      if (data.code && useSession.getState().token === token) setCreatorCode(data.code);
      return data;
    },
  });

  // Le meilleur gain d'abord, comme le promoteur le cherche.
  const all = [...(query.data?.products ?? [])].sort((a, b) => b.creatorCommissionBps - a.creatorCommissionBps);
  const categories = [...new Set(all.map((row) => row.category).filter((id): id is string => Boolean(id)))];
  const active = categories.includes(category) ? category : "";
  const paged = usePaged(active ? all.filter((row) => row.category === active) : all, active || "all");

  function share(item: PromoProduct) {
    setSharing({
      id: item.id,
      title: item.title,
      priceCents: item.priceCents,
      currency: item.currency ?? "USD",
      bps: item.creatorCommissionBps,
      gainCents: creatorGain(item.priceCents, item.creatorCommissionBps),
      shopName: item.shop.name,
      shopId: item.shop.id,
    });
  }

  return (
    <View style={[styles.flex, { backgroundColor: m.bg }]}>
      <ScrollView
        contentContainerStyle={[styles.page, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}
      >
        <BackCircle m={m} />
        <View style={styles.head}>
          <View style={styles.grow}>
            <Text style={[styles.title, m.title, { color: m.text }]}>{PROMO_NAME}</Text>
            <Text style={[styles.lead, { color: m.muted }]}>Choisis un produit, partage-le, touche ta part</Text>
          </View>
          <Pressable
            onPress={() => (token ? router.push("/gains" as Href) : openAuth())}
            style={[styles.pill, { backgroundColor: m.surface2 }]}
            accessibilityRole="button"
          >
            <Text style={[styles.pillText, { color: m.text }]}>Mes gains</Text>
          </Pressable>
        </View>

        {!token ? <MButton m={m} label="Se connecter pour commencer" onPress={openAuth} /> : null}

        {categories.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsBar} contentContainerStyle={styles.chips}>
            {["", ...categories].map((id) => {
              const on = active === id;
              return (
                <Pressable
                  key={id || "all"}
                  onPress={() => setCategory(id)}
                  style={[styles.chip, on ? { borderColor: m.orange, borderWidth: 2 } : { borderColor: m.border }]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                >
                  <Text style={[styles.chipText, { color: m.text }]}>{id ? categoryLabel(id) : "Tous"}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {query.isLoading ? <ActivityIndicator color={m.orange} /> : null}
        {query.isError ? (
          <Text style={[styles.empty, { color: m.muted }]}>
            {query.error instanceof ApiError && query.error.status === 404
              ? "Cette page arrive bientôt."
              : friendlyError(query.error, "Liste indisponible")}
          </Text>
        ) : null}
        {query.data && !all.length ? (
          <Text style={[styles.empty, { color: m.muted }]}>
            Aucun produit à promouvoir pour le moment. Les Business ouvrent leurs produits au partage un par un.
          </Text>
        ) : null}

        {paged.visible.map((item) => {
          const cover = mediaUrl(coverOf(item.images));
          const currency = item.currency ?? "USD";
          return (
            <View key={item.id} style={[styles.row, { backgroundColor: m.surface, borderColor: m.line }]}>
              <Pressable
                onPress={() => router.push(`/product/${item.id}` as Href)}
                style={styles.rowOpen}
                accessibilityRole="button"
                accessibilityLabel={`Voir ${item.title}`}
              >
                <View style={[styles.photo, { backgroundColor: m.tile }]}>
                  {cover ? (
                    <Image source={{ uri: cover }} style={styles.fill} contentFit="cover" />
                  ) : (
                    <Ionicons name="image-outline" size={20} color={m.muted} />
                  )}
                </View>
                <View style={styles.grow}>
                  <Text style={[styles.name, { color: m.text }]} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <Text style={[styles.small, { color: m.muted }]} numberOfLines={1}>
                    {item.shop.name} · {formatMoney(item.priceCents, currency)}
                  </Text>
                  <Text style={[styles.gain, { color: m.orangeSoft }]}>
                    {percentLabel(item.creatorCommissionBps)} · tu gagnes{" "}
                    {formatMoney(creatorGain(item.priceCents, item.creatorCommissionBps), currency)}
                  </Text>
                </View>
              </Pressable>
              <Pressable
                onPress={() => share(item)}
                style={[styles.share, { backgroundColor: m.orange }]}
                accessibilityRole="button"
                accessibilityLabel={`Partager ${item.title}`}
              >
                <Ionicons name="arrow-redo" size={20} color={m.onAccent} />
              </Pressable>
            </View>
          );
        })}
        <PagedMore hasMore={paged.hasMore} remaining={paged.remaining} onMore={paged.more} />

        {token ? (
          <>
            <Text style={[styles.note, { color: m.muted }]}>
              Précise à tes contacts que tu touches une commission. Tes propres achats n’en donnent pas.
            </Text>
            <View style={[styles.live, { backgroundColor: m.panel }]}>
              <View style={styles.liveText}>
                <Text style={[styles.heading, { color: m.text }]}>Vends en live pour un Business</Text>
                <Text style={[styles.lead, { color: m.muted }]}>Son catalogue s’affiche pendant ton direct.</Text>
              </View>
              <MButton
                m={m}
                kind="green"
                label="Choisir un Business et lancer"
                onPress={() => router.push("/earn-live" as Href)}
                height={48}
              />
            </View>
          </>
        ) : null}
      </ScrollView>
      <ShareEarnSheet product={sharing} onClose={() => setSharing(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flex: 1, minWidth: 0, gap: 4 },
  page: { flexGrow: 1, paddingHorizontal: 20, gap: 14 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { alignSelf: "stretch", fontSize: 24 },
  lead: { alignSelf: "stretch", fontSize: 13, lineHeight: 18 },
  small: { fontSize: 12, lineHeight: 17 },
  pill: { minHeight: 44, borderRadius: 22, paddingHorizontal: 14, justifyContent: "center" },
  pillText: { fontSize: 13, fontWeight: "600", textAlign: "center", paddingHorizontal: 2 },
  // Sans cela, la barre horizontale prend la hauteur libre de la page.
  chipsBar: { flexGrow: 0 },
  chips: { flexDirection: "row", gap: 8, flexGrow: 1 },
  chip: { flexGrow: 1, minWidth: 80, height: 44, borderRadius: 22, borderWidth: 1, paddingHorizontal: 16, justifyContent: "center" },
  chipText: { alignSelf: "stretch", fontSize: 13, fontWeight: "600", textAlign: "center" },
  empty: { alignSelf: "stretch", textAlign: "center", paddingVertical: 24, lineHeight: 20 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 14, borderWidth: 1, padding: 12 },
  rowOpen: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12 },
  photo: { width: 60, height: 68, borderRadius: 10, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  fill: { width: "100%", height: "100%" },
  name: { fontSize: 14, fontWeight: "600" },
  gain: { fontSize: 13, fontWeight: "700" },
  share: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  note: { alignSelf: "stretch", textAlign: "center", fontSize: 12, lineHeight: 17 },
  live: { marginTop: "auto", borderRadius: 16, padding: 16, gap: 12 },
  liveText: { gap: 4 },
  heading: { alignSelf: "stretch", fontSize: 16, fontWeight: "700" },
});
