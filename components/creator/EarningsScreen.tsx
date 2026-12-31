import { useQuery } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BackCircle, MButton, useMaquette } from "@/components/maquette/kit";
import { PagedMore } from "@/components/ui/PagedMore";
import { api, ApiError } from "@/src/api";
import type { Earnings, Sale } from "@/src/creator";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { useSession } from "@/src/session";
import { usePaged } from "@/src/use-paged";

const STATE: Record<Sale["status"], string> = {
  CONFIRMED: "Livrée",
  PENDING: "En attente",
  CANCELLED: "Annulée",
};

/** Un montant par devise ; « 0 $ » quand il n'y a rien. */
function amounts(totals: Earnings["totals"], key: "confirmedCents" | "pendingCents") {
  const rows = totals.filter((row) => row[key] > 0);
  return {
    many: rows.length > 1,
    text: rows.length ? rows.map((row) => formatMoney(row[key], row.currency)).join(" + ") : formatMoney(0, "USD"),
  };
}

/** « Mes gains » de promoteur : commissions confirmées, en attente et ventes. */
export function EarningsScreen() {
  const insets = useSafeAreaInsets();
  const m = useMaquette();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const query = useQuery({
    queryKey: ["creator-earnings", token],
    enabled: Boolean(token),
    retry: false,
    staleTime: 0,
    queryFn: () => api<Earnings>("/api/growth/creator/earnings"),
  });
  const data = query.data;
  const sales = data?.sales ?? [];
  const paged = usePaged(sales, "sales");
  const confirmed = amounts(data?.totals ?? [], "confirmedCents");
  const pending = amounts(data?.totals ?? [], "pendingCents");

  const count = (value: number, label: string) => (
    <View style={styles.count}>
      <Text style={[styles.countValue, { color: m.text }]}>{value}</Text>
      <Text style={[styles.countLabel, { color: m.muted }]}>{label}</Text>
    </View>
  );

  return (
    <ScrollView
      style={[styles.flex, { backgroundColor: m.bg }]}
      contentContainerStyle={[styles.page, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20 }]}
    >
      <View style={styles.header}>
        <BackCircle m={m} />
        <Text style={[styles.title, m.title, { color: m.text }]}>Mes gains</Text>
      </View>

      {!token ? <MButton m={m} label="Se connecter" onPress={openAuth} /> : null}
      {query.isLoading ? <ActivityIndicator color={m.orange} /> : null}
      {query.isError ? (
        <Text style={[styles.empty, { color: m.muted }]}>
          {query.error instanceof ApiError && query.error.status === 404
            ? "Cette page arrive bientôt."
            : friendlyError(query.error, "Gains indisponibles")}
        </Text>
      ) : null}

      {data ? (
        <>
          <View style={[styles.card, { backgroundColor: m.panel }]}>
            <View style={styles.totals}>
              <View style={styles.total}>
                <Text style={[styles.label, { color: m.muted }]}>Confirmé</Text>
                {/* Deux monnaies : texte plus petit, sur plusieurs lignes s'il le faut. */}
                <Text style={[styles.big, confirmed.many && styles.bigTwo, m.title, { color: m.greenBright }]}>
                  {confirmed.text}
                </Text>
              </View>
              <View style={styles.waiting}>
                <Text style={[styles.label, { color: m.muted }]}>En attente de réception</Text>
                <Text style={[styles.pending, { color: m.text }]}>{pending.text}</Text>
              </View>
            </View>
            <MButton m={m} label="Recevoir par mobile money" onPress={() => router.push("/wallet?mode=withdraw" as Href)} />
          </View>

          <View style={styles.counts}>
            {count(data.opens, "liens ouverts")}
            {count(data.orders, "commandes")}
            {count(data.delivered ?? sales.filter((sale) => sale.status === "CONFIRMED").length, "livrées")}
          </View>

          <View>
            <Text style={[styles.heading, { color: m.text }]}>Mes ventes</Text>
            {!sales.length ? (
              <Text style={[styles.empty, { color: m.muted }]}>Aucune vente pour le moment. Partage un produit.</Text>
            ) : null}
            {paged.visible.map((sale) => {
              const color = sale.status === "CONFIRMED" ? m.green : sale.status === "PENDING" ? m.orangeSoft : m.muted;
              const gain = formatMoney(sale.status === "CANCELLED" ? 0 : sale.amountCents, sale.currency);
              return (
                <View key={sale.id} style={[styles.sale, { borderBottomColor: m.track }]}>
                  <View style={styles.grow}>
                    <Text style={[styles.name, { color: m.text }]} numberOfLines={2}>
                      {sale.productTitle}
                    </Text>
                    <Text style={[styles.small, { color: m.muted }]} numberOfLines={1}>
                      {sale.source === "LIVE" ? "Live" : "Lien"} · {sale.shopName}
                    </Text>
                  </View>
                  <View style={styles.right}>
                    <Text style={[styles.gain, { color: m.text }]}>
                      {sale.status === "CONFIRMED" ? `+ ${gain}` : gain}
                    </Text>
                    <Text style={[styles.state, { color }]}>{STATE[sale.status]}</Text>
                  </View>
                </View>
              );
            })}
          </View>
          <PagedMore hasMore={paged.hasMore} remaining={paged.remaining} onMore={paged.more} />
        </>
      ) : null}

      <MButton
        m={m}
        kind="outline"
        label="Trouver un autre produit"
        onPress={() => router.push("/earn" as Href)}
        height={48}
        style={styles.bottom}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flex: 1, minWidth: 0, gap: 3 },
  right: { alignItems: "flex-end", gap: 3 },
  page: { flexGrow: 1, paddingHorizontal: 20, gap: 18 },
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { flex: 1, minWidth: 0, fontSize: 22 },
  small: { fontSize: 12, lineHeight: 17 },
  empty: { alignSelf: "stretch", textAlign: "center", paddingVertical: 20, lineHeight: 20 },
  card: { borderRadius: 18, padding: 18, gap: 14 },
  // L'attente passe dessous quand les deux montants ne tiennent pas côte à côte.
  totals: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 12 },
  total: { flexGrow: 1, maxWidth: "100%", gap: 4 },
  waiting: { marginLeft: "auto", maxWidth: "100%", alignItems: "flex-end", gap: 4 },
  label: { fontSize: 13 },
  big: { fontSize: 40, lineHeight: 46, paddingRight: 4 },
  bigTwo: { fontSize: 28, lineHeight: 34 },
  pending: { fontSize: 20, fontWeight: "700", textAlign: "right" },
  counts: { flexDirection: "row", gap: 8 },
  count: { flex: 1, minWidth: 0, alignItems: "center", gap: 2 },
  countValue: { fontSize: 20, fontWeight: "700" },
  countLabel: { alignSelf: "stretch", textAlign: "center", fontSize: 12 },
  heading: { fontSize: 16, fontWeight: "700", marginBottom: 6 },
  sale: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: 1 },
  name: { fontSize: 15, fontWeight: "600" },
  gain: { fontSize: 15, fontWeight: "700" },
  state: { fontSize: 12, fontWeight: "600" },
  bottom: { marginTop: "auto" },
});
