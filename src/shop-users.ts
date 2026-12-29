/**
 * Gestion des utilisateurs d'une boutique (vendeurs, clients, livreurs,
 * partenaires) et espace partenaire. Les droits sont vérifiés par le
 * serveur ; l'app n'affiche que ce qu'il renvoie.
 */
import type { VehicleType } from "@/src/vehicle";
import { useQuery } from "@tanstack/react-query";
import type { Href } from "expo-router";

import { api } from "@/src/api";
import { useSession } from "@/src/session";

export type PeopleCategory = "sellers" | "customers" | "couriers" | "partners";
export type PeopleStatus = "all" | "active" | "suspended";
export type JoinedRange = "all" | "7d" | "30d" | "90d" | "365d";
export type CourierKind = "independent" | "partner" | "shop";
export type CourierFilter = "all" | CourierKind | "unavailable";
export type PartnerStatus = "active" | "suspended" | "ended";

export type Counts = { total: number; active: number; suspended: number };

export type Page<T> = {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
};

export type ActivityStats = {
  total: number;
  completed: number;
  ongoing: number;
  cancelled: number;
  failed: number;
  incidents: number;
  successRate: number | null;
  avgDeliveryMin: number | null;
};

export type Summary = {
  shop: { id: string; name: string; logoUrl: string | null };
  canManageCouriers: boolean;
  counts: Record<PeopleCategory, Counts>;
};

export type Seller = {
  id: string;
  name: string;
  image: string | null;
  role: "owner";
  phone: string | null;
  email: string | null;
  joinedAt: string;
  sellerSince: string;
  suspended: boolean;
  products: number;
  activeProducts: number;
  orders: number;
  lastProductAt: string | null;
  lastOrderAt: string | null;
};

export type Customer = {
  id: string;
  name: string;
  image: string | null;
  phone: string | null;
  email: string | null;
  joinedAt: string;
  suspended: boolean;
  orders: number;
  firstInteractionAt: string;
  lastActivityAt: string;
};

export type CustomerNote = {
  id: string;
  body: string;
  createdAt: string;
  author: { id: string; name: string } | null;
};

export type CustomerOrder = {
  id: string;
  status: string;
  totalCents: number;
  currency: string;
  quantity: number;
  fulfillmentType: string;
  createdAt: string;
  product: { id: string; title: string; image: string | null };
};

export type CustomerDetail = Omit<Customer, "orders"> & {
  orderCount: number;
  preorders: number;
  spent: { currency: string; cents: number; orders: number }[];
  orders: CustomerOrder[];
  notes: CustomerNote[];
};

export type PartnerRef = { id: string; name: string; logoUrl: string | null; status: PartnerStatus };

/** `cityId` range les communes par ville (absent : ancien serveur). */
export type ZoneRef = { id: string; commune: string; cityId?: string };

/** Adresse détaillée, pour la modifier ; `lat`/`lng` : position relevée, sinon null. */
export type Place = {
  city: { id: string; name: string } | null;
  commune: string | null;
  quartier: string | null;
  avenue: string | null;
  parcelle: string | null;
  lat: number | null;
  lng: number | null;
};

export type PlaceInput = Partial<
  Record<"cityId" | "commune" | "quartier" | "avenue" | "parcelle", string | null> &
    Record<"lat" | "lng", number | null>
>;

/**
 * Identifiants d'un compte créé par l'organisation : montrés une seule fois,
 * à transmettre au livreur, qui changera le mot de passe à sa connexion.
 */
export type CourierCredentials = {
  login: string;
  temporaryPassword: string;
  mustChangePassword: true;
};

export type Courier = {
  id: string;
  name: string;
  image: string | null;
  phone: string;
  email: string | null;
  kind: CourierKind;
  assignedHere?: boolean;
  available: boolean;
  suspended: boolean;
  hasAccount: boolean;
  /**
   * Compte créé par une organisation (mot de passe provisoire) : par son
   * partenaire, par Kwetu Shop, ou null (compte personnel). Absent : ancien serveur.
   */
  accountCreatedBy?: "partner" | "platform" | null;
  zone: string | null;
  zoneId: string | null;
  /** Toutes ses zones, la principale d'abord (absent : ancien serveur). */
  zones?: ZoneRef[];
  partner: PartnerRef | null;
  lastSeenAt: string | null;
  joinedAt: string;
  stats: ActivityStats;
};

