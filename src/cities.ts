import { useQuery } from "@tanstack/react-query";

import { api } from "@/src/api";
import { useSession } from "@/src/session";

export type City = {
  id: string;
  name: string;
  countryIso: string;
  provinceName: string;
  lat: number;
  lng: number;
  /** Livraison locale ouverte dans la ville. */
  delivers: boolean;
};

export type Country = { iso2: string; name: string };

type CityData = {
  /** Tous les pays, par ordre alphabétique ; sans ville = pas encore ouvert. */
  countries: Country[];
  cities: City[];
  /** Pays du compte connecté, pour présélectionner. */
  homeCountry?: string | null;
  /** Owner ou admin Kuetu Shop : peut ajouter un pays ou une ville. */
  canEdit?: boolean;
};

/** Ville choisie : identifiant du référentiel + nom affiché. */
export type CityChoice = { id: string | null; name: string };

export const NO_CITY: CityChoice = { id: null, name: "" };

/** Pays et villes proposés par le serveur. */
export function useCities() {
  const token = useSession((state) => state.token);
  return useQuery({
    queryKey: ["geo-cities", token ?? "guest"],
    staleTime: 60 * 60 * 1000,
    queryFn: () => api<CityData>("/api/geo/cities"),
  });
}

export type Commune = { name: string; quartiers: string[] };

const NO_COMMUNES: Commune[] = [];

/** Communes et quartiers connus d'une ville ; vide tant qu'elle n'est pas choisie. */
export function useCommunes(cityId: string | null) {
  const { data } = useQuery({
    queryKey: ["geo-communes", cityId],
    enabled: Boolean(cityId),
    staleTime: 60 * 60 * 1000,
    queryFn: () => api<{ communes?: Commune[] }>(`/api/geo/cities/${encodeURIComponent(cityId ?? "")}`),
  });
  return data?.communes ?? NO_COMMUNES;
}

/** Ville par son nom ; rien si deux villes le portent. */
export function cityNamed(cities: City[], name: string) {
  const hits = cities.filter((city) => foldText(city.name) === foldText(name));
  return hits.length === 1 ? hits[0] : undefined;
}

/** « La Gombe » = « Gombe », « Ngiri-Ngiri » = « Ngiri Ngiri ». */
export function placeKey(text: string) {
  return foldText(text)
    .replace(/^(la|le|les)\s+/, "")
    .replace(/[-\s]+/g, " ");
}

export function foldText(text: string) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/** Pour chercher dans une liste : « RDC » trouve « RD Congo ». */
export function searchKey(text: string) {
  return foldText(text).replace(/[^\p{L}\p{N}]/gu, "");
}

export type GeoPlace = {
  city: CityChoice;
  commune: string;
  quartier: string;
  avenue: string;
  houseNumber: string;
};

/** Adresse d'un point GPS ; `city.id` est null hors des villes connues. */
export async function reverseGeo(lat: number, lng: number): Promise<GeoPlace> {
  const geo = await api<{
    city?: string;
    cityId?: string | null;
    commune?: string;
    quartier?: string;
    avenue?: string;
    houseNumber?: string;
  }>(
    `/api/geo/reverse?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`,
  );
  return {
    city: { id: geo.cityId ?? null, name: geo.city?.trim() ?? "" },
    commune: geo.commune?.trim() ?? "",
    quartier: geo.quartier?.trim() ?? "",
    avenue: geo.avenue?.trim() ?? "",
    houseNumber: geo.houseNumber?.trim() ?? "",
  };
}
