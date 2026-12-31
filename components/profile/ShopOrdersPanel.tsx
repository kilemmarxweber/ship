/**
 * Onglet « Commandes » du profil vendeur : l'essentiel des commandes de la
 * boutique choisie, sans passer par le menu. Scanner un QR, voir ce qui est
 * à préparer, ouvrir une commande ; la gestion complète reste dans
 * « Commandes boutique » (/shops/orders), avec le même cache.
 */
import { coverOf } from "@/src/media";
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { api } from "@/src/api";
import { formatMoney } from "@/src/format";
import { orderStep } from "@/src/order-step";
import { statusLabel } from "@/src/orders";
import { useSession } from "@/src/session";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

export type ShopOrder = {
  id: string;
  shopId: string;
  status: string;
  totalCents: number;
  amountCents: number;
  currency?: string | null;
  createdAt?: string;
  fulfillmentType: string;
  deliveryStage?: string | null;
  courierId?: string | null;
  deliveryCommune: string | null;
  product: { title: string; images: string[] };
  buyer: { name: string };
  shop?: { name: string } | null;
};

/** Même liste que le compteur « en cours » du serveur. */
const OPEN = new Set(["PAID", "ASSIGNED", "FULFILLING", "OUT_FOR_DELIVERY", "READY_FOR_PICKUP", "AWAITING_CONFIRM"]);
const TO_PREPARE = new Set(["PAID", "ASSIGNED", "FULFILLING"]);
const MOVING = new Set(["OUT_FOR_DELIVERY", "READY_FOR_PICKUP"]);
const SHOWN = 15;

/** Commandes de la boutique (« all » : toutes mes boutiques). Cache partagé avec /shops/orders. */
export function useShopOrders(shopId: string, enabled: boolean) {
  const token = useSession((state) => state.token);
  const scope = shopId || "all";
  return useQuery({
    queryKey: ["seller-orders", token ?? "guest", scope],
    enabled: Boolean(token) && enabled,
    queryFn: () =>
      api<{ orders?: ShopOrder[] }>(`/api/orders?shopId=${encodeURIComponent(scope)}&status=all`),
  });
}

export function openOrderCount(orders: ShopOrder[] | undefined) {
  return (orders ?? []).filter((order) => OPEN.has(order.status)).length;
}

function tone(status: string, c: ReturnType<typeof useColors>) {
  if (TO_PREPARE.has(status)) return { bg: `${c.primary}22`, fg: c.primary };
  if (MOVING.has(status)) return { bg: "rgba(10,132,255,0.16)", fg: "#2F8CFF" };
  if (status === "AWAITING_CONFIRM") return { bg: "rgba(245,158,11,0.18)", fg: "#D97706" };
  if (status === "DELIVERED" || status === "PICKED_UP") return { bg: `${c.emerald}22`, fg: c.emerald };
  return { bg: "rgba(127,127,140,0.18)", fg: c.textMuted };
}