export type DeliveryRow = {
  id: string;
  status: string;
  stage: string | null;
  commune: string | null;
  etaAt: string | null;
  createdAt: string;
  deliveredAt: string | null;
  shop: { id: string; name: string };
  product: { title: string; image: string | null };
};

export type Incident = {
  id: string;
  type: string;
  note: string | null;
  /** Absent : ancien serveur. */
  photoUrl?: string | null;
  status: string;
  createdAt: string;
  resolvedAt: string | null;
  orderId: string;
};

export type CourierDetail = Courier & {
  address: string | null;
  firstName: string | null;
  lastName: string | null;
  postnom: string | null;
  /** Absents : ancien serveur. */
  vehicleType?: VehicleType | null;
  /** Tous ses moyens de transport, le principal d'abord. */
  vehicleTypes?: VehicleType[];
  maxWeightGrams?: number | null;
  /** Absente aussi dans la vue boutique. */
  place?: Place;
  suspendedReason: string | null;
  ongoing: DeliveryRow[];
  history: DeliveryRow[];
  incidents: Incident[];
};

export type Partner = {
  id: string;
  name: string;
  logoUrl: string | null;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  coverage: string | null;
  status: PartnerStatus;
  statusReason: string | null;
  suspendedAt: string | null;
  endedAt: string | null;
  joinedAt: string;
  couriers: number;
};

export type PartnerMember = {
  id: string;
  role: string;
  addedAt: string;
  user: { id: string; name: string; image: string | null; phone: string | null; email: string | null };
};

export type PartnerDetail = Omit<Partner, "couriers"> & {
  couriers: Courier[];
  rccm: string | null;
  idnat: string | null;
  /** Absents : ancien serveur ; `place` : vue gestion seulement. */
  vehicleTypes?: VehicleType[];
  place?: Place;
  availableCouriers: number;
  members: PartnerMember[];
  activity: ActivityStats;
};

export type ListFilters = {
  q: string;
  status: PeopleStatus;
  joined: JoinedRange;
  kind: CourierFilter;
};

export type PartnerRole = "platform" | "partner" | "none";

const enc = encodeURIComponent;

/** Lien d'écran avec paramètres (chaîne : les routes typées ne connaissent pas encore ces écrans). */
export function screenHref(path: string, params: Record<string, string | undefined>) {
  const query = Object.entries(params)
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([key, value]) => `${key}=${enc(value)}`)
    .join("&");
  return (query ? `${path}?${query}` : path) as Href;
}

export function listQuery(filters: ListFilters, page: number, extra: Record<string, string> = {}) {
  const params = new URLSearchParams({ ...extra, page: String(page), pageSize: "20" });
  if (filters.q.trim()) params.set("q", filters.q.trim());
  if (filters.status !== "all") params.set("status", filters.status);
  if (filters.joined !== "all") params.set("joined", filters.joined);
  if (filters.kind !== "all") params.set("kind", filters.kind);
  return params.toString();
}

/** Liste paginée d'une catégorie de la boutique. */
export function fetchShopPeople(category: PeopleCategory, shopId: string, filters: ListFilters, page: number) {
  return api<Page<Seller | Customer | Courier | Partner>>(
    `/api/shop-users/${category}?${listQuery(filters, page, { shopId })}`,
  );
}

