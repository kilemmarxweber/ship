import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { ShopPickerShop } from "@/components/profile/ShopPicker";
import { ShopMultiPicker } from "@/components/seller/ShopMultiPicker";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { ShipButton } from "@/components/ui/ShipButton";
import { api, mediaUrl } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { formatEstimate, formatWeight } from "@/src/product-measures";
import { useSession } from "@/src/session";
import { MODE_ICON, MODE_LABEL, OWN_PURCHASE, SHIPMENT_STATUS_LABEL, type ShipmentStatus, type ShipmentView } from "@/src/shipments";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

/** Ce que la boutique doit faire ensuite ; le reste attend quelqu'un d'autre. */
const NEXT: Partial<Record<ShipmentStatus, string>> = {
  TO_WEIGH: "Peser le colis",
  DECLINED: "Proposer un autre prix",
  READY: "Remettre au transporteur",
  IN_TRANSIT: "Signaler l’arrivée",
};
type Group = { title: string | null; statuses: ShipmentStatus[] };
const GROUPS: Record<"open" | "done", Group[]> = {
  open: [
    { title: "À faire", statuses: ["TO_WEIGH", "DECLINED", "READY"] },
    { title: "En attente du client", statuses: ["QUOTED"] },
    { title: "En route", statuses: ["IN_TRANSIT", "ARRIVED"] },
    { title: "Chez le partenaire", statuses: ["AT_PARTNER", "TO_DELIVER", "DELIVERING"] },
  ],
  done: [{ title: null, statuses: ["RECEIVED", "CANCELLED"] }],
};
const TABS = [
  ["open", "En cours"],
  ["done", "Terminées"],
] as const;

