/**
 * Zone de l'utilisateur pour le fil « Pour toi » (proximité, boosts ciblés
 * par ville / commune) et graine de session (varie l'ordre à chaque visite).
 *
 * Aucune demande de permission ici : la position n'est lue que si elle est
 * déjà autorisée (sinon le fil reste national, sans fenêtre surprise).
 */
import * as ExpoLocation from "expo-location";
import { requireOptionalNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

import { api } from "@/src/api";
import { getDeviceCoords } from "@/src/geo";
import { kvGet, kvSet } from "@/src/offline/db";

const KEY = "feed.zone.v1";
/** Position considérée fraîche pendant 30 min. */
const FRESH_MS = 30 * 60_000;

export type FeedZone = {
  lat: number;
  lng: number;
  city?: string | null;
  commune?: string | null;
  quartier?: string | null;
  /** Code pays ISO (CD…) et province : ciblage ShipBoost, jamais de coordonnées en plus */
  country?: string | null;
  province?: string | null;
  at: number;
};

export function readFeedZone(): FeedZone | null {
  try {
    const raw = kvGet(KEY);
    if (!raw) return null;
    const zone = JSON.parse(raw) as FeedZone;
    return Number.isFinite(zone.lat) && Number.isFinite(zone.lng) ? zone : null;
  } catch {
    return null;
  }
}

export function saveFeedZone(zone: Omit<FeedZone, "at">) {
  const prev = readFeedZone();
  // Même endroit (~1 km) : on garde ville / commune déjà connues.
  const same =
    prev &&
    Math.abs(prev.lat - zone.lat) < 0.01 &&
    Math.abs(prev.lng - zone.lng) < 0.01;
  kvSet(
    KEY,
    JSON.stringify({
      ...(same ? prev : {}),
      ...zone,
      city: zone.city ?? (same ? prev?.city : null),
      commune: zone.commune ?? (same ? prev?.commune : null),
      quartier: zone.quartier ?? (same ? prev?.quartier : null),
      country: zone.country ?? (same ? prev?.country : null),
      province: zone.province ?? (same ? prev?.province : null),
      at: Date.now(),
    }),
  );
}

export async function locationAlreadyAllowed() {
  try {
    if (Platform.OS === "web") {
      const perms = globalThis.navigator?.permissions;
      if (!perms?.query) return false;
      const state = await perms.query({
        name: "geolocation" as PermissionName,
      });
      return state.state === "granted";
    }
    if (!requireOptionalNativeModule("ExpoLocation")) return false;
    const current = await ExpoLocation.getForegroundPermissionsAsync();
    return current.status === "granted";
  } catch {
    return false;
  }
}

let pending: Promise<FeedZone | null> | null = null;

/** Met la zone à jour si besoin (position déjà autorisée seulement). */
export function refreshFeedZone(): Promise<FeedZone | null> {
  const cached = readFeedZone();
  if (cached && Date.now() - cached.at < FRESH_MS && cached.city) {
    return Promise.resolve(cached);
  }
  pending ??= (async () => {
    try {
      if (!(await locationAlreadyAllowed())) return cached;
      const coords = await getDeviceCoords();
      // Coordonnées tout de suite (proximité) ; ville / commune ensuite.
      saveFeedZone({ lat: coords.latitude, lng: coords.longitude });
      let place: {
        city?: string;
        commune?: string;
        quartier?: string;
        countryCode?: string;
        province?: string;
      } = {};
      try {
        place = await api(
          `/api/geo/reverse?lat=${encodeURIComponent(String(coords.latitude))}&lng=${encodeURIComponent(String(coords.longitude))}`,
        );
      } catch {
        /* ville inconnue : la proximité GPS suffit */
      }
      saveFeedZone({
        lat: coords.latitude,
        lng: coords.longitude,
        city: place.city ?? null,
        commune: place.commune ?? null,
        quartier: place.quartier ?? null,
        country: place.countryCode || null,
        province: place.province || null,
      });
      return readFeedZone();
    } catch {
      return cached;
    }
  })().finally(() => {
    pending = null;
  });
  return pending;
}

/** Ajoute la zone connue aux paramètres du fil. */
export function appendFeedZone(params: URLSearchParams) {
  const zone = readFeedZone();
  if (!zone) return;
  params.set("nearLat", zone.lat.toFixed(4));
  params.set("nearLng", zone.lng.toFixed(4));
  if (zone.city) params.set("nearCity", zone.city);
  if (zone.commune) params.set("nearCommune", zone.commune);
  if (zone.quartier) params.set("nearQuartier", zone.quartier);
  if (zone.country) params.set("nearCountry", zone.country);
  if (zone.province) params.set("nearProvince", zone.province);
}

/** Graine du fil : nouvelle à chaque ouverture de l'app → ordre renouvelé. */
let seed = Math.random().toString(36).slice(2, 10);

export function feedSeed() {
  return seed;
}

/** Rafraîchissement (tirer vers le bas en haut du fil) : nouvel ordre. */
export function renewFeedSeed() {
  seed = Math.random().toString(36).slice(2, 10);
  return seed;
}