export const shopUsersApi = {
  summary: (shopId: string) => api<Summary>(`/api/shop-users/summary?shopId=${enc(shopId)}`),
  sellers: (shopId: string) => api<Page<Seller>>(`/api/shop-users/sellers?shopId=${enc(shopId)}`),
  customer: (shopId: string, id: string) =>
    api<{ customer: CustomerDetail }>(`/api/shop-users/customers/${enc(id)}?shopId=${enc(shopId)}`),
  addNote: (shopId: string, id: string, body: string) =>
    api<{ note: CustomerNote }>(`/api/shop-users/customers/${enc(id)}/notes`, {
      method: "POST",
      body: JSON.stringify({ shopId, body }),
    }),
  deleteNote: (shopId: string, id: string, noteId: string) =>
    api<{ ok: true }>(
      `/api/shop-users/customers/${enc(id)}/notes/${enc(noteId)}?shopId=${enc(shopId)}`,
      { method: "DELETE" },
    ),
  courier: (shopId: string, id: string) =>
    api<{ courier: CourierDetail }>(`/api/shop-users/couriers/${enc(id)}?shopId=${enc(shopId)}`),
  partner: (shopId: string, id: string) =>
    api<{ partner: PartnerDetail }>(`/api/shop-users/partners/${enc(id)}?shopId=${enc(shopId)}`),
};

export type PartnerInfoInput = Partial<{
  legalName: string;
  rccm: string | null;
  idnat: string | null;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  coverage: string | null;
  vehicleTypes: VehicleType[];
  /** Ancien serveur : adresse en une ligne. */
  address: string | null;
}> &
  PlaceInput;

export type CourierInput = PlaceInput & {
  firstName: string;
  lastName: string;
  postnom?: string | null;
  phone: string;
  email?: string | null;
  /** Une ou plusieurs zones ; la première est la zone principale. */
  zoneIds: string[];
  /** Un ou plusieurs moyens de transport ; le premier est le principal. */
  vehicleTypes?: VehicleType[];
  /** Ancien serveur : adresse en une ligne et un seul moyen. */
  address?: string;
  vehicleType?: VehicleType | null;
  maxWeightGrams?: number | null;
};

export type CourierAction =
  | "remove_from_partner"
  | "release_shop"
  | "create_account"
  | "reset_password"
  | "suspend"
  | "reactivate";

/** Zones d'un livreur, y compris depuis un ancien serveur (une seule zone). */
export function courierZones(courier: Pick<Courier, "zones" | "zone" | "zoneId">): ZoneRef[] {
  if (courier.zones && courier.zones.length > 0) return courier.zones;
  return courier.zoneId && courier.zone ? [{ id: courier.zoneId, commune: courier.zone }] : [];
}

