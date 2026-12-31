import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
} from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CancelRequestCard } from "@/components/orders/CancelRequestCard";
import { ComplaintBlock } from "@/components/orders/ComplaintBlock";
import { OrderIssueBlock } from "@/components/orders/OrderIssueBlock";
import { QrCard } from "@/components/orders/QrCard";
import { othersToHandOver, qrStillNeeded } from "@/src/order-live";
import { TrackingMap } from "@/components/orders/TrackingMap";
import { motion } from "@/src/animations/motion.presets";
import { mediaUrl } from "@/src/api";
import { openWhatsApp } from "@/src/delivery-chat";
import { HomeButton } from "@/components/ui/HomeButton";
import { lossText } from "@/src/loss-view";
import { goBack } from "@/src/nav/back";
import type { OrderDetail } from "@/src/orders";
import { formatEstimate } from "@/src/product-measures";
import { BRAND } from "@/src/theme";
import {
  etaTitle,
  formatDistanceM,
  formatEtaMin,
  isActiveStage,
  riderHeadline,
  useDeliveryTracking,
  type TrackingView,
} from "@/src/tracking";

const INK = "#111827";
const MUTED = "#6B7280";
const LINE = "#E5E7EB";

/**
 * Suivi de livraison en direct (acheteur) : carte plein écran, livreur à
 * moto, itinéraire, ETA, étapes et contact. Données réelles du serveur
 * (`/api/orders/{id}/tracking`) ; aucune position simulée.
 */
