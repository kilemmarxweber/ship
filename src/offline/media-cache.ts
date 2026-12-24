import { useSyncExternalStore } from "react";
import { Platform } from "react-native";

import {
  keptVideoClear,
  keptVideoList,
  keptVideoRemove,
  keptVideoUpsert,
  kvGet,
  kvSet,
  mediaCacheList,
  mediaCacheRemove,
  mediaCacheUpsert,
  type KeptVideoRow,
  type MediaCacheKind,
  type MediaCacheRow,
} from "@/src/offline/db";
import { lastOnline } from "@/src/offline/network";
import { useSession } from "@/src/session";

/**
 * Vidéos et sons gardés sur le téléphone, pour jouer sans réseau :
 *
 * 1. ce qui est LU passe par le cache disque du lecteur (`useCaching`) : la
 *    vidéo est enregistrée pendant qu'elle joue, jamais téléchargée deux fois ;
 * 2. ce qui VA être lu (sons du fil, prochaines vidéos en Wi-Fi) est téléchargé
 *    ici, un fichier à la fois, et indexé dans SQLite (table media_cache).
 *
 * 3. ce qui a été lu JUSQU'AU BOUT est gardé (`keepVideo`) : fichier dans
 *    kept-videos/, indexé dans SQLite (table kept_video) pour ce compte. La
 *    prochaine lecture part du fichier, sans rien retélécharger.
 *
 * Les URL distantes restent partout dans l'app : seul le lecteur demande le
 * fichier local, une fois, à sa création (`playbackSource`).
 */
const MAX_FILES = 80;
const MAX_TOTAL_BYTES = 150 * 1024 * 1024;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_QUEUE = 48;
/** Cache disque du lecteur : 1 Go par défaut, trop pour un petit téléphone. */
const STREAM_CACHE_BYTES = 256 * 1024 * 1024;
/** Laisse d'abord le réseau à l'écran affiché. */
const START_DELAY_MS = 3000;

/** Vidéos gardées : plus durables que les téléchargements d'avance. */
const KEEP_MAX_FILES = 60;
const KEEP_MAX_BYTES = 300 * 1024 * 1024;
const KEEP_MAX_FILE_BYTES = 40 * 1024 * 1024;

const LAYOUT_KEY = "media_cache_layout";
const LAYOUT = "2";
const STREAM_KEY = "video_stream_cache_bytes";

/** Copie en mémoire de l'index SQLite : lisible pendant le rendu. */
const local = new Map<string, MediaCacheRow>();
/** Déjà enregistrés par le lecteur pendant cette session. */
const streamed = new Set<string>();
const failed = new Set<string>();

let root: string | null = null;
let keepRoot: string | null = null;
/** Vidéos gardées : `${compte}\n${url}` → ligne de kept_video. */
const kept = new Map<string, KeptVideoRow>();
let keepQueue: string[] = [];
let keeping = false;
let opening: Promise<void> | null = null;
let queue: string[] = [];
let running = false;
/** Lecteurs à l'écran qui attendent le réseau : ils passent devant. */
let waitingPlayers = 0;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

function hashKey(url: string) {
  let h = 5381;
  for (let i = 0; i < url.length; i += 1) {
    h = Math.imul(h, 33) ^ url.charCodeAt(i);
  }
  return `${(h >>> 0).toString(36)}-${url.length.toString(36)}`;
}

const fileName = (uri: string) => uri.slice(uri.lastIndexOf("/") + 1);

/** Compte de l'appareil : empreinte de la session (jamais le jeton lui-même). */
function keepOwner() {
  const token = useSession.getState().token;
  return token ? `u-${hashKey(token)}` : "guest";
}

const keptKey = (owner: string, url: string) => `${owner}\n${url}`;

function keptRow(url: string) {
  return kept.get(keptKey(keepOwner(), url)) ?? null;
}

/**
 * Enregistrement d'une vidéo gardée, pour l'encart du lecteur :
 * `saving` de 0 à 1 pendant le téléchargement, puis `keptAt`.
 */
export type KeepState = { saving: number } | { keptAt: number };

const keepStates = new Map<string, KeepState>();
const keepListeners = new Set<() => void>();

