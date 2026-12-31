import { coverOf } from "@/src/media";
import { variantLabel } from "@/src/variant";
import { OrderOptionsText } from "@/components/orders/OrderOptionsText";
import { OrderLotsText } from "@/components/orders/OrderLotsText";
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router } from "expo-router";
import { HomeButton } from "@/components/ui/HomeButton";
import { goBack } from "@/src/nav/back";
import { useMemo, useState } from "react";
import {
    ActivityIndicator,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DeliveryTrackingScreen } from "@/components/orders/DeliveryTrackingScreen";
import { CancelRequestCard } from "@/components/orders/CancelRequestCard";
import { OrderIssueBlock } from "@/components/orders/OrderIssueBlock";
import { PICKUP_STEPS, QrCard } from "@/components/orders/QrCard";
import { orderRefreshMs, othersToHandOver, qrStillNeeded } from "@/src/order-live";
import { ReceiptSheet } from "@/components/orders/ReceiptSheet";
import { ShipmentOrderScreen } from "@/components/shipments/ShipmentOrderScreen";
import { api } from "@/src/api";
import { formatMoney } from "@/src/format";
import {
    isAwaitingConfirm,
    isLiveTracking,
    isTransitStepActive,
    orderStepLabel,
    statusLabel,
    type OrderDetail,
} from "@/src/orders";
import { useSession } from "@/src/session";
import { lightColors, type ThemeColors } from "@/src/theme";
import { useColors } from "@/src/use-colors";
import { showToast } from "@/src/toast";
import { friendlyError } from "@/src/errors";

/** `track` : carte du livreur, pour un colis d'une autre ville en livraison à domicile. */
/** Articles remis avec le même QR. */
function parcelOf(order: OrderDetail) {
  return order.handover?.orders?.length ? order.handover.orders : [order];
}

