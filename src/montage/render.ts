/**
 * Vidéo MP4 fabriquée par le serveur à partir des photos.
 *
 * - Au premier « Suivant » du studio, la vidéo de base (photos, mouvements,
 *   son, logo) part en fabrication pendant que la personne remplit le prix.
 * - Changer de modèle, de photos ou de son annule ce rendu tout de suite.
 * - Pendant la saisie du titre et du prix, les textes sont posés d'avance
 *   (`texts`) : à la publication, la vidéo est souvent déjà prête.
 * - À la publication, le serveur reprend ces textes s'ils n'ont pas changé,
 *   sinon il les pose (passe courte).
 * - Après la publication, une carte suit l'avancement puis propose
 *   « Partager » et « Enregistrer ».
 */
import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
import { create } from "zustand";

import { api, mediaUrl } from "@/src/api";
import { safeFileName } from "@/src/export-doc";
import type { TemplateId } from "@/src/montage/templates";

export type MediaJobStatus = "QUEUED" | "RUNNING" | "DONE" | "FAILED" | "CANCELLED";

export type MediaJobView = {
  id: string;
  status: MediaJobStatus;
  progress: number;
  outputUrl: string | null;
  posterUrl: string | null;
  error: string | null;
};

export type RenderRequest = {
  draftKey: string;
  templateId: TemplateId;
  durationMs: number;
  images: string[];
  soundtrackId: string | null;
  soundStartMs: number;
  shopId: string;
  /** Titre et prix saisis : passe des textes lancée d'avance. */
  texts?: { title: string; priceCents: number; currency: string };
};

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** Identifiant de brouillon (le rendu y est rattaché avant la publication). */
export function newDraftKey() {
  let key = Date.now().toString(36);
  while (key.length < 24) key += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return key;
}

/** Clé locale d'un rendu : la changer (modèle, photos, son) annule l'ancien. */
export function renderKey(req: Omit<RenderRequest, "draftKey" | "shopId" | "texts">) {
  return JSON.stringify([req.templateId, req.durationMs, req.images, req.soundtrackId, req.soundStartMs]);
}

export function isFinished(status: MediaJobStatus) {
  return status === "DONE" || status === "FAILED" || status === "CANCELLED";
}

export async function startRender(req: RenderRequest) {
  const data = await api<{ job: MediaJobView }>("/api/montage/render", {
    method: "POST",
    body: JSON.stringify(req),
  });
  return data.job;
}

/** Annule sans attendre (l'ancien ffmpeg s'arrête côté serveur). */
export function cancelRender(id: string) {
  void api(`/api/montage/render/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(
    () => undefined,
  );
}

async function waitRender(job: MediaJobView) {
  const params = new URLSearchParams({
    wait: "20",
    status: job.status,
    progress: String(job.progress),
  });
  const data = await api<{ job: MediaJobView }>(
    `/api/montage/render/${encodeURIComponent(job.id)}?${params.toString()}`,
  );
  return data.job;
}

type Tracked = {
  job: MediaJobView;
  productId: string | null;
  title: string;
};

type RenderStore = {
  tracked: Tracked | null;
  dismiss: () => void;
};

export const useMontageRender = create<RenderStore>((set) => ({
  tracked: null,
  dismiss: () => set({ tracked: null }),
}));

let loopId = 0;

/** Suit un rendu jusqu'à la fin (attente longue, sans interroger en boucle). */
export function trackRender(job: MediaJobView, info: { productId: string | null; title: string }) {
  const id = ++loopId;
  useMontageRender.setState({ tracked: { job, ...info } });
  void (async () => {
    let current = job;
    let failures = 0;
    while (id === loopId && !isFinished(current.status)) {
      try {
        current = await waitRender(current);
        failures = 0;
      } catch {
        failures += 1;
        if (failures >= 6) break;
        await new Promise((resolve) => setTimeout(resolve, 2_000 * failures));
        continue;
      }
      if (id !== loopId || !useMontageRender.getState().tracked) return;
      useMontageRender.setState({ tracked: { job: current, ...info } });
    }
  })();
}

/** Télécharge le MP4 fini dans le cache (pour le partager ou l'enregistrer). */
async function downloadVideo(url: string, title: string) {
  const remote = mediaUrl(url) ?? url;
  const dir = FileSystem.cacheDirectory;
  if (!dir) throw new Error("Stockage indisponible.");
  const target = `${dir}${safeFileName(title || "kwetu-shop")}-video.mp4`;
  const info = await FileSystem.getInfoAsync(target);
  if (info.exists) await FileSystem.deleteAsync(target, { idempotent: true });
  const file = await FileSystem.downloadAsync(remote, target);
  if (file.status !== 200) throw new Error("Téléchargement de la vidéo impossible.");
  return file.uri;
}

export async function shareMontageVideo(url: string, title: string) {
  if (Platform.OS === "web") {
    window.open(mediaUrl(url) ?? url, "_blank", "noopener");
    return;
  }
  const uri = await downloadVideo(url, title);
  const Sharing = await import("expo-sharing");
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error("Le partage n’est pas disponible sur cet appareil.");
  }
  await Sharing.shareAsync(uri, {
    mimeType: "video/mp4",
    UTI: "public.mpeg-4",
    dialogTitle: "Partager la vidéo",
  });
}

export async function saveMontageVideo(url: string, title: string) {
  if (Platform.OS === "web") {
    const link = document.createElement("a");
    link.href = mediaUrl(url) ?? url;
    link.download = `${safeFileName(title || "kwetu-shop")}.mp4`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    return;
  }
  const uri = await downloadVideo(url, title);
  const MediaLibrary = await import("expo-media-library");
  const permission = await MediaLibrary.requestPermissionsAsync(true);
  if (!permission.granted) {
    throw new Error("Autorise l’accès aux photos pour enregistrer la vidéo.");
  }
  await MediaLibrary.Asset.create(uri);
}