function setKeepState(url: string, state: KeepState | null) {
  if (state) keepStates.set(url, state);
  else keepStates.delete(url);
  for (const listener of keepListeners) listener();
}

function subscribeKeep(listener: () => void) {
  keepListeners.add(listener);
  return () => {
    keepListeners.delete(listener);
  };
}

/** État d'enregistrement de cette vidéo (null : rien en cours). */
export function useKeepState(url: string) {
  return useSyncExternalStore(
    subscribeKeep,
    () => keepStates.get(url) ?? null,
    () => null,
  );
}

function pathExt(url: string) {
  const clean = url.split("?")[0]?.split("#")[0] ?? url;
  const match = /\.([a-z0-9]{2,5})$/i.exec(clean);
  return match?.[1]?.toLowerCase() ?? "";
}

export function detectMediaKind(
  url: string,
  mimeHint?: string | null,
): { kind: MediaCacheKind; ext: string; mimeType: string } {
  const mime = (mimeHint ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  const ext = pathExt(url);

  if (
    mime.startsWith("video/") ||
    /^(mp4|webm|mov|m4v|mkv|avi|3gp)$/i.test(ext)
  ) {
    const nextExt =
      ext ||
      (mime.includes("webm")
        ? "webm"
        : mime.includes("quicktime")
          ? "mov"
          : "mp4");
    return {
      kind: "video",
      ext: nextExt,
      mimeType: mime || `video/${nextExt === "mov" ? "quicktime" : nextExt}`,
    };
  }

  if (
    mime.startsWith("audio/") ||
    /^(mp3|m4a|aac|wav|ogg|opus|flac|caf)$/i.test(ext)
  ) {
    const nextExt =
      ext ||
      (mime.includes("mpeg")
        ? "mp3"
        : mime.includes("mp4") || mime.includes("m4a")
          ? "m4a"
          : mime.includes("wav")
            ? "wav"
            : "mp3");
    const mimeType =
      mime ||
      (nextExt === "mp3"
        ? "audio/mpeg"
        : nextExt === "m4a"
          ? "audio/mp4"
          : `audio/${nextExt}`);
    return { kind: "audio", ext: nextExt, mimeType };
  }

  const nextExt = ext || "jpg";
  return {
    kind: "image",
    ext: nextExt,
    mimeType: mime || `image/${nextExt === "jpg" ? "jpeg" : nextExt}`,
  };
}

/**
 * À appeler une fois au démarrage, base ouverte et avant le premier lecteur.
 * Relit l'index et le compare au dossier : le système peut vider le cache.
 */
export function openMediaCache() {
  if (Platform.OS === "web") return Promise.resolve();
  opening ??= open().catch(() => undefined);
  return opening;
}

async function open() {
  if (kvGet(STREAM_KEY) !== String(STREAM_CACHE_BYTES)) {
    try {
      const { setVideoCacheSizeAsync } = await import("expo-video");
      await setVideoCacheSizeAsync(STREAM_CACHE_BYTES);
      kvSet(STREAM_KEY, String(STREAM_CACHE_BYTES));
    } catch {
      /* un lecteur existe déjà : prochain démarrage */
    }
  }

  const FileSystem = await import("expo-file-system/legacy");
  if (!FileSystem.cacheDirectory) return;
  const dir = `${FileSystem.cacheDirectory}media-cache/`;

  if (kvGet(LAYOUT_KEY) !== LAYOUT) {
    // Anciennes versions : fichiers dans les documents, jamais nettoyés.
    for (const row of mediaCacheList()) mediaCacheRemove(row.remoteUrl);
    await FileSystem.deleteAsync(`${FileSystem.documentDirectory}media-cache`, {
      idempotent: true,
    });
    kvSet(LAYOUT_KEY, LAYOUT);
  }

  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  const onDisk = new Set(await FileSystem.readDirectoryAsync(dir));
  for (const row of mediaCacheList()) {
    const name = fileName(row.localUri);
    if (!onDisk.delete(name)) {
      mediaCacheRemove(row.remoteUrl);
      continue;
    }
    // Chemin refait à chaque démarrage : iOS le change à chaque mise à jour.
    local.set(row.remoteUrl, { ...row, localUri: dir + name });
  }
  root = dir;
  // Reste : téléchargements interrompus, absents de l'index.
  for (const name of onDisk) {
    void FileSystem.deleteAsync(dir + name, { idempotent: true }).catch(
      () => undefined,
    );
  }

  const keepDir = `${FileSystem.cacheDirectory}kept-videos/`;
  await FileSystem.makeDirectoryAsync(keepDir, { intermediates: true });
  const keptOnDisk = new Set(await FileSystem.readDirectoryAsync(keepDir));
  for (const row of keptVideoList()) {
    const name = fileName(row.localUri);
    if (!keptOnDisk.delete(name)) {
      keptVideoRemove(row.owner, row.remoteUrl);
      continue;
    }
    kept.set(keptKey(row.owner, row.remoteUrl), {
      ...row,
      localUri: keepDir + name,
    });
  }
  keepRoot = keepDir;
  for (const name of keptOnDisk) {
    void FileSystem.deleteAsync(keepDir + name, { idempotent: true }).catch(
      () => undefined,
    );
  }
}

/** Source à donner au lecteur : fichier local, sinon flux mis en cache. */
export function playbackSource(uri: string) {
  if (Platform.OS === "web" || !/^https?:\/\//i.test(uri)) return uri;
  // Déjà lue jusqu'au bout sur ce compte : aucun téléchargement.
  const keep = keptRow(uri);
  if (keep) {
    const next = { ...keep, playedAt: Date.now() };
    kept.set(keptKey(next.owner, uri), next);
    setTimeout(() => {
      if (kept.has(keptKey(next.owner, uri))) keptVideoUpsert(next);
    }, 0);
    return keep.localUri;
  }
  const row = local.get(uri);
  if (row) {
    const next = { ...row, updatedAt: Date.now() };
    local.set(uri, next);
    // Écriture SQLite hors du rendu.
    setTimeout(() => {
      if (local.has(uri)) mediaCacheUpsert(next);
    }, 0);
    return row.localUri;
  }
  streamed.add(uri);
  return { uri, useCaching: true };
}

/** Fichier déjà sur le téléphone (sons préchargés…), sinon null. */
export function cachedFileFor(uri: string) {
  if (Platform.OS === "web") return null;
  return local.get(uri)?.localUri ?? keptRow(uri)?.localUri ?? null;
}

/**
 * Fichier local illisible : on le jette, la relance repasse par le réseau.
 * `localUri` : seul ce fichier-là (vidéo gardée ou téléchargée d'avance).
 */
export function dropCachedMedia(uri: string, localUri?: string) {
  const keep = keptRow(uri);
  if (keep && (!localUri || keep.localUri === localUri)) dropKept(keep);
  const row = local.get(uri);
  if (!row || (localUri && row.localUri !== localUri)) return;
  local.delete(uri);
  mediaCacheRemove(uri);
  void import("expo-file-system/legacy")
    .then((fs) => fs.deleteAsync(row.localUri, { idempotent: true }))
    .catch(() => undefined);
}

/** Un lecteur affiché attend le réseau. Appeler le retour quand c'est fini. */
export function holdDownloads() {
  waitingPlayers += 1;
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    waitingPlayers -= 1;
  };
}

/** Vidéos / sons à garder pour plus tard, le plus utile en premier. */
export function warmMedia(urls: (string | null | undefined)[]) {
  if (Platform.OS === "web") return;
  const fresh = [...new Set(urls)].filter(
    (url): url is string =>
      Boolean(url) &&
      /^https?:\/\//i.test(url!) &&
      detectMediaKind(url!).kind !== "image" &&
      !isKept(url!),
  );
  if (!fresh.length) return;
  const head = new Set(fresh);
  queue = [...fresh, ...queue.filter((url) => !head.has(url))].slice(
    0,
    MAX_QUEUE,
  );
  void pump();
}

function isKept(url: string) {
  return (
    local.has(url) ||
    Boolean(keptRow(url)) ||
    streamed.has(url) ||
    failed.has(url)
  );
}

async function pump() {
  if (running) return;
  running = true;
  try {
    await openMediaCache();
    await sleep(START_DELAY_MS);
    while (queue.length) {
      if (!root || !lastOnline()) {
        queue = [];
        break;
      }
      if (waitingPlayers > 0) {
        await sleep(500);
        continue;
      }
      const url = queue.shift()!;
      if (!isKept(url)) await download(url, root);
    }
  } finally {
    running = false;
  }
}

async function download(remoteUrl: string, dir: string) {
  const { kind, ext } = detectMediaKind(remoteUrl);
  const FileSystem = await import("expo-file-system/legacy");
  const dest = `${dir}${hashKey(remoteUrl)}.${ext}`;
  const part = `${dest}.part`;
  try {
    const task = FileSystem.createDownloadResumable(
      remoteUrl,
      part,
      {},
      ({ totalBytesExpectedToWrite }) => {
        if (totalBytesExpectedToWrite > MAX_FILE_BYTES) {
          void task.cancelAsync().catch(() => undefined);
        }
      },
    );
    const result = await task.downloadAsync();
    const mime =
      result?.headers?.["Content-Type"] ??
      result?.headers?.["content-type"] ??
      "";
    // Une page d'erreur ou d'attente (HTML) ne doit jamais finir en vidéo.
    if (result?.status !== 200 || /^text\/|json|html/i.test(mime)) {
      throw new Error("not_media");
    }
    const info = await FileSystem.getInfoAsync(part);
    if (!info.exists || info.size < 1024) throw new Error("empty");
    await FileSystem.moveAsync({ from: part, to: dest });
    const row: MediaCacheRow = {
      remoteUrl,
      localUri: dest,
      kind,
      mimeType: detectMediaKind(remoteUrl, mime).mimeType,
      ext,
      bytes: info.size,
      updatedAt: Date.now(),
    };
    local.set(remoteUrl, row);
    mediaCacheUpsert(row);
    prune();
  } catch {
    // Coupure réseau : on retentera. Sinon, inutile d'insister cette session.
    if (lastOnline()) failed.add(remoteUrl);
    await FileSystem.deleteAsync(part, { idempotent: true }).catch(
      () => undefined,
    );
  }
}

/** Au-delà des limites, les fichiers lus il y a le plus longtemps partent. */
function prune() {
  // À égalité, le dernier arrivé reste (tri stable sur la liste inversée).
  const rows = [...local.values()]
    .reverse()
    .sort((a, b) => b.updatedAt - a.updatedAt);
  let total = 0;
  rows.forEach((row, index) => {
    total += row.bytes;
    if (index >= MAX_FILES || total > MAX_TOTAL_BYTES) {
      dropCachedMedia(row.remoteUrl);
    }
  });
}

/**
 * Vidéo lue jusqu'au bout : on la garde pour ce compte. Déjà téléchargée
 * d'avance : le fichier est simplement déplacé. Sinon un seul téléchargement,
 * après les lecteurs qui attendent le réseau. Trop lourde : ignorée.
 */
export function keepVideo(uri: string) {
  if (Platform.OS === "web" || !/^https?:\/\//i.test(uri)) return;
  if (keptRow(uri) || keepQueue.includes(uri)) return;
  const state = keepStates.get(uri);
  if (state && "saving" in state) return;
  keepQueue.push(uri);
  void pumpKeep();
}

async function pumpKeep() {
  if (keeping) return;
  keeping = true;
  try {
    await openMediaCache();
    while (keepQueue.length) {
      if (!keepRoot || !lastOnline()) {
        for (const url of keepQueue) setKeepState(url, null);
        keepQueue = [];
        break;
      }
      // L'écran suivant charge : il passe d'abord.
      if (waitingPlayers > 0) {
        await sleep(500);
        continue;
      }
      const url = keepQueue.shift()!;
      if (!keptRow(url)) await keepOne(url, keepRoot);
    }
  } finally {
    keeping = false;
  }
}

async function keepOne(remoteUrl: string, dir: string) {
  const owner = keepOwner();
  const found = detectMediaKind(remoteUrl);
  const ext = found.kind === "video" ? found.ext : "mp4";
  const dest = `${dir}${hashKey(`${owner}|${remoteUrl}`)}.${ext}`;
  const FileSystem = await import("expo-file-system/legacy");

  // Déjà téléchargée d'avance : copie sur place, sans réseau. Le lecteur lit
  // peut-être ce fichier : il n'est pas déplacé, seulement retiré de l'index
  // (effacé au prochain démarrage).
  const warm = local.get(remoteUrl);
  if (warm) {
    try {
      await FileSystem.copyAsync({ from: warm.localUri, to: dest });
      local.delete(remoteUrl);
      mediaCacheRemove(remoteUrl);
      saveKept(owner, remoteUrl, dest, warm.bytes);
      return;
    } catch {
      /* copie impossible : on télécharge */
    }
  }

  const part = `${dest}.part`;
  setKeepState(remoteUrl, { saving: 0 });
  try {
    let shown = 0;
    let lastAt = 0;
    const task = FileSystem.createDownloadResumable(
      remoteUrl,
      part,
      {},
      ({ totalBytesWritten, totalBytesExpectedToWrite }) => {
        if (totalBytesExpectedToWrite > KEEP_MAX_FILE_BYTES) {
          void task.cancelAsync().catch(() => undefined);
          return;
        }
        if (totalBytesExpectedToWrite <= 0) return;
        const pct = Math.min(1, totalBytesWritten / totalBytesExpectedToWrite);
        const now = Date.now();
        // Quelques mises à jour par seconde suffisent à l'encart.
        if (pct - shown >= 0.01 && now - lastAt >= 250) {
          shown = pct;
          lastAt = now;
          setKeepState(remoteUrl, { saving: pct });
        }
      },
    );
    const result = await task.downloadAsync();
    const mime =
      result?.headers?.["Content-Type"] ??
      result?.headers?.["content-type"] ??
      "";
    if (result?.status !== 200 || /^text\/|json|html/i.test(mime)) {
      throw new Error("not_media");
    }
    const info = await FileSystem.getInfoAsync(part);
    if (!info.exists || info.size < 1024) throw new Error("empty");
    // Déconnecté pendant le téléchargement : rien n'est gardé.
    if (keepOwner() !== owner) throw new Error("owner_changed");
    await FileSystem.moveAsync({ from: part, to: dest });
    saveKept(owner, remoteUrl, dest, info.size);
  } catch {
    setKeepState(remoteUrl, null);
    await FileSystem.deleteAsync(part, { idempotent: true }).catch(
      () => undefined,
    );
  }
}

function saveKept(
  owner: string,
  remoteUrl: string,
  localUri: string,
  bytes: number,
) {
  const now = Date.now();
  const row: KeptVideoRow = {
    owner,
    remoteUrl,
    localUri,
    bytes,
    keptAt: now,
    playedAt: now,
  };
  kept.set(keptKey(owner, remoteUrl), row);
  keptVideoUpsert(row);
  setKeepState(remoteUrl, { keptAt: now });
  pruneKept();
}

function dropKept(row: KeptVideoRow) {
  kept.delete(keptKey(row.owner, row.remoteUrl));
  keptVideoRemove(row.owner, row.remoteUrl);
  if (keepStates.has(row.remoteUrl)) setKeepState(row.remoteUrl, null);
  void import("expo-file-system/legacy")
    .then((fs) => fs.deleteAsync(row.localUri, { idempotent: true }))
    .catch(() => undefined);
}

/**
 * Au-delà des limites : d'abord les vidéos d'un autre compte, puis celles
 * relues il y a le plus longtemps.
 */
function pruneKept() {
  const owner = keepOwner();
  const rows = [...kept.values()].sort(
    (a, b) =>
      Number(b.owner === owner) - Number(a.owner === owner) ||
      b.playedAt - a.playedAt,
  );
  let total = 0;
  rows.forEach((row, index) => {
    total += row.bytes;
    if (index >= KEEP_MAX_FILES || total > KEEP_MAX_BYTES) dropKept(row);
  });
}

export async function clearMediaCacheFiles() {
  if (Platform.OS === "web") return;
  queue = [];
  keepQueue = [];
  for (const row of mediaCacheList()) mediaCacheRemove(row.remoteUrl);
  keptVideoClear();
  const rows = [
    ...local.values(),
    ...kept.values(),
  ].map((row) => row.localUri);
  local.clear();
  kept.clear();
  for (const url of [...keepStates.keys()]) setKeepState(url, null);
  const FileSystem = await import("expo-file-system/legacy");
  for (const uri of rows) {
    await FileSystem.deleteAsync(uri, { idempotent: true }).catch(
      () => undefined,
    );
  }
}