export function OrderScreen({ orderId, track = false }: { orderId: string; track?: boolean }) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const [busy, setBusy] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [pulling, setPulling] = useState(false);

  const orderQuery = useQuery({
    queryKey: ["order", orderId, token ?? "guest"],
    enabled: Boolean(token && orderId),
    queryFn: () => api<{ order: OrderDetail }>(`/api/orders/${orderId}`),
    refetchInterval: (query) => {
      const order = query.state.data?.order;
      if (!order) return false;
      // Livraison : le suivi temps réel a sa propre requête (/tracking).
      if (order.fulfillmentType === "DELIVERY") {
        if (["DELIVERED", "CANCELLED", "REFUNDED", "FAILED"].includes(order.status)) {
          return false;
        }
        // Prix proposé, départ, arrivée : l'écran suit sans être rechargé.
        if (order.shipment) return 10_000;
        return isAwaitingConfirm(order) || isLiveTracking(order) ? 10_000 : 30_000;
      }
      // Retrait : la boutique scanne sur son téléphone, l'écran relit seul.
      return orderRefreshMs(parcelOf(order));
    },
  });

  const order = orderQuery.data?.order;
  const awaiting = order ? isAwaitingConfirm(order) : false;
  const handedOver = Boolean(order?.pickupReceipt?.redeemedAt);
  // Cet article est remis : son QR part, même si d'autres du panier attendent.
  const needsQr = order ? qrStillNeeded([order]) : false;
  const othersWaiting = order ? othersToHandOver(order.id, order.handover?.orders ?? []) : 0;

  async function confirmReceipt() {
    if (!order) return;
    setBusy(true);
    try {
      await api(`/api/orders/${order.id}/confirm-receipt`, { method: "POST" });
      showToast("Réception confirmée", "success");
      await orderQuery.refetch();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Confirmation impossible",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  async function pull() {
    setPulling(true);
    await orderQuery.refetch();
    setPulling(false);
  }

  if (!token) {
    return (
      <View style={[styles.center, { paddingTop: insets.top + 24 }]}>
        <Text style={styles.title}>Suivi commande</Text>
        <Pressable style={styles.cta} onPress={openAuth}>
          <Text style={styles.ctaText}>Se connecter</Text>
        </Pressable>
      </View>
    );
  }

  if (orderQuery.isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.emerald} />
      </View>
    );
  }

  if (!order) {
    return (
      <View style={[styles.center, { paddingTop: insets.top + 24 }]}>
        <Text style={styles.title}>Commande introuvable</Text>
        <Pressable
          onPress={() => goBack()}
          accessibilityRole="button"
          accessibilityLabel="Retour"
          hitSlop={8}
          style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
      </View>
    );
  }

  const receiptSheet = (
    <ReceiptSheet
      visible={receiptOpen}
      order={order}
      confirmed={handedOver}
      busy={busy}
      onConfirm={() => void confirmReceipt()}
      onClose={() => setReceiptOpen(false)}
    />
  );

  if (order.shipment) {
    // Le livreur du partenaire est en route : même carte qu'une livraison locale.
    // La réception se confirme sur l'envoi, pas ici (awaitingConfirm à false).
    if (track && order.shipment.status === "DELIVERING") {
      return (
        <>
          <DeliveryTrackingScreen
            orderId={order.id}
            order={order}
            awaitingConfirm={false}
            handedOver={handedOver}
            onOpenReceipt={() => setReceiptOpen(true)}
          />
          {receiptSheet}
        </>
      );
    }
    return (
      <>
        <ShipmentOrderScreen
          order={order}
          shipment={order.shipment}
          refreshing={pulling}
          onRefresh={() => void pull()}
          onOpenReceipt={() => setReceiptOpen(true)}
          onTrack={() =>
            router.push({ pathname: "/orders/[id]", params: { id: order.id, track: "1" } })
          }
        />
        {receiptSheet}
      </>
    );
  }

  if (order.fulfillmentType === "DELIVERY") {
    return (
      <>
        <DeliveryTrackingScreen
          orderId={order.id}
          order={order}
          awaitingConfirm={awaiting}
          handedOver={handedOver}
          onOpenReceipt={() => setReceiptOpen(true)}
        />
        {receiptSheet}
      </>
    );
  }

  const total = order.totalCents || order.amountCents || 0;
  const pickup = order.fulfillmentType === "PICKUP";
  const qrPayload =
    order.handover?.qrPayload ?? order.pickupReceipt?.qrPayload ?? "";
  const cover = coverOf(order.product.images);

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{
        paddingTop: insets.top + 8,
        paddingBottom: insets.bottom + 32,
        paddingHorizontal: 16,
        gap: 14,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Pressable accessibilityLabel="Retour" style={styles.back} onPress={() => goBack()}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <HomeButton color={colors.text} />
      </View>
      <Text style={styles.title}>Suivi commande</Text>
      <Text style={styles.sub}>
        {handedOver
          ? "Vendeur payé"
          : awaiting
            ? "Réception à confirmer"
            : orderStepLabel(order)}
      </Text>

      <View style={styles.steps}>
        <Step on label="Bloqué" />
        <Step
          on={isTransitStepActive(order)}
          label={awaiting && !handedOver ? "À confirmer" : pickup ? "Retrait" : "Course"}
        />
        <Step on={handedOver} label="Payé vendeur" />
      </View>

      <View style={styles.card}>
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
          <Text style={styles.product} numberOfLines={2}>
            {order.product.title}
          </Text>
          {variantLabel(order) ? (
            <Text style={styles.shop} numberOfLines={1}>{variantLabel(order)}</Text>
          ) : null}
          <OrderOptionsText options={order.selectedOptions} buyerNote={order.buyerNote} />
          <OrderLotsText lots={order.lots} />
          <Text style={styles.shop}>@{order.shop.name}</Text>
          <Text style={styles.price}>{formatMoney(total)}</Text>
          <Text style={styles.meta}>
            {pickup
              ? "Retrait Business"
              : `Livraison · ${order.deliveryCommune ?? ""}`}
            {" · "}
            {orderStepLabel(order)}
          </Text>
        </View>
      </View>

      {order.deliveryAddress ? (
        <Text style={styles.address}>
          <Ionicons name="location" size={13} color={colors.muted} />{" "}
          {order.deliveryAddress}
        </Text>
      ) : null}

      {order.courier ? (
        <Text style={styles.meta}>
          Livreur: {order.courier.name ?? "—"}
          {order.courier.phone ? ` · ${order.courier.phone}` : ""}
        </Text>
      ) : null}

      {awaiting && !handedOver ? (
        <View style={styles.scanBox}>
          <Text style={styles.scanTitle}>QR scanné par le vendeur</Text>
          <Text style={styles.hint}>
            Confirme que tu as bien reçu le colis pour libérer le paiement.
          </Text>
          <Pressable style={styles.cta} onPress={() => setReceiptOpen(true)}>
            <Text style={styles.ctaText}>Confirmer la réception</Text>
          </Pressable>
        </View>
      ) : null}

      {qrPayload && !handedOver && needsQr ? (
        <QrCard
          payload={qrPayload}
          code={order.handover?.code ?? order.pickupReceipt?.code}
          hint={`Présente ce QR chez ${order.shop.name}. Une fois scanné et confirmé, ce produit est payé.`}
          steps={PICKUP_STEPS}
        />
      ) : null}

      {handedOver ? (
        <View style={styles.done}>
          <Text style={styles.doneText}>Remise confirmée</Text>
          <Pressable
            onPress={() => setReceiptOpen(true)}
            accessibilityRole="button"
            style={{ minHeight: 44, justifyContent: "center" }}
          >
            <Text style={styles.link}>Voir et télécharger le reçu</Text>
          </Pressable>
        </View>
      ) : null}

      {handedOver ? <OrderIssueBlock order={order} light={colors === lightColors} /> : null}

      {/* Colis parti ou déjà remis : l'annulation se demande à Kwetu Shop. */}
      <CancelRequestCard key={`${order.id}-${order.status}`} orderId={order.id} />

      {order.checkoutId ? (
        <Pressable
          onPress={() =>
            router.push({ pathname: "/orders/checkout/[id]", params: { id: order.checkoutId! } })
          }
          accessibilityRole="button"
          style={{ minHeight: 44, justifyContent: "center" }}
        >
          <Text style={styles.link}>Suivi complet et facture (un seul QR)</Text>
        </Pressable>
      ) : null}

      {order.handover?.id ? (
        <Pressable
          onPress={() =>
            router.push({
              pathname: "/orders/ticket/[id]",
              params: { id: order.handover?.id ?? "" },
            })
          }
        >
          <Text style={styles.link}>
            {needsQr || !othersWaiting
              ? "Voir le QR Business"
              : othersWaiting > 1
                ? `Encore ${othersWaiting} articles à remettre : voir leur QR`
                : "Encore 1 article à remettre : voir son QR"}
          </Text>
        </Pressable>
      ) : null}

      {(order.deliveryEvents ?? []).length ? (
        <View style={styles.events}>
          <Text style={styles.liveTitle}>Parcours du colis</Text>
          {order.deliveryEvents?.map((event) => (
            <Text key={event.id} style={styles.event}>
              {statusLabel(event.status)}
              {event.note ? ` · ${event.note}` : ""}
            </Text>
          ))}
        </View>
      ) : null}
      {receiptSheet}
    </ScrollView>
  );
}

