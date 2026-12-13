import { useQuery } from "@tanstack/react-query";

import { api } from "@/src/api";

/**
 * Fond de carte fourni par le serveur (`/api/map/config`) : la clé CARTO
 * reste dans le .env du serveur, pas dans l'APK. Sans clé (ou hors ligne),
 * repli sur OpenStreetMap.
 */
export type MapTiles = {
  provider: string;
  /** Gabarit {z}/{x}/{y} ; {r} = « @2x » (tuiles nettes sur mobile). */
  url: string;
  attribution: string;
  maxZoom: number;
};

export const OSM_TILES: MapTiles = {
  provider: "osm",
  url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  attribution: "© OpenStreetMap contributors",
  maxZoom: 19,
};

function isTiles(value: unknown): value is MapTiles {
  const v = value as MapTiles | null;
  return Boolean(
    v &&
    typeof v.url === "string" &&
    v.url.startsWith("https://") &&
    v.url.includes("{z}") &&
    typeof v.attribution === "string",
  );
}

/** Sources de tuiles dans l'ordre d'essai (principale puis repli). */
export function useMapTiles() {
  const query = useQuery({
    queryKey: ["map-config"],
    queryFn: () =>
      api<{ tiles?: unknown; fallback?: unknown }>("/api/map/config"),
    staleTime: 60 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
    retry: 1,
  });
  const hosts: MapTiles[] = [];
  if (isTiles(query.data?.tiles)) hosts.push(query.data.tiles);
  if (
    isTiles(query.data?.fallback) &&
    query.data.fallback.url !== hosts[0]?.url
  ) {
    hosts.push(query.data.fallback);
  }
  if (!hosts.some((h) => h.url === OSM_TILES.url)) hosts.push(OSM_TILES);
  // Tant que la config arrive, on attend (évite de charger puis remplacer).
  const ready = !query.isPending;
  return { hosts, ready };
}

export function tileUrl(tiles: MapTiles, z: number, x: number, y: number) {
  return tiles.url
    .replace("{z}", String(z))
    .replace("{x}", String(x))
    .replace("{y}", String(y))
    .replace("{r}", "@2x");
}
