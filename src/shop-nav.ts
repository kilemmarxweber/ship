import type { QueryClient } from "@tanstack/react-query";
import { router } from "expo-router";

import { rememberShop } from "@/src/shop-kind";
import type { Product, ShopCard } from "@/src/types";

/**
 * Ouvre la page boutique (même écran depuis Découvrir et Pour toi).
 * `productId` place l'article tapé en tête du catalogue.
 */
export function openShopPage(
  shop: { slug?: string | null; businessType?: ShopCard["businessType"] } | null | undefined,
  productId?: string,
) {
  const slug = shop?.slug;
  // Le type connu d'ici sert à la phrase de chargement de la page.
  rememberShop(shop);
  if (!slug) {
    if (productId) router.push({ pathname: "/product/[id]", params: { id: productId } });
    return;
  }
  router.push({
    pathname: "/shop/[slug]",
    params: productId ? { slug, product: productId } : { slug },
  });
}

type FeedCache = { pages: { products: Product[] }[]; pageParams: unknown[] };

/** Répercute un (dés)abonnement fait sur la page boutique dans le fil Pour toi. */
export function syncShopFollowInFeed(
  queryClient: QueryClient,
  shopId: string,
  followedByMe: boolean,
  followersCount?: number,
) {
  queryClient.setQueriesData<FeedCache>({ queryKey: ["feed"] }, (current) => {
    if (!current?.pages) return current;
    return {
      ...current,
      pages: current.pages.map((page) => ({
        ...page,
        products: page.products.map((item) =>
          item.shop?.id === shopId
            ? {
                ...item,
                shop: {
                  ...item.shop,
                  followedByMe,
                  followersCount: followersCount ?? item.shop.followersCount,
                },
              }
            : item,
        ),
      })),
    };
  });
}

/** Lien WhatsApp vers le numéro de la boutique, message prérempli. */
export function whatsAppUrl(phone: string, text: string) {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
