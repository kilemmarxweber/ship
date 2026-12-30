import { useInfiniteQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ShopPicker } from "@/components/profile/ShopPicker";
import {
  TransactionDetailSheet,
  when,
  type TransactionRow,
} from "@/components/seller/admin/TransactionDetailSheet";
import { ExportBar } from "@/components/reports/ExportBar";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { api } from "@/src/api";
import { formatMoney } from "@/src/format";
import { useSession } from "@/src/session";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

type Counters = {
  cancels: number;
  returns: number;
  issues: number;
  withdrawals: number;
  deposits: number;
  refunds: number;
};

type Payload = {
  rows: TransactionRow[];
  nextCursor: string | null;
  counters?: Counters | null;
  shops?: { id: string; name: string }[] | null;
};

const TYPES = [
  ["all", "Tout"],
  ["sale", "Achats et ventes"],
  ["deposit", "Dépôts"],
  ["withdrawal", "Retraits"],
  ["refund", "Remboursements"],
  ["request", "Demandes"],
  ["transfer", "Envois"],
  ["service", "Services payés"],
] as const;
const STATES = [
  ["all", "Tous les statuts"],
  ["pending", "En cours"],
  ["done", "Terminé"],
  ["failed", "Annulé ou échoué"],
] as const;
const PERIODS = [
  ["today", "Aujourd’hui"],
  ["7d", "7 jours"],
  ["30d", "30 jours"],
  ["90d", "90 jours"],
  ["all", "Tout"],
] as const;

const STATE_COLOR = { pending: "#D97706", done: "#059669", failed: "#DC2626" };

