import { orderStep, type OrderStep } from "@/src/order-step";
import type { WeightEstimate } from "@/src/product-measures";
import { SHIPMENT_SHORT_LABEL, type OrderShipment, type ShipmentRef } from "@/src/shipments";
import type { OrderLotLine } from "@/src/lots";

export { isTransitStepActive } from "@/src/order-step";

export type FulfillmentType = "PICKUP" | "DELIVERY";

export type CheckoutTicket = {
  id: string;
  shopId: string;
  shopName: string;
  code: string;
  qrPayload: string;
  orderIds: string[];
  itemCount: number;
};

export type CheckoutResult = {
  orders?: {
    id: string;
    fulfillmentType?: string;
    courierId?: string | null;
  }[];
  tickets?: CheckoutTicket[];
  checkoutId?: string;
  balanceCents?: number;
  count?: number;
};

export type OrderCourier = {
  id: string;
  name?: string | null;
  phone?: string | null;
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
  lastLat?: number | null;
  lastLng?: number | null;
};

export type PickupReceipt = {
  code: string;
  qrPayload: string;
  scannedAt?: string | null;
  redeemedAt?: string | null;
};

export type DeliveryEvent = {
  id: string;
  status: string;
  note?: string | null;
  createdAt: string;
};

export type OrderDetail = {
  optionColor?: string | null;
  optionSize?: string | null;
  /** Accompagnements, suppléments (figés à l'achat) et instructions du client. */
  selectedOptions?: unknown;
  buyerNote?: string | null;
  /** Lots vendus (numéro, péremption) : traçabilité. */
  lots?: OrderLotLine[];
  id: string;
  status: string;
  escrowReleasedAt?: string | null;
  productCents?: number;
  shippingCents?: number;
  totalCents?: number;
  amountCents?: number;
  fulfillmentType: FulfillmentType;
  deliveryStage?: string | null;
  courierId?: string | null;
  courierPickedUpAt?: string | null;
  deliveryAddress?: string | null;
  deliveryCommune?: string | null;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  courierDistanceKm?: number | null;
  etaMinutes?: number | null;
  etaAt?: string | null;
  proximityNotifiedAt?: string | null;
  product: { title: string; images: string[] };
  shop: { id: string; name: string };
  courier?: OrderCourier | null;
  pickupReceipt?: PickupReceipt | null;
  /** Acheteur seulement : panier payé (facture et QR uniques). */
  checkoutId?: string | null;
  handover?: {
    id: string;
    code: string;
    qrPayload: string;
    completedAt?: string | null;
    orders?: {
      id: string;
      status: string;
      product: { title: string; images: string[] };
      pickupReceipt?: {
        scannedAt?: string | null;
        redeemedAt?: string | null;
      } | null;
    }[];
  } | null;
  deliveryEvents?: DeliveryEvent[];
  /** Indicatif : calculé d’après le poids déclaré des articles. */
  estimatedWeight?: WeightEstimate;
  /** Colis envoyé vers une autre ville : remplace le livreur et le QR. */
  shipment?: OrderShipment | null;
  buyerId?: string;
  /** Remboursement après remise décidé par l'équipe Kwetu Shop. */
  supportRefund?: {
    status: string;
    refundCents: number;
    shippingRefundCents: number;
    /** Montrée à la boutique seulement. */
    sellerDueCents: number | null;
    currency: string;
    dueDeadline: string | null;
  } | null;
};

export type OrderListItem = {
  optionColor?: string | null;
  optionSize?: string | null;
  id: string;
  status: string;
  fulfillmentType?: FulfillmentType;
  deliveryStage?: string | null;
  courierId?: string | null;
  totalCents?: number;
  amountCents?: number;
  product?: { title?: string; images?: string[] };
  shop?: { name?: string };
  handover?: { id: string; code?: string; shipment?: ShipmentRef | null } | null;
  pickupReceipt?: PickupReceipt | null;
  courier?: OrderCourier | null;
};

/** Étape de l'envoi vers une autre ville, tant que la commande est en cours. */
export const shipmentStep = (order: OrderListItem) =>
  ["PAID", "OUT_FOR_DELIVERY"].includes(order.status) ? order.handover?.shipment?.status : undefined;

/** C'est au client d'agir : accepter le transport, retirer le colis ou confirmer la réception. */
export const needsBuyer = (order: OrderListItem) =>
  order.status === "AWAITING_CONFIRM" || ["QUOTED", "ARRIVED", "AT_PARTNER"].includes(shipmentStep(order) ?? "");

export function orderStepLabel(order: OrderListItem) {
  const step = shipmentStep(order);
  return step ? SHIPMENT_SHORT_LABEL[step] : statusLabel(orderStep(order));
}

/** Mêmes mots que le site : shop/src/lib/i18n/dictionaries.ts (`orderStatus`). */
const STATUS_LABEL: Record<OrderStep, string> = {
  PAID: "Payé et bloqué",
  ASSIGNED: "Livreur assigné",
  FULFILLING: "Préparation",
  OUT_FOR_DELIVERY: "En route",
  READY_FOR_PICKUP: "Prêt au retrait",
  AWAITING_CONFIRM: "Réception à confirmer",
  PICKED_UP: "Retiré",
  DELIVERED: "Livré",
  FAILED: "Échoué",
  REFUNDED: "Remboursé",
  CANCELLED: "Annulé",
  COURIER_TO_SHOP: "Livreur vers la boutique",
  COLLECTED: "Colis récupéré",
  NEAR: "Livreur proche",
  ARRIVED: "Livreur arrivé",
  RETURNED: "Retourné à la boutique",
  OTHER: "En cours",
};

/** Un statut ou une étape, en mots. Inconnu : « En cours », jamais le code. */
export function statusLabel(status: string) {
  return STATUS_LABEL[status as OrderStep] ?? STATUS_LABEL.OTHER;
}

export function isLiveTracking(order: OrderDetail) {
  return (
    order.fulfillmentType === "DELIVERY" &&
    Boolean(order.courier) &&
    order.status === "OUT_FOR_DELIVERY"
  );
}

export function isAwaitingConfirm(order: OrderDetail) {
  return (
    order.status === "AWAITING_CONFIRM" ||
    Boolean(order.pickupReceipt?.scannedAt && !order.pickupReceipt.redeemedAt)
  );
}

export type CheckoutHref =
  | "/orders"
  | { pathname: "/orders/[id]"; params: { id: string } }
  | { pathname: "/orders/ticket/[id]"; params: { id: string } }
  | { pathname: "/orders/checkout/[id]"; params: { id: string } };

export function checkoutPath(
  result: CheckoutResult,
  fulfillmentType: FulfillmentType,
): CheckoutHref {
  // Plusieurs boutiques : une seule facture, un seul QR.
  if (result.checkoutId && (result.tickets?.length ?? 0) > 1) {
    return { pathname: "/orders/checkout/[id]", params: { id: result.checkoutId } };
  }
  if (fulfillmentType === "DELIVERY" && result.orders?.[0]?.id) {
    return { pathname: "/orders/[id]", params: { id: result.orders[0].id } };
  }
  if (result.tickets?.[0]?.id) {
    return {
      pathname: "/orders/ticket/[id]",
      params: { id: result.tickets[0].id },
    };
  }
  if (result.orders?.[0]?.id) {
    return { pathname: "/orders/[id]", params: { id: result.orders[0].id } };
  }
  return "/orders";
}
