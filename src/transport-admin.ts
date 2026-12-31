/**
 * Administration du transport (équipe Kuetu Shop) : mêmes données et mêmes
 * actions que le site (`/api/admin/transport`, `/api/admin/shipments/stats`).
 * Le serveur vérifie les droits, les montants et les chevauchements.
 */
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { api } from "@/src/api";
import { useSession } from "@/src/session";
import type { DeliveryKind, TransportMode } from "@/src/shipments";

export type Provider = {
  id: string;
  name: string;
  modes: TransportMode[];
  phone: string | null;
  note: string | null;
  isActive: boolean;
};

export type Rate = {
  id: string;
  mode: TransportMode;
  providerId: string | null;
  /** Null : sur devis. */
  pricePerKgCents: number | null;
  minCents: number;
  currency: string;
  volumetricDivisor: number | null;
  minDays: number | null;
  maxDays: number | null;
  /** Route internationale : douane par envoi. Null : la boutique l'indique. */
  customsCents: number | null;
  validFrom: string | null;
  validTo: string | null;
  isActive: boolean;
};

type RouteCity = { id: string; name: string; countryIso: string; lat: number; lng: number; isActive: boolean };

export type TransportRoute = {
  id: string;
  kind: Exclude<DeliveryKind, "LOCAL">;
  isActive: boolean;
  fromCity: RouteCity;
  toCity: RouteCity;
  rates: Rate[];
};

export type ModeDefault = { mode: TransportMode; pricePerKgCents: number | null; currency: string };

/** Société de livraison qui reçoit, dans une ville, les colis venus d'ailleurs. */
export type DestinationPartner = {
  id: string;
  companyId: string;
  name: string;
  companyActive: boolean;
  city: { id: string; name: string };
  address: string;
  /** Adresse détaillée. Absente : saisie libre, ou ancien serveur. */
  commune?: string | null;
  quartier?: string | null;
  avenue?: string | null;
  parcelle?: string | null;
  phone: string | null;
  lat: number | null;
  lng: number | null;
  isActive: boolean;
  couriers: number;
  members: number;
  /** Zones de livraison ouvertes dans la ville : sans elles, retrait seulement. */
  zones: number;
};

export type Company = { id: string; name: string; phone: string | null; address: string | null };

export type TransportData = {
  providers: Provider[];
  routes: TransportRoute[];
  defaults: ModeDefault[];
  partners: DestinationPartner[];
  companies: Company[];
  /** Listes reçues une page à la fois. */
  pageSize: number;
  routesPage: number;
  /** Routes qui répondent à la recherche, et toutes les routes. */
  routesTotal: number;
  routesCount: number;
  partnersPage: number;
  partnersTotal: number;
};

export type TransportPages = { routesPage: number; partnersPage: number; search: string };

export const transportKey = (token: string | null) => ["admin-transport", token ?? "guest"] as const;

const PAGE_SIZE = 10;

const searchKey = (text: string) =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Un serveur pas encore à jour renvoie tout : on découpe ici, sans garder le reste. */
function paged(data: TransportData, { routesPage, partnersPage, search }: TransportPages): TransportData {
  if (data.routesTotal != null) return data;
  const key = searchKey(search);
  const found = data.routes.filter((r) => searchKey(`${r.fromCity.name} ${r.toCity.name}`).includes(key));
  const cut = <T>(list: T[], wanted: number) => {
    const page = Math.min(wanted, Math.max(1, Math.ceil(list.length / PAGE_SIZE)));
    return { page, rows: list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) };
  };
  const routes = cut(found, routesPage);
  const partners = cut(data.partners, partnersPage);
  return {
    ...data,
    routes: routes.rows,
    partners: partners.rows,
    pageSize: PAGE_SIZE,
    routesPage: routes.page,
    routesTotal: found.length,
    routesCount: data.routes.length,
    partnersPage: partners.page,
    partnersTotal: data.partners.length,
  };
}

/** Une page de routes et de partenaires ; les pages quittées sont vite oubliées. */
export function useTransportAdmin(pages: TransportPages) {
  const token = useSession((state) => state.token);
  const { routesPage, partnersPage, search } = pages;
  return useQuery({
    queryKey: [...transportKey(token), routesPage, partnersPage, search],
    enabled: Boolean(token),
    queryFn: async () => {
      const params = `routesPage=${routesPage}&partnersPage=${partnersPage}&q=${encodeURIComponent(search)}`;
      return paged(await api<TransportData>(`/api/admin/transport?${params}`), pages);
    },
    placeholderData: keepPreviousData,
    gcTime: 30_000,
    retry: false,
  });
}

/** Ajoute (POST) ou modifie (PATCH) un transporteur, une route, un tarif, un partenaire ou un tarif général. */
export function saveTransport(method: "POST" | "PATCH", body: object) {
  return api<unknown>("/api/admin/transport", { method, body: JSON.stringify(body) });
}

/* ------------------------------ Statistiques ------------------------------ */

export const STATS_PERIODS = [
  { days: 7, label: "7 jours" },
  { days: 30, label: "30 jours" },
  { days: 90, label: "90 jours" },
  { days: 365, label: "1 an" },
] as const;

export type Count = { name: string; count: number };

export type ShipmentStats = {
  days: number;
  shipments: number;
  inTransit: number;
  kilograms: number;
  money: { currency: string; transport: number; customs: number; fees: number; finalDelivery: number }[];
  success: { received: number; closed: number; rate: number | null };
  incidents: { shipments: number; shipped: number; rate: number | null };
  byCountry: Count[];
  byProvince: Count[];
  byCity: Count[];
  routes: { from: string; to: string; shipments: number; transitDays: number | null; totalDays: number | null }[];
  partners: {
    name: string;
    expected: number;
    received: number;
    delivered: number;
    failures: number;
    holdDays: number | null;
  }[];
  recentIncidents: {
    shipmentId: string;
    route: string;
    label: string;
    note: string | null;
    by: string | null;
    at: string;
  }[];
  uncovered: { from: string; to: string; requests: number; lastAt: string }[];
};

export function useShipmentStats(days: number) {
  const token = useSession((state) => state.token);
  return useQuery({
    queryKey: ["admin-shipment-stats", token ?? "guest", days],
    enabled: Boolean(token),
    queryFn: () => api<ShipmentStats>(`/api/admin/shipments/stats?days=${days}`),
    retry: false,
  });
}

/* --------------------------------- Montants -------------------------------- */

export const APP_CURRENCIES = ["USD", "CDF", "KW"] as const;

/** Montant saisi : chiffres, une virgule, deux décimales. */
export function sanitizeAmount(raw: string) {
  const [whole = "", ...rest] = raw.replace(/\./g, ",").replace(/[^\d,]/g, "").split(",");
  return rest.length ? `${whole},${rest.join("").slice(0, 2)}` : whole;
}

/** « 12,5 » → 1250 ; vide → null (sur devis, ou à indiquer). */
export function parseAmount(text: string) {
  if (!text.trim()) return null;
  const value = Number.parseFloat(text.replace(",", "."));
  return Number.isFinite(value) ? Math.round(value * 100) : null;
}

export const amountText = (cents: number | null | undefined) =>
  cents == null ? "" : (cents / 100).toFixed(2).replace(".", ",").replace(/,00$/, "");

export const digits = (raw: string) => raw.replace(/\D/g, "");
