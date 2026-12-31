/**
 * Expéditions entre villes : contrat de l'API et libellés, mêmes règles que le
 * site (shop/src/lib/shipments et shop/src/lib/transport). Les prix affichés
 * ici sont des aperçus : le serveur recalcule et vérifie tout.
 */
import { formatMoney } from "@/src/format";
import type { WeightEstimate } from "@/src/product-measures";

/* ------------------------------- Transport ------------------------------- */

export const TRANSPORT_MODES = ["BUS", "VEHICLE", "MOTO", "PLANE"] as const;
export type TransportMode = (typeof TRANSPORT_MODES)[number];

export const MODE_LABEL: Record<TransportMode, string> = { BUS: "Bus", VEHICLE: "Véhicule", MOTO: "Moto", PLANE: "Avion" };
export const MODE_ICON = { BUS: "bus", VEHICLE: "car", MOTO: "bicycle", PLANE: "airplane" } as const;

/** Deux pays différents : toujours international. */
export type DeliveryKind = "LOCAL" | "REGIONAL" | "INTERCITY" | "INTERNATIONAL";

export type Parcel = {
  weightGrams: number;
  lengthCm?: number | null;
  widthCm?: number | null;
  heightCm?: number | null;
};

export const totalGrams = (parcels: readonly Parcel[]) => parcels.reduce((sum, parcel) => sum + parcel.weightGrams, 0);

/** Poids facturé : le plus élevé du poids réel et du poids volumétrique, si le transporteur en tient compte. */
export function billableGrams(parcels: readonly Parcel[], divisor?: number | null) {
  const real = totalGrams(parcels);
  if (!divisor) return real;
  const cm3 = parcels.reduce((sum, p) => sum + (p.lengthCm ?? 0) * (p.widthCm ?? 0) * (p.heightCm ?? 0), 0);
  return Math.max(real, Math.round((cm3 * 1000) / divisor));
}

/** Poids facturé × prix au kilo, avec un minimum. Null : il faut un devis. */
export function cargoCents(
  parcels: readonly Parcel[],
  rate: Pick<TripOption, "pricePerKgCents" | "minCents" | "volumetricDivisor">,
) {
  if (rate.pricePerKgCents == null) return null;
  const grams = billableGrams(parcels, rate.volumetricDivisor);
  return Math.max(rate.minCents, Math.round((grams * rate.pricePerKgCents) / 1000));
}

/** « 1 à 3 jours », ou null si le délai n'est pas renseigné. */
export function delayText(minDays: number | null, maxDays: number | null) {
  const [low, high] = [minDays ?? maxDays, maxDays ?? minDays];
  if (low == null || high == null) return null;
  if (high === 0) return "le jour même";
  return low === high ? `${high} jour${high > 1 ? "s" : ""}` : `${low} à ${high} jours`;
}

/* ---------------------------- Choix à la commande ------------------------- */

export type TripOption = {
  rateId: string;
  mode: TransportMode;
  provider: string | null;
  /** Null : sur devis. */
  pricePerKgCents: number | null;
  minCents: number;
  currency: string;
  volumetricDivisor: number | null;
  minDays: number | null;
  maxDays: number | null;
  /** Vers un autre pays : douane prévue par l'équipe. Null : confirmée par la boutique. */
  customsCents: number | null;
  amountCents: number | null;
};

/** Réponse `transport` de /api/shipping/quote. Options : la plus adaptée d'abord. */
export type Trip = {
  kind?: DeliveryKind;
  from: { name: string; country?: string };
  to: { name: string; country?: string };
  options: TripOption[];
  estimatedWeight: WeightEstimate | null;
  /** Un partenaire reçoit le colis dans la ville d'arrivée. */
  partner?: boolean;
  /** Il peut livrer à domicile, en option, une fois le colis arrivé. */
  finalDelivery?: boolean;
};

/** Ce qui se passe à l'arrivée du colis, dit avant la commande. */
export function arrivalText(trips: readonly Trip[], city: string) {
  if (trips.every((trip) => trip.finalDelivery)) {
    return `À l’arrivée à ${city}, tu récupères le colis chez notre partenaire, ou tu paies une livraison à domicile si tu préfères.`;
  }
  if (trips.every((trip) => trip.partner)) return `À l’arrivée, tu récupères le colis chez notre partenaire à ${city}.`;
  return `À l’arrivée, tu récupères le colis à ${city}, auprès du transporteur.`;
}

