import type { Product } from "@/src/types";

export type CatalogProduct = Product & {
  location?: string | null;
  createdAt?: string;
};

export type CatalogView = "grid" | "list";
export type CatalogFilter = "all" | "active" | "promo" | "low" | "out";
export type CatalogSort = "recent" | "likes" | "priceAsc" | "priceDesc";

/** Seuil « stock bas » (inclus), au-delà de 0. */
export const LOW_STOCK = 3;

export const CATALOG_FILTERS: { id: CatalogFilter; label: string }[] = [
  { id: "all", label: "Tous" },
  { id: "active", label: "En vente" },
  { id: "promo", label: "Promo" },
  { id: "low", label: "Stock bas" },
  { id: "out", label: "Épuisé" },
];

export const CATALOG_SORTS: { id: CatalogSort; label: string }[] = [
  { id: "recent", label: "Récents" },
  { id: "likes", label: "Plus aimés" },
  { id: "priceAsc", label: "Prix croissant" },
  { id: "priceDesc", label: "Prix décroissant" },
];

export function isOut(item: CatalogProduct) {
  return (
    item.status === "SOLD" ||
    (typeof item.quantity === "number" && item.quantity <= 0)
  );
}

export function isLow(item: CatalogProduct) {
  return (
    !isOut(item) &&
    typeof item.quantity === "number" &&
    item.quantity <= LOW_STOCK
  );
}

export function isPromo(item: CatalogProduct) {
  return (
    Boolean(item.promoPercent && item.promoPercent > 0) ||
    Boolean(item.compareAtCents && item.compareAtCents > item.priceCents)
  );
}
