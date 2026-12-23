/**
 * Section « Musique » de l'éditeur vidéo : recherche Openverse (via le
 * serveur), import d'un morceau entier dont la licence est confirmée,
 * favoris sur l'appareil, et réglages du mixage musique + vidéo.
 *
 * Le mixage lui-même est fait par le serveur, en arrière-plan, après la
 * publication (champ `videoMix` de POST/PATCH /api/products).
 */
import { Platform } from "react-native";

import { api, ApiError, isVideoUrl, mediaUrl } from "@/src/api";
import { withoutVideoPosters } from "@/src/media";
import { snapshotGet, snapshotSet } from "@/src/offline/db";
import type { LibrarySound } from "@/src/soundtrack-library";

export type MusicCategory = { id: string; label: string };

/** Catégories proposées (le serveur renvoie la même liste). */
export const MUSIC_CATEGORIES: MusicCategory[] = [
  { id: "afrobeat", label: "Afrobeat" },
  { id: "rumba", label: "Rumba" },
  { id: "gospel", label: "Gospel" },
  { id: "instrumental", label: "Instrumental" },
  { id: "hiphop", label: "Hip-hop" },
  { id: "ambiance", label: "Ambiance" },
  { id: "commercial", label: "Commercial" },
  { id: "acoustique", label: "Acoustique" },
  { id: "traditionnelle", label: "Musique traditionnelle africaine" },
];

/** Un son réel trouvé sur Openverse, avec la décision du serveur. */
export type MusicItem = {
  sourceKey: string;
  id: string;
  title: string;
  artist: string;
  creatorUrl: string | null;
  sourceUrl: string | null;
  /** Préécoute, lue chez l'hébergeur. */
  audioUrl: string | null;
  durationMs: number | null;
  license: { code: string; label: string; url: string; version: string | null } | null;
  licenseCode: string;
  provider: string;
  album: string | null;
  thumbnail: string | null;
  credit: string | null;
  /** « Ajouter à ma vidéo » possible (licence confirmée à la source). */
  addable: boolean;
  verification: string;
  /** Pourquoi seulement en préécoute. */
  reason: string | null;
};

export type MusicSearch = { q: string; mode: "title" | "artist"; category: string | null; page: number };

export type MusicPage = {
  items: MusicItem[];
  hasMore: boolean;
  /** Openverse saturé : réessayer plus tard. */
  busy?: boolean;
  error?: string | null;
};

/** Openverse saturé : délai réel (quota par minute ou quota du jour). */
function busyMessage(body: unknown): string {
  const wait = Number((body as { retryAfterSec?: unknown } | null)?.retryAfterSec);
  if (!Number.isFinite(wait) || wait <= 90) return "Recherche de musique saturée : réessaie dans une minute.";
  if (wait < 3600) return `Recherche de musique saturée : réessaie dans ${Math.ceil(wait / 60)} min.`;
  return "Limite de recherches du jour atteinte : réessaie plus tard. Tes favoris restent disponibles.";
}

export async function searchMusic(search: MusicSearch): Promise<MusicPage> {
  const params = new URLSearchParams({ page: String(search.page) });
  if (search.q.trim()) {
    params.set("q", search.q.trim());
    params.set("mode", search.mode);
  }
  if (search.category) params.set("category", search.category);
  try {
    return await api<MusicPage>(`/api/soundtracks/openverse?${params}`);
  } catch (cause) {
    if (cause instanceof ApiError) {
      return {
        items: [],
        hasMore: false,
        busy: cause.status === 503,
        error: cause.status === 503 ? busyMessage(cause.body) : "Recherche de musique indisponible pour l'instant.",
      };
    }
    throw cause;
  }
}

/** Morceau importé pour la vidéo (licence confirmée par le serveur). */
export type ImportedTrack = {
  id: string;
  title: string;
  artist: string;
  durationMs: number;
  audioUrl: string;
  hookMs?: number;
  license?: string | null;
  creditUrl?: string | null;
};

export class PreviewOnlyError extends Error {
  constructor(
    message: string,
    public sourceUrl: string | null,
  ) {
    super(message);
    this.name = "PreviewOnlyError";
  }
}

/**
 * Importe le morceau entier (10 min au plus) : le serveur relit la licence
 * chez l'hébergeur. Sinon PreviewOnlyError (préécoute et source seulement).
 */
export async function importMusic(item: Pick<MusicItem, "sourceKey" | "sourceUrl">): Promise<ImportedTrack> {
  try {
    const posted = await api<{ soundtrack?: ImportedTrack; error?: string }>("/api/soundtracks/clip", {
      method: "POST",
      body: JSON.stringify({ sourceKey: item.sourceKey, full: true }),
    });
    if (!posted.soundtrack?.id) throw new Error(posted.error ?? "Musique indisponible");
    return posted.soundtrack;
  } catch (cause) {
    if (cause instanceof ApiError && cause.status === 409) {
      const body = cause.body as { reason?: string; sourceUrl?: string | null };
      throw new PreviewOnlyError(
        `Préécoute seulement : ${body.reason ?? "licence non confirmée"}`,
        body.sourceUrl ?? item.sourceUrl,
      );
    }
    throw cause;
  }
}

