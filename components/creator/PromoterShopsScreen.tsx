import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BackCircle, MButton, useMaquette } from "@/components/maquette/kit";
import { PagedMore } from "@/components/ui/PagedMore";
import { api, ApiError, mediaUrl } from "@/src/api";
import { askConfirm } from "@/src/confirm";
import { shareText, type PromoShop } from "@/src/creator";
import { friendlyError } from "@/src/errors";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";
import { usePaged } from "@/src/use-paged";

const STATUS: Record<NonNullable<PromoShop["status"]>, string> = {
  PENDING: "En attente de sa réponse",
  ACCEPTED: "Tu peux le présenter en live",
  REFUSED: "Demande refusée",
  REVOKED: "Accord retiré",
};

/** Business à présenter en live : le Business accepte ou refuse chaque promoteur. */
export function PromoterShopsScreen() {
  const insets = useSafeAreaInsets();
  const m = useMaquette();
  const queryClient = useQueryClient();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  // Business de l'article d'où l'on vient : montré en premier.
  const { shopId } = useLocalSearchParams<{ shopId?: string }>();
  const [busy, setBusy] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ["creator-shops", token],
    enabled: Boolean(token),
    retry: false,
    staleTime: 0,
    queryFn: () => api<{ shops?: PromoShop[] }>("/api/growth/creator/shops"),
  });
  const rank = (shop: PromoShop) => (shop.id === shopId ? 0 : shop.status === "ACCEPTED" ? 1 : 2);
  const shops = [...(query.data?.shops ?? [])].sort((a, b) => rank(a) - rank(b));
  const paged = usePaged(shops, shopId ?? "all");

  async function act(shop: PromoShop, leaving: boolean) {
    if (busy) return;
    if (leaving) {
      const sure = await askConfirm({
        title: shop.status === "ACCEPTED" ? `Ne plus présenter ${shop.name} ?` : "Retirer ta demande ?",
        message:
          shop.status === "ACCEPTED"
            ? "Ton direct en cours pour ce Business s’arrête. Tes liens restent valables, au taux de chaque article."
            : `${shop.name} ne la verra plus.`,
        confirmLabel: shop.status === "ACCEPTED" ? "Arrêter" : "Retirer",
        cancelLabel: "Retour",
        destructive: true,
      });
      if (!sure) return;
    }
    setBusy(shop.id);
    try {
      if (leaving) {
        await api(`/api/growth/creator/shops/${encodeURIComponent(shop.id)}`, { method: "DELETE" });
        showToast(shop.status === "ACCEPTED" ? "Tu ne présentes plus ce Business" : "Demande retirée", "success");
      } else {
        await api("/api/growth/creator/shops", { method: "POST", body: JSON.stringify({ shopId: shop.id }) });
        showToast(`Demande envoyée à ${shop.name}`, "success");
      }
      await queryClient.invalidateQueries({ queryKey: ["creator-shops", token] });
      // Le studio relit ses Business de live.
      void queryClient.invalidateQueries({ queryKey: ["growth-me"] });
    } catch (error) {
      showToast(friendlyError(error, "Action impossible"), "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <ScrollView
      style={[styles.flex, { backgroundColor: m.bg }]}
      contentContainerStyle={[styles.page, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}
    >
      <BackCircle m={m} />
      <View style={styles.head}>
        <Text style={[styles.title, m.title, { color: m.text }]}>Vends en live</Text>
        <Text style={[styles.lead, { color: m.muted }]}>
          Demande l’accord du Business. Une fois accepté, lance ton direct avec son catalogue.
        </Text>
      </View>

      {!token ? <MButton m={m} label="Se connecter pour commencer" onPress={openAuth} /> : null}
      {query.isLoading ? <ActivityIndicator color={m.orange} /> : null}
      {query.isError ? (
        <Text style={[styles.empty, { color: m.muted }]}>
          {query.error instanceof ApiError && query.error.status === 404
            ? "Cette page arrive bientôt."
            : friendlyError(query.error, "Business indisponibles")}
        </Text>
      ) : null}
      {query.data && !shops.length ? (
        <Text style={[styles.empty, { color: m.muted }]}>Aucun Business ne propose de commission pour le moment.</Text>
      ) : null}

      {paged.visible.map((shop) => {
        const logo = shop.logoUrl ? mediaUrl(shop.logoUrl) : null;
        const accepted = shop.status === "ACCEPTED";
        const pending = shop.status === "PENDING";
        const share = shareText(shop.liveCommissionBps, shop.promoBps);
        return (
          <View
            key={shop.id}
            style={[
              styles.row,
              { backgroundColor: m.surface, borderColor: shop.id === shopId ? m.orange : m.line },
            ]}
          >
            <View style={[styles.logo, { backgroundColor: m.tile }]}>
              {logo ? (
                <Image source={{ uri: logo }} style={styles.fill} contentFit="cover" />
              ) : (
                <Text style={[styles.initial, { color: m.text }]}>{shop.name.slice(0, 1).toUpperCase()}</Text>
              )}
            </View>
            <View style={styles.grow}>
              <Text style={[styles.name, { color: m.text }]} numberOfLines={2}>
                {shop.name}
              </Text>
              {shop.status ? (
                <Text style={[styles.small, { color: accepted ? m.green : pending ? m.orangeSoft : m.muted }]}>
                  {STATUS[shop.status]}
                </Text>
              ) : null}
              {share ? <Text style={[styles.small, { color: m.muted }]}>{share}</Text> : null}
              {accepted || pending ? (
                <Pressable
                  onPress={() => void act(shop, true)}
                  disabled={busy !== null}
                  accessibilityRole="button"
                  style={styles.leave}
                >
                  <Text style={[styles.leaveText, { color: m.muted }]}>{accepted ? "Arrêter" : "Retirer ma demande"}</Text>
                </Pressable>
              ) : null}
            </View>
            {pending ? null : (
              <Pressable
                onPress={() => (accepted ? router.push(`/creator?shopId=${shop.id}` as Href) : void act(shop, false))}
                disabled={busy !== null}
                accessibilityRole="button"
                accessibilityLabel={accepted ? `Lancer un live pour ${shop.name}` : `Demander à présenter ${shop.name}`}
                style={[
                  styles.action,
                  { backgroundColor: accepted ? m.green : m.orange, opacity: busy === shop.id ? 0.5 : 1 },
                ]}
              >
                <Text style={[styles.actionText, { color: m.onAccent }]}>{accepted ? "Lancer" : "Demander"}</Text>
              </Pressable>
            )}
          </View>
        );
      })}
      <PagedMore hasMore={paged.hasMore} remaining={paged.remaining} onMore={paged.more} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flex: 1, minWidth: 0, gap: 3 },
  page: { paddingHorizontal: 20, gap: 14 },
  head: { gap: 4 },
  title: { alignSelf: "stretch", fontSize: 24 },
  lead: { alignSelf: "stretch", fontSize: 13, lineHeight: 18 },
  small: { fontSize: 12, lineHeight: 17 },
  empty: { alignSelf: "stretch", textAlign: "center", paddingVertical: 24, lineHeight: 20 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 14, borderWidth: 1, padding: 12 },
  logo: { width: 44, height: 44, borderRadius: 22, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  fill: { width: "100%", height: "100%" },
  initial: { fontSize: 16, fontWeight: "700", textAlign: "center" },
  name: { fontSize: 14, fontWeight: "600" },
  leave: { alignSelf: "flex-start", minHeight: 32, justifyContent: "center" },
  leaveText: { fontSize: 12, fontWeight: "600", textDecorationLine: "underline", paddingRight: 4 },
  action: { minHeight: 44, minWidth: 96, borderRadius: 12, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  actionText: { alignSelf: "stretch", textAlign: "center", fontSize: 14, fontWeight: "700" },
});
