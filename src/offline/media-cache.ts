import { Platform } from "react-native";

import {
  kvGet,
  kvSet,
  mediaCacheList,
  mediaCacheRemove,
  mediaCacheUpsert,
  type MediaCacheKind,
  type MediaCacheRow,
} from "@/src/offline/db";
import { lastOnline } from "@/src/offline/network";

/**
 * Vidéos et sons gardés sur le téléphone, pour jouer sans réseau :
 *
 * 1. ce qui est LU passe par le cache disque du lecteur (`useCaching`) : la
 *    vidéo est enregistrée pendant qu'elle joue, jamais téléchargée deux fois ;
 * 2. ce qui VA être lu (sons du fil, prochaines vidéos en Wi-Fi) est téléchargé
 *    ici, un fichier à la fois, et indexé dans SQLite (table media_cache).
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

const LAYOUT_KEY = "media_cache_layout";
const LAYOUT = "2";
const STREAM_KEY = "video_stream_cache_bytes";

/** Copie en mémoire de l'index SQLite : lisible pendant le rendu. */
const local = new Map<string, MediaCacheRow>();
/** Déjà enregistrés par le lecteur pendant cette session. */
const streamed = new Set<string>();
const failed = new Set<string>();

let root: string | null = null;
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
}

/** Source à donner au lecteur : fichier local, sinon flux mis en cache. */
export function playbackSource(uri: string) {
  if (Platform.OS === "web" || !/^https?:\/\//i.test(uri)) return uri;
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

/** Fichier local illisible : on le jette, la relance repasse par le réseau. */
export function dropCachedMedia(uri: string) {
  const row = local.get(uri);
  if (!row) return;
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
  return local.has(url) || streamed.has(url) || failed.has(url);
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

export async function clearMediaCacheFiles() {
  if (Platform.OS === "web") return;
  queue = [];
  for (const row of mediaCacheList()) mediaCacheRemove(row.remoteUrl);
  const rows = [...local.values()];
  local.clear();
  const FileSystem = await import("expo-file-system/legacy");
  for (const row of rows) {
    await FileSystem.deleteAsync(row.localUri, { idempotent: true }).catch(
      () => undefined,
    );
  }
}