export function DeliveryTrackingScreen({
  orderId,
  order,
  awaitingConfirm,
  handedOver,
  onOpenReceipt,
}: {
  orderId: string;
  order: OrderDetail;
  awaitingConfirm: boolean;
  handedOver: boolean;
  onOpenReceipt: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const tracking = useDeliveryTracking(orderId);
  const [sheetHeight, setSheetHeight] = useState(240);
  const [details, setDetails] = useState(false);
  const sheetScroll = useRef<ScrollViewInstance>(null);
  // Ouvert par « QR de remise et historique » : défiler jusqu'au QR une fois posé.
  const revealQr = useRef(false);
  const view = tracking.data;
  // La feuille ne passe jamais sous l'en-tête (marge haute + bouton de 44 +
  // 18 de marges) et laisse ~120 de carte : au-delà, son contenu défile.
  const sheetMax = Math.max(280, height - (insets.top + 62) - 120);

  const qrPayload = order.handover?.qrPayload ?? order.pickupReceipt?.qrPayload ?? "";
  // Cet article est remis : son QR part, même si d'autres du colis attendent.
  const needsQr = qrStillNeeded([order]);
  const othersWaiting = othersToHandOver(order.id, order.handover?.orders ?? []);
  const estimatedWeight = formatEstimate(order.estimatedWeight);
  const stage = view?.stage ?? "PENDING";
  const headline = riderHeadline(stage, view?.order.status, view?.loss);
  const showQrFirst = stage === "ARRIVED" || stage === "NEAR_DESTINATION";

  async function share() {
    if (!view) return;
    await Share.share({
      message: `Ma commande Kuetu Shop #${view.order.ref} chez ${view.shop.name} : ${view.stageLabel}.`,
    }).catch(() => undefined);
  }

  return (
    <View style={styles.root}>
      {/* En-tête */}
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <Pressable
          onPress={() => goBack()}
          style={styles.headerBtn}
          accessibilityRole="button"
          accessibilityLabel="Retour"
          hitSlop={8}
        >
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </Pressable>
        <View style={styles.logo}>
          {view?.shop.logoUrl ? (
            <Image
              source={{ uri: mediaUrl(view.shop.logoUrl) ?? undefined }}
              style={styles.logoImg}
              contentFit="cover"
            />
          ) : (
            <Ionicons name="storefront" size={20} color={BRAND.greenDeep} />
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.shopName} numberOfLines={1}>
            {view?.shop.name ?? order.shop.name}
          </Text>
          <Text style={styles.orderRef}>
            Commande #{view?.order.ref ?? order.id.slice(-6).toUpperCase()}
          </Text>
        </View>
        <HomeButton color="#fff" iconOnly />
        <Pressable
          onPress={() => void share()}
          style={styles.headerBtn}
          accessibilityRole="button"
          accessibilityLabel="Partager le suivi"
          hitSlop={8}
        >
          <MaterialCommunityIcons name="share-variant" size={22} color="#fff" />
        </Pressable>
        <Pressable
          onPress={() => setDetails((v) => !v)}
          style={styles.headerBtn}
          accessibilityRole="button"
          accessibilityLabel="Détails de la commande"
          hitSlop={8}
        >
          <MaterialCommunityIcons name="dots-vertical" size={24} color="#fff" />
        </Pressable>
      </View>

      {/* Carte */}
      <View style={{ flex: 1 }}>
        {view ? (
          <TrackingMap
            courier={view.position}
            destination={view.destination}
            shop={view.shop.location}
            route={view.route?.path ?? null}
            live={view.live}
            stale={view.position?.stale}
            bottomInset={sheetHeight - 24}
          />
        ) : (
          <View style={styles.mapLoading}>
            {tracking.isError ? (
              <Text style={styles.mapLoadingText}>Suivi indisponible pour le moment</Text>
            ) : (
              <ActivityIndicator color={BRAND.greenDeep} />
            )}
          </View>
        )}

        {view ? <EtaCard view={view} /> : null}
      </View>

      {/* Feuille du bas */}
      <View
        style={[styles.sheet, { maxHeight: sheetMax }]}
        onLayout={(e) => setSheetHeight(e.nativeEvent.layout.height)}
      >
        <ScrollView
          ref={sheetScroll}
          style={styles.sheetScroll}
          contentContainerStyle={[styles.sheetBody, { paddingBottom: insets.bottom + 12 }]}
          bounces={false}
          persistentScrollbar
          keyboardShouldPersistTaps="handled"
        >
          <Stepper view={view} />
          <View style={styles.divider} />
          <View style={styles.riderRow}>
            <Avatar url={view?.courier?.photoUrl ?? null} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.riderTitle}>{headline.title}</Text>
              <Text style={styles.riderSub} numberOfLines={1}>
                {[view?.courier?.name, headline.sub].filter(Boolean).join(" · ")}
              </Text>
            </View>
            {view?.courier?.phone ? (
              <Pressable
                style={styles.callBtn}
                onPress={() => void Linking.openURL(`tel:${view.courier?.phone}`)}
                accessibilityRole="button"
                accessibilityLabel={`Appeler ${view.courier.name}`}
              >
                <Ionicons name="call" size={22} color={BRAND.greenDeep} />
              </Pressable>
            ) : null}
          </View>
          {view?.loss ? (
            <View style={styles.loss}>
              <Text style={styles.lossText}>{lossText(view.loss, view.viewer === "buyer" ? "BUYER" : "SHOP")}</Text>
              {view.loss.replacementOrderId ? (
                <Pressable
                  style={styles.confirm}
                  onPress={() => router.push(`/orders/${view.loss?.replacementOrderId}` as Href)}
                  accessibilityRole="button"
                >
                  <MaterialCommunityIcons name="package-variant-closed" size={20} color="#fff" />
                  <Text style={styles.confirmText}>Voir la nouvelle commande</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {/* Pendant la course : écrire au livreur dans l'app ou sur WhatsApp. */}
          {view?.courier?.phone && view.viewer === "buyer" ? (
            <View style={styles.contactRow}>
              {view.courier.inApp ? (
                <Pressable
                  style={styles.contactBtn}
                  onPress={() => router.push(`/orders/${order.id}/chat` as Href)}
                  accessibilityRole="button"
                  accessibilityLabel={`Écrire à ${view.courier.name} dans Kuetu Shop`}
                >
                  <Ionicons name="chatbubble-ellipses" size={18} color={BRAND.greenDeep} />
                  <Text style={styles.contactText}>Écrire</Text>
                </Pressable>
              ) : null}
              <Pressable
                style={styles.contactBtn}
                onPress={() => {
                  const phone = view.courier?.phone;
                  if (phone) {
                    void openWhatsApp(
                      phone,
                      `Bonjour, je vous écris au sujet de ma commande Kuetu Shop « ${order.product.title} ».`,
                    );
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel={`Écrire ou appeler ${view.courier.name} sur WhatsApp`}
              >
                <Ionicons name="logo-whatsapp" size={18} color="#128C7E" />
                <Text style={styles.contactText}>WhatsApp</Text>
              </Pressable>
            </View>
          ) : null}

          {awaitingConfirm && !handedOver ? (
            <Pressable style={styles.confirm} onPress={onOpenReceipt} accessibilityRole="button">
              <MaterialCommunityIcons name="package-variant-closed-check" size={20} color="#fff" />
              <Text style={styles.confirmText}>J’ai bien reçu mon colis</Text>
            </Pressable>
          ) : null}
          {!needsQr && othersWaiting > 0 && order.handover?.id ? (
            <Pressable
              onPress={() => router.push(`/orders/ticket/${order.handover?.id}` as Href)}
              style={styles.moreLink}
              accessibilityRole="button"
            >
              <Text style={styles.moreText}>
                {othersWaiting > 1
                  ? `Encore ${othersWaiting} articles à remettre : voir leur QR`
                  : "Encore 1 article à remettre : voir son QR"}
              </Text>
            </Pressable>
          ) : null}
          {handedOver ? (
            <Pressable style={styles.confirm} onPress={onOpenReceipt} accessibilityRole="button">
              <MaterialCommunityIcons name="receipt" size={20} color="#fff" />
              <Text style={styles.confirmText}>Voir le reçu (PDF / image)</Text>
            </Pressable>
          ) : null}
          {handedOver ? <OrderIssueBlock order={order} light /> : null}
          <ComplaintBlock orderId={order.id} buyerId={order.buyerId} light />
          {/* Colis parti ou déjà remis : l'annulation se demande à Kuetu Shop. */}
          <CancelRequestCard key={`${order.id}-${order.status}`} orderId={order.id} light />

          {(showQrFirst || details) && qrPayload && !handedOver && needsQr ? (
            <View
              style={{ marginTop: 12 }}
              onLayout={(e) => {
                if (!revealQr.current) return;
                revealQr.current = false;
                const y = e.nativeEvent.layout.y;
                requestAnimationFrame(() =>
                  sheetScroll.current?.scrollTo({ y: Math.max(0, y - 8), animated: true }),
                );
              }}
            >
              {/* Feuille toujours blanche : la carte du QR reste claire. */}
              <QrCard
                payload={qrPayload}
                code={order.handover?.code ?? order.pickupReceipt?.code}
                hint="Montrez ce QR au livreur : il le scanne pour confirmer la remise."
                light
              />
            </View>
          ) : null}

          {details ? (
            // L'historique défile avec le reste de la feuille (plus de liste
            // imbriquée qui bloquait le défilement).
            <View style={{ marginTop: 12 }}>
              {estimatedWeight ? (
                <Text style={[styles.historyNote, { marginBottom: 10 }]}>
                  Poids estimé du colis : {estimatedWeight}
                </Text>
              ) : null}
              <History view={view} />
              <Pressable
                onPress={() => {
                  revealQr.current = false;
                  setDetails(false);
                  sheetScroll.current?.scrollTo({ y: 0, animated: true });
                }}
                style={styles.moreLink}
                accessibilityRole="button"
              >
                <Text style={styles.moreText}>
                  Réduire{"  "}
                  <Ionicons name="chevron-down" size={16} color={BRAND.greenDeep} />
                </Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              onPress={() => {
                // QR déjà affiché (livreur arrivé) : il est déjà en vue, rien à faire défiler.
                revealQr.current = !showQrFirst && Boolean(qrPayload) && !handedOver && needsQr;
                setDetails(true);
              }}
              style={styles.moreLink}
              accessibilityRole="button"
            >
              {/* Icône dans le texte, texte pleine largeur (voir EtaCard). */}
              <Text style={styles.moreText}>
                {qrPayload && !handedOver && needsQr ? "QR de remise et historique" : "Voir l’historique"}
                {"  "}
                <Ionicons name="chevron-up" size={16} color={BRAND.greenDeep} />
              </Text>
            </Pressable>
          )}
        </ScrollView>
      </View>
    </View>
  );
}

function useMinuteClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function EtaCard({ view }: { view: TrackingView }) {
  const now = useMinuteClock();
  // Commande confirmée, colis pas encore récupéré : estimation « ≈ ».
  const planned = view.etaKind === "plan";
  const active = isActiveStage(view.stage) || planned;
  const eta = formatEtaMin(view.etaMinutes);
  const distance = formatDistanceM(view.distanceM);
  const minutesAgo = view.position
    ? Math.max(0, Math.round((now - new Date(view.position.recordedAt).getTime()) / 60000))
    : null;
  return (
    <View style={styles.etaWrap} pointerEvents="none">
      <View style={styles.etaCard}>
        <MaterialCommunityIcons name="clock-outline" size={28} color={BRAND.greenDeep} />
        {/* Textes étirés (jamais ajustés à leur contenu) : certains Android
            (OnePlus, OPPO…) mesurent le gras trop étroit et coupaient
            « 400 m » en « 400 ». */}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.etaLabel} numberOfLines={1}>
            {active ? etaTitle(view) : view.stageLabel}
          </Text>
          <Text style={styles.etaLine} numberOfLines={1}>
            <Text style={styles.etaValue}>
              {active && eta ? `${planned ? "≈ " : ""}${eta}` : "—"}
            </Text>
            {active && distance ? (
              <Text style={styles.etaDistance}>
                <Text style={{ color: MUTED }}>{"   |   "}</Text>
                {distance}
              </Text>
            ) : null}
          </Text>
        </View>
      </View>
      {view.position?.stale ? (
        <View style={styles.stale}>
          <Ionicons name="cellular-outline" size={13} color="#92400E" />
          <Text style={styles.staleText}>
            Signal GPS perdu · dernière position il y a {minutesAgo} min
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function Stepper({ view }: { view: TrackingView | undefined }) {
  const steps = view?.timeline ?? [
    { key: "PENDING", label: "Commande confirmée", done: true, current: true, at: null },
    { key: "PICKED_UP", label: "Colis récupéré", done: false, current: false, at: null },
    { key: "IN_TRANSIT", label: "En route", done: false, current: false, at: null },
    { key: "DELIVERED", label: "Livrée", done: false, current: false, at: null },
  ];
  const failed =
    view?.stage === "DELIVERY_FAILED" || view?.stage === "RETURNED" || view?.stage === "CANCELLED";
  // Une étape qui change d'état (après le 1er affichage) « pop » doucement.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <View>
      <View style={styles.stepRow}>
        {steps.map((step, index) => {
          const active = step.current && step.key === "IN_TRANSIT";
          const next = steps[index + 1];
          return (
            <View key={step.key} style={styles.stepCell}>
              <View style={styles.stepTrack}>
                <View
                  style={[
                    styles.stepLine,
                    { opacity: index === 0 ? 0 : 1 },
                    step.done && styles.stepLineOn,
                  ]}
                />
                <Animated.View
                  key={`${step.key}:${step.done ? 1 : 0}:${active ? 1 : 0}`}
                  entering={mounted ? motion.zoomIn() : undefined}
                  style={[
                    styles.stepDot,
                    step.done && styles.stepDotDone,
                    active && styles.stepDotActive,
                    !step.done && styles.stepDotTodo,
                  ]}
                >
                  {active ? (
                    <MaterialCommunityIcons name="moped" size={24} color="#fff" />
                  ) : step.done ? (
                    <MaterialCommunityIcons name="check-bold" size={16} color="#fff" />
                  ) : (
                    <MaterialCommunityIcons name="package-variant-closed" size={16} color="#9CA3AF" />
                  )}
                </Animated.View>
                <View
                  style={[
                    styles.stepLine,
                    { opacity: next ? 1 : 0 },
                    next?.done && styles.stepLineOn,
                  ]}
                />
              </View>
              <Text
                style={[styles.stepLabel, step.done && styles.stepLabelDone]}
                numberOfLines={2}
              >
                {step.label}
              </Text>
            </View>
          );
        })}
      </View>
      {failed ? (
        <Text style={styles.failed}>{view?.stageLabel}</Text>
      ) : null}
    </View>
  );
}

function Avatar({ url }: { url: string | null }) {
  const uri = mediaUrl(url);
  return (
    <View style={styles.avatar}>
      {uri ? (
        <Image source={{ uri }} style={styles.avatarImg} contentFit="cover" />
      ) : (
        <MaterialCommunityIcons name="racing-helmet" size={28} color="#fff" />
      )}
    </View>
  );
}

function History({ view }: { view: TrackingView | undefined }) {
  if (!view?.history.length) {
    return <Text style={styles.historyEmpty}>Aucune étape enregistrée pour l’instant.</Text>;
  }
  return (
    <View style={{ gap: 10 }}>
      {[...view.history].reverse().map((item) => (
        <View key={item.id} style={styles.historyRow}>
          <View style={styles.historyDot} />
          <View style={{ flex: 1 }}>
            <Text style={styles.historyLabel}>{item.label ?? item.note ?? "Commande mise à jour"}</Text>
            {item.label && item.note ? (
              <Text style={styles.historyNote}>{item.note}</Text>
            ) : null}
          </View>
          <Text style={styles.historyTime}>
            {new Date(item.at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#fff" },
  header: {
    backgroundColor: BRAND.greenDeep,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 10,
    paddingBottom: 12,
    zIndex: 2,
  },
  headerBtn: { minWidth: 40, minHeight: 44, alignItems: "center", justifyContent: "center" },
  logo: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  logoImg: { width: 44, height: 44 },
  shopName: { color: "#fff", fontSize: 18, fontWeight: "800" },
  orderRef: { color: "rgba(255,255,255,0.85)", fontSize: 13, marginTop: 1 },
  mapLoading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#EEF1EC" },
  mapLoadingText: { color: MUTED, fontWeight: "600" },
  etaWrap: { position: "absolute", top: 14, left: 14, right: 90, gap: 8 },
  etaCard: {
    maxWidth: 300,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: "#fff",
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  etaLabel: { color: MUTED, fontSize: 12, fontWeight: "600" },
  etaLine: { marginTop: 2 },
  etaValue: { color: INK, fontSize: 24, fontWeight: "800" },
  etaDistance: { color: INK, fontSize: 14, fontWeight: "600" },
  stale: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FEF3C7",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  staleText: { color: "#92400E", fontSize: 11, fontWeight: "700" },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#fff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
  // Rétrécit jusqu'à la hauteur max de la feuille, puis défile.
  sheetScroll: {
    flexGrow: 0,
    flexShrink: 1,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  sheetBody: { paddingHorizontal: 18, paddingTop: 18 },
  stepRow: { flexDirection: "row" },
  stepCell: { flex: 1, alignItems: "center" },
  stepTrack: { flexDirection: "row", alignItems: "center", height: 48, alignSelf: "stretch" },
  stepLine: { flex: 1, height: 3, backgroundColor: LINE, borderRadius: 2 },
  stepLineOn: { backgroundColor: BRAND.green },
  stepDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  stepDotDone: { backgroundColor: BRAND.green },
  stepDotTodo: { backgroundColor: "#F3F4F6", borderWidth: 1, borderColor: LINE },
  stepDotActive: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: BRAND.greenDeep,
    borderWidth: 4,
    borderColor: "rgba(0,200,83,0.25)",
  },
  stepLabel: {
    alignSelf: "stretch",
    paddingHorizontal: 2,
    color: MUTED,
    fontSize: 12,
    textAlign: "center",
    marginTop: 6,
    fontWeight: "600",
  },
  stepLabelDone: { color: INK },
  failed: { color: "#B91C1C", fontWeight: "800", textAlign: "center", marginTop: 8 },
  divider: { height: 1, backgroundColor: LINE, marginVertical: 14 },
  riderRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: BRAND.green,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarImg: { width: 52, height: 52 },
  riderTitle: { color: INK, fontSize: 17, fontWeight: "800" },
  riderSub: { color: MUTED, fontSize: 14, marginTop: 2 },
  loss: { marginTop: 12, borderRadius: 14, padding: 12, backgroundColor: "#FEF3C7" },
  lossText: { color: "#78350F", fontSize: 13, lineHeight: 19, fontWeight: "600" },
  contactRow: { flexDirection: "row", gap: 10, marginTop: 12 },
  contactBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.08)",
    backgroundColor: "rgba(0,200,83,0.08)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  contactText: { fontSize: 14, fontWeight: "800", color: "#0B3D23" },
  callBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "rgba(0,200,83,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  confirm: {
    marginTop: 14,
    backgroundColor: BRAND.greenDeep,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  confirmText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  moreLink: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 12,
    minHeight: 32,
  },
  moreText: { flex: 1, color: BRAND.greenDeep, fontWeight: "700", textAlign: "center" },
  historyEmpty: { color: MUTED },
  historyRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  historyDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: BRAND.green, marginTop: 6 },
  historyLabel: { color: INK, fontWeight: "700" },
  historyNote: { color: MUTED, fontSize: 12, marginTop: 1 },
  historyTime: { color: MUTED, fontSize: 12 },
});