export const isAbroad = (trips: readonly Trip[]) => trips.some((trip) => trip.kind === "INTERNATIONAL");

/** La ville, et son pays quand l'envoi passe une frontière. */
export const tripPlace = (trip: Trip, end: "from" | "to") =>
  trip.kind === "INTERNATIONAL" && trip[end].country ? `${trip[end].name} (${trip[end].country})` : trip[end].name;

/** Envoi vers un autre pays : douane prévue par l'équipe, ou à confirmer par la boutique. */
export const customsText = (option: TripOption) =>
  option.customsCents == null
    ? "Douane à confirmer par le Business"
    : `+ douane ${formatMoney(option.customsCents, option.currency)}`;

/** Moyens proposés : ceux d'au moins une des routes. */
export const tripModes = (trips: readonly Trip[]) =>
  TRANSPORT_MODES.filter((mode) => trips.some((trip) => trip.options.some((option) => option.mode === mode)));

/** Le moyen choisi, ou celui conseillé s'il n'existe pas sur cette route. */
export const tripOption = (trip: Trip, mode: TransportMode | null) =>
  trip.options.find((option) => option.mode === mode) ?? trip.options[0];

/** Un montant seulement si tous les poids sont connus, sinon le prix au kilo. */
export function tripPrice(option: TripOption, weight: WeightEstimate | null) {
  if (option.pricePerKgCents == null) return "Sur devis";
  if (option.amountCents != null && weight?.missing === 0) return `≈ ${formatMoney(option.amountCents, option.currency)}`;
  return `${formatMoney(option.pricePerKgCents, option.currency)} / kg`;
}

/* ------------------------------- Expédition ------------------------------- */

export type ShipmentStatus =
  | "TO_WEIGH"
  | "QUOTED"
  | "DECLINED"
  | "READY"
  | "IN_TRANSIT"
  | "ARRIVED"
  | "AT_PARTNER"
  | "TO_DELIVER"
  | "DELIVERING"
  | "RECEIVED"
  | "CANCELLED";

/** Ce que le client peut signaler au point de retrait, avant de confirmer la réception. */
export const ISSUE_TYPES = {
  DAMAGED: "Abîmé ou incomplet",
  MISSING: "Introuvable au point de retrait",
  NOT_AS_ORDERED: "Non conforme à ma commande",
} as const;
export type IssueType = keyof typeof ISSUE_TYPES;
export const ISSUE_WISHES = { REFUND: "Remboursement", EXCHANGE: "Échange" } as const;
export type IssueWish = keyof typeof ISSUE_WISHES;

/** Un admin n'est que le client de ses propres achats : il ne pèse pas son colis, il ne fixe pas son prix. */
export const OWN_PURCHASE =
  "C’est ton achat : le Business pèse le colis et fixe le prix du transport. Tu suis tout dans ta commande.";

export const SHIPMENT_STATUS_LABEL: Record<ShipmentStatus, string> = {
  TO_WEIGH: "À peser",
  QUOTED: "Accord du client attendu",
  DECLINED: "Prix refusé",
  READY: "À remettre au transporteur",
  IN_TRANSIT: "En route",
  ARRIVED: "Arrivé à destination",
  AT_PARTNER: "Chez le partenaire",
  TO_DELIVER: "Livreur à affecter",
  DELIVERING: "En livraison",
  RECEIVED: "Reçu",
  CANCELLED: "Annulé",
};

/** Ce que voit le client, du point de vue de ce qu'il attend ou doit faire. */
export const SHIPMENT_BUYER_LABEL: Record<ShipmentStatus, string> = {
  TO_WEIGH: "Le Business prépare et pèse votre colis",
  QUOTED: "Prix du transport à accepter",
  DECLINED: "Prix refusé : le Business peut en proposer un autre",
  READY: "Transport payé : le Business remet le colis au transporteur",
  IN_TRANSIT: "Votre colis est en route",
  ARRIVED: "Votre colis est arrivé dans votre ville",
  AT_PARTNER: "Votre colis vous attend au point de retrait",
  TO_DELIVER: "Livraison payée : un livreur va être choisi",
  DELIVERING: "Un livreur s’occupe de votre colis",
  RECEIVED: "Colis reçu",
  CANCELLED: "Envoi annulé",
};