function Step({ on, label }: { on: boolean; label: string }) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={[styles.step, on && styles.stepOn]}>
      <Text style={[styles.stepText, on && styles.stepTextOn]}>{label}</Text>
    </View>
  );
}

function makeStyles(colors: ThemeColors) {
  const light = colors === lightColors;
  return StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  center: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 24,
  },
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingRight: 16,
    overflow: "visible",
    minWidth: 44,
    minHeight: 44,

  },
  title: { color: colors.text, fontSize: 26, fontWeight: "800" },
  sub: { color: colors.muted, marginTop: -8 },
  steps: { flexDirection: "row", gap: 6 },
  step: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    paddingVertical: 8,
    alignItems: "center",
  },
  stepOn: {
    borderColor: "rgba(0,214,143,0.4)",
    backgroundColor: "rgba(0,214,143,0.12)",
  },
  stepText: { color: colors.muted, fontSize: 10, fontWeight: "800" },
  stepTextOn: { color: colors.emerald },
  card: {
    flexDirection: "row",
    gap: 12,
    backgroundColor: colors.card,
    borderRadius: 18,
    padding: 12,
  },
  thumb: {
    width: 64,
    height: 64,
    borderRadius: 14,
    backgroundColor: "rgba(127,127,140,0.2)",
  },
  product: { color: colors.text, fontWeight: "800" },
  shop: { color: colors.muted, fontSize: 12, marginTop: 2 },
  price: { color: colors.emerald, fontWeight: "800", marginTop: 4 },
  meta: { color: colors.muted, fontSize: 12, marginTop: 4 },
  address: { color: colors.muted, fontSize: 13 },
  liveHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  liveTitle: { color: colors.text, fontWeight: "800" },
  pulse: { color: colors.emerald, fontSize: 11, fontWeight: "800" },
  warn: { color: light ? "#92400E" : "#fbbf24", fontWeight: "700", fontSize: 12 },
  scanBox: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(251,191,36,0.35)",
    backgroundColor: "rgba(251,191,36,0.1)",
    padding: 14,
    gap: 8,
  },
  scanTitle: { color: light ? "#92400E" : "#fcd34d", fontWeight: "800" },
  hint: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  cta: {
    backgroundColor: colors.emerald,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
  },
  ctaText: { color: "#04281c", fontWeight: "800" },
  done: {
    borderRadius: 18,
    backgroundColor: "rgba(0,214,143,0.12)",
    padding: 18,
    alignItems: "center",
  },
  doneText: { color: colors.emerald, fontWeight: "800" },
  link: { color: colors.emerald, fontWeight: "700" },
  events: { gap: 6 },
  event: { color: colors.muted, fontSize: 12 },
  });
}
