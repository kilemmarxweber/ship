/**
 * Adresse, zones et moyens de transport d'un livreur ou d'un partenaire : du
 * formulaire vers la requête. Fonctions pures.
 */
import { NO_CITY, placeKey } from "@/src/cities";
import type { Place, PlaceInput, ZoneRef } from "@/src/shop-users";

/** Adresse en cours de saisie. */
export type PlaceDraft = {
  city: { id: string | null; name: string };
  commune: string;
  quartier: string;
  avenue: string;
  parcelle: string;
  /** « latitude, longitude ». Vide : pas de position relevée. */
  position: string;
};

/** « -11.66, 27.48 », tel que copié depuis une carte. Vide : pas de position. */
export function parsePosition(text: string) {
  if (!text.trim()) return { lat: null, lng: null };
  const match = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(text);
  return match ? { lat: Number(match[1]), lng: Number(match[2]) } : null;
}

export function placeDraft(place?: Place | null, city?: Place["city"]): PlaceDraft {
  return {
    city: place?.city ?? city ?? NO_CITY,
    commune: place?.commune ?? "",
    quartier: place?.quartier ?? "",
    avenue: place?.avenue ?? "",
    parcelle: place?.parcelle ?? "",
    position: place?.lat != null && place.lng != null ? `${place.lat}, ${place.lng}` : "",
  };
}

const typed = (at: PlaceDraft) => [at.commune, at.quartier, at.avenue, at.parcelle].some((text) => text.trim());

/** Ce qui manque à l'adresse, ou null. `required` : la commune est obligatoire. */
export function placeProblem(at: PlaceDraft, required: boolean) {
  if (!required && !typed(at)) return null;
  if (!at.city.id) return "Choisissez la ville.";
  return at.commune.trim() ? null : "Indiquez la commune.";
}

/** Adresse à envoyer. Rien de saisi à la place d'une ancienne adresse libre : elle reste. */
export function placeInput(at: PlaceDraft, freeAddress: string | null): PlaceInput {
  const position = parsePosition(at.position) ?? { lat: null, lng: null };
  if (freeAddress && !typed(at)) return position;
  return {
    cityId: at.city.id,
    commune: at.commune.trim() || null,
    quartier: at.quartier.trim() || null,
    avenue: at.avenue.trim() || null,
    parcelle: at.parcelle.trim() || null,
    ...position,
  };
}

/** Ancien serveur : il ne connaît que l'adresse en une ligne. */
export function placeText(at: PlaceDraft, freeAddress: string | null) {
  if (!typed(at)) return freeAddress || at.city.name.trim() || null;
  const part = (before: string, text: string) => (text.trim() ? before + text.trim() : "");
  return [
    part("Av. ", at.avenue),
    part(/^\d/.test(at.parcelle.trim()) ? "n° " : "", at.parcelle),
    part("Q. ", at.quartier),
    part("C. ", at.commune),
    at.city.name.trim(),
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * Zones de la ville choisie, plus celles déjà cochées ailleurs : rien n'est
 * coché sans être vu. Un ancien serveur ne dit pas la ville : toutes.
 */
export function zonesOf(zones: ZoneRef[], cityId: string | null, chosen: string[]) {
  const oneCity = new Set(zones.map((zone) => zone.cityId)).size === 1;
  return zones.filter(
    (zone) => !zone.cityId || zone.cityId === cityId || (!cityId && oneCity) || chosen.includes(zone.id),
  );
}

/** Zone de la commune de l'adresse : proposée tant qu'on n'a pas choisi à la main. */
export function zonesAt(zones: ZoneRef[], at: PlaceDraft) {
  const commune = placeKey(at.commune);
  if (!commune || !at.city.id) return [];
  const same = zones.filter((zone) => placeKey(zone.commune) === commune);
  const here = same.filter((zone) => zone.cityId === at.city.id);
  // Ville inconnue (ancien serveur) : seulement si une seule zone porte ce nom.
  return (here.length > 0 ? here : same.length === 1 && !same[0]?.cityId ? same : []).map((zone) => zone.id);
}

// ─── Couverture d'un partenaire ─────────────────────────────────────────────
// Écrite en clair, comme sur le site (src/lib/people/coverage.ts) : « Gombe,
// Limete, Kampemba (Lubumbashi), Goma (toute la ville) ». Sans parenthèses :
// une commune de la ville de l'adresse, ou un texte libre plus ancien.

export const MAX_COVERAGE = 500;
const WHOLE = "toute la ville";

const partsOf = (text: string) => text.split(",").map((part) => part.trim()).filter(Boolean);
const tagged = (name: string, note: string) => `${name} (${note})`;
const same = (a: string, b: string) => placeKey(a) === placeKey(b);

/** Ville écrite entre parenthèses, ou ville entière ; null pour le reste. */
function cityOf(part: string) {
  const [, name, note] = /^(.+?)\s*\(([^()]+)\)$/.exec(part) ?? [];
  return name && note ? (same(note, WHOLE) ? name : note) : null;
}

const isCommune = (part: string, commune: string, city: string, home: boolean) =>
  same(part, tagged(commune, city)) || (home && same(part, commune));

/** Villes nommées dans le texte, sans doublon. */
export function coverageCities(text: string) {
  const names: string[] = [];
  for (const part of partsOf(text)) {
    const city = cityOf(part);
    if (city && !names.some((name) => same(name, city))) names.push(city);
  }
  return names;
}

export const coversCity = (text: string, city: string) =>
  partsOf(text).some((part) => same(part, tagged(city, WHOLE)));

/** `home` : ville de l'adresse, ses communes s'écrivent sans parenthèses. */
export const coversCommune = (text: string, commune: string, city: string, home: boolean) =>
  partsOf(text).some((part) => isCommune(part, commune, city, home));

/** Ajoute ou retire une commune ; elle remplace « toute la ville ». */
export function toggleCommune(text: string, commune: string, city: string, home: boolean) {
  const parts = partsOf(text);
  if (coversCommune(text, commune, city, home)) {
    return parts.filter((part) => !isCommune(part, commune, city, home)).join(", ");
  }
  const kept = parts.filter((part) => !same(part, tagged(city, WHOLE)));
  return [...kept, home ? commune : tagged(commune, city)].join(", ");
}

/** Toute la ville, à la place de ses communes ; ou l'inverse. */
export function toggleCity(text: string, city: string, communes: string[], home: boolean) {
  const parts = partsOf(text);
  if (coversCity(text, city)) return parts.filter((part) => !same(part, tagged(city, WHOLE))).join(", ");
  const kept = parts.filter((part) => !communes.some((commune) => isCommune(part, commune, city, home)));
  return [...kept, tagged(city, WHOLE)].join(", ");
}

/** Retire une ville ajoutée et ses communes. */
export const withoutCity = (text: string, city: string) =>
  partsOf(text)
    .filter((part) => {
      const named = cityOf(part);
      return !named || !same(named, city);
    })
    .join(", ");
