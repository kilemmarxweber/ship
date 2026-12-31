import { coverOf } from "@/src/media";
import { Image } from "expo-image";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CancelRequestCard } from "@/components/orders/CancelRequestCard";
import { OrderIssueBlock } from "@/components/orders/OrderIssueBlock";
import { Panel } from "@/components/shipments/parts";
import { ShipmentCard } from "@/components/shipments/ShipmentCard";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { ShipButton } from "@/components/ui/ShipButton";
import { formatMoney } from "@/src/format";
import { statusLabel, type OrderDetail } from "@/src/orders";
import type { OrderShipment } from "@/src/shipments";
import { usePrefs } from "@/src/prefs";
import { useColors } from "@/src/use-colors";
import { HomeButton } from "@/components/ui/HomeButton";

/** Commande envoyée vers une autre ville : pas de livreur ni de QR, le colis voyage avec un transporteur. */
export function ShipmentOrderScreen({
  order,
  shipment,
  refreshing,
  onRefresh,
  onOpenReceipt,
  onTrack,
}: {
  order: OrderDetail;
  shipment: OrderShipment;
  refreshing: boolean;
  onRefresh: () => void;
  onOpenReceipt: () => void;
  /** Carte du livreur du partenaire, pendant la livraison à domicile. */
  onTrack: () => void;
}) {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const light = usePrefs((state) => state.theme) === "light";
  const cover = coverOf(order.product.images);
  const received = Boolean(order.pickupReceipt?.redeemedAt);
  return (
      <ScrollView
        style={{ flex: 1, backgroundColor: c.background }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.primary} />}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 32 }]}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <IconBackButton color={c.text} />
          <HomeButton color={c.text} />
        </View>
        <View>
          <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>
            Suivi commande
          </Text>
          <Text style={{ color: c.textMuted, fontSize: 13 }}>Commande #{order.id.slice(-6).toUpperCase()}</Text>
        </View>

        <ShipmentCard shipment={shipment} onTrack={onTrack} />

        <Panel>
          <View style={styles.product}>
            {cover ? (
              <Image source={{ uri: cover }} style={styles.thumb} contentFit="cover" />
            ) : (
              <View style={styles.thumb} />
            )}
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={{ color: c.text, fontSize: 14, fontWeight: "800" }} numberOfLines={2}>
                {order.product.title}
              </Text>
              <Text style={{ color: c.textMuted, fontSize: 12 }}>
                {order.shop.name} · {statusLabel(order.status)}
              </Text>
              <Text style={{ color: c.emerald, fontSize: 14, fontWeight: "800" }}>
                {formatMoney(order.totalCents || order.amountCents || 0)}
              </Text>
              {(order.shippingCents ?? 0) > 0 ? (
                <Text style={{ color: c.textMuted, fontSize: 12 }}>
                  dont livraison à domicile {formatMoney(order.shippingCents ?? 0, shipment.delivery.currency)}
                </Text>
              ) : null}
            </View>
          </View>
          {order.deliveryAddress ? (
            <Text style={{ color: c.textMuted, fontSize: 12, lineHeight: 17 }}>
              Adresse : {order.deliveryAddress}
            </Text>
          ) : null}
        </Panel>

        {received ? (
          <ShipButton label="Voir et télécharger le reçu" icon="receipt" variant="ghost" onPress={onOpenReceipt} />
        ) : null}
        {received ? <OrderIssueBlock order={order} light={light} /> : null}
        {/* Colis parti ou déjà remis : l'annulation se demande à Kuetu Shop. */}
        <CancelRequestCard key={`${order.id}-${order.status}`} orderId={order.id} />
      </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { width: "100%", maxWidth: 720, alignSelf: "center", paddingHorizontal: 16, gap: 14 },
  title: { fontSize: 26, fontWeight: "800" },
  product: { flexDirection: "row", gap: 12 },
  thumb: { width: 60, height: 60, borderRadius: 12, backgroundColor: "rgba(127,127,140,0.2)" },
});