function when(iso?: string) {
  if (!iso) return "";
  const date = new Date(iso);
  const today = new Date().toDateString() === date.toDateString();
  return today
    ? date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

export function ShopOrdersPanel({
  shopId,
  multiShop,
}: {
  /** Boutique choisie dans le profil ; vide = toutes. */
  shopId: string;
  /** Plusieurs boutiques affichées : le nom de la boutique sur chaque ligne. */
  multiShop: boolean;
}) {
  const c = useColors();
  const [view, setView] = useState<"open" | "done">("open");
  const query = useShopOrders(shopId, true);
  const orders = useMemo(() => query.data?.orders ?? [], [query.data?.orders]);
  const open = orders.filter((order) => OPEN.has(order.status));
  const done = orders.filter((order) => !OPEN.has(order.status));
  const rows = (view === "open" ? open : done).slice(0, SHOWN);
  const counters = [
    { label: "À préparer", value: open.filter((o) => TO_PREPARE.has(o.status)).length, color: c.primary },
    { label: "En route / prêtes", value: open.filter((o) => MOVING.has(o.status)).length, color: "#2F8CFF" },
    { label: "À confirmer", value: open.filter((o) => o.status === "AWAITING_CONFIRM").length, color: "#D97706" },
  ];

  return (
    <View style={styles.wrap}>
      <View style={styles.actions}>
        <Pressable
          onPress={() => router.push("/shops/scan" as Href)}
          accessibilityRole="button"
          style={({ pressed }) => [styles.primary, { backgroundColor: c.primary, opacity: pressed ? 0.85 : 1 }]}
        >
          <Ionicons name="qr-code-outline" size={18} color={c.primaryForeground} />
          <Text style={[styles.primaryText, { color: c.primaryForeground }]}>Scanner un QR</Text>
        </Pressable>
        <Pressable
          onPress={() => router.push("/shops/orders" as Href)}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.secondary,
            { backgroundColor: c.card, borderColor: HAIRLINE, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <Ionicons name="list-outline" size={18} color={c.text} />
          <Text style={[styles.secondaryText, { color: c.text }]}>Toutes les commandes</Text>
        </Pressable>
      </View>

      <View style={styles.counters}>
        {counters.map((row) => (
          <View key={row.label} style={[styles.counter, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
            <Text style={[styles.counterValue, { color: row.value ? row.color : c.textMuted }]}>
              {query.isLoading ? "…" : row.value}
            </Text>
            <Text style={[styles.counterLabel, { color: c.textMuted }]} numberOfLines={2}>
              {row.label}
            </Text>
          </View>
        ))}
      </View>

      <View style={[styles.segment, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
        {(
          [
            { key: "open", label: `En cours${open.length ? ` · ${open.length}` : ""}` },
            { key: "done", label: "Terminées" },
          ] as const
        ).map((tab) => {
          const on = view === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => setView(tab.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={[styles.segmentItem, on && { backgroundColor: c.primary }]}
            >
              <Text style={[styles.segmentText, { color: on ? c.primaryForeground : c.textMuted }]}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {query.isLoading ? (
        <ActivityIndicator color={c.primary} style={{ marginVertical: 24 }} />
      ) : query.isError && !query.data ? (
        <Pressable onPress={() => void query.refetch()} style={styles.empty} accessibilityRole="button">
          <Ionicons name="cloud-offline-outline" size={26} color={c.textMuted} />
          <Text style={[styles.emptyTitle, { color: c.text }]}>Commandes indisponibles</Text>
          <Text style={[styles.emptyText, { color: c.primary }]}>Réessayer</Text>
        </Pressable>
      ) : rows.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons
            name={view === "open" ? "checkmark-done-circle-outline" : "file-tray-outline"}
            size={28}
            color={c.textMuted}
          />
          <Text style={[styles.emptyTitle, { color: c.text }]}>
            {view === "open" ? "Aucune commande en cours" : "Aucune commande terminée"}
          </Text>
          <Text style={[styles.emptyText, { color: c.textMuted }]}>
            {view === "open"
              ? "Les nouvelles commandes de ton Business arrivent ici."
              : "Les commandes livrées, retirées ou annulées apparaissent ici."}
          </Text>
        </View>
      ) : (
        rows.map((order) => {
          const cover = coverOf(order.product.images);
          const t = tone(order.status, c);
          const place =
            order.fulfillmentType === "PICKUP"
              ? "Retrait"
              : order.deliveryCommune
                ? `Livraison · ${order.deliveryCommune}`
                : "Livraison";
          return (
            <Pressable
              key={order.id}
              onPress={() => router.push(`/orders/${order.id}` as Href)}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: c.card, borderColor: HAIRLINE, opacity: pressed ? 0.85 : 1 },
              ]}
            >
              {cover ? (
                <Image source={{ uri: cover }} style={styles.thumb} contentFit="cover" />
              ) : (
                <View style={[styles.thumb, { backgroundColor: "rgba(127,127,140,0.2)" }]} />
              )}
              <View style={styles.rowBody}>
                <View style={styles.rowTop}>
                  <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
                    {order.product.title}
                  </Text>
                  <Text style={[styles.amount, { color: c.text }]}>
                    {formatMoney(order.totalCents || order.amountCents, order.currency ?? undefined)}
                  </Text>
                </View>
                <Text style={[styles.sub, { color: c.textMuted }]} numberOfLines={1}>
                  {order.buyer.name} · {place}
                  {multiShop && order.shop?.name ? ` · ${order.shop.name}` : ""}
                </Text>
                <View style={styles.rowBottom}>
                  <View style={[styles.pill, { backgroundColor: t.bg }]}>
                    <Text style={[styles.pillText, { color: t.fg }]}>{statusLabel(orderStep(order))}</Text>
                  </View>
                  <Text style={[styles.time, { color: c.textMuted }]}>{when(order.createdAt)}</Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
            </Pressable>
          );
        })
      )}

      {(view === "open" ? open : done).length > SHOWN ? (
        <Pressable onPress={() => router.push("/shops/orders" as Href)} style={styles.more} accessibilityRole="button">
          <Text style={[styles.moreText, { color: c.primary }]}>
            Voir les {(view === "open" ? open : done).length} commandes
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12, paddingHorizontal: 14, paddingTop: 4, paddingBottom: 8 },
  actions: { flexDirection: "row", gap: 10 },
  primary: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  primaryText: { fontSize: 14, fontWeight: "800" },
  secondary: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 8,
  },
  secondaryText: { fontSize: 13, fontWeight: "800", flexShrink: 1 },
  counters: { flexDirection: "row", gap: 8 },
  counter: { flex: 1, borderRadius: 14, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 10, gap: 2 },
  counterValue: { fontSize: 22, fontWeight: "900" },
  counterLabel: { fontSize: 11, fontWeight: "600", lineHeight: 14 },
  segment: { flexDirection: "row", borderRadius: 14, borderWidth: 1, padding: 3, gap: 3 },
  segmentItem: { flex: 1, minHeight: 38, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  segmentText: { fontSize: 13, fontWeight: "800" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    padding: 10,
  },
  thumb: { width: 52, height: 52, borderRadius: 10 },
  rowBody: { flex: 1, minWidth: 0, gap: 3 },
  rowTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, fontSize: 14, fontWeight: "800" },
  amount: { fontSize: 13, fontWeight: "800" },
  sub: { fontSize: 12 },
  rowBottom: { flexDirection: "row", alignItems: "center", gap: 8 },
  pill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  pillText: { fontSize: 11, fontWeight: "800" },
  time: { fontSize: 11 },
  empty: { alignItems: "center", gap: 6, paddingVertical: 28, paddingHorizontal: 16 },
  emptyTitle: { fontSize: 15, fontWeight: "800", textAlign: "center" },
  emptyText: { fontSize: 13, textAlign: "center", lineHeight: 18 },
  more: { alignSelf: "center", minHeight: 40, justifyContent: "center", paddingHorizontal: 12 },
  moreText: { fontSize: 14, fontWeight: "800" },
});
