/**
 * Vidéo longue d'un article (vendeurs, 10 min et 1 Go maximum).
 *
 * L'envoi se fait par morceaux de 8 Mo : une coupure réseau ne fait perdre
 * qu'un morceau. L'envoi en cours est noté dans SQLite, il peut reprendre
 * après un redémarrage de l'app, à l'octet près (le serveur dit où il en est).
 */
import { Platform } from "react-native";
import { ApiError, api } from "@/src/api";
import { kvGet, kvSet } from "@/src/offline/db";

export const LONG_VIDEO_MAX_SECONDS = 600;
export const LONG_VIDEO_MAX_BYTES = 1024 * 1024 * 1024;

export type LongVideoStatus = "UPLOADING" | "QUEUED" | "RUNNING" | "DONE" | "FAILED";

export type LongVideo = {
  id: string;
  status: LongVideoStatus;
  progress: number;
  error: string | null;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  hlsUrl: string | null;
  fallbackUrl: string | null;
  posterUrl: string | null;
  uploadBytes: number | null;
  receivedBytes: number;
};

export type ProductLongVideo = {
  /** Faux tant que le serveur n'a pas activé les vidéos longues. */
  enabled: boolean;
  /** Vrai seulement quand les vidéos sont servies aux visiteurs. */
  live?: boolean;
  canManage: boolean;
  video: LongVideo | null;
};

type UploadView = LongVideo & { chunkBytes: number };

type PendingUpload = { uploadId: string; uri: string; size: number };

const pendingKey = (productId: string) => `long-video-upload:${productId}`;

export function pendingLongVideoUpload(productId: string): PendingUpload | null {
  try {
    const raw = kvGet(pendingKey(productId));
    return raw ? (JSON.parse(raw) as PendingUpload) : null;
  } catch {
    return null;
  }
}

export function forgetLongVideoUpload(productId: string) {
  setPending(productId, null);
}

function setPending(productId: string, value: PendingUpload | null) {
  kvSet(pendingKey(productId), value ? JSON.stringify(value) : "");
}

export function fetchProductLongVideo(productId: string) {
  return api<ProductLongVideo>(`/api/videos/product/${encodeURIComponent(productId)}`);
}

export function deleteLongVideo(id: string) {
  return api<{ ok: boolean }>(`/api/videos/uploads/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

/** Lecture d'un morceau du fichier choisi (natif : sans tout charger en mémoire). */
type ChunkReader = {
  size: number;
  read: (offset: number, length: number) => Promise<Uint8Array | Blob>;
  close: () => void;
};

async function openReader(uri: string): Promise<ChunkReader> {
  if (Platform.OS === "web") {
    const blob = await (await fetch(uri)).blob();
    return {
      size: blob.size,
      read: async (offset, length) => blob.slice(offset, offset + length),
      close: () => undefined,
    };
  }
  const { File, FileMode } = await import("expo-file-system");
  const file = new File(uri);
  if (!file.exists) throw new Error("FILE_GONE");
  const handle = file.open(FileMode.ReadOnly);
  return {
    size: file.size ?? 0,
    read: async (offset, length) => {
      handle.offset = offset;
      return handle.readBytes(length);
    },
    close: () => {
      try {
        handle.close();
      } catch {
        /* déjà fermé */
      }
    },
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export type UploadProgress = { sentBytes: number; totalBytes: number };

/**
 * Envoie (ou reprend) la vidéo longue d'un article, puis lance sa
 * préparation. Renvoie l'état serveur (QUEUED, ou DONE si déjà connue).
 */
export async function uploadLongVideo(opts: {
  productId: string;
  uri: string;
  onProgress?: (p: UploadProgress) => void;
  signal?: { cancelled: boolean };
}): Promise<LongVideo> {
  let reader: ChunkReader;
  try {
    reader = await openReader(opts.uri);
  } catch {
    setPending(opts.productId, null);
    throw new Error("Vidéo introuvable sur le téléphone. Choisis-la à nouveau.");
  }
  let uploadId: string | null = null;
  try {
    const size = reader.size;
    if (!size) throw new Error("Vidéo vide ou illisible.");
    if (size > LONG_VIDEO_MAX_BYTES) throw new Error("Vidéo trop lourde (1 Go maximum).");

    const opened = await api<{ upload: UploadView }>("/api/videos/uploads", {
      method: "POST",
      body: JSON.stringify({ productId: opts.productId, size }),
    });
    const id = opened.upload.id;
    uploadId = id;
    const chunk = opened.upload.chunkBytes || 8 * 1024 * 1024;
    setPending(opts.productId, { uploadId: id, uri: opts.uri, size });

    let offset = opened.upload.receivedBytes;
    let failures = 0;
    opts.onProgress?.({ sentBytes: offset, totalBytes: size });
    while (offset < size) {
      if (opts.signal?.cancelled) throw new Error("CANCELLED");
      const length = Math.min(chunk, size - offset);
      try {
        const bytes = await reader.read(offset, length);
        const res = await api<{ receivedBytes: number }>(
          `/api/videos/uploads/${encodeURIComponent(id)}?offset=${offset}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/octet-stream" },
            body: bytes as BodyInit,
          },
        );
        offset = res.receivedBytes;
        failures = 0;
      } catch (error) {
        // Le serveur dit où il en est : on repart de là.
        const known =
          error instanceof ApiError && typeof error.body.receivedBytes === "number"
            ? (error.body.receivedBytes as number)
            : null;
        if (error instanceof ApiError && error.status === 409 && known !== null) {
          offset = known;
          continue;
        }
        const network = error instanceof ApiError && (error.status === 0 || error.status >= 500);
        if (!network || failures >= 5) throw error;
        failures += 1;
        await sleep(1000 * 2 ** (failures - 1));
        try {
          const state = await api<{ upload: UploadView }>(
            `/api/videos/uploads/${encodeURIComponent(id)}`,
          );
          offset = state.upload.receivedBytes;
        } catch {
          /* toujours hors ligne : nouvel essai au tour suivant */
        }
      }
      opts.onProgress?.({ sentBytes: offset, totalBytes: size });
    }

    const done = await api<{ upload: UploadView }>(
      `/api/videos/uploads/${encodeURIComponent(id)}/complete`,
      { method: "POST" },
    );
    setPending(opts.productId, null);
    return done.upload;
  } catch (error) {
    // Annulé : l'envoi est retiré du serveur aussi.
    if (error instanceof Error && error.message === "CANCELLED") {
      setPending(opts.productId, null);
      if (uploadId) await deleteLongVideo(uploadId).catch(() => undefined);
    }
    // Fichier refusé par le serveur (pas une vidéo, trop longue…) : on oublie l'envoi.
    if (error instanceof ApiError && error.status === 400) setPending(opts.productId, null);
    throw error;
  } finally {
    reader.close();
  }
}

/** « 4 min 05 » */
export function formatLongDuration(ms: number | null | undefined) {
  if (!ms || ms <= 0) return "";
  const total = Math.round(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m ? `${m} min ${String(s).padStart(2, "0")}` : `${s} s`;
}
