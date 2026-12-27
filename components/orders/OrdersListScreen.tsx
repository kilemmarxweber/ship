import { coverOf } from "@/src/media";
import { variantLabel as orderVariant } from "@/src/variant";
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { ListSkeleton } from "@/components/motion/SkeletonShimmer";
import { goBack } from "@/src/nav/back";
import { useMemo, useState } from "react";
import {
    FlatList,
    Pressable,
    StyleSheet,
    Text,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/src/api";
import { formatMoney } from "@/src/format";
import { useT } from "@/src/i18n";
import { needsBuyer, orderStepLabel, type OrderListItem } from "@/src/orders";
import { useSession } from "@/src/session";
import { BUYER_STAGE, etaLabel, variantLabel, type ShipDealDetail } from "@/src/shipdeal";
import { colors } from "@/src/theme";

export function OrdersListScreen() {
  const insets = useSafeAreaInsets();
  const t = useT();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const [tab, setTab] = useState<"active" | "history" | "preorders">("active");

  const orders = useQuery({
    queryKey: ["orders", tab, token ?? "guest"],
    enabled: Boolean(token) && tab !== "preorders",
    queryFn: () =>
      api<{ orders: OrderListItem[] }>(`/api/orders?status=${tab}`),
    // Commandes en cours : les statuts changent pendant que la liste est ouverte.
    refetchInterval: tab === "active" ? 8000 : false,
  });
  // Précommandes ShipDeal payées : suivies à part (pas encore de commande).
  const preorders = useQuery({
    queryKey: ["my-preorders", token ?? "guest"],
    enabled: Boolean(token) && tab === "preorders",
    queryFn: () =>
      api<{ deals: ShipDealDetail[] }>(
        "/api/shipdeals?role=buyer&mode=PREORDER&status=PAID",
      ),
  });

  // À accepter ou à confirmer d'abord : c'est l'acheteur qui doit agir.
  const rows = useMemo(
    () => [...(orders.data?.orders ?? [])].sort((a, b) => Number(needsBuyer(b)) - Number(needsBuyer(a))),
    [orders.data],
  );
  const preorderRows = preorders.data?.deals ?? [];

  if (!token) {
    return (
      <View style={[styles.center, { paddingTop: insets.top + 24 }]}>
        <Text style={styles.title}>{t("orders")}</Text>
        <Pressable style={styles.cta} onPress={openAuth}>
          <Text style={styles.ctaText}>Se connecter</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <Pressable accessibilityLabel="Retour" style={styles.back} onPress={() => goBack()}>
        <Ionicons name="chevron-back" size={22} color="#fff" />
        
      </Pressable>
      <Text style={styles.title}>{t("orders")}</Text>
      <View style={styles.tabs}>
        {(
          [
            ["active", t("ordersActive")],
            ["history", t("ordersHistory")],
            ["preorders", t("ordersPreorders")],
          ] as const
        ).map(([key, label]) => {
          const on = tab === key;
          return (
            <Pressable
              key={key}
              onPress={() => setTab(key)}
              style={[styles.tab, on && styles.tabOn]}
            >
              <Text
                style={[styles.tabText, on && styles.tabTextOn]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {tab === "preorders" ? (
        preorders.isLoading ? (
          <ListSkeleton rows={4} avatar={52} style={{ paddingHorizontal: 16, marginTop: 16 }} />
        ) : (
          <FlatList
            data={preorderRows}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ paddingBottom: insets.bottom + 32, gap: 10 }}
            ListEmptyComponent={<Text style={styles.empty}>{t("noPreorders")}</Text>}
            renderItem={({ item }) => {
              const cover = coverOf(item.product?.images);
              const stage = item.stage ? BUYER_STAGE[item.stage] : null;
              const eta = etaLabel(item.estimatedReadyAt);
              const variant = variantLabel(item);
              const ready = item.stage === "READY" || item.stage === "DELIVERY_FEE_PENDING";
              return (
                <Pressable
                  style={[styles.row, ready && styles.rowReady]}
                  onPress={() => router.push(`/deal/${item.token}` as Href)}
                  accessibilityRole="button"
                >
                  {cover ? (
                    <Image source={{ uri: cover }} style={styles.thumb} contentFit="cover" />
                  ) : (
                    <View style={styles.thumb} />
                  )}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.name} numberOfLines={1}>
                      {item.product?.title ?? t("ordersPreorders")}
                    </Text>
                    <Text style={[styles.meta, ready && styles.metaReady]} numberOfLines={1}>
                      {stage?.label ?? "Précommande"}
                    </Text>
                    <Text style={styles.meta} numberOfLines={1}>
                      {[variant, eta && !ready ? `prévu ${eta}` : ""].filter(Boolean).join(" · ") ||
                        item.shop?.name}
                    </Text>
                  </View>
                  <Text style={styles.price}>
                    {formatMoney(item.negotiatedCents * item.quantity, item.currency)}
                  </Text>
                </Pressable>
              );
            }}
          />
        )
      ) : orders.isLoading ? (
        <ListSkeleton rows={6} avatar={52} style={{ paddingHorizontal: 16, marginTop: 16 }} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingBottom: insets.bottom + 32, gap: 10 }}
          ListEmptyComponent={<Text style={styles.empty}>{t("noOrders")}</Text>}
          renderItem={({ item }) => {
            const cover = coverOf(item.product?.images);
            const pickup = item.fulfillmentType === "PICKUP";
            const mine = needsBuyer(item);
            return (
              <Pressable
                style={[styles.row, mine && styles.rowReady]}
                onPress={() =>
                  router.push({
                    pathname: "/orders/[id]",
                    params: { id: item.id },
                  })
                }
              >
                {cover ? (
                  <Image
                    source={{ uri: cover }}
                    style={styles.thumb}
                    contentFit="cover"
                  />
                ) : (
                  <View style={styles.thumb} />
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.product?.title ?? t("orders")}
                  </Text>
                  {orderVariant(item) ? (
                    <Text style={styles.meta} numberOfLines={1}>{orderVariant(item)}</Text>
                  ) : null}
                  <Text style={[styles.meta, mine && styles.metaReady]} numberOfLines={1}>
                    {pickup ? "Retrait" : item.handover?.shipment ? "Envoi" : "Livraison"} ·{" "}
                    {orderStepLabel(item)}
                  </Text>
                </View>
                <Text style={styles.price}>
                  {formatMoney(item.totalCents ?? item.amountCents ?? 0)}
                </Text>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, paddingHorizontal: 16 },
  center: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginBottom: 8,
    paddingRight: 16,
    overflow: "visible",
    minWidth: 44,
    minHeight: 44,

  },
  title: { color: "#fff", fontSize: 26, fontWeight: "800", marginBottom: 12 },
  tabs: {
    flexDirection: "row",
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: 14,
    padding: 4,
    gap: 4,
    marginBottom: 12,
  },
  tab: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 4,
    alignItems: "center",
  },
  tabOn: { backgroundColor: "rgba(255,255,255,0.12)" },
  tabText: {
    color: "rgba(255,255,255,0.62)",
    fontWeight: "800",
    fontSize: 12.5,
    includeFontPadding: false,
  },
  tabTextOn: { color: "#fff" },
  empty: { color: colors.muted, textAlign: "center", marginTop: 40 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderRadius: 16,
    padding: 10,
  },
  rowReady: { borderWidth: 1, borderColor: "#FF6600" },
  metaReady: { color: "#FF6600", fontWeight: "800" },
  thumb: { width: 52, height: 52, borderRadius: 12, backgroundColor: "#222" },
  name: { color: "#fff", fontWeight: "700" },
  meta: { color: colors.muted, fontSize: 12, marginTop: 2 },
  price: { color: colors.emerald, fontWeight: "800" },
  cta: {
    backgroundColor: colors.emerald,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  ctaText: { color: "#04281c", fontWeight: "800" },
});
