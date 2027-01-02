import { useFenetre } from "@/components/layout/Colonne";
import { Modal } from "@/components/ui/Modal";
import { askConfirm } from "@/src/confirm";
import { coverOf } from "@/src/media";
import { variantLabel } from "@/src/variant";
import { OrderOptionsText } from "@/components/orders/OrderOptionsText";
import { OrderLotsText } from "@/components/orders/OrderLotsText";
import type { OrderLotLine } from "@/src/lots";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useMemo, useState } from "react";
import {
    ActivityIndicator,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ChangeCourierSheet } from "@/components/deliveries/ChangeCourierSheet";
import { CancelRequestCard } from "@/components/orders/CancelRequestCard";
import { ShopPicker, type ShopPickerShop } from "@/components/profile/ShopPicker";
import { HandoverSteps, useHandover } from "@/components/seller/HandoverSteps";
import {
  ParcelLabelSheet,
  type ParcelLabelOrder,
} from "@/components/seller/ParcelLabelSheet";
import { ShopMultiPicker } from "@/components/seller/ShopMultiPicker";
import { SettlementLines } from "@/components/seller/SettlementLines";
import { ShopOrdersBlock } from "@/components/seller/ShopOrdersBlock";
import { PagedMore } from "@/components/ui/PagedMore";
import { SheetReduce } from "@/components/ui/SheetReduce";
import { ShipButton } from "@/components/ui/ShipButton";
import { api, mediaUrl } from "@/src/api";
import { formatMoney } from "@/src/format";
import { useT } from "@/src/i18n";
import { lossText, lossTitle, type LossView } from "@/src/loss-view";
import {
    CANCEL_REASON_CODES,
    CANCEL_REASONS,
    isOrderCancellable,
    type CancelReasonCode,
} from "@/src/order-cancel";
import { orderStep } from "@/src/order-step";
import { statusLabel } from "@/src/orders";
import { useSession } from "@/src/session";
import type { Settlement } from "@/src/settlement";
import { isShipmentOpen, SHIPMENT_STATUS_LABEL, type ShipmentRef } from "@/src/shipments";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { usePaged } from "@/src/use-paged";
import { friendlyError } from "@/src/errors";
import { myShopsQuery } from "@/src/my-shops";
import { shopCan, type ShopTeamAccess } from "@/src/shop-roles";

type Shop = ShopPickerShop & ShopTeamAccess & { logoUrl?: string | null };
const EMPTY_SHOPS: Shop[] = [];
type ShopCount = { shopId: string; total: number; open: number };
/** Commandes montrées dans le bloc d'une boutique avant « Voir les… ». */
const PER_BLOCK = 3;
const EMPTY_ORDERS: VendorOrder[] = [];
/** Même liste que le compteur « en cours » du serveur. */
const OPEN_STATUSES = new Set([
  "PAID",
  "ASSIGNED",
  "FULFILLING",
  "OUT_FOR_DELIVERY",
  "READY_FOR_PICKUP",
  "AWAITING_CONFIRM",
]);
type VendorOrder = {
  id: string;
  shopId: string;
  status: string;
  totalCents: number;
  amountCents: number;
  productCents?: number;
  saleFeeCents?: number;
  saleFeeBps?: number;
  settlement?: Settlement | null;
  fulfillmentType: string;
  courierId?: string | null;
  courierPickedUpAt?: string | null;
  returnedAt?: string | null;
  returnDeclaredAt?: string | null;
  /** Absent : ancien serveur, sans accord à donner. */
  returnAuthorized?: boolean;
  /** Colis déclaré perdu ou abîmé par la société de livraison. */
  loss?: LossView | null;
  deliveryStage?: string | null;
  /** Collecte entre boutiques : un livreur porte ce colis à la boutique qui expédie. */
  collectMissionId?: string | null;
  deliveryCommune: string | null;
  deliveryAddress: string | null;
  contactPhone: string | null;
  optionColor?: string | null;
  optionSize?: string | null;
  /** Accompagnements, suppléments et instructions du client. */
  selectedOptions?: unknown;
  buyerNote?: string | null;
  /** Lots vendus (numéro, péremption) : traçabilité. */
  lots?: OrderLotLine[];
  product: { title: string; images: string[] };
  buyer: { name: string; phone: string | null };
  courier: {
    id: string;
    name: string;
    passportPhotoUrl?: string | null;
    company?: { legalName: string } | null;
    phone?: string | null;
    address?: string | null;
  } | null;
  pickupReceipt: {
    code: string;
    redeemedAt: string | null;
    scannedAt: string | null;
  } | null;
  handover?: {
    id: string;
    code: string;
    completedAt: string | null;
    /** Colis pour une autre ville : géré dans « Expéditions ». */
    shipment?: ShipmentRef | null;
  } | null;
};

