/**
 * Annuaire des Business (marketplace) : Boutiques, Restaurants, Pharmacies…
 * Même découpage que le site (src/lib/marketplace/directory.ts côté shop).
 */
import type { Ionicons } from "@expo/vector-icons";
import { useInfiniteQuery } from "@tanstack/react-query";
import type { Href } from "expo-router";
import type { ComponentProps } from "react";

import { api } from "@/src/api";

export type MarketEntryId = "boutiques" | "restaurants" | "supermarches" | "pharmacies" | "boulangeries" | "specialises";
type IconName = ComponentProps<typeof Ionicons>["name"];

export const MARKET_ENTRIES: { id: MarketEntryId; label: string; icon: IconName; color: string }[] = [
  { id: "boutiques", label: "Boutiques", icon: "storefront-outline", color: "#FF6600" },
  { id: "restaurants", label: "Restaurants", icon: "restaurant-outline", color: "#E5484D" },
  { id: "supermarches", label: "Supermarchés", icon: "cart-outline", color: "#0E9F6E" },
  { id: "pharmacies", label: "Pharmacies", icon: "medkit-outline", color: "#059669" },
  { id: "boulangeries", label: "Boulangeries", icon: "cafe-outline", color: "#B45309" },
  { id: "specialises", label: "Magasins spécialisés", icon: "construct-outline", color: "#5E5CE6" },
];

export function marketEntry(id: string | null | undefined) {
  return MARKET_ENTRIES.find((entry) => entry.id === id);
}

export function isMarketEntry(id: unknown): id is MarketEntryId {
  return typeof id === "string" && MARKET_ENTRIES.some((entry) => entry.id === id);
}

export function businessesHref(entry?: MarketEntryId): Href {
  return (entry ? { pathname: "/businesses", params: { entry } } : "/businesses") as Href;
}

export type BusinessCard = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
  type: { id: string; label: string; icon: string | null; sector: string } | null;
  entry: MarketEntryId;
  verified: boolean;
  city: { id: string; name: string } | null;
  commune: string | null;
  quartier: string | null;
  km: number | null;
  openNow: boolean | null;
  delivery: boolean;
  productsCount: number;
  fromUsdCents: number | null;
  previews: { productId: string; image: string }[];
};

export type DirectoryFacets = {
  entries: { id: MarketEntryId; label: string; count: number }[];
  types: { id: string; label: string; count: number }[];
  cities: { id: string; name: string; count: number }[];
  communes: { name: string; count: number }[];
};

export type DirectoryPage = {
  businesses: BusinessCard[];
  total: number;
  nextPage: number | null;
  truncated?: boolean;
  facets?: DirectoryFacets;
};

export type DirectorySort = "near" | "popular" | "recent";

export type DirectoryFilters = {
  entry?: MarketEntryId;
  type?: string;
  category?: string;
  city?: string;
  commune?: string;
  q?: string;
  /** Identifiant d'une fourchette de PRICE_RANGES. */
  price?: string;
  open?: boolean;
  delivery?: boolean;
  sort?: DirectorySort;
  radiusKm?: number;
};

/** Fourchettes (centimes USD) : « au moins un article dans la fourchette ». */
export const PRICE_RANGES: { id: string; label: string; min?: number; max?: number }[] = [
  { id: "", label: "Tous les prix" },
  { id: "0-500", label: "Moins de 5 $", max: 500 },
  { id: "500-2000", label: "5 à 20 $", min: 500, max: 2000 },
  { id: "2000-5000", label: "20 à 50 $", min: 2000, max: 5000 },
  { id: "5000-", label: "Plus de 50 $", min: 5000 },
];

export const RADII = [2, 5, 10, 25];
export const RADIUS_DEFAULT_KM = 10;

export type NearPoint = { lat: number; lng: number };

export function directoryParams(filters: DirectoryFilters, near: NearPoint | null, page: number) {
  const params = new URLSearchParams({ limit: "18", page: String(page) });
  const set = (key: string, value: string | undefined) => {
    if (value) params.set(key, value);
  };
  set("entry", filters.entry);
  set("type", filters.type);
  set("category", filters.category);
  set("city", filters.city);
  set("commune", filters.commune);
  set("q", filters.q?.trim());
  if (filters.open) params.set("open", "1");
  if (filters.delivery) params.set("delivery", "1");
  const price = PRICE_RANGES.find((range) => range.id === filters.price);
  if (price?.min != null) params.set("minPrice", String(price.min));
  if (price?.max != null) params.set("maxPrice", String(price.max));
  if (near) {
    params.set("lat", near.lat.toFixed(4));
    params.set("lng", near.lng.toFixed(4));
    params.set("radiusKm", String(filters.radiusKm ?? RADIUS_DEFAULT_KM));
  }
  if (filters.sort && (filters.sort !== "near" || near)) params.set("sort", filters.sort);
  if (page === 0) params.set("facets", "1");
  return params.toString();
}

/** Annuaire paginé ; les compteurs arrivent avec la première page. */
export function useBusinessDirectory(filters: DirectoryFilters, near: NearPoint | null) {
  const key = directoryParams(filters, near, 0);
  return useInfiniteQuery({
    queryKey: ["businesses", key],
    initialPageParam: 0,
    staleTime: 30_000,
    getNextPageParam: (last: DirectoryPage) => last.nextPage ?? undefined,
    queryFn: ({ pageParam }) =>
      api<DirectoryPage>(`/api/marketplace/businesses?${directoryParams(filters, near, pageParam)}`),
  });
}

export function distanceLabel(km: number) {
  return km < 1 ? `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m` : `${km.toFixed(1).replace(".", ",")} km`;
}
