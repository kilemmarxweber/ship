/** Directs des événements : réponses de l'API et requêtes partagées. */
import { api } from "@/src/api";

export type LiveState = "CANCELLED" | "SOON" | "LIVE" | "ENDED" | "REPLAY";

/** Réponse de `GET /api/events/:id/live`. */
export type LiveInfo = {
  event: {
    id: string;
    title: string;
    imageUrl: string | null;
    organizerName: string;
    venue: string;
    city: string;
    currency: string;
    startsAt: string;
    endsAt: string;
  };
  enabled: boolean;
  state: LiveState;
  /** La caméra a déjà envoyé de l'image : « SOON » veut alors dire coupure. */
  started: boolean;
  staff: boolean;
  paid: boolean;
  previewRemainingMs: number;
  hasReplay: boolean;
  replayUrl: string | null;
  /** replayCents : revoir cet événement passé sans billet ni forfait (0 : non proposé). */
  passes: { dayCents: number; monthCents: number; replayCents?: number };
  ticket: { onSale: boolean; fromCents: number | null };
};

/** Réponse de `POST /api/events/:id/live` : le droit d'entrer et le jeton vidéo. */
export type LiveJoin = {
  state: LiveState;
  url?: string;
  token?: string;
  paid?: boolean;
  previewRemainingMs?: number | null;
};

export type TodayLive = {
  id: string;
  title: string;
  imageUrl: string | null;
  organizerName: string;
  startsAt: string;
  live: boolean;
};

export type MyLives = {
  events: {
    id: string;
    title: string;
    imageUrl: string | null;
    organizerName: string;
    startsAt: string;
    state: LiveState;
  }[];
  passes: { kind: "DAY" | "MONTH"; endsAt: string }[];
};

export const todayLivesQuery = {
  queryKey: ["event-live-today"],
  queryFn: () => api<{ events: TodayLive[] }>(`/api/events/today?tz=${new Date().getTimezoneOffset()}`),
  staleTime: 20_000,
  refetchInterval: 30_000,
};

export const liveInfoQuery = (eventId: string, token: string | null) => ({
  queryKey: ["event-live", eventId, token ?? "guest"],
  queryFn: () => api<LiveInfo>(`/api/events/${eventId}/live`),
});

export const myLivesQuery = (token: string | null) => ({
  queryKey: ["event-live-mine", token ?? "guest"],
  enabled: Boolean(token),
  queryFn: () => api<MyLives>("/api/events/mine"),
});

export const startsTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

/** « Samedi 2 janvier 2027 » (heure de l'appareil). */
export function eventDay(iso: string) {
  const day = new Date(iso).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return day.charAt(0).toUpperCase() + day.slice(1);
}

/** « Aujourd’hui à 20:00 », « Demain à 20:00 », « sam. 9 janv. à 20:00 ». */
export function eventWhen(iso: string, now = new Date()) {
  const date = new Date(iso);
  const midnight = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((midnight(date) - midnight(now)) / 86_400_000);
  const day =
    days === 0
      ? "Aujourd’hui"
      : days === 1
        ? "Demain"
        : date.toLocaleDateString("fr-FR", {
            weekday: "short",
            day: "numeric",
            month: "short",
            ...(date.getFullYear() === now.getFullYear() ? null : { year: "numeric" as const }),
          });
  return `${day} à ${startsTime(iso)}`;
}