/** Version courte, pour la liste des commandes du client. */
export const SHIPMENT_SHORT_LABEL: Record<ShipmentStatus, string> = {
  TO_WEIGH: "Pesée en cours",
  QUOTED: "Transport à accepter",
  DECLINED: "Prix refusé",
  READY: "Transport payé",
  IN_TRANSIT: "En route",
  ARRIVED: "Arrivé",
  AT_PARTNER: "À retirer",
  TO_DELIVER: "Livraison payée",
  DELIVERING: "En livraison",
  RECEIVED: "Reçu",
  CANCELLED: "Annulé",
};

/** Colis parti : plus d'annulation par le client, transport plus remboursé d'office. */
export const SHIPPED: readonly ShipmentStatus[] = [
  "IN_TRANSIT",
  "ARRIVED",
  "AT_PARTNER",
  "TO_DELIVER",
  "DELIVERING",
  "RECEIVED",
];

export const isShipmentOpen = (status: ShipmentStatus) => status !== "RECEIVED" && status !== "CANCELLED";

export type ShipmentAction =
  | "quote"
  | "withdraw"
  | "accept"
  | "decline"
  | "hand_over"
  | "arrive"
  | "set_partner"
  | "partner_receive"
  | "request_delivery"
  | "cancel_delivery"
  | "assign_courier"
  | "problem"
  | "check_code"
  | "report_issue"
  | "receive"
  | "refund";

export type ShipmentRole = "BUYER" | "SHOP" | "PARTNER" | "TEAM";
/** Auteur d'un événement : le livreur n'agit que sur sa course. */
export type ShipmentActor = ShipmentRole | "COURIER";
export const ACTOR_LABEL: Record<ShipmentActor, string> = {
  BUYER: "client",
  SHOP: "boutique",
  PARTNER: "partenaire",
  COURIER: "livreur",
  TEAM: "équipe Kuetu Shop",
};

export type ShipmentQuoteView = {
  id: string;
  status: "PROPOSED" | "ACCEPTED" | "DECLINED" | "REPLACED" | "REFUND_DUE" | "REFUNDED";
  mode: TransportMode;
  providerName: string | null;
  parcels: Parcel[];
  weightGrams: number;
  billableGrams: number;
  /** Null : montant demandé par le transporteur, saisi par la boutique. */
  pricePerKgCents: number | null;
  /** Transport seul. */
  amountCents: number;
  /** Envoi vers un autre pays : douane et formalités. */
  customsCents: number;
  /** Autres frais validés par la boutique, avec leur nom. */
  feesCents: number;
  feesLabel: string | null;
  /** Transport, douane et autres frais. */
  totalCents: number;
  /** À payer en acceptant : le total, ou le complément si une partie est déjà payée. */
  dueCents: number;
  currency: string;
  minDays: number | null;
  maxDays: number | null;
  note: string | null;
};

/** Livraison à domicile depuis le point de retrait. */
export type FinalDeliveryView = {
  /** Payée par le client et gardée jusqu'à ce que le livreur prenne le colis. 0 : pas demandée. */
  paidCents: number;
  /** Déjà versée à la société du livreur : la rendre la reprend sur son portefeuille. */
  paidOut: boolean;
  currency: string;
  address: string | null;
  commune: string | null;
  courier: { name: string; phone: string | null; stage: string; stageLabel: string } | null;
};

/** Livraison à domicile proposée au client ; montant exact. */
export type DeliveryOfferView = {
  cents: number;
  currency: string;
  commune: string;
  /** Autres boutiques dont le colis, déjà sur place, est livré pour ce prix. */
  covers?: string[];
  /** Colis encore en route vers le même point de retrait. */
  later?: string[];
};

/** Livreur du partenaire, le plus adapté d'abord. */
export type CourierOption = {
  id: string;
  name: string;
  phone: string;
  activeOrders: number;
  distanceKm: number;
  etaMinutes: number;
};

export type ShipmentPartner = { id: string; name: string; address: string; phone: string | null };

