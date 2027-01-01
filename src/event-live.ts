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
  passes: { dayCents: number; monthCents: number };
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
