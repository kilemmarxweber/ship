import { useInfiniteQuery } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BoostProgressCard } from "@/components/seller/boost/BoostProgressCard";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { api } from "@/src/api";
import { fmtInt, type BoostCampaign, type BoostCampaignsPage } from "@/src/boost-api";
import { formatMoney } from "@/src/format";
import { useSession } from "@/src/session";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

type Bucket = "active" | "ended" | "suspended";

const TABS: { key: Bucket; label: string }[] = [
  { key: "active", label: "Actives" },
  { key: "ended", label: "Terminées" },
  { key: "suspended", label: "Suspendues" },
];

/** Tableau de bord ShipBoost du vendeur (lecture seule : chiffres serveur). */
export function BoostDashboardScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((s) => s.token);
  const openAuth = useSession((s) => s.openAuth);
  const [bucket, setBucket] = useState<Bucket>("active");

  const q = useInfiniteQuery({
    queryKey: ["boost-campaigns", token ?? "guest", bucket],
    enabled: Boolean(token),
    initialPageParam: "",
    staleTime: 30_000,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ bucket });
      if (pageParam) params.set("cursor", pageParam);
      return api<BoostCampaignsPage>(`/api/boost/campaigns?${params}`);
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const campaigns = useMemo<BoostCampaign[]>(
    () => q.data?.pages.flatMap((p) => p.campaigns) ?? [],
    [q.data],
  );
  const totals = q.data?.pages[0]?.totals ?? null;
  const currency = campaigns[0]?.currency ?? "USD";

  return (
    <View style={[styles.wrap, { backgroundColor: c.background }]}>
      <FlatList
        data={campaigns}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{
          paddingTop: insets.top + 12,
          paddingBottom: insets.bottom + 32,
          paddingHorizontal: 16,
          gap: 12,
        }}
        refreshControl={
          <RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />
        }
        onEndReached={() => {
          if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage();
        }}
        ListHeaderComponent={
          <View style={styles.header}>
            <IconBackButton color={c.text} fallback={"/seller/products" as Href} />
            <Text style={[styles.title, { color: c.text }]}>ShipBoost</Text>
            <Text style={[styles.lead, { color: c.textMuted }]}>
              Impressions visibles réelles (carte vue au moins 1 seconde), clients
              touchés et ventes attribuées. Les estimations ne sont jamais garanties.
            </Text>
            {!token ? (
              <Pressable style={[styles.primary, { backgroundColor: c.primary }]} onPress={openAuth}>
                <Text style={[styles.primaryText, { color: c.primaryForeground }]}>Se connecter</Text>
              </Pressable>
            ) : null}
            {totals ? (
              <View style={[styles.totals, { borderColor: HAIRLINE, backgroundColor: c.card }]}>
                <Total label="Impressions" value={fmtInt(totals.impressions)} />
                <Total label="Touchés" value={fmtInt(totals.reach)} />
                <Total label="J'aime" value={fmtInt(totals.likes)} />
                <Total label="Commandes" value={fmtInt(totals.orders)} />
              </View>
            ) : null}
            {totals ? (
              <Text style={[styles.revenue, { color: c.textMuted }]}>
                Ventes attribuées : {formatMoney(totals.revenueCents, currency)} · budgets
                engagés : {formatMoney(totals.budgetCents, currency)}
              </Text>
            ) : null}
            <View style={[styles.tabs, { borderColor: HAIRLINE }]}>
              {TABS.map((tab) => {
                const on = tab.key === bucket;
                const count =
                  tab.key === "active"
                    ? totals?.active
                    : tab.key === "ended"
                      ? totals?.ended
                      : totals?.suspended;
                return (
                  <Pressable
                    key={tab.key}
                    onPress={() => setBucket(tab.key)}
                    style={[styles.tab, on && { backgroundColor: c.primary }]}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                  >
                    <Text
                      style={[styles.tabText, { color: on ? c.primaryForeground : c.text }]}
                      numberOfLines={1}
                    >
                      {tab.label}
                      {count != null ? ` · ${count}` : ""}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <BoostProgressCard
            campaign={item}
            onPress={() => router.push(`/seller/boost/${item.id}` as Href)}
          />
        )}
        ListEmptyComponent={
          token ? (
            q.isLoading ? (
              <ActivityIndicator color={c.primary} style={{ marginTop: 24 }} />
            ) : (
              <Text style={[styles.empty, { color: c.textMuted }]}>
                {bucket === "active"
                  ? "Aucune campagne en cours. Booste un article depuis « Mes produits » → Outils → ShipBoost."
                  : bucket === "ended"
                    ? "Aucune campagne terminée pour l'instant."
                    : "Aucune campagne suspendue."}
              </Text>
            )
          ) : undefined
        }
        ListFooterComponent={
          q.isFetchingNextPage ? <ActivityIndicator color={c.primary} /> : undefined
        }
      />
    </View>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  const c = useColors();
  return (
    <View style={styles.total}>
      <Text style={[styles.totalValue, { color: c.text }]} numberOfLines={1}>
        {value}
      </Text>
      <Text style={[styles.totalLabel, { color: c.textMuted }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  header: { gap: 10, marginBottom: 2 },
  title: { fontSize: 26, fontWeight: "800" },
  lead: { fontSize: 12, lineHeight: 18 },
  primary: { borderRadius: 12, minHeight: 46, alignItems: "center", justifyContent: "center" },
  primaryText: { alignSelf: "stretch", textAlign: "center", fontWeight: "800", fontSize: 15 },
  totals: { flexDirection: "row", borderRadius: 16, borderWidth: 1, paddingVertical: 12 },
  total: { flex: 1, alignItems: "center", gap: 2 },
  totalValue: { alignSelf: "stretch", textAlign: "center", fontSize: 17, fontWeight: "900" },
  totalLabel: { alignSelf: "stretch", textAlign: "center", fontSize: 11 },
  revenue: { fontSize: 12 },
  tabs: { flexDirection: "row", borderRadius: 14, borderWidth: 1, padding: 4, gap: 4 },
  tab: { flex: 1, borderRadius: 10, minHeight: 38, justifyContent: "center" },
  tabText: { alignSelf: "stretch", textAlign: "center", fontSize: 13, fontWeight: "700" },
  empty: { textAlign: "center", fontSize: 13, lineHeight: 19, marginTop: 24, paddingHorizontal: 12 },
});
