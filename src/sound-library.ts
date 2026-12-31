/**
 * Bibliothèque de sons Kuetu Shop sur le téléphone : créations Kuetu Shop et
 * sons libres vérifiés, déjà coupés à 1 min (départ au refrain).
 *
 * - liste gardée dans SQLite, relue au plus toutes les 10 min ;
 * - les sons les plus probables sont téléchargés d'avance (20 en Wi-Fi,
 *   6 en données mobiles) dans le cache média : le son démarre tout de suite ;
 * - `pickInstantSound` tire au sort sans réseau, à chaque article et à chaque
 *   import (catégorie, popularité, sons déjà posés récemment évités, son
 *   déjà téléchargé préféré).
 */
import { api, mediaUrl } from "@/src/api";
import { kvGet, kvSet, snapshotGet, snapshotSet } from "@/src/offline/db";
import { cachedFileFor, warmMedia } from "@/src/offline/media-cache";
import { onWifi } from "@/src/offline/network";
import { DEFAULT_INTENT, intentForCategory, type SoundIntent } from "@/src/sounds/genres";
import { pickSound, rankSounds, type PickableTrack } from "@/src/sounds/pick";
import type { LibrarySound } from "@/src/soundtrack-library";

export type LibraryTrack = {
  id: string;
  title: string;
  artist: string;
  genre: string | null;
  moods: string[];
  bpm: number | null;
  energy: number;
  durationMs: number;
  audioUrl: string;
  source: string;
  license: string | null;
  creditUrl: string | null;
  /** « Titre — Artiste · CC BY 4.0 » (null si aucun crédit requis). */
  credit: string | null;
  uses: number;
  trendScore: number;
};

const LIBRARY_KEY = "sounds.library";
const VERSION_KEY = "sounds.libraryVersion";
const AT_KEY = "sounds.libraryAt";
const AUTO_HISTORY_KEY = "soundtracks.autoHistory";
const FRESH_MS = 10 * 60_000;

let memory: LibraryTrack[] | null = null;
let inflight: Promise<LibraryTrack[]> | null = null;

export function readLibrary(): LibraryTrack[] {
  if (memory) return memory;
  const rows = snapshotGet<LibraryTrack[]>(LIBRARY_KEY);
  memory = Array.isArray(rows) ? rows.filter((row) => row?.id && row.audioUrl) : [];
  return memory;
}

/** Adresse de lecture : fichier déjà téléchargé, sinon le serveur. */
export function soundUri(track: Pick<LibraryTrack, "audioUrl">) {
  const remote = mediaUrl(track.audioUrl) ?? track.audioUrl;
  return cachedFileFor(remote) ?? remote;
}

function isCached(track: LibraryTrack) {
  const remote = mediaUrl(track.audioUrl) ?? track.audioUrl;
  return Boolean(cachedFileFor(remote));
}

/** Relit la bibliothèque (10 min au plus), puis précharge les sons utiles. */
export function syncSoundLibrary(opts: { force?: boolean; category?: string | null } = {}) {
  const at = Number(kvGet(AT_KEY) ?? 0);
  if (!opts.force && at && Date.now() - at < FRESH_MS && readLibrary().length) {
    void prefetchSounds(opts.category);
    return Promise.resolve(readLibrary());
  }
  if (inflight) return inflight;
  inflight = api<{ version?: string; tracks?: LibraryTrack[] }>("/api/soundtracks/library")
    .then((data) => {
      const tracks = (data.tracks ?? []).filter((row) => row?.id && row.audioUrl);
      kvSet(AT_KEY, String(Date.now()));
      if (data.version && data.version === kvGet(VERSION_KEY) && readLibrary().length) {
        return readLibrary();
      }
      memory = tracks;
      snapshotSet(LIBRARY_KEY, tracks);
      if (data.version) kvSet(VERSION_KEY, data.version);
      return tracks;
    })
    .catch(() => readLibrary())
    .finally(() => {
      inflight = null;
      void prefetchSounds(opts.category);
    });
  return inflight;
}

