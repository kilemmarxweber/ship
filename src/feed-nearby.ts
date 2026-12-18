/**
 * Boutiques près de l'acheteur (carte « Boutiques près de toi » du fil) et
 * alertes : boutique toute proche qui a un article aimé / très aimé.
 * Rien sans position déjà autorisée (pas de demande de permission ici).
 */
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { Platform } from "react-native";

import { api } from "@/src/api";
import { readFeedZone } from "@/src/feed-zone";
import { coverOf } from "@/src/media";
import { kvGet, kvSet } from "@/src/offline/db";
import { showToast } from "@/src/toast";

export type NearbyShop = {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
  km: number;
  productsCount: number;
  likedByMe: number;
  likes: number;
  topProduct: {
    id: string;
    title: string;
    image: string | null;
    likes: number;
  } | null;
  /** Vitrine (jusqu'à 4 photos) ; absente sur un serveur pas encore à jour. */
  previews?: { id: string; image: string }[];
};

export type NearbyAlert = {
  shopId: string;
  slug: string;
  shopName: string;
  km: number;
  productId: string;
  productTitle: string;
  image: string | null;
  reason: "liked" | "popular";
};

type NearbyResponse = { shops: NearbyShop[]; alerts: NearbyAlert[] };

export function formatKm(km: number) {
  if (km < 1) return `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`;
  return `${km.toFixed(1).replace(".", ",")} km`;
}

/** `zoneKey` change quand la position est rafraîchie (1re page du fil). */
export function useNearbyShops(enabled: boolean, zoneKey: unknown) {
  const zone = enabled ? readFeedZone() : null;
  // ~1 km de précision dans la clé : pas de requête à chaque pas.
  const lat = zone ? Number(zone.lat.toFixed(2)) : null;
  const lng = zone ? Number(zone.lng.toFixed(2)) : null;
  void zoneKey;
  return useQuery({
    queryKey: ["feed-nearby", lat, lng],
    enabled: enabled && lat !== null && lng !== null,
    staleTime: 10 * 60_000,
    queryFn: () =>
      api<NearbyResponse>(
        `/api/feed/nearby?lat=${zone!.lat.toFixed(4)}&lng=${zone!.lng.toFixed(4)}`,
      ),
  });
}

const ALERT_KEY = "feed.nearby.alert.v1";

function alertSeen(key: string) {
  try {
    if (Platform.OS === "web") {
      return globalThis.localStorage?.getItem(ALERT_KEY) === key;
    }
    return kvGet(ALERT_KEY) === key;
  } catch {
    return false;
  }
}

function markAlert(key: string) {
  try {
    if (Platform.OS === "web") globalThis.localStorage?.setItem(ALERT_KEY, key);
    else kvSet(ALERT_KEY, key);
  } catch {
    /* sans gravité */
  }
}

/** Alerte dans l'app : une seule par jour (le serveur envoie aussi la push). */
export function useNearbyAlert(alert: NearbyAlert | undefined) {
  useEffect(() => {
    if (!alert) return;
    const key = `${new Date().toISOString().slice(0, 10)}:${alert.shopId}`;
    if (alertSeen(key)) return;
    markAlert(key);
    const where = formatKm(alert.km);
    const message =
      alert.reason === "liked"
        ? `📍 ${alert.shopName} est à ${where} : « ${alert.productTitle} » que tu as aimé y est dispo.`
        : `📍 Très aimé à ${where} : « ${alert.productTitle} » chez ${alert.shopName}.`;
    showToast(
      message,
      "info",
      {
        href: {
          pathname: "/shop/[slug]",
          params: { slug: alert.slug, product: alert.productId },
        },
        label: "Voir",
        // Vidéo seule : sa vignette .jpg (une image ne lit pas un .mp4).
        image: alert.image ? coverOf([alert.image]) : null,
      },
      { duration: 9000 },
    );
  }, [alert]);
}
