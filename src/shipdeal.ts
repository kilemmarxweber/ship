/**
 * ShipDeal 2.0 — précommande : types, libellés et appels API partagés par
 * le formulaire d'offre, la carte du fil, la page de paiement / suivi,
 * « Mes commandes » et l'espace vendeur.
 *
 * Règles (le serveur décide, l'app n'affiche que ce qu'il permet) :
 * - précommande réservée aux boutiques vérifiées (KYC vendeur approuvé)
 *   et activées par l'équipe Kuetu Shop ;
 * - le produit est payé à l'avance ; la boutique vérifiée reçoit aussitôt le
 *   prix net (commission déduite) sur son portefeuille vendeur pour préparer
 *   la commande. Annulation ou produit indisponible : cette avance est reprise
 *   et le client est remboursé en entier (refusé tant que le portefeuille du
 *   vendeur ne la couvre pas : SELLER_FUNDS_INSUFFICIENT) ;
 * - la date de disponibilité est une estimation, jamais une garantie ;
 * - retrait ou livraison se choisit quand le colis est prêt ; la livraison
 *   est chiffrée à ce moment et payée à part.
 */
import type { PinContext } from "@/src/wallet-pin-prompt";
import { api } from "@/src/api";
import type { ShopKind } from "@/src/shop-words";
import { formatBirthDateInput } from "@/src/birth-date";

export type ShipDealMode = "IN_STOCK" | "PREORDER";

export type PreorderStage =
  | "SUPPLY_PENDING"
  | "SUPPLYING"
  | "PARTIALLY_RECEIVED"
  | "RECEIVED"
  | "READY"
  | "DELIVERY_REQUESTED"
  | "DELIVERY_FEE_PENDING"
  | "FULFILLMENT_SELECTED"
  | "COMPLETED"
  | "UNAVAILABLE"
  | "CANCEL_REQUESTED"
  | "CANCELLED"
  | "REFUNDED";

export type PreorderFulfillment = {
  id: string;
  type: "PICKUP" | "DELIVERY";
  status: "REQUESTED" | "QUOTED" | "CONFIRMED" | "REFUSED" | "CANCELLED";
  deliveryAddress?: string | null;
  deliveryCity?: string | null;
  deliveryCommune?: string | null;
  contactPhone?: string | null;
  feeCents: number | null;
  currency?: string | null;
  quotedAt?: string | null;
  confirmedAt?: string | null;
  orderId?: string | null;
  createdAt?: string;
};

/** Offre complète (`GET /api/shipdeals/token/:token`, liste acheteur). */
export type ShipDealDetail = {
  id: string;
  token: string;
  status: string;
  publicPriceCents: number;
  negotiatedCents: number;
  discountCents: number;
  discountPercent: number;
  quantity: number;
  shippingCents: number;
  totalCents: number;
  currency: string;
  note: string | null;
  expiresAt: string | null;
  paidAt?: string | null;
  orderId: string | null;
  mode?: ShipDealMode;
  stage?: PreorderStage | null;
  optionColor?: string | null;
  optionSize?: string | null;
  allocatedQty?: number;
  estimatedReadyAt?: string | null;
  delayedAt?: string | null;
  delayReason?: string | null;
  readyAt?: string | null;
  completedAt?: string | null;
  cancelRequestedAt?: string | null;
  cancelReason?: string | null;
  refundedAt?: string | null;
  refundedCents?: number | null;
  /** Le prix net a déjà été versé à la boutique (montant réservé au vendeur). */
  sellerAdvanced?: boolean;
  /** Annulée, remboursement en attente que la boutique rende l'avance. */
  refundDueAt?: string | null;
  refundDueDeadline?: string | null;
  fulfillments?: PreorderFulfillment[];
  product: { id: string; title: string; images: string[] };
  shop: { id: string; name: string; verified: boolean; businessType?: ShopKind | null };
  display?: { exclusiveLabel: string; productLineCents?: number };
  createdAt?: string;
};

export function isPreorder(deal: { mode?: string | null } | null | undefined) {
  return deal?.mode === "PREORDER";
}

/** Demande de retrait / livraison en cours (la plus récente). */
export function activeFulfillment(deal: Pick<ShipDealDetail, "fulfillments">) {
  return (
    deal.fulfillments?.find(
      (row) =>
        row.status === "REQUESTED" ||
        row.status === "QUOTED" ||
        row.status === "CONFIRMED",
    ) ?? null
  );
}

export function variantLabel(deal: {
  optionColor?: string | null;
  optionSize?: string | null;
}) {
  return [deal.optionColor, deal.optionSize].filter(Boolean).join(" · ");
}