/** Colis à envoyer vers une autre ville, pour les boutiques du compte. */
export function ShipmentsScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const [scope, setScope] = useState<"open" | "done">("open");
  /** Boutiques choisies ; vide = toutes. */
  const [picked, setPicked] = useState<string[]>([]);
  const [pulling, setPulling] = useState(false);

  const shopsQ = useQuery({
    queryKey: ["seller-order-shops", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<{ shops?: ShopPickerShop[]; isPlatformOwner?: boolean }>("/api/shops?mine=1"),
  });
  const shops = shopsQ.data?.shops ?? [];
  const platform = Boolean(shopsQ.data?.isPlatformOwner);

  const listQ = useQuery({
    queryKey: ["shipments", token ?? "guest", scope, picked.join(",")],
    enabled: Boolean(token),
    refetchInterval: 15_000,
    queryFn: () =>
      api<{ shipments?: ShipmentView[] }>(
        `/api/shipments?scope=${scope}&shopId=${encodeURIComponent(picked.join(","))}`,
      ),
  });
  const list = listQ.data?.shipments;

  async function pull() {
    setPulling(true);
    await listQ.refetch();
    setPulling(false);
  }

  function body() {
    if (!token) return <ShipButton label="Se connecter" onPress={openAuth} />;
    if (!list) {
      return listQ.isError ? (
        <View style={styles.state}>
          <Text style={[styles.stateText, { color: c.textMuted }]}>
            {friendlyError(listQ.error, "Expéditions impossibles à charger.")}
          </Text>
          <ShipButton label="Réessayer" variant="ghost" onPress={() => void listQ.refetch()} />
        </View>
      ) : (
        <ActivityIndicator color={c.primary} style={{ marginTop: 24 }} />
      );
    }
    if (list.length === 0) {
      return (
        <Text style={[styles.state, styles.stateText, { color: c.textMuted }]}>
          {scope === "open"
            ? "Aucune expédition en cours. Quand un client d’une autre ville commande, son colis apparaît ici pour être pesé."
            : "Aucune expédition terminée."}
        </Text>
      );
    }
    return GROUPS[scope].map(({ title, statuses }) => {
      const rows = list.filter((row) => statuses.includes(row.status));
      if (rows.length === 0) return null;
      return (
        <View key={title ?? "done"} style={{ gap: 10 }}>
          {title ? (
            <Text accessibilityRole="header" style={[styles.group, { color: c.text }]}>
              {title} <Text style={{ color: c.textMuted }}>({rows.length})</Text>
            </Text>
          ) : null}
          {rows.map((row) => (
            <ShipmentRow key={row.id} row={row} showShop={shops.length > 1} />
          ))}
        </View>
      );
    });
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={() => void pull()} tintColor={c.primary} />}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 32 }]}
    >
      <IconBackButton color={c.text} fallback={"/shops/orders" as Href} />
      <View>
        <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>
          Expéditions
        </Text>
        <Text style={{ color: c.textMuted, fontSize: 12, marginTop: 4 }}>
          Colis vers une autre ville : pèse, fais accepter le prix, remets au transporteur.
        </Text>
      </View>
      {shops.length > 1 ? (
        <ShopMultiPicker
          shops={shops}
          value={picked}
          onChange={setPicked}
          allLabel={platform ? "Toutes les boutiques" : "Toutes mes boutiques"}
          showOwner={platform}
        />
      ) : null}
      <View accessibilityRole="tablist" style={[styles.tabs, { backgroundColor: c.card }]}>
        {TABS.map(([value, label]) => (
          <Pressable
            key={value}
            onPress={() => setScope(value)}
            accessibilityRole="tab"
            aria-selected={scope === value}
            style={[styles.tab, scope === value && styles.tabOn]}
          >
            <Text style={{ color: scope === value ? c.text : c.textMuted, fontSize: 13, fontWeight: "800" }}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
      {body()}
    </ScrollView>
  );
}

function ShipmentRow({ row, showShop }: { row: ShipmentView; showShop: boolean }) {
  const c = useColors();
  const { quote, orders, status } = row;
  const mode = quote?.mode ?? row.preferredMode;
  const weight = quote ? formatWeight(quote.weightGrams) : formatEstimate(row.estimatedWeight);
  /** Son propre achat : c'est la boutique, ou un autre admin, qui s'en occupe. */
  const mine = row.role === "BUYER";
  const next = mine ? undefined : NEXT[status];
  const image = mediaUrl(orders.find((order) => order.image)?.image);
  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        {image ? (
          <Image source={{ uri: image }} style={styles.thumb} contentFit="cover" />
        ) : (
          <View style={[styles.thumb, styles.noImage]}>
            <Ionicons name="cube-outline" size={20} color={c.textMuted} />
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={{ color: c.text, fontSize: 14, fontWeight: "800" }} numberOfLines={2}>
            {orders[0]?.title}
            {orders.length > 1 ? ` + ${orders.length - 1} article${orders.length > 2 ? "s" : ""}` : ""}
          </Text>
          <Text style={[styles.meta, { color: c.textMuted }]}>
            {row.from} → {row.to}
            {showShop ? ` · ${row.shop.name}` : ""}
          </Text>
          <Text style={[styles.meta, { color: c.textMuted }]}>
            <Ionicons name={MODE_ICON[mode]} size={12} color={c.textMuted} /> {MODE_LABEL[mode]}
            {weight ? ` · ${quote ? "" : "estimé "}${weight}` : ""}
            {quote ? ` · ${formatMoney(quote.amountCents, quote.currency)}` : ""}
          </Text>
          <Text style={[styles.meta, { color: next ? c.primary : c.text, fontWeight: "800" }]}>
            {SHIPMENT_STATUS_LABEL[status]}
          </Text>
          {mine ? <Text style={[styles.meta, { color: c.textMuted }]}>{OWN_PURCHASE}</Text> : null}
        </View>
      </View>
      <ShipButton
        label={mine ? "Voir ma commande" : (next ?? "Voir le détail")}
        variant={next ? "orange" : "ghost"}
        onPress={() => router.push((mine ? `/orders/${orders[0]?.id}` : `/shops/shipments?id=${row.id}`) as Href)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { width: "100%", maxWidth: 720, alignSelf: "center", paddingHorizontal: 16, gap: 14 },
  title: { fontSize: 26, fontWeight: "800" },
  tabs: { flexDirection: "row", gap: 4, borderRadius: 14, padding: 4 },
  tab: { flex: 1, minHeight: 40, alignItems: "center", justifyContent: "center", borderRadius: 10 },
  tabOn: { backgroundColor: "rgba(127,127,140,0.2)" },
  group: { fontSize: 14, fontWeight: "800" },
  state: { gap: 14, paddingVertical: 24 },
  stateText: { fontSize: 14, lineHeight: 20, textAlign: "center" },
  card: { gap: 12, borderRadius: 16, borderWidth: 1, padding: 12 },
  thumb: { width: 52, height: 52, borderRadius: 12 },
  noImage: { alignItems: "center", justifyContent: "center", backgroundColor: "rgba(127,127,140,0.2)" },
  meta: { fontSize: 12, lineHeight: 17 },
});
