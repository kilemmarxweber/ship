import { useQuery } from "@tanstack/react-query";
import { useFocusEffect } from "expo-router";
import { useCallback } from "react";

import { api } from "@/src/api";
import type { GrowthBadge } from "@/src/growth";
import { useMe } from "@/src/me";
import { useSession } from "@/src/session";

type GrowthMe = {
  badges?: GrowthBadge[];
  kycApproved?: boolean;
  isPlatformOwner?: boolean;
  /** Tout vendeur avec une boutique active (calculé par l'API). */
  canGoLive?: boolean;
  /** Boutiques qui peuvent diffuser (vendeur avec plusieurs boutiques). */
  liveShops?: { id: string; name: string }[];
  /** Boutiques d'autres vendeurs à présenter contre commission (ShopCreator). */
  creatorShops?: { id: string; name: string }[];
};

type GiftRow = { id: string; kind: string; amountCents: number; from: { name: string } };
type LiveRow = { id: string; title: string; status?: string; user?: { id: string } };

export type LiveShopChoice = { id: string; name: string; promo: boolean };

/** Ce qu'il faut au studio et à la préparation d'un live. */
export function useGrowthLive() {
  const token = useSession((state) => state.token);
  const account = useMe();
  const me = useQuery({
    queryKey: ["growth-me", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<GrowthMe>("/api/growth/me"),
  });
  const gifts = useQuery({
    queryKey: ["growth-gifts", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<{ received?: GiftRow[] }>("/api/growth/gifts").catch(() => ({ received: [] as GiftRow[] })),
  });
  const lives = useQuery({
    queryKey: ["growth-lives", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<{ lives?: LiveRow[] }>("/api/growth/lives").catch(() => ({ lives: [] as LiveRow[] })),
  });

  // Retour sur l'écran : un live a pu se terminer entre-temps.
  const { refetch } = lives;
  useFocusEffect(
    useCallback(() => {
      if (token) void refetch();
    }, [token, refetch]),
  );

  // Live ouvert à tous les vendeurs : pas de badge ni de seuil d'abonnés.
  // Un promoteur sans boutique diffuse le catalogue d'une boutique qui l'accepte.
  const own = me.data?.liveShops ?? [];
  const promo = (me.data?.creatorShops ?? []).filter((row) => !own.some((item) => item.id === row.id));
  const shops: LiveShopChoice[] = [
    ...own.map((row) => ({ ...row, promo: false })),
    ...promo.map((row) => ({ ...row, promo: true })),
  ];
  const myId = account.data?.id;
  // Mon live en cours seulement (pas celui d'un autre vendeur).
  const activeLive = (lives.data?.lives ?? []).find(
    (row) => Boolean(myId) && row.user?.id === myId && (row.status === "LIVE" || row.status === "PAUSED"),
  );
  return { me, gifts, shops, activeLive, canGoLive: Boolean(me.data?.canGoLive) || promo.length > 0 };
}