/** Les sons les plus probables, téléchargés d'avance (Wi-Fi : 20, mobile : 6). */
export async function prefetchSounds(category?: string | null) {
  const tracks = readLibrary();
  if (!tracks.length) return;
  const count = (await onWifi()) ? 20 : 6;
  const ranked = rankSounds(toPickable(tracks), { intent: intentFor(category) });
  const byId = new Map(tracks.map((track) => [track.id, track]));
  warmMedia(
    ranked
      .slice(0, count)
      .map((row) => byId.get(row.key))
      .map((track) => (track ? (mediaUrl(track.audioUrl) ?? track.audioUrl) : null)),
  );
}

function intentFor(category?: string | null): SoundIntent {
  return category ? intentForCategory(category) : DEFAULT_INTENT;
}

function toPickable(tracks: LibraryTrack[]): PickableTrack[] {
  return tracks.map((track) => ({
    key: track.id,
    genre: track.genre,
    moods: track.moods ?? [],
    energy: track.energy ?? 2,
    uses: track.uses ?? 0,
    trendScore: track.trendScore ?? 0,
    cached: isCached(track),
  }));
}

function recentAutoIds() {
  try {
    const raw = kvGet(AUTO_HISTORY_KEY);
    const keys = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(keys)
      ? keys
          .filter((key): key is string => typeof key === "string")
          .map((key) => key.replace(/^track:/, ""))
      : [];
  } catch {
    return [];
  }
}

/**
 * Son posé tout seul, sans réseau, tiré au sort à chaque article et à chaque
 * import : genre attendu pour la catégorie (ou les sons du moment),
 * popularité, pas un son posé il y a peu, jamais un son de `exclude`.
 */
export function pickInstantSound(
  opts: { category?: string | null; energy?: 1 | 2 | 3; exclude?: readonly string[] } = {},
) {
  const tracks = readLibrary();
  if (!tracks.length) return null;
  const picked = pickSound(toPickable(tracks), {
    intent: intentFor(opts.category),
    recent: recentAutoIds(),
    energy: opts.energy,
    exclude: opts.exclude,
  });
  return picked ? (tracks.find((track) => track.id === picked.key) ?? null) : null;
}

/** Sons classés pour l'onglet « Pour toi » (catégorie lue sur la photo). */
export function rankedForYou(
  library: LibraryTrack[],
  category?: string | null,
  genre?: string | null,
) {
  const tracks = library.filter((track) => !genre || track.genre === genre);
  const ranked = rankSounds(toPickable(tracks), { intent: intentFor(category) });
  const byId = new Map(tracks.map((track) => [track.id, track]));
  return ranked.map((row) => byId.get(row.key)).filter((t): t is LibraryTrack => Boolean(t));
}

/** Le genre attendu pour cette catégorie correspond-il déjà à ce son ? */
export function fitsCategory(track: Pick<LibraryTrack, "genre">, category?: string | null) {
  if (!track.genre) return false;
  return intentFor(category).genres.slice(0, 2).includes(track.genre as never);
}

/** Format des listes du studio (favoris, récents, populaire). */
export function libraryTrackSound(track: LibraryTrack): LibrarySound {
  return {
    key: `track:${track.id}`,
    title: track.title,
    artist: track.artist,
    uri: soundUri(track),
    durationMs: track.durationMs,
    // Sons de la bibliothèque déjà coupés au refrain.
    hookMs: 0,
    soundtrackId: track.id,
    uses: track.uses,
    credit: track.credit,
    savedAt: Date.now(),
  };
}

/** Son libre importé depuis la recherche (réponse de /api/soundtracks/clip). */
export function importedSound(
  track: { id: string; title: string; artist: string; durationMs: number; audioUrl: string },
  license: string,
): LibrarySound {
  return {
    key: `track:${track.id}`,
    title: track.title,
    artist: track.artist,
    uri: mediaUrl(track.audioUrl) ?? track.audioUrl,
    durationMs: track.durationMs || 60_000,
    hookMs: 0,
    soundtrackId: track.id,
    credit: `${track.title} — ${track.artist} · ${license}`,
    savedAt: Date.now(),
  };
}

export function libraryTrackById(id: string | null | undefined) {
  if (!id) return null;
  return readLibrary().find((track) => track.id === id) ?? null;
}
