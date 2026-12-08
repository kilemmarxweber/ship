import { Platform } from "react-native";

import {
    mediaCacheGet,
    mediaCacheList,
    mediaCacheRemove,
    mediaCacheUpsert,
    type MediaCacheKind,
} from "@/src/offline/db";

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

function withFileScheme(uri: string) {
  if (!uri) return uri;
  return uri.startsWith("file://") ? uri : `file://${uri}`;
}

/** Sync lookup: returns local file:// when the media was already downloaded. */
export function resolveCachedMedia(remoteUrl: string | null | undefined) {
  if (!remoteUrl) return null;
  if (remoteUrl.startsWith("file://") || remoteUrl.startsWith("content://")) {
    return remoteUrl;
  }
  if (Platform.OS === "web") return null;
  const row = mediaCacheGet(remoteUrl);
  if (!row?.localUri) return null;
  // Keep recently used AV at the front of the LRU prune window.
  mediaCacheUpsert({ ...row, updatedAt: Date.now() });
  return withFileScheme(row.localUri);
}

export async function clearMediaCacheFiles() {
  if (Platform.OS === "web") return;
  const rows = mediaCacheList();
  try {
    const FileSystem = await import("expo-file-system/legacy");
    for (const row of rows) {
      mediaCacheRemove(row.remoteUrl);
      try {
        await FileSystem.deleteAsync(row.localUri, { idempotent: true });
      } catch {
        /* ignore */
      }
    }
    const root = `${FileSystem.documentDirectory ?? FileSystem.cacheDirectory ?? ""}media-cache`;
    if (root && root !== "media-cache") {
      await FileSystem.deleteAsync(root, { idempotent: true });
    }
  } catch {
    for (const row of rows) mediaCacheRemove(row.remoteUrl);
  }
}