export function SellerOrdersScreen() {
  const fenetre = useFenetre();
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const queryClient = useQueryClient();
  /** Boutiques choisies ; vide = toutes. */
  const [picked, setPicked] = useState<string[]>([]);
  /** Choix avant « Voir les… commandes » d'un bloc, pour y revenir. */
  const [before, setBefore] = useState<string[]>([]);
  const [scanInput, setScanInput] = useState("");
  const [cancelOrderId, setCancelOrderId] = useState<string | null>(null);
  const [changing, setChanging] = useState<{ id: string; title: string } | null>(null);
  const [cancelReason, setCancelReason] =
    useState<CancelReasonCode>("OUT_OF_STOCK");
  const [cancelNote, setCancelNote] = useState("");
  const [cancelBusy, setCancelBusy] = useState(false);
  const t = useT();
  const [labelOrder, setLabelOrder] = useState<ParcelLabelOrder | null>(null);

  const shopsQ = useQuery({
    // Avec les boutiques d'équipe dont le rôle voit les commandes.
    ...myShopsQuery<{ shops?: Shop[]; isPlatformOwner?: boolean }>(token, { team: true }),
    enabled: Boolean(token),
  });
  const shops = useMemo(
    () => (shopsQ.data?.shops ?? EMPTY_SHOPS).filter((shop) => shopCan(shop, "orders.read")),
    [shopsQ.data?.shops],
  );
  const platform = Boolean(shopsQ.data?.isPlatformOwner);
  const chosen = picked.length
    ? shops.filter((shop) => picked.includes(shop.id))
    : shops;
  // Une seule boutique : liste simple. Plusieurs : un bloc par boutique.
  const activeShopId = chosen.length === 1 ? chosen[0].id : "";
  const scope =
    activeShopId ||
    (chosen.length === 0
      ? ""
      : picked.length
        ? chosen.map((shop) => shop.id).sort().join(",")
        : "all");

  const ordersQ = useQuery({
    queryKey: ["seller-orders", token ?? "guest", scope],
    enabled: Boolean(token && scope),
    queryFn: () =>
      api<{ orders?: VendorOrder[]; shopCounts?: ShopCount[] }>(
        `/api/orders?shopId=${encodeURIComponent(scope)}&status=all`,
      ),
  });

  const orders = ordersQ.data?.orders ?? EMPTY_ORDERS;
  const handover = useHandover();
  const paged = usePaged(orders, `${scope}-${orders.length}`);

  // Blocs : d'abord les boutiques qui ont des commandes en cours, puis la plus
  // récemment active (les commandes arrivent déjà de la plus récente).
  const blocks = useMemo(() => {
    const byShop = new Map<string, VendorOrder[]>();
    for (const order of orders) {
      const list = byShop.get(order.shopId);
      if (list) list.push(order);
      else byShop.set(order.shopId, [order]);
    }
    const recency = new Map([...byShop.keys()].map((id, index) => [id, index]));
    const counts = new Map(
      (ordersQ.data?.shopCounts ?? []).map((row) => [row.shopId, row]),
    );
    return shops
      .filter((shop) =>
        picked.length ? picked.includes(shop.id) : counts.has(shop.id),
      )
      .map((shop) => {
        const list = byShop.get(shop.id) ?? EMPTY_ORDERS;
        const isOpen = (order: VendorOrder) => OPEN_STATUSES.has(order.status);
        return {
          shop,
          open: counts.get(shop.id)?.open ?? 0,
          total: counts.get(shop.id)?.total ?? 0,
          preview: [...list.filter(isOpen), ...list.filter((o) => !isOpen(o))].slice(
            0,
            PER_BLOCK,
          ),
        };
      })
      .sort(
        (a, b) =>
          Number(b.open > 0) - Number(a.open > 0) ||
          (recency.get(a.shop.id) ?? Infinity) - (recency.get(b.shop.id) ?? Infinity) ||
          0,
      );
  }, [orders, ordersQ.data?.shopCounts, picked, shops]);
  const pagedBlocks = usePaged(blocks, `${scope}-${blocks.length}`, 8);

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["seller-orders"] });
  }

  function closeHandover() {
    // Code refusé : on le garde, il suffit souvent de corriger une lettre.
    if (handover.phase.kind !== "error") setScanInput("");
    handover.reset();
  }

  async function setStatus(orderId: string, status: string) {
    try {
      await api(`/api/orders/${orderId}/events`, {
        method: "POST",
        body: JSON.stringify({ status }),
      });
      showToast(statusLabel(status), "success");
      await refresh();
    } catch (cause) {
      showToast(cause instanceof Error ? friendlyError(cause) : "Échec", "error");
    }
  }

  /** Le livreur ne rapporte pas un colis sans l'accord de la boutique. */
  async function authorizeReturn(orderId: string) {
    try {
      await api(`/api/orders/${orderId}/authorize-return`, { method: "POST" });
      showToast("Retour autorisé : le livreur est prévenu", "success");
      await refresh();
    } catch (cause) {
      showToast(cause instanceof Error ? friendlyError(cause) : "Échec", "error");
    }
  }

  /** La boutique atteste qu'elle a repris le colis : le livreur ne peut pas le faire seul. */
  async function confirmReturn(orderId: string) {
    const sure = await askConfirm({
      title: "Retour du colis",
      message: "Vous avez bien le colis en main ?",
      confirmLabel: "Oui, je l'ai",
      cancelLabel: "Non",
      destructive: false,
    });
    if (!sure) return;
    try {
      await api(`/api/orders/${orderId}/confirm-return`, { method: "POST" });
      showToast("Retour confirmé", "success");
      await refresh();
    } catch (cause) {
      showToast(cause instanceof Error ? friendlyError(cause) : "Échec", "error");
    }
  }

  async function assignCourier(orderId: string) {
    try {
      const data = await api<{
        eta?: { etaText: string; distanceKm: number; pickupKm?: number };
        order?: { courier?: { name: string; address?: string | null } | null };
      }>(`/api/orders/${orderId}/assign-courier`, {
        method: "POST",
        body: JSON.stringify({ auto: true }),
      });
      const who = data.order?.courier?.name ?? "Livreur";
      showToast(
        data.eta
          ? data.eta.pickupKm != null
            ? `${who} · à ${data.eta.pickupKm} km du Business · livraison ≈ ${data.eta.etaText}`
            : `${who} · ${data.eta.distanceKm} km · ETA ${data.eta.etaText}`
          : `${who} assigné`,
        "success",
      );
      await refresh();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Assignation impossible",
        "error",
      );
    }
  }

  async function vendorCancel() {
    if (!cancelOrderId) return;
    setCancelBusy(true);
    try {
      const data = await api<{ message?: string }>(
        `/api/orders/${cancelOrderId}/vendor-cancel`,
        {
          method: "POST",
          pin: { title: "Rembourser le client", amounts: [] },
          body: JSON.stringify({
            reason: cancelReason,
            note: cancelNote.trim() || undefined,
          }),
        },
      );
      showToast(
        data.message ?? "Commande annulée — client remboursé",
        "success",
      );
      setCancelOrderId(null);
      setCancelNote("");
      setCancelReason("OUT_OF_STOCK");
      await refresh();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Annulation impossible",
        "error",
      );
    } finally {
      setCancelBusy(false);
    }
  }

  /** Une commande, dans la liste simple comme dans le bloc d'une boutique. */
  function renderOrder(o: VendorOrder) {
    const redeemed = Boolean(o.pickupReceipt?.redeemedAt);
    const awaitingClient =
      o.status === "AWAITING_CONFIRM" ||
      Boolean(o.pickupReceipt?.scannedAt && !redeemed);
    // Le livreur a le colis : annulation après son retour seulement.
    const withCourier = Boolean(o.courierPickedUpAt && !o.returnedAt);
    // Rôle dans la boutique : gérer (livreur, étiquette, retour), annuler, expéditions (propriétaire).
    const access = shops.find((x) => x.id === o.shopId);
    const manage = shopCan(access, "orders.manage");
    const mayCancel = shopCan(access, "orders.cancel");
    const owns = shopCan(access, "owner");
    const canCancel = mayCancel && !withCourier && isOrderCancellable(
      o.status,
      o.pickupReceipt?.redeemedAt,
      o.pickupReceipt?.scannedAt,
    );
    const cover = coverOf(o.product.images);
    const shipment = o.handover?.shipment;
    const shipping = Boolean(shipment && isShipmentOpen(shipment.status));
    const failed = withCourier && o.deliveryStage === "DELIVERY_FAILED";
    const askedBack = manage && failed && !shipment && Boolean(o.returnDeclaredAt) && o.returnAuthorized === false;
    const delivering = manage && o.fulfillmentType === "DELIVERY" && !redeemed && !awaitingClient && !shipment && !o.loss;
    return (
      <View
        key={o.id}
        style={[
          styles.card,
          { backgroundColor: c.card, borderColor: HAIRLINE },
        ]}
      >
        <View style={{ flexDirection: "row", gap: 10 }}>
          {cover ? (
            <Image
              source={{ uri: cover }}
              style={styles.thumb}
              contentFit="cover"
            />
          ) : (
            <View
              style={[
                styles.thumb,
                { backgroundColor: "rgba(127,127,140,0.2)" },
              ]}
            />
          )}
          <View style={{ flex: 1, gap: 2 }}>
            <Text
              style={{ color: c.text, fontWeight: "800" }}
              numberOfLines={1}
            >
              {o.product.title}
            </Text>
            {variantLabel(o) ? (
              <Text style={{ color: c.text, fontSize: 12, fontWeight: "700" }} numberOfLines={1}>{variantLabel(o)}</Text>
            ) : null}
            <OrderOptionsText options={o.selectedOptions} buyerNote={o.buyerNote} />
            <OrderLotsText lots={o.lots} />
            <Text style={{ color: c.textMuted, fontSize: 11 }}>
              {o.buyer.name} ·{" "}
              {o.contactPhone || o.buyer.phone || "—"}
            </Text>
            <Text style={{ color: c.textMuted, fontSize: 11 }}>
              {statusLabel(orderStep(o))} · {shipment ? "Envoi vers une autre ville" : o.fulfillmentType === "DELIVERY" ? "Livraison" : "Retrait Business"} ·{" "}
              {formatMoney(o.totalCents || o.amountCents)}
            </Text>
            {o.settlement ? <SettlementLines settlement={o.settlement} /> : null}
            {shipment && shipping ? (
              <Text style={{ color: c.primary, fontSize: 11, fontWeight: "700" }}>
                {SHIPMENT_STATUS_LABEL[shipment.status]}
              </Text>
            ) : null}
            {awaitingClient ? (
              <Text style={{ color: "#FBBF24", fontSize: 11 }}>
                Remis : le client doit confirmer dans Kuetu Shop
              </Text>
            ) : null}
            {o.loss ? (
              <Text style={{ color: "#f59e0b", fontSize: 11, fontWeight: "700" }}>
                {lossTitle(o.loss)}. {lossText(o.loss, "SHOP")}
              </Text>
            ) : null}
            {failed ? (
              <Text style={{ color: "#f59e0b", fontSize: 11, fontWeight: "700" }}>
                {shipment
                  ? "Livraison échouée : le colis revient au point de retrait, qui confirmera l’avoir reçu"
                  : askedBack
                    ? "Le livreur demande à rapporter le colis"
                    : o.returnDeclaredAt
                      ? "Retour autorisé : confirmez quand vous avez le colis en main"
                      : "Livraison échouée : le livreur a encore le colis"}
              </Text>
            ) : null}
            {redeemed ? (
              <Text style={{ color: c.emerald, fontSize: 11 }}>
                Remis et confirmé par le client
              </Text>
            ) : null}
            {o.courier ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                {o.courier.passportPhotoUrl ? (
                  <Image
                    source={{ uri: mediaUrl(o.courier.passportPhotoUrl) ?? undefined }}
                    style={{ width: 40, height: 40, borderRadius: 20 }}
                    accessibilityLabel={`Photo de ${o.courier.name}`}
                  />
                ) : null}
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.emerald, fontSize: 11 }}>
                    Livreur: {o.courier.name}
                    {o.courier.phone ? ` · ${o.courier.phone}` : ""}
                  </Text>
                  {o.courier.company ? (
                    <Text style={{ color: c.textMuted, fontSize: 11 }}>{o.courier.company.legalName}</Text>
                  ) : null}
                  {o.loss ? null : (
                    <Text style={{ color: c.textMuted, fontSize: 10 }}>Vérification facultative : seul le scan du QR libère le colis.</Text>
                  )}
                </View>
              </View>
            ) : null}
          </View>
        </View>
        <View style={styles.actions}>
          {askedBack ? (
            <Pressable
              onPress={() => void authorizeReturn(o.id)}
              style={[styles.chip, { backgroundColor: c.primary }]}
              accessibilityRole="button"
            >
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 11 }}>Autoriser le retour</Text>
            </Pressable>
          ) : null}
          {manage && failed && !shipment ? (
            <Pressable
              onPress={() => confirmReturn(o.id)}
              style={[styles.chip, askedBack ? { borderColor: HAIRLINE } : { backgroundColor: c.primary }]}
              accessibilityRole="button"
            >
              <Text style={{ color: askedBack ? c.text : "#fff", fontWeight: "800", fontSize: 11 }}>
                J’ai reçu le retour
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => router.push(`/orders/${o.id}` as Href)}
            style={[styles.chip, { borderColor: HAIRLINE }]}
          >
            <Text
              style={{
                color: c.text,
                fontWeight: "700",
                fontSize: 11,
              }}
            >
              Suivi
            </Text>
          </Pressable>
          {shipment && owns ? (
            <Pressable
              onPress={() => router.push(`/shops/shipments?id=${shipment.id}` as Href)}
              accessibilityRole="button"
              style={[styles.chip, shipping ? { backgroundColor: c.primary } : { borderColor: HAIRLINE }]}
            >
              <Text style={{ color: shipping ? c.primaryForeground : c.text, fontWeight: "700", fontSize: 11 }}>
                Expédition
              </Text>
            </Pressable>
          ) : null}
          {manage && shipment && shipping && o.collectMissionId ? (
            <Pressable
              onPress={() =>
                setLabelOrder({
                  id: o.id,
                  productTitle: o.product.title,
                  shopName: shops.find((x) => x.id === o.shopId)?.name,
                })
              }
              style={[styles.chip, { backgroundColor: "#00C853" }]}
            >
              <Text style={{ color: "#04281c", fontWeight: "700", fontSize: 11 }}>
                {t("parcelLabelAction")} (collecte)
              </Text>
            </Pressable>
          ) : null}
          {delivering ? (
            <>
              {/* ShipDelivery : étiquette scannée par le livreur au retrait. */}
              <Pressable
                onPress={() =>
                  setLabelOrder({
                    id: o.id,
                    productTitle: o.product.title,
                    shopName: shops.find((x) => x.id === o.shopId)?.name,
                  })
                }
                style={[styles.chip, { backgroundColor: "#00C853" }]}
              >
                <Text
                  style={{
                    color: "#04281c",
                    fontWeight: "700",
                    fontSize: 11,
                  }}
                >
                  {t("parcelLabelAction")}
                </Text>
              </Pressable>
              {/* Colis chez le livreur : seule une remise en main propre le fait changer de mains. */}
              {withCourier ? null : (
                <>
                  <Pressable
                    onPress={() => void assignCourier(o.id)}
                    style={[
                      styles.chip,
                      { backgroundColor: "rgba(127,127,140,0.14)" },
                    ]}
                  >
                    <Text
                      style={{
                        color: c.text,
                        fontWeight: "700",
                        fontSize: 11,
                      }}
                    >
                      Auto-livreur
                    </Text>
                  </Pressable>
                  {/* Livreurs proches classés par le serveur, avec la distance. */}
                  <Pressable
                    onPress={() => setChanging({ id: o.id, title: o.product.title })}
                    style={[styles.chip, styles.changeChip, { borderColor: c.primary }]}
                    accessibilityRole="button"
                  >
                    <Ionicons name="swap-horizontal" size={13} color={c.primary} />
                    <Text style={{ color: c.primary, fontWeight: "800", fontSize: 11 }}>
                      {o.courier ? "Changer de livreur" : "Choisir le livreur"}
                    </Text>
                  </Pressable>
                </>
              )}
            </>
          ) : null}
          {canCancel ? (
            <Pressable
              onPress={() => setCancelOrderId(o.id)}
              style={[
                styles.chip,
                { borderColor: "rgba(255,69,58,0.4)" },
              ]}
            >
              <Text
                style={{
                  color: "#FF453A",
                  fontWeight: "700",
                  fontSize: 11,
                }}
              >
                Annuler
              </Text>
            </Pressable>
          ) : null}
        </View>
        {/* Colis parti ou déjà remis : l'annulation se demande à Kuetu Shop. */}
        {mayCancel && !canCancel && o.status !== "CANCELLED" && o.status !== "REFUNDED" ? (
          <CancelRequestCard orderId={o.id} lazy={!withCourier} />
        ) : null}
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 12,
          paddingBottom: insets.bottom + 32,
          paddingHorizontal: 16,
          gap: 12,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <IconBackButton color={c.text} />
        <View>
          <Text style={[styles.title, { color: c.text }]}>
            Commandes Business
          </Text>
          <Text style={[styles.lead, { color: c.textMuted }]}>
            Scan QR / code pour confirmer la remise
          </Text>
        </View>

        {!token ? (
          <Pressable
            style={[styles.primary, { backgroundColor: c.primary }]}
            onPress={openAuth}
          >
            <Text style={[styles.primaryText, { color: c.primaryForeground }]}>
              Se connecter
            </Text>
          </Pressable>
        ) : (
          <>
            <View
              style={[
                styles.scanCard,
                {
                  backgroundColor: `${c.primary}18`,
                  borderColor: `${c.primary}55`,
                },
              ]}
            >
              <Text
                style={{ color: c.primary, fontWeight: "800", fontSize: 12 }}
              >
                Valider une remise
              </Text>
              <ShipButton
                label="Scanner le QR du client"
                icon="qr-code"
                onPress={() =>
                  router.push(
                    `/shops/scan?shop=${encodeURIComponent(scope)}` as Href,
                  )
                }
              />
              <Text style={{ color: c.textMuted, fontSize: 12 }}>
                Ou saisis le code écrit sous le QR :
              </Text>
              <View style={styles.codeRow}>
                <TextInput
                  value={scanInput}
                  onChangeText={setScanInput}
                  placeholder="CS-AB12CD"
                  placeholderTextColor={c.textMuted}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  returnKeyType="go"
                  onSubmitEditing={() => handover.submit(scanInput, "typed")}
                  accessibilityLabel="Code de remise"
                  style={[
                    styles.input,
                    styles.codeInput,
                    { color: c.text, backgroundColor: c.card },
                  ]}
                />
                <ShipButton
                  label="Valider"
                  variant="green"
                  disabled={!scanInput.trim() || ordersQ.isLoading}
                  onPress={() => handover.submit(scanInput, "typed")}
                />
              </View>
              <Text style={{ color: c.textMuted, fontSize: 10 }}>
                Après confirmation, le client ne peut plus demander de
                remboursement.
              </Text>
            </View>

            {shops.length > 1 ? (
              <ShopMultiPicker
                shops={shops}
                value={picked}
                onChange={(ids) => {
                  setBefore([]);
                  setPicked(ids);
                }}
                allLabel={platform ? "Tous les Business" : "Tous mes Business"}
                showOwner={platform}
              />
            ) : (
              <ShopPicker
                shops={shops}
                value={activeShopId}
                onChange={(id) => setPicked([id])}
              />
            )}
            {activeShopId && shops.length > 1 ? (
              <Pressable
                onPress={() => {
                  setPicked(before);
                  setBefore([]);
                }}
                style={styles.allLink}
                accessibilityRole="button"
              >
                <Ionicons name="chevron-back" size={16} color={c.textMuted} />
                <Text style={[styles.allLinkText, { color: c.text }]}>
                  {before.length > 0
                    ? `Retour aux ${before.length} Business choisis`
                    : platform
                      ? "Tous les Business"
                      : "Tous mes Business"}
                </Text>
              </Pressable>
            ) : null}

            {shopsQ.isLoading || ordersQ.isLoading ? (
              <ActivityIndicator color={c.primary} style={{ marginTop: 16 }} />
            ) : shopsQ.isError || ordersQ.isError ? (
              <View style={styles.state}>
                <Text style={[styles.stateText, { color: c.textMuted }]}>
                  {friendlyError(
                    ordersQ.error ?? shopsQ.error,
                    "Commandes impossibles à charger.",
                  )}
                </Text>
                <ShipButton
                  label="Réessayer"
                  variant="ghost"
                  onPress={() =>
                    void (shopsQ.isError ? shopsQ.refetch() : ordersQ.refetch())
                  }
                />
              </View>
            ) : shops.length === 0 ? (
              <View style={styles.state}>
                <Text style={[styles.stateText, { color: c.textMuted }]}>
                  Tu n’as pas encore de Business.
                </Text>
                <ShipButton
                  label="Ouvrir mon Business"
                  onPress={() => router.push("/shops/new" as Href)}
                />
              </View>
            ) : !activeShopId && blocks.length > 0 ? (
              <>
                {pagedBlocks.visible.map(({ shop, open, total, preview }) => (
                  <ShopOrdersBlock
                    key={shop.id}
                    name={shop.name}
                    ownerName={platform ? shop.owner?.name : null}
                    logoUrl={shop.logoUrl}
                    open={open}
                    total={total}
                    onSeeAll={
                      total > preview.length
                        ? () => {
                            setBefore(picked);
                            setPicked([shop.id]);
                          }
                        : undefined
                    }
                  >
                    {preview.map(renderOrder)}
                  </ShopOrdersBlock>
                ))}
                <PagedMore
                  hasMore={pagedBlocks.hasMore}
                  remaining={pagedBlocks.remaining}
                  onMore={pagedBlocks.more}
                />
              </>
            ) : orders.length === 0 ? (
              <Text
                style={{
                  color: c.textMuted,
                  textAlign: "center",
                  paddingVertical: 28,
                }}
              >
                Aucune commande
              </Text>
            ) : (
              <>
                {paged.visible.map(renderOrder)}
                <PagedMore
                  hasMore={paged.hasMore}
                  remaining={paged.remaining}
                  onMore={paged.more}
                />
              </>
            )}
          </>
        )}
      </ScrollView>

      <ChangeCourierSheet
        orderId={changing?.id ?? null}
        title={changing?.title}
        onClose={() => setChanging(null)}
      />

      <Modal
        visible={Boolean(cancelOrderId)}
        transparent
        animationType="fade"
        onRequestClose={() => setCancelOrderId(null)}
      >
        <View style={styles.modalWrap}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setCancelOrderId(null)}
          />
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: c.sheet,
                paddingBottom: insets.bottom + 16,
              },
              fenetre.feuille,
            ]}
          >
            <SheetReduce onPress={() => setCancelOrderId(null)} />
            <Text style={[styles.title, { color: c.text, fontSize: 18 }]}>
              Annuler la commande
            </Text>
            <Text style={{ color: c.textMuted, fontSize: 12, marginBottom: 8 }}>
              Le client sera remboursé et recevra un message d’excuse.
            </Text>
            <View style={styles.actions}>
              {CANCEL_REASON_CODES.map((code) => {
                const on = cancelReason === code;
                return (
                  <Pressable
                    key={code}
                    onPress={() => setCancelReason(code)}
                    style={[
                      styles.chip,
                      on
                        ? { backgroundColor: c.primary }
                        : { backgroundColor: "rgba(127,127,140,0.14)" },
                    ]}
                  >
                    <Text
                      style={{
                        color: on ? c.primaryForeground : c.textMuted,
                        fontWeight: "700",
                        fontSize: 11,
                      }}
                    >
                      {CANCEL_REASONS[code].label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput
              value={cancelNote}
              onChangeText={setCancelNote}
              placeholder="Précision optionnelle"
              placeholderTextColor={c.textMuted}
              multiline
              style={[
                styles.input,
                styles.area,
                { color: c.text, backgroundColor: "rgba(127,127,140,0.12)" },
              ]}
            />
            <Pressable
              disabled={cancelBusy}
              onPress={() => void vendorCancel()}
              style={[styles.primary, { backgroundColor: "#FF453A" }]}
            >
              <Text style={[styles.primaryText, { color: "#fff" }]}>
                {cancelBusy ? "…" : "Annuler & rembourser"}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      <Modal
        visible={handover.phase.kind !== "idle"}
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => {
          if (handover.phase.kind !== "checking") closeHandover();
        }}
      >
        <HandoverSteps
          handover={handover}
          againLabel="Commande suivante"
          onAgain={closeHandover}
          onSeeOrder={(id) => {
            closeHandover();
            router.push(`/orders/${id}` as Href);
          }}
          onClose={closeHandover}
        />
      </Modal>
      <ParcelLabelSheet order={labelOrder} onClose={() => setLabelOrder(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingRight: 16,
  },
  backText: {
    fontWeight: "700",
    includeFontPadding: false,
    paddingRight: 12,
    flexShrink: 0,
  },
  title: { fontSize: 26, fontWeight: "800" },
  lead: { fontSize: 12, marginTop: 4 },
  scanCard: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  input: {
    borderRadius: 12,
    minHeight: 44,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  allLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 40,
  },
  allLinkText: { flex: 1, fontSize: 13, fontWeight: "700" },
  state: { gap: 14, paddingVertical: 24 },
  stateText: { fontSize: 14, lineHeight: 20, textAlign: "center" },
  codeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  codeInput: { flex: 1 },
  area: { minHeight: 80, textAlignVertical: "top", marginVertical: 8 },
  card: { borderRadius: 16, borderWidth: 1, padding: 12, gap: 10 },
  thumb: { width: 48, height: 48, borderRadius: 12 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "transparent",
    paddingHorizontal: 10,
    minHeight: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  changeChip: { flexDirection: "row", gap: 4 },
  primary: {
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
  },
  primaryText: { fontWeight: "800" },
  modalWrap: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
  },
});