export const partnersApi = {
  list: (filters: ListFilters, page: number) =>
    // `detailed` : le serveur accepte l'adresse détaillée et les moyens de transport.
    api<Page<Partner> & { role: PartnerRole; detailed?: boolean }>(`/api/partners?${listQuery(filters, page)}`),
  create: (input: PartnerInfoInput & { legalName: string; managerPhone?: string }) =>
    api<{ partner: { id: string; name: string } }>("/api/partners", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  detail: (id: string) =>
    api<{
      partner: PartnerDetail;
      zones: ZoneRef[];
      role: "platform" | "partner";
      /** owner | manager ; null pour l'équipe Kwetu Shop (absent : ancien serveur). */
      memberRole?: "owner" | "manager" | null;
    }>(`/api/partners/${enc(id)}`),
  update: (id: string, input: PartnerInfoInput) =>
    api<{ partner: PartnerDetail }>(`/api/partners/${enc(id)}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  setStatus: (id: string, action: "suspend" | "reactivate" | "end", reason?: string) =>
    api<{ partner: PartnerDetail }>(`/api/partners/${enc(id)}`, {
      method: "POST",
      body: JSON.stringify({ action, reason: reason?.trim() || null }),
    }),
  couriers: (id: string, filters: ListFilters, page: number) =>
    api<Page<Courier>>(`/api/partners/${enc(id)}/couriers?${listQuery(filters, page)}`),
  addCourier: (id: string, input: CourierInput & { attachExisting?: boolean }) =>
    api<{ courierId: string; attached: boolean; credentials?: CourierCredentials | null }>(
      `/api/partners/${enc(id)}/couriers`,
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    ),
  courier: (id: string, courierId: string) =>
    api<{ courier: CourierDetail; role: "platform" | "partner" }>(
      `/api/partners/${enc(id)}/couriers/${enc(courierId)}`,
    ),
  updateCourier: (id: string, courierId: string, input: Partial<CourierInput> & { isAvailable?: boolean }) =>
    api<{ courier: CourierDetail }>(`/api/partners/${enc(id)}/couriers/${enc(courierId)}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  courierAction: (id: string, courierId: string, action: CourierAction, reason?: string | null) =>
    api<{ ok: true; ongoing?: number; credentials?: CourierCredentials; linked?: boolean }>(
      `/api/partners/${enc(id)}/couriers/${enc(courierId)}`,
      {
        method: "POST",
        body: JSON.stringify(reason?.trim() ? { action, reason: reason.trim() } : { action }),
      },
    ),
  addMember: (id: string, phone: string, role: "owner" | "manager" = "manager") =>
    api<{ member: { id: string } }>(`/api/partners/${enc(id)}/members`, {
      method: "POST",
      body: JSON.stringify({ phone, role }),
    }),
  setMemberRole: (id: string, memberId: string, role: "owner" | "manager") =>
    api<{ member: { id: string; role: string } }>(`/api/partners/${enc(id)}/members/${enc(memberId)}`, {
      method: "PATCH",
      body: JSON.stringify({ role }),
    }),
  removeMember: (id: string, memberId: string) =>
    api<{ ok: true }>(`/api/partners/${enc(id)}/members/${enc(memberId)}`, { method: "DELETE" }),
};

/** Rôle dans l'espace partenaire (pour afficher son entrée dans les réglages). */
export function usePartnerRole() {
  const token = useSession((state) => state.token);
  return useQuery({
    queryKey: ["partner-role", token ?? "guest"],
    enabled: Boolean(token),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      try {
        const res = await api<{ role: PartnerRole }>("/api/partners?pageSize=5");
        return res.role;
      } catch {
        return "none" as PartnerRole;
      }
    },
  });
}

// ─── Libellés ───────────────────────────────────────────────────────────────

export const CATEGORY_LABEL: Record<PeopleCategory, string> = {
  sellers: "Vendeurs",
  customers: "Clients",
  couriers: "Livreurs",
  partners: "Partenaires",
};

export const CATEGORY_HINT: Record<PeopleCategory, string> = {
  sellers: "Qui vend avec votre boutique",
  customers: "Ceux qui ont acheté chez vous",
  couriers: "Ceux qui livrent vos commandes",
  partners: "Sociétés de livraison de vos livreurs",
};

export const CATEGORY_ICON = {
  sellers: "storefront",
  customers: "people",
  couriers: "bicycle",
  partners: "business",
} as const;

export const KIND_LABEL: Record<CourierKind, string> = {
  independent: "Indépendant",
  partner: "Partenaire",
  shop: "Affecté à une boutique",
};

export const PARTNER_STATUS_LABEL: Record<PartnerStatus, string> = {
  active: "Actif",
  suspended: "Suspendu",
  ended: "Terminé",
};

export const JOINED_LABEL: Record<JoinedRange, string> = {
  all: "Toutes dates",
  "7d": "7 jours",
  "30d": "30 jours",
  "90d": "3 mois",
  "365d": "1 an",
};

export const INCIDENT_LABEL: Record<string, string> = {
  CUSTOMER_ABSENT: "Client absent",
  WRONG_ADDRESS: "Mauvaise adresse",
  PACKAGE_DAMAGED: "Colis abîmé",
  VEHICLE: "Problème de véhicule",
  SAFETY: "Sécurité",
  REFUSED: "Colis refusé",
  OTHER: "Autre",
};

const DAY = 24 * 60 * 60 * 1000;

/** « 12 déc. 2026 » */
export function formatDay(iso: string | null | undefined) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

/** « il y a 3 j », « aujourd'hui »… */
export function formatAgo(iso: string | null | undefined, now = Date.now()) {
  if (!iso) return "jamais";
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return "—";
  const diff = Math.max(0, now - time);
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.floor(diff / DAY);
  if (days < 30) return `il y a ${days} j`;
  return formatDay(iso);
}

export function plural(count: number, one: string, many: string) {
  return `${count} ${count > 1 ? many : one}`;
}
