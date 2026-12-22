/**
 * Liste paginée côté serveur : recherche (différée), filtres statut / date
 * d'inscription (/ type de livreur), chargement progressif, tirer pour
 * actualiser, états chargement / vide / erreur.
 */
import { Ionicons } from "@expo/vector-icons";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Chips, EmptyState, ErrorState, Header, Loading } from "@/components/shop-users/ui";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { SearchField } from "@/components/ui/SearchField";
import { friendlyError } from "@/src/errors";
import { useSession } from "@/src/session";
import { useTabBarMetrics } from "@/src/tab-bar-metrics";
import {
  JOINED_LABEL,
  type CourierFilter,
  type JoinedRange,
  type ListFilters,
  type Page,
  type PeopleStatus,
} from "@/src/shop-users";
import { useColors } from "@/src/use-colors";

const STATUS_OPTIONS = [
  { key: "all", label: "Tous" },
  { key: "active", label: "Actifs" },
  { key: "suspended", label: "Suspendus" },
] as const satisfies readonly { key: PeopleStatus; label: string }[];

const JOINED_OPTIONS = (Object.keys(JOINED_LABEL) as JoinedRange[]).map((key) => ({
  key,
  label: key === "all" ? "Inscrits : toutes dates" : `Inscrits : ${JOINED_LABEL[key]}`,
}));

const KIND_OPTIONS = [
  { key: "all", label: "Tous les types" },
  { key: "independent", label: "Indépendants" },
  { key: "partner", label: "Partenaires" },
  { key: "shop", label: "Affectés boutique" },
  { key: "unavailable", label: "Indisponibles" },
] as const satisfies readonly { key: CourierFilter; label: string }[];

type Props<T extends { id: string }> = {
  title: string;
  subtitle?: string;
  queryKey: readonly unknown[];
  fetchPage: (filters: ListFilters, page: number) => Promise<Page<T>>;
  renderItem: (item: T) => ReactNode;
  searchPlaceholder: string;
  emptyTitle: string;
  emptyBody?: string;
  kindFilter?: boolean;
  /** Filtres statut et date (absents pour la liste des vendeurs). */
  filters?: boolean;
  headerExtra?: ReactNode;
  enabled?: boolean;
  /** Dans un onglet : pas de retour, place pour la barre du bas. */
  tab?: boolean;
};

export function PeopleList<T extends { id: string }>({
  title,
  subtitle,
  queryKey,
  fetchPage,
  renderItem,
  searchPlaceholder,
  emptyTitle,
  emptyBody,
  kindFilter,
  filters: showFilters = true,
  headerExtra,
  enabled = true,
  tab,
}: Props<T>) {
  const insets = useSafeAreaInsets();
  const { barBody } = useTabBarMetrics();
  const c = useColors();
  const token = useSession((state) => state.token);
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<PeopleStatus>("all");
  const [joined, setJoined] = useState<JoinedRange>("all");
  const [kind, setKind] = useState<CourierFilter>("all");

  // La recherche part 350 ms après la dernière frappe.
  useEffect(() => {
    const timer = setTimeout(() => setQ(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search]);

  const filters = useMemo<ListFilters>(() => ({ q, status, joined, kind }), [q, status, joined, kind]);

  const query = useInfiniteQuery({
    queryKey: [...queryKey, token ?? "guest", filters],
    enabled: Boolean(token) && enabled,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => fetchPage(filters, pageParam),
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
  });

  const items = useMemo(() => {
    const seen = new Set<string>();
    const out: T[] = [];
    for (const page of query.data?.pages ?? []) {
      for (const item of page.items) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        out.push(item);
      }
    }
    return out;
  }, [query.data]);
  const total = query.data?.pages[0]?.total ?? 0;
  const filtered = Boolean(q || status !== "all" || joined !== "all" || kind !== "all");

  const header = (
    <View style={local.head}>
      {tab ? null : <IconBackButton color={c.text} />}
      <Header title={title} subtitle={subtitle} />
      {headerExtra}
      {showFilters ? (
        <>
          <SearchField value={search} onChangeText={setSearch} placeholder={searchPlaceholder} />
          <Chips options={STATUS_OPTIONS} value={status} onChange={setStatus} />
          <Chips options={JOINED_OPTIONS} value={joined} onChange={setJoined} />
          {kindFilter ? <Chips options={KIND_OPTIONS} value={kind} onChange={setKind} /> : null}
        </>
      ) : null}
      {query.data ? (
        <Text style={[local.count, { color: c.textMuted }]}>
          {total} résultat{total > 1 ? "s" : ""}
        </Text>
      ) : null}
    </View>
  );

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{
        paddingTop: insets.top + 12,
        paddingBottom: insets.bottom + (tab ? barBody : 0) + 32,
        paddingHorizontal: 16,
        gap: 10,
      }}
      data={items}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => <>{renderItem(item)}</>}
      ListHeaderComponent={header}
      keyboardShouldPersistTaps="handled"
      initialNumToRender={10}
      windowSize={9}
      removeClippedSubviews
      onEndReachedThreshold={0.4}
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
      }}
      refreshControl={
        <RefreshControl
          refreshing={query.isRefetching && !query.isFetchingNextPage}
          onRefresh={() => void query.refetch()}
          tintColor={c.primary}
          colors={[c.primary]}
        />
      }
      ListEmptyComponent={
        query.isLoading ? (
          <Loading />
        ) : query.isError ? (
          <ErrorState message={friendlyError(query.error)} onRetry={() => void query.refetch()} />
        ) : filtered ? (
          <EmptyState icon="search" title="Aucun résultat" body="Essayez une autre recherche ou d’autres filtres." />
        ) : (
          <EmptyState icon="people" title={emptyTitle} body={emptyBody} />
        )
      }
      ListFooterComponent={
        query.isFetchingNextPage ? (
          <ActivityIndicator color={c.primary} style={local.more} />
        ) : query.isError && items.length > 0 ? (
          <View style={local.footerError}>
            <Ionicons name="warning" size={16} color={c.textMuted} />
            <Text style={[local.footerText, { color: c.textMuted }]}>
              {friendlyError(query.error)} — tirez pour actualiser.
            </Text>
          </View>
        ) : undefined
      }
    />
  );
}

const local = StyleSheet.create({
  head: { gap: 12, marginBottom: 4 },
  count: { fontSize: 12, fontWeight: "700" },
  more: { paddingVertical: 16 },
  footerError: { flexDirection: "row", gap: 6, alignItems: "center", paddingVertical: 12 },
  footerText: { flex: 1, fontSize: 12, lineHeight: 17 },
});