/** « 2026-12-24T… » → « 24/12/2026 » (date neutre, comme les notifications). */
export function etaLabel(iso: string | null | undefined) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const d = String(date.getUTCDate()).padStart(2, "0");
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${d}/${m}/${date.getUTCFullYear()}`;
}

/** Saisie « JJ/MM/AAAA » (même champ texte que la date de naissance). */
export const formatEtaInput = formatBirthDateInput;

/**
 * « 24/12/2026 » → ISO (midi UTC) si la date existe, est après aujourd'hui
 * et dans les 12 mois. Sinon null.
 */
export function etaInputIso(text: string, now = new Date()) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  if (!match) return null;
  const [day, month, year] = match.slice(1).map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12);
  if (date.getTime() <= today) return null;
  if (date.getTime() > today + 366 * 24 * 3600 * 1000) return null;
  return date.toISOString();
}

// ─── Libellés ───────────────────────────────────────────────────────

/** Étape vue par l'acheteur : titre court + ce qu'il doit savoir / faire. */
export const BUYER_STAGE: Record<PreorderStage, { label: string; hint: string }> = {
  SUPPLY_PENDING: {
    label: "Payée · approvisionnement à venir",
    hint: "Le vendeur va commander ton produit. Tu es prévenu à chaque étape.",
  },
  SUPPLYING: {
    label: "En approvisionnement",
    hint: "Ton produit est en cours d'approvisionnement.",
  },
  PARTIALLY_RECEIVED: {
    label: "Reçue en partie",
    hint: "Une partie de ta commande est arrivée. Le reste est attendu.",
  },
  RECEIVED: {
    label: "Arrivée · contrôle en cours",
    hint: "Ton produit est arrivé. Le Business le vérifie avant de te le remettre.",
  },
  READY: {
    label: "Colis prêt",
    hint: "Choisis le retrait au Business ou la livraison.",
  },
  DELIVERY_REQUESTED: {
    label: "Livraison demandée",
    hint: "Le Business calcule les frais de livraison. Rien n'est débité avant ton accord.",
  },
  DELIVERY_FEE_PENDING: {
    label: "Frais de livraison à accepter",
    hint: "Accepte les frais pour lancer la livraison, ou choisis le retrait.",
  },
  FULFILLMENT_SELECTED: {
    label: "Remise en cours",
    hint: "Suis ta commande de remise : QR de retrait ou livraison.",
  },
  COMPLETED: { label: "Terminée", hint: "Produit remis. Merci !" },
  UNAVAILABLE: {
    label: "Produit indisponible",
    hint: "Le vendeur n'a pas pu obtenir le produit : tu es remboursé.",
  },
  CANCEL_REQUESTED: {
    label: "Annulation demandée",
    hint: "Le vendeur doit accepter ou refuser ta demande.",
  },
  CANCELLED: { label: "Annulée", hint: "Le remboursement est en cours." },
  REFUNDED: { label: "Remboursée", hint: "Le prix payé est revenu dans ton portefeuille." },
};

/** Étape vue par le vendeur : ce qu'il doit faire ensuite. */
export const SELLER_STAGE: Record<PreorderStage, string> = {
  SUPPLY_PENDING: "À approvisionner",
  SUPPLYING: "En approvisionnement",
  PARTIALLY_RECEIVED: "Reçue en partie",
  RECEIVED: "À vérifier puis déclarer prête",
  READY: "Prête · en attente du client",
  DELIVERY_REQUESTED: "Livraison à chiffrer",
  DELIVERY_FEE_PENDING: "Frais envoyés au client",
  FULFILLMENT_SELECTED: "Remise en cours",
  COMPLETED: "Terminée",
  UNAVAILABLE: "Indisponible · remboursée",
  CANCEL_REQUESTED: "Annulation demandée",
  CANCELLED: "Annulée",
  REFUNDED: "Remboursée",
};

/** Frise acheteur : 5 jalons du parcours nominal. */
export const PREORDER_STEPS = ["Payée", "En route", "Arrivée", "Prête", "Remise"] as const;

export function preorderStep(stage: PreorderStage | null | undefined) {
  switch (stage) {
    case "SUPPLY_PENDING":
      return 0;
    case "SUPPLYING":
    case "PARTIALLY_RECEIVED":
      return 1;
    case "RECEIVED":
      return 2;
    case "READY":
    case "DELIVERY_REQUESTED":
    case "DELIVERY_FEE_PENDING":
      return 3;
    case "FULFILLMENT_SELECTED":
    case "COMPLETED":
      return 4;
    default:
      return -1;
  }
}

/** Étapes sorties du parcours (annulée, indisponible, remboursée). */
export function isExitStage(stage: PreorderStage | null | undefined) {
  return (
    stage === "UNAVAILABLE" ||
    stage === "CANCELLED" ||
    stage === "REFUNDED" ||
    stage === "CANCEL_REQUESTED"
  );
}

/** L'acheteur peut encore demander l'annulation (avant la remise). */
export function buyerCanRequestCancel(stage: PreorderStage | null | undefined) {
  return (
    stage === "SUPPLY_PENDING" ||
    stage === "SUPPLYING" ||
    stage === "PARTIALLY_RECEIVED" ||
    stage === "RECEIVED" ||
    stage === "READY" ||
    stage === "DELIVERY_REQUESTED" ||
    stage === "DELIVERY_FEE_PENDING"
  );
}

// ─── Options du formulaire d'offre (fil de discussion, côté vendeur) ──

export type OfferOptions = {
  colors: string[];
  sizes: string[];
  stock: number;
  preorder: {
    canPreorder: boolean;
    verified: boolean;
    block: "FEATURE_OFF" | "SHOP_NOT_VERIFIED" | "PILOT_OFF" | null;
    message: string | null;
  };
};

// ─── Espace vendeur ─────────────────────────────────────────────────

export type PreorderRow = {
  id: string;
  token: string;
  stage: PreorderStage | null;
  shopId: string;
  productId: string;
  quantity: number;
  allocatedQty: number;
  missingQty: number;
  negotiatedCents: number;
  totalCents: number;
  currency: string;
  optionColor: string | null;
  optionSize: string | null;
  paidAt: string | null;
  estimatedReadyAt: string | null;
  late: boolean;
  delayReason: string | null;
  readyAt: string | null;
  cancelReason: string | null;
  supplyId: string | null;
  orderId: string | null;
  /** Avance versée au vendeur (prix net), null tant qu'elle n'est pas versée. */
  sellerAdvanceCents?: number | null;
  sellerAdvanceFeeCents?: number | null;
  sellerAdvancedAt?: string | null;
  sellerAdvanceReclaimedAt?: string | null;
  /** Annulée alors que le portefeuille ne couvrait plus l'avance : à rendre avant refundDueDeadline. */
  refundDueAt?: string | null;
  refundDueDeadline?: string | null;
  refundDueSuspendedAt?: string | null;
  product: { id: string; title: string; images: string[] };
  buyer: { id: string; name: string | null; image: string | null };
  fulfillment: {
    id: string;
    type: "PICKUP" | "DELIVERY";
    status: string;
    feeCents: number | null;
    deliveryAddress: string | null;
    contactPhone: string | null;
    orderId: string | null;
  } | null;
};

/** Avance encore détenue par le vendeur (versée, pas reprise), en centimes. */
export function activeAdvanceCents(row: PreorderRow) {
  return row.sellerAdvancedAt && !row.sellerAdvanceReclaimedAt
    ? (row.sellerAdvanceCents ?? 0)
    : 0;
}

export type SupplyReceipt = {
  id: string;
  receivedQty: number;
  acceptedQty: number;
  damagedQty: number;
  missingQty: number;
  status: "PENDING_CHECK" | "VERIFIED";
  note: string | null;
  receivedAt: string;
  verifiedAt: string | null;
};

export type SupplyStatus =
  | "PLANNED"
  | "ORDERED"
  | "IN_TRANSIT"
  | "PARTIALLY_RECEIVED"
  | "RECEIVED"
  | "CANCELLED";

export type PreorderSupply = {
  id: string;
  shopId: string;
  productId: string;
  optionColor: string | null;
  optionSize: string | null;
  supplierName: string | null;
  note: string | null;
  expectedQty: number;
  receivedQty: number;
  acceptedQty: number;
  damagedQty: number;
  allocatedQty: number;
  releasedToStockQty: number;
  unallocatedQty: number;
  status: SupplyStatus;
  estimatedAt: string | null;
  product: { id: string; title: string; images: string[] };
  linkedDeals: number;
  receipts: SupplyReceipt[];
};

export const SUPPLY_STATUS: Record<SupplyStatus, string> = {
  PLANNED: "Prévu",
  ORDERED: "Commandé",
  IN_TRANSIT: "En route",
  PARTIALLY_RECEIVED: "Reçu en partie",
  RECEIVED: "Reçu",
  CANCELLED: "Annulé",
};

export function supplyIsOpen(status: SupplyStatus) {
  return (
    status === "PLANNED" ||
    status === "ORDERED" ||
    status === "IN_TRANSIT" ||
    status === "PARTIALLY_RECEIVED"
  );
}

export type PreorderNeed = {
  productId: string;
  optionColor: string | null;
  optionSize: string | null;
  title: string;
  image: string | null;
  deals: number;
  neededQty: number;
  incomingQty: number;
  unallocatedQty: number;
  uncoveredQty: number;
  late: number;
};

export type PreorderShop = {
  id: string;
  businessType?: ShopKind | null;
  name: string;
  currency: string;
  shipDealPreorderEnabled: boolean;
  shipDealAutoReady: boolean;
  verified: boolean;
  canPreorder: boolean;
  preorderBlock: OfferOptions["preorder"]["block"];
  /** PREORDER_REFUND_OVERDUE : boutique suspendue, avance non rendue à temps. */
  suspendedReason?: string | null;
};

export type PreorderDashboard = {
  featureEnabled: boolean;
  shops: PreorderShop[];
  counts: Partial<Record<PreorderStage, number>>;
  deals: PreorderRow[];
  /** Annulées dont le remboursement attend que le vendeur rende l'avance. */
  refundsDue?: PreorderRow[];
  needs: PreorderNeed[];
  supplies: PreorderSupply[];
  attention: {
    late: number;
    receiptsToCheck: number;
    readyToDeclare: number;
    deliveryToQuote: number;
    cancelRequests: number;
    refundsDue?: number;
  };
};

// ─── Appels API ─────────────────────────────────────────────────────

type PreorderActionBody =
  | { action: "pickup"; contactPhone: string }
  | {
      action: "delivery";
      contactPhone: string;
      address: {
        city: string;
        commune?: string | null;
        quartier?: string | null;
        avenue?: string | null;
      };
    }
  | { action: "accept_fee"; fulfillmentId: string; expectedFeeCents: number }
  | { action: "withdraw_delivery" }
  | { action: "request_cancel"; reason: string }
  | { action: "quote"; feeCents: number }
  | { action: "ready" }
  | { action: "unready"; reason: string }
  | { action: "resolve_cancel"; accept: boolean; note?: string | null }
  | { action: "cancel"; reason: string }
  | { action: "unavailable"; reason: string };

export function preorderAction(dealId: string, body: PreorderActionBody, pin?: PinContext) {
  return api<{
    deal: ShipDealDetail;
    orderId?: string;
    refundCents?: number;
    /** Annulation enregistrée, mais l'avance reste à rendre avant `deadline`. */
    refundDue?: { missingCents: number; deadline: string } | null;
  }>(
    `/api/shipdeals/${dealId}/preorder`,
    {
      method: "POST",
      body: JSON.stringify(body),
      // Sans montant : les remboursements faits par la boutique.
      pin: pin ?? { title: "Rembourser le client", amounts: [] },
    },
  );
}

type SupplyActionBody =
  | {
      action: "update";
      status?: "ORDERED" | "IN_TRANSIT";
      estimatedAt?: string | null;
      delayReason?: string | null;
    }
  | { action: "cancel" }
  | {
      action: "receive";
      idempotencyKey: string;
      receivedQty: number;
      acceptedQty?: number | null;
      damagedQty?: number | null;
      note?: string | null;
    }
  | {
      action: "verify";
      receiptId: string;
      acceptedQty: number;
      damagedQty?: number;
    }
  | { action: "allocate" }
  | { action: "release_stock"; quantity: number };

export function supplyAction(supplyId: string, body: SupplyActionBody) {
  return api<{ supply: PreorderSupply; allocated?: number }>(
    `/api/shipdeals/supplies/${supplyId}`,
    { method: "POST", body: JSON.stringify(body) },
  );
}

export function createSupply(body: {
  shopId: string;
  productId: string;
  optionColor?: string | null;
  optionSize?: string | null;
  expectedQty: number;
  supplierName?: string | null;
  estimatedAt?: string | null;
  status?: "PLANNED" | "ORDERED";
}) {
  return api<{ supply: PreorderSupply; linkedDealIds: string[] }>(
    "/api/shipdeals/supplies",
    { method: "POST", body: JSON.stringify(body) },
  );
}

export function markPreordersReady(dealIds: string[], shopId?: string) {
  return api<{ ready: string[]; skipped: { id: string; code: string }[] }>(
    "/api/shipdeals/preorders",
    { method: "POST", body: JSON.stringify({ action: "ready", dealIds, shopId }) },
  );
}

export function setPreorderAutoReady(shopId: string, autoReady: boolean) {
  return api<{ shop: { id: string; shipDealAutoReady: boolean } }>(
    "/api/shipdeals/preorders",
    {
      method: "POST",
      body: JSON.stringify({ action: "settings", shopId, autoReady }),
    },
  );
}

/** Clé de réception unique par saisie : un double envoi ne compte qu'une fois. */
export function receiptKey() {
  return `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
