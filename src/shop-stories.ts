import { useQuery } from "@tanstack/react-query";

import { api } from "@/src/api";
import type { GrowthStory } from "@/src/types";

/** Story vendeur (24 h) renvoyée par /api/stories. */
export type ShopStory = {
  id: string;
  shopId: string;
  mediaUrl: string;
  caption: string | null;
  productId: string | null;
  createdAt: string;
  expiresAt: string;
};

export type ShopStoriesPayload = {
  shop: { id: string; name: string; slug: string; logoUrl: string | null };
  stories: ShopStory[];
  /** Vrai si l'utilisateur connecté peut publier sur cette boutique. */
  canPost: boolean;
};

export const shopStoriesKey = (shopId: string) => ["shop-stories", shopId];
export const storyShopsKey = (ids: string[]) => ["story-shops", ids.join(",")];

export function fetchShopStories(shopId: string) {
  return api<ShopStoriesPayload>(
    `/api/stories?shopId=${encodeURIComponent(shopId)}`,
  );
}

/** Stories actives d'une boutique (et droit de publier). */
export function useShopStories(shopId: string | null | undefined) {
  return useQuery({
    queryKey: shopStoriesKey(shopId ?? ""),
    enabled: Boolean(shopId),
    staleTime: 30_000,
    queryFn: () => fetchShopStories(shopId!),
  });
}

/** Ensemble des boutiques (parmi `shopIds`) qui ont une story active. */
export function useStoryShops(shopIds: string[]) {
  const ids = [...new Set(shopIds.filter(Boolean))].sort().slice(0, 60);
  return useQuery({
    queryKey: storyShopsKey(ids),
    enabled: ids.length > 0,
    staleTime: 60_000,
    placeholderData: (previous) => previous,
    queryFn: async () => {
      const data = await api<{ shopIds?: string[] }>(
        `/api/stories?shopIds=${encodeURIComponent(ids.join(","))}`,
      );
      return new Set(data.shopIds ?? []);
    },
  });
}

export function publishShopStories(input: {
  shopId: string;
  media: string[];
  caption?: string;
}) {
  return api<{ stories: ShopStory[] }>("/api/stories", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function deleteShopStory(id: string) {
  return api<{ ok: boolean }>(`/api/stories/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

/** Forme attendue par le lecteur plein écran (partagé avec les partenaires). */
export function toViewerStories(stories: ShopStory[]): GrowthStory[] {
  return stories.map((row) => ({
    id: row.id,
    title: row.caption ?? "",
    body: null,
    mediaUrl: row.mediaUrl,
    productId: row.productId,
    createdAt: row.createdAt,
  }));
}
