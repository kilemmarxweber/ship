import type { QueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";

import { api, mediaUrl } from "@/src/api";
import { eventPosterUrl } from "@/src/event-poster";
import { snapshotGet, snapshotSet } from "@/src/offline/db";
import type { PublicEvent } from "@/src/tickets";

/** Dernière liste reçue, gardée sur le téléphone. */
const SNAP = "public-events";
/** Affiches téléchargées d'avance : la première carte apparaît sans fondu vide. */
const PREFETCH_POSTERS = 3;

function prefetchPosters(events: PublicEvent[]) {
  const uris = events.slice(0, PREFETCH_POSTERS).map((event) => {
    const raw = eventPosterUrl(event.imageUrl, event.id);
    return mediaUrl(raw) ?? raw;
  });
  if (uris.length) void Image.prefetch(uris, "memory-disk").catch(() => false);
}

/**
 * Requête unique des événements publics (Découvrir « Concerts & billets »).
 * Même clé partout : le préchargement fait au démarrage (onglets) sert
 * directement à Découvrir, qui n'attend plus le réseau à son ouverture.
 */
export const publicEventsQuery = {
  queryKey: ["public-events"] as const,
  queryFn: async () => {
    const data = await api<{ events: PublicEvent[] }>("/api/events");
    prefetchPosters(data.events ?? []);
    snapshotSet(SNAP, data.events ?? []);
    return data;
  },
  staleTime: 60_000,
  gcTime: 24 * 60 * 60 * 1000,
};

/** Seuls les événements pas encore finis sont mis en avant (même avec une liste gardée). */
export const upcomingEvents = (events: PublicEvent[]) =>
  events.filter((event) => new Date(event.endsAt).getTime() > Date.now());

/** Événement trouvé par la recherche : à venir, ou passé mais payé par le compte. */
export type EventHit = {
  id: string;
  title: string;
  imageUrl: string | null;
  organizerName: string;
  venue: string;
  city: string;
  startsAt: string;
  liveEnabled: boolean;
  over: boolean;
  hasReplay: boolean;
  replayCents?: number;
  paid: boolean;
  organizer: boolean;
};

export const eventSearchQuery = (q: string, token: string | null) => ({
  queryKey: ["event-search", token ?? "guest", q.trim()] as const,
  queryFn: () => api<{ events: EventHit[] }>(`/api/events/search?q=${encodeURIComponent(q.trim())}`),
  enabled: q.trim().length >= 2,
  staleTime: 30_000,
  // Ancien serveur sans cette route : la section reste simplement absente.
  retry: false,
});

/**
 * Au lancement : la liste de la dernière fois s'affiche sans attendre le réseau,
 * marquée périmée pour être rafraîchie aussitôt.
 */
export function restorePublicEvents(client: QueryClient) {
  const events = snapshotGet<PublicEvent[]>(SNAP);
  if (!events?.length || client.getQueryData(publicEventsQuery.queryKey)) return;
  client.setQueryData(publicEventsQuery.queryKey, { events }, { updatedAt: 0 });
  prefetchPosters(events);
}

export function prefetchPublicEvents(client: QueryClient) {
  return client.prefetchQuery(publicEventsQuery).catch(() => undefined);
}

/** Fiche d'un événement : même clé pour l'écran et le préchargement. */
export function eventQuery(eventId: string) {
  return {
    queryKey: ["event", eventId] as const,
    queryFn: () => api<{ event: PublicEvent }>(`/api/events/${eventId}`),
    staleTime: 30_000,
  };
}

/**
 * Ouvre la fiche tout de suite : la donnée déjà en cache (liste Découvrir)
 * s'affiche, la requête complète et l'affiche partent en parallèle.
 */
export function prefetchEvent(client: QueryClient, eventId: string) {
  const cached = client
    .getQueryData<{ events: PublicEvent[] }>(publicEventsQuery.queryKey)
    ?.events?.find((event) => event.id === eventId);
  if (cached) prefetchPosters([cached]);
  return client.prefetchQuery(eventQuery(eventId)).catch(() => undefined);
}

/** Événement déjà connu par la liste publique, pour un affichage instantané. */
export function cachedPublicEvent(client: QueryClient, eventId: string) {
  const event = client
    .getQueryData<{ events: PublicEvent[] }>(publicEventsQuery.queryKey)
    ?.events?.find((row) => row.id === eventId);
  return event?.ticketTypes ? { event } : undefined;
}