export function TransactionsAdminScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const params = useLocalSearchParams<{ type?: string }>();
  const [type, setType] = useState<string>(
    TYPES.some(([key]) => key === params.type) ? String(params.type) : "all",
  );
  const [state, setState] = useState("all");
  const [period, setPeriod] = useState("30d");
  const [shopId, setShopId] = useState("");
  const [open, setOpen] = useState<TransactionRow | null>(null);

  const query = useInfiniteQuery({
    queryKey: ["admin-transactions", token ?? "guest", type, state, period, shopId],
    enabled: Boolean(token),
    initialPageParam: "",
    queryFn: ({ pageParam }) => {
      const search = new URLSearchParams({ type, state, period });
      if (shopId) search.set("shopId", shopId);
      if (pageParam) search.set("cursor", pageParam);
      return api<Payload>(`/api/admin/transactions?${search.toString()}`);
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: false,
  });
  const rows = query.data?.pages.flatMap((page) => page.rows) ?? [];
  const first = query.data?.pages[0];
  const counters = first?.counters;
  // La liste des boutiques reste affichée pendant qu'un autre filtre charge.
  const [shops, setShops] = useState<{ id: string; name: string }[]>([]);
  if (first?.shops && first.shops.length !== shops.length) setShops(first.shops);

  const watch: [string, number, string][] = counters
    ? [
        ["Annulations à décider", counters.cancels, "request"],
        ["Colis à revenir", counters.returns, "request"],
        ["Signalements ouverts", counters.issues, "request"],
        ["Retraits en attente", counters.withdrawals, "withdrawal"],
        ["Dépôts attendus", counters.deposits, "deposit"],
        ["Remboursements attendus", counters.refunds, "refund"],
      ]
    : [];

  const chips = (
    items: readonly (readonly [string, string])[],
    value: string,
    onChange: (key: string) => void,
  ) => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {items.map(([key, label]) => {
        const on = value === key;
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(key)}
            style={[styles.chip, { backgroundColor: on ? c.primary : "rgba(127,127,140,0.14)" }]}
          >
            <Text style={[styles.chipText, { color: on ? c.primaryForeground : c.textMuted }]}>{label} </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );

  return (
    <>
      <ScrollView
        style={{ flex: 1, backgroundColor: c.background }}
        refreshControl={
          <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />
        }
        contentContainerStyle={{
          paddingTop: insets.top + 12,
          paddingBottom: insets.bottom + 32,
          paddingHorizontal: 16,
          gap: 10,
        }}
      >
        <IconBackButton color={c.text} />
        <View>
          <Text style={[styles.title, { color: c.text }]}>Suivi des transactions</Text>
          <Text style={[styles.lead, { color: c.textMuted }]}>
            Achats, ventes, dépôts, retraits, remboursements et demandes de toutes les boutiques.
          </Text>
        </View>

        {!token ? (
          <Pressable style={[styles.primary, { backgroundColor: c.primary }]} onPress={openAuth}>
            <Text style={[styles.primaryText, { color: c.primaryForeground }]}>Se connecter</Text>
          </Pressable>
        ) : (
          <>
            {watch.some(([, count]) => count > 0) ? (
              <View style={styles.watch}>
                {watch
                  .filter(([, count]) => count > 0)
                  .map(([label, count, nextType]) => (
                    <Pressable
                      key={label}
                      onPress={() => {
                        setType(nextType);
                        setState("pending");
                        setPeriod("all");
                      }}
                      style={styles.watchCard}
                    >
                      <Text style={[styles.watchCount, { color: c.text }]}>{count}</Text>
                      <Text style={[styles.small, { color: c.textMuted }]}>{label}</Text>
                    </Pressable>
                  ))}
              </View>
            ) : null}

            {chips(TYPES, type, setType)}
            {chips(STATES, state, setState)}
            {chips(PERIODS, period, setPeriod)}
            {shops.length ? (
              <ShopPicker shops={shops} value={shopId} onChange={setShopId} allLabel="Toutes les boutiques" />
            ) : null}

            {query.isError ? null : (
              <ExportBar
                report="transactions"
                query={new URLSearchParams({ type, state, period, ...(shopId ? { shopId } : {}) }).toString()}
              />
            )}

            {query.isError ? (
              <Text style={[styles.empty, { color: c.textMuted }]}>Réservé à l’équipe Kwetu Shop.</Text>
            ) : query.isLoading ? (
              <ActivityIndicator color={c.primary} />
            ) : rows.length === 0 ? (
              <Text style={[styles.empty, { color: c.textMuted }]}>Rien sur cette période.</Text>
            ) : (
              rows.map((row) => (
                <Pressable
                  key={`${row.kind}-${row.id}`}
                  onPress={() => setOpen(row)}
                  style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}
                >
                  <View style={styles.head}>
                    <Text style={[styles.rowTitle, { color: c.text }]} numberOfLines={1}>
                      {row.title}
                    </Text>
                    <Text style={[styles.amount, { color: c.text }]}>
                      {row.amountCents == null ? "—" : formatMoney(row.amountCents, row.currency)}
                    </Text>
                  </View>
                  <Text style={[styles.small, { color: c.textMuted }]}>
                    <Text style={{ color: STATE_COLOR[row.state], fontWeight: "800" }}>{row.status}</Text>
                    {" · "}
                    {when(row.at)}
                    {row.who ? ` · ${row.who}` : ""}
                    {row.shopName ? ` · ${row.shopName}` : ""}
                  </Text>
                  {row.reason ? (
                    <Text style={[styles.small, { color: c.textMuted }]} numberOfLines={2}>
                      {row.reason}
                    </Text>
                  ) : null}
                </Pressable>
              ))
            )}
            {query.hasNextPage ? (
              <Pressable
                disabled={query.isFetchingNextPage}
                onPress={() => void query.fetchNextPage()}
                style={[styles.more, { borderColor: HAIRLINE }]}
              >
                <Text style={[styles.chipText, { color: c.text }]}>
                  {query.isFetchingNextPage ? "Chargement… " : "Afficher plus "}
                </Text>
              </Pressable>
            ) : null}
          </>
        )}
      </ScrollView>
      {open ? (
        <TransactionDetailSheet
          row={open}
          onClose={() => setOpen(null)}
          onChanged={() => void query.refetch()}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 24, fontWeight: "800" },
  lead: { fontSize: 12, marginTop: 4 },
  chips: { flexDirection: "row", gap: 6, paddingRight: 8 },
  chip: { borderRadius: 999, paddingHorizontal: 12, minHeight: 34, justifyContent: "center" },
  chipText: { fontSize: 12, fontWeight: "700" },
  watch: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  watchCard: {
    width: "48%",
    flexGrow: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(245,158,11,0.5)",
    backgroundColor: "rgba(245,158,11,0.12)",
    padding: 10,
  },
  watchCount: { fontSize: 18, fontWeight: "800" },
  small: { fontSize: 11 },
  card: { borderRadius: 14, borderWidth: 1, padding: 12, gap: 4 },
  head: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  rowTitle: { flex: 1, fontSize: 13, fontWeight: "700" },
  amount: { fontSize: 13, fontWeight: "800", includeFontPadding: false, paddingRight: 2 },
  empty: { textAlign: "center", paddingVertical: 32, fontSize: 13 },
  more: { borderWidth: 1, borderRadius: 14, minHeight: 44, alignItems: "center", justifyContent: "center" },
  primary: { borderRadius: 14, minHeight: 48, alignItems: "center", justifyContent: "center" },
  primaryText: { fontWeight: "800" },
});