/** Morceau importé → son du studio (passage proposé : le refrain). */
export function musicSound(track: ImportedTrack, item: Pick<MusicItem, "credit" | "license">): LibrarySound {
  return {
    key: `track:${track.id}`,
    title: track.title,
    artist: track.artist,
    uri: mediaUrl(track.audioUrl) ?? track.audioUrl,
    durationMs: track.durationMs || 60_000,
    hookMs: track.hookMs ?? 0,
    soundtrackId: track.id,
    credit: item.credit ?? (item.license ? `${track.title} — ${track.artist} · ${item.license.label}` : null),
    savedAt: Date.now(),
  };
}

// ---------- Favoris (sur l'appareil) ----------

const FAVORITES_KEY = "music.openverse.favorites";
const FAVORITES_CAP = 60;

export function readMusicFavorites(): MusicItem[] {
  let rows = snapshotGet<MusicItem[]>(FAVORITES_KEY);
  if (!Array.isArray(rows) && Platform.OS === "web" && typeof localStorage !== "undefined") {
    try {
      rows = JSON.parse(localStorage.getItem(FAVORITES_KEY) ?? "[]") as MusicItem[];
    } catch {
      rows = [];
    }
  }
  return (Array.isArray(rows) ? rows : []).filter((row) => row?.sourceKey && row.title);
}

export function toggleMusicFavorite(item: MusicItem): MusicItem[] {
  const current = readMusicFavorites();
  const next = current.some((row) => row.sourceKey === item.sourceKey)
    ? current.filter((row) => row.sourceKey !== item.sourceKey)
    : [item, ...current].slice(0, FAVORITES_CAP);
  snapshotSet(FAVORITES_KEY, next);
  if (Platform.OS === "web" && typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
    } catch {
      /* quota */
    }
  }
  return next;
}

// ---------- Réglages du mixage ----------

export type VideoMixSettings = {
  /** Volumes en % (0 à 200). originalVolume 0 = son d'origine coupé. */
  musicVolume: number;
  originalVolume: number;
  fadeIn: boolean;
  fadeOut: boolean;
};

/** Par défaut : les deux pistes, la musique un peu en retrait de la voix. */
export const DEFAULT_VIDEO_MIX: VideoMixSettings = {
  musicVolume: 60,
  originalVolume: 100,
  fadeIn: true,
  fadeOut: true,
};

export type DraftMixRequest = {
  draftKey: string;
  videos: string[];
  soundtrackId: string;
  soundStartMs: number;
  settings: VideoMixSettings;
};

/** Clé locale d'un mixage d'avance : la changer annule l'ancien. */
export function draftMixKey(req: Omit<DraftMixRequest, "draftKey">) {
  return JSON.stringify([req.videos, req.soundtrackId, req.soundStartMs, req.settings]);
}

/**
 * Au « Suivant » du studio (vidéo seulement + musique) : le serveur mixe
 * pendant la saisie du prix ; la publication reprend ce mixage.
 */
export async function startDraftMix(req: DraftMixRequest) {
  const data = await api<{ mixes?: { id: string; status: string }[] }>("/api/video-mix", {
    method: "POST",
    body: JSON.stringify(req),
  });
  return data.mixes ?? [];
}

/** Annule sans attendre les mixages d'avance du brouillon. */
export function cancelDraftMix(draftKey: string) {
  void api(`/api/video-mix?draftKey=${encodeURIComponent(draftKey)}`, { method: "DELETE" }).catch(
    () => undefined,
  );
}

/** Vidéo déjà mixée par le serveur : sa musique est dans le fichier. */
export function isMixedVideoUrl(url: string | null | undefined) {
  return /\/videos\/mix\/[^/?#]+\.mp4(?:[?#]|$)/i.test(String(url ?? ""));
}

/** Article « vidéo seulement » (vignettes mises à part) : musique mixée dans la vidéo. */
export function isVideoOnlyMedia(urls: string[] | null | undefined) {
  const media = withoutVideoPosters(urls);
  return media.length > 0 && media.every((url) => isVideoUrl(url));
}

/** Toutes les vidéos de l'article portent déjà leur musique. */
export function allVideosMixed(urls: string[] | null | undefined) {
  const media = withoutVideoPosters(urls);
  return media.length > 0 && media.every(isMixedVideoUrl);
}

/**
 * Volumes de l'aperçu (lecteurs limités à 100 %) : le rapport entre les
 * deux pistes est gardé.
 */
export function previewVolumes(settings: VideoMixSettings) {
  const top = Math.max(100, settings.musicVolume, settings.originalVolume);
  return {
    music: settings.musicVolume / top,
    original: settings.originalVolume / top,
  };
}

export function formatDuration(ms: number | null | undefined) {
  if (!ms || ms <= 0) return "";
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** Couleur du thème avec transparence (#RRGGBB ou rgba(...)). */
export function tint(color: string, alpha: number): string {
  const rgba = /^rgba?\(([^)]+)\)$/i.exec(color);
  if (rgba) {
    const [r, g, b] = rgba[1]!.split(",").map((part) => part.trim());
    return `rgba(${r},${g},${b},${alpha})`;
  }
  const hex = /^#([0-9a-f]{6})$/i.exec(color);
  if (hex) {
    const n = parseInt(hex[1]!, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
  }
  return color;
}
