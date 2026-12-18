import { requireOptionalNativeModule } from "expo-modules-core";
import * as ExpoLocation from "expo-location";
import { useEffect, useState } from "react";
import { Platform } from "react-native";

import { api } from "@/src/api";
import { defaultCountry } from "@/src/countries";
import { getDeviceCoords } from "@/src/geo";
import { saveFeedZone } from "@/src/feed-zone";
import { kvGet, kvSet } from "@/src/offline/db";
import { countryByIso } from "@/src/phone";

const KEY = "device.country.v2";
/** Une position vérifiée reste valable 6 h (pas de GPS à chaque écran). */
const FRESH_MS = 6 * 60 * 60 * 1000;
/** Au-delà, on n'attend plus le GPS : repli fuseau / langue. */
const LOCATE_TIMEOUT_MS = 12_000;

type Cached = { iso: string; at: number; source: "location" | "guess" };

/** Fuseau horaire → pays : repli seulement si la position est indisponible. */
const TZ_COUNTRY: Record<string, string> = {
  "Africa/Kinshasa": "CD",
  "Africa/Lubumbashi": "CD",
  "Africa/Brazzaville": "CG",
  "Africa/Kigali": "RW",
  "Africa/Bujumbura": "BI",
  "Africa/Kampala": "UG",
  "Africa/Nairobi": "KE",
  "Africa/Dar_es_Salaam": "TZ",
  "Africa/Luanda": "AO",
  "Africa/Lusaka": "ZM",
  "Africa/Harare": "ZW",
  "Africa/Douala": "CM",
  "Africa/Libreville": "GA",
  "Africa/Malabo": "GQ",
  "Africa/Bangui": "CF",
  "Africa/Ndjamena": "TD",
  "Africa/Juba": "SS",
  "Africa/Lagos": "NG",
  "Africa/Accra": "GH",
  "Africa/Dakar": "SN",
  "Africa/Abidjan": "CI",
  "Africa/Bamako": "ML",
  "Africa/Ouagadougou": "BF",
  "Africa/Niamey": "NE",
  "Africa/Porto-Novo": "BJ",
  "Africa/Lome": "TG",
  "Africa/Conakry": "GN",
  "Africa/Casablanca": "MA",
  "Africa/Algiers": "DZ",
  "Africa/Tunis": "TN",
  "Africa/Cairo": "EG",
  "Africa/Johannesburg": "ZA",
  "Africa/Addis_Ababa": "ET",
  "Africa/Maputo": "MZ",
  "Europe/Paris": "FR",
  "Europe/Brussels": "BE",
  "Europe/Berlin": "DE",
  "Europe/London": "GB",
  "Europe/Zurich": "CH",
  "Europe/Luxembourg": "LU",
  "Europe/Amsterdam": "NL",
  "Europe/Madrid": "ES",
  "Europe/Rome": "IT",
  "Europe/Lisbon": "PT",
  "Europe/Istanbul": "TR",
  "Asia/Dubai": "AE",
  "Asia/Shanghai": "CN",
  "Asia/Kolkata": "IN",
  "America/Sao_Paulo": "BR",
  "America/Toronto": "CA",
  "America/Montreal": "CA",
  "America/New_York": "US",
  "America/Chicago": "US",
  "America/Denver": "US",
  "America/Los_Angeles": "US",
};

function fromTimezone() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return TZ_COUNTRY[tz] ?? null;
  } catch {
    return null;
  }
}

function fromLocale() {
  try {
    const tags: string[] =
      Platform.OS === "web" && typeof navigator !== "undefined"
        ? [...(navigator.languages ?? []), navigator.language]
        : [Intl.DateTimeFormat().resolvedOptions().locale];
    for (const tag of tags) {
      const region = /[-_]([A-Za-z]{2})(?:$|[-_])/.exec(tag ?? "")?.[1];
      if (region && countryByIso(region)) return region.toUpperCase();
    }
  } catch {
    /* ignore */
  }
  return null;
}

function readCache(): Cached | null {
  try {
    const raw = kvGet(KEY);
    if (!raw) return null;
    const row = JSON.parse(raw) as Cached;
    return countryByIso(row.iso) ? row : null;
  } catch {
    return null;
  }
}

function writeCache(row: Cached) {
  kvSet(KEY, JSON.stringify(row));
}

/** Position vérifiée encore fraîche → pas besoin de relocaliser. */
export function verifiedCountryIso() {
  const row = readCache();
  return row?.source === "location" && Date.now() - row.at < FRESH_MS
    ? row.iso
    : null;
}

/** Repli sans position : fuseau horaire, langue, RDC. */
export function guessCountryIso() {
  return (
    readCache()?.iso ?? fromTimezone() ?? fromLocale() ?? defaultCountry.iso
  );
}

async function isoFromCoords(lat: number, lng: number) {
  // Mobile : géocodage inverse du système (hors ligne possible).
  if (Platform.OS !== "web" && requireOptionalNativeModule("ExpoLocation")) {
    try {
      const [place] = await ExpoLocation.reverseGeocodeAsync({
        latitude: lat,
        longitude: lng,
      });
      const iso = place?.isoCountryCode?.toUpperCase();
      if (iso && countryByIso(iso)) return iso;
    } catch {
      /* repli serveur */
    }
  }
  // Web (ou échec natif) : géocodage inverse ShipShop.
  const data = await api<{ countryCode?: string }>(
    `/api/geo/reverse?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`,
  );
  const iso = data.countryCode?.toUpperCase();
  return iso && countryByIso(iso) ? iso : null;
}

/** Pays réel via la position (demande la permission si besoin). */
async function fromLocation(): Promise<string | null> {
  const coords = await getDeviceCoords();
  saveFeedZone({ lat: coords.latitude, lng: coords.longitude });
  return isoFromCoords(coords.latitude, coords.longitude);
}

let pending: Promise<string> | null = null;

/** Vérifie la position puis renvoie le pays (une seule localisation à la fois). */
export function detectCountryIso() {
  const fresh = verifiedCountryIso();
  if (fresh) return Promise.resolve(fresh);
  pending ??= (async () => {
    let iso: string | null = null;
    try {
      iso = await Promise.race([
        fromLocation(),
        new Promise<null>((resolve) =>
          setTimeout(() => resolve(null), LOCATE_TIMEOUT_MS),
        ),
      ]);
    } catch {
      iso = null;
    }
    if (iso) {
      writeCache({ iso, at: Date.now(), source: "location" });
      return iso;
    }
    const guess = fromTimezone() ?? fromLocale() ?? defaultCountry.iso;
    writeCache({ iso: guess, at: Date.now(), source: "guess" });
    return guess;
  })().finally(() => {
    pending = null;
  });
  return pending;
}

/**
 * Pays où se trouve l'utilisateur. `locating` reste vrai tant que la position
 * n'est pas vérifiée : l'indicatif n'est affiché qu'après.
 */
export function useDeviceCountry() {
  const [iso, setIso] = useState<string | null>(verifiedCountryIso);
  useEffect(() => {
    if (iso) return;
    let alive = true;
    void detectCountryIso().then((next) => {
      if (alive) setIso(next);
    });
    return () => {
      alive = false;
    };
  }, [iso]);
  return {
    country:
      countryByIso(iso) ?? countryByIso(guessCountryIso()) ?? defaultCountry,
    locating: !iso,
  };
}