export type ShipmentView = {
  id: string;
  /** QR à montrer au livreur du partenaire. */
  handoverId: string;
  role: ShipmentRole;
  status: ShipmentStatus;
  kind: DeliveryKind;
  /** Ville, et son pays pour un envoi international. */
  from: string;
  to: string;
  preferredMode: TransportMode;
  shop: { id: string; name: string; logoUrl: string | null };
  /** Partenaire de la ville d'arrivée. Null : retrait auprès du transporteur. */
  partner: ShipmentPartner | null;
  delivery: FinalDeliveryView;
  /** Coordonnées du client : jamais renvoyées au client lui-même. */
  recipient: { name: string; phone: string | null; address: string | null } | null;
  /** `parcel` : même valeur, même colis. `ready` : étiquette marquée prête. Absents : ancien serveur. */
  orders: { id: string; title: string; image: string | null; quantity: number; parcel?: string; ready?: boolean }[];
  estimatedWeight: WeightEstimate;
  /** Poids confirmé ; le partenaire le voit, sans le prix du transport. */
  parcel: { weightGrams: number; count: number } | null;
  quote: ShipmentQuoteView | null;
  paidCents: number;
  refundedCents: number;
  refundDueCents: number;
  currency: string | null;
  carrierReference: string | null;
  createdAt: string;
  events: {
    id: string;
    label: string;
    note: string | null;
    reference: string | null;
    by: ShipmentActor | null;
    createdAt: string;
  }[];
  /** Actions permises à ce compte, à cette étape. */
  actions: ShipmentAction[];
  /** Code à montrer au point de retrait, pour le client seul. Absent : ancien serveur. */
  pickupCode?: { code: string; qrPayload: string } | null;
  /** Le partenaire a vérifié ce code : reste la confirmation du client. */
  codeChecked?: boolean;
  /** Problème signalé par le client au retrait, pas encore réglé. */
  issue?: { note: string; createdAt: string } | null;
  /** Nouvel envoi qui remplace un colis perdu ou abîmé : aucun transport à payer. */
  freeRun?: boolean;
  /** Envoi groupé avec d'autres boutiques. Null : seul. */
  group?: {
    leadId: string | null;
    leadShop: string | null;
    members: { shop: string; received: boolean }[];
  } | null;
};

/** Sur l'écran d'une commande : avec le prix de la livraison à domicile, si elle est possible. */
export type OrderShipment = ShipmentView & { offer?: DeliveryOfferView | null };

/** Détail, avec de quoi faire l'action attendue : tarifs du jour, livreurs, partenaires de la ville. */
export type ShipmentDetail = OrderShipment & {
  options: TripOption[];
  couriers: CourierOption[];
  partners: { id: string; name: string; address: string }[];
  /** Absent : ancien serveur. */
  comingBack?: ComingBack | null;
};

/** Livraison échouée, colis encore chez le livreur. */
export type ComingBack = {
  /** Articles à reprendre. */
  orderIds: string[];
  /** Ceux dont le livreur attend l'accord. */
  asked: string[];
  authorized: boolean;
};

/** Rappel dans une liste de commandes. */
export type ShipmentRef = { id: string; status: ShipmentStatus };

type Article = ShipmentView["orders"][number];

/** Le panier fait une commande par unité : une ligne par article, avec sa quantité. */
export function shipmentArticles(orders: readonly Article[]) {
  const lines = new Map<string, { id: string; title: string; quantity: number }>();
  for (const { id, title, quantity } of orders) {
    const line = lines.get(title);
    if (line) line.quantity += quantity;
    else lines.set(title, { id, title, quantity });
  }
  return [...lines.values()];
}

export const articleText = (line: { title: string; quantity: number }) =>
  `${line.quantity > 1 ? `${line.quantity} × ` : ""}${line.title}`;

/** Un bouton d'étiquette par colis, pas par article. */
export function shipmentParcels(orders: readonly Article[]) {
  const parcels = new Map<string, Article[]>();
  for (const order of orders) {
    const key = order.parcel ?? order.id;
    parcels.set(key, [...(parcels.get(key) ?? []), order]);
  }
  return [...parcels.values()].map((rows, index, all) => {
    const units = rows.reduce((sum, row) => sum + row.quantity, 0);
    const name = all.length > 1 ? `Étiquette du colis ${index + 1}` : "Étiquette du colis";
    const ready = rows.every((row) => row.ready);
    return {
      orderId: rows[0]!.id,
      contents: shipmentArticles(rows).map(articleText).join(", "),
      label: `${name} · ${units} article${units > 1 ? "s" : ""}${ready ? " · prête" : ""}`,
    };
  });
}
