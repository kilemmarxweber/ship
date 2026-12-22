import type { QueryClient } from "@tanstack/react-query";

import { api } from "@/src/api";
import { trackCisEvent } from "@/src/cis/events";
import type { Product } from "@/src/types";

type Patch = (product: Product) => Product;

/** Applique un correctif à un produit partout où il est en cache. */
function patchEverywhere(queryClient: QueryClient, id: string, patch: Patch) {
  const fix = (product: Product) =>
    product.id === id ? patch(product) : product;
  const visit = (data: unknown): unknown => {
    if (!data || typeof data !== "object") return data;
    const value = data as {
      product?: Product;
      products?: Product[];
      pages?: { products?: Product[] }[];
    };
    if (value.pages) {
      return {
        ...value,
        pages: value.pages.map((page) =>
          page.products ? { ...page, products: page.products.map(fix) } : page,
        ),
      };
    }
    if (value.products) return { ...value, products: value.products.map(fix) };
    if (value.product?.id === id)
      return { ...value, product: patch(value.product) };
    return data;
  };
  for (const key of [["feed"], ["shop-products"], ["product", id]]) {
    queryClient.setQueriesData({ queryKey: key }, visit);
  }
}

/** Ajoute 1 commentaire au compteur, partout (fil, boutique, fiche). */
export function bumpComments(queryClient: QueryClient, id: string, by: 1 | -1) {
  patchEverywhere(queryClient, id, (product) => ({
    ...product,
    commentsCount: Math.max(0, product.commentsCount + by),
  }));
}

/** Nombre de vues connu dans un des caches (la fiche seule ne le renvoie pas). */
export function cachedViews(queryClient: QueryClient, id: string) {
  let views: number | undefined;
  for (const [, data] of queryClient.getQueriesData<unknown>({})) {
    const value = data as
      { products?: Product[]; pages?: { products?: Product[] }[] } | undefined;
    const rows = value?.pages
      ? value.pages.flatMap((page) => page.products ?? [])
      : (value?.products ?? []);
    const hit = rows.find?.((row) => row?.id === id);
    if (typeof hit?.viewsCount === "number")
      views = Math.max(views ?? 0, hit.viewsCount);
  }
  return views;
}

/**
 * J'aime / je n'aime plus : mise à jour immédiate, puis valeur du serveur.
 * Même API que le fil Pour toi.
 */
export async function toggleProductLike(
  queryClient: QueryClient,
  product: Product,
  source: string,
) {
  const liked = product.likedByMe;
  patchEverywhere(queryClient, product.id, (item) => ({
    ...item,
    likedByMe: !liked,
    likesCount: Math.max(0, item.likesCount + (liked ? -1 : 1)),
  }));
  try {
    const data = await api<{ liked?: boolean; likesCount?: number }>(
      `/api/products/${product.id}/like`,
      { method: liked ? "DELETE" : "POST" },
    );
    if (!liked) {
      trackCisEvent({
        type: "product_like",
        productId: product.id,
        shopId: product.shop?.id,
        category: product.category,
        payload: { source },
      });
    }
    patchEverywhere(queryClient, product.id, (item) => ({
      ...item,
      likedByMe: typeof data.liked === "boolean" ? data.liked : !liked,
      likesCount:
        typeof data.likesCount === "number" ? data.likesCount : item.likesCount,
    }));
    return true;
  } catch {
    patchEverywhere(queryClient, product.id, (item) => ({
      ...item,
      likedByMe: liked,
      likesCount: Math.max(0, item.likesCount + (liked ? 1 : -1)),
    }));
    return false;
  }
}

/**
 * Favori : garde l'article pour plus tard. Privé, sans message au vendeur
 * (contrairement au « J'aime »). Même principe : immédiat à l'écran, puis
 * valeur du serveur, retour arrière en cas d'échec.
 */
export async function toggleProductFavorite(
  queryClient: QueryClient,
  product: Pick<Product, "id" | "favoritedByMe">,
) {
  const saved = Boolean(product.favoritedByMe);
  const set = (value: boolean, count: (current: number) => number) =>
    patchEverywhere(queryClient, product.id, (item) => ({
      ...item,
      favoritedByMe: value,
      favoritesCount: Math.max(0, count(item.favoritesCount ?? 0)),
    }));
  set(!saved, (n) => n + (saved ? -1 : 1));
  try {
    const data = await api<{ favorited?: boolean; favoritesCount?: number }>(
      `/api/products/${encodeURIComponent(product.id)}/favorite`,
      { method: saved ? "DELETE" : "POST" },
    );
    set(data.favorited ?? !saved, (n) => data.favoritesCount ?? n);
    void queryClient.invalidateQueries({ queryKey: ["favorite-products"] });
    return true;
  } catch {
    set(saved, (n) => n + (saved ? 1 : -1));
    return false;
  }
}
