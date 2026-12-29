import { Asset } from "expo-asset";
import * as FileSystem from "expo-file-system/legacy";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import type { ComponentRef, RefObject } from "react";
import { Platform, type View } from "react-native";
import { captureRef } from "react-native-view-shot";
import { friendlyError } from "@/src/errors";

/** Instance d'une View capturable. */
export type ViewInstance = ComponentRef<typeof View>;

/** A4 en points PostScript (72 dpi), format attendu par expo-print. */
export const A4 = { width: 595, height: 842 } as const;

export function safeFileName(value: string) {
  return (
    value
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^\w.-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "kwetu-shop"
  );
}

export function isCancel(error: unknown) {
  const message = error instanceof Error ? friendlyError(error) : String(error ?? "");
  return /cancel|dismiss|abort/i.test(message);
}

async function shareFile(uri: string, mimeType: string, UTI: string, dialogTitle: string) {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error("Le partage n’est pas disponible sur cet appareil.");
  }
  await Sharing.shareAsync(uri, { mimeType, UTI, dialogTitle });
}

async function captureView(ref: RefObject<ViewInstance | null>, fileName: string) {
  if (Platform.OS === "web") {
    throw new Error("Sur le web, utilise le bouton PDF.");
  }
  if (!ref.current) throw new Error("Aperçu pas encore prêt.");
  return captureRef(ref.current, {
    format: "png",
    quality: 1,
    result: "tmpfile",
    fileName: safeFileName(fileName),
  });
}

/** Capture un aperçu à l'écran en PNG et ouvre la feuille de partage. */
export async function shareViewAsImage(
  ref: RefObject<ViewInstance | null>,
  fileName: string,
  dialogTitle = "Partager l’image",
) {
  const uri = await captureView(ref, fileName);
  await shareFile(uri, "image/png", "public.png", dialogTitle);
}

/** Capture un aperçu et l'enregistre dans la galerie photo. */
export async function saveViewToGallery(ref: RefObject<ViewInstance | null>, fileName: string) {
  const uri = await captureView(ref, fileName);
  const MediaLibrary = await import("expo-media-library");
  const permission = await MediaLibrary.requestPermissionsAsync(true);
  if (!permission.granted) {
    throw new Error("Autorise l’accès aux photos pour enregistrer l’image.");
  }
  await MediaLibrary.Asset.create(uri);
}

/**
 * Web : expo-print ignore le HTML et imprime toute la page de l'app
 * (sans les fonds colorés). On imprime donc le gabarit seul dans un
 * iframe caché ; « Enregistrer en PDF » donne l'affiche telle quelle.
 */
function printHtmlOnWeb(html: string) {
  return new Promise<void>((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText =
      "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
    const cleanup = () => setTimeout(() => frame.remove(), 1000);
    frame.onload = () => {
      const win = frame.contentWindow;
      if (!win) {
        cleanup();
        reject(new Error("Impression impossible dans ce navigateur."));
        return;
      }
      // Laisse les images (data URI) se décoder avant d'ouvrir l'impression.
      const images = Array.from(win.document.images);
      void Promise.all(images.map((img) => img.decode().catch(() => undefined))).then(() => {
        win.focus();
        win.print();
        cleanup();
        resolve();
      });
    };
    // Le navigateur compte une page A4 à 96 dpi (≈ 793 px de large) alors que
    // le gabarit est en points (595) : on agrandit pour remplir toute la page.
    const zoom = (793 / A4.width).toFixed(4);
    const fit = `<style>@page { size: A4; margin: 0; } @media print { html { zoom: ${zoom}; } }</style>`;
    frame.srcdoc = html.includes("</head>") ? html.replace("</head>", `${fit}</head>`) : fit + html;
    document.body.appendChild(frame);
  });
}

/**
 * Génère un PDF A4 à partir de HTML et le partage.
 * Sur le web, ouvre la boîte d'impression (« Enregistrer en PDF »).
 */
export async function shareHtmlAsPdf(html: string, fileName: string, dialogTitle = "Partager le PDF") {
  if (Platform.OS === "web") {
    await printHtmlOnWeb(html);
    return;
  }
  const { uri } = await Print.printToFileAsync({ html, width: A4.width, height: A4.height });
  let target = uri;
  if (FileSystem.cacheDirectory) {
    target = `${FileSystem.cacheDirectory}${safeFileName(fileName)}.pdf`;
    await FileSystem.deleteAsync(target, { idempotent: true });
    await FileSystem.moveAsync({ from: uri, to: target });
  }
  await shareFile(target, "application/pdf", "com.adobe.pdf", dialogTitle);
}

/** Web : capture la carte en haute définition et télécharge un PDF A4 d'une page. */
async function downloadViewPdfOnWeb(node: HTMLElement, fileName: string) {
  const { default: html2canvas } = await import("html2canvas-pro");
  const { base64ToBytes, jpegToPdf } = await import("@/src/pdf-image");
  const width = node.getBoundingClientRect().width || A4.width;
  // ≈ 1 800 px de large, soit ~220 dpi sur une feuille A4.
  const scale = Math.min(5, Math.max(2, 1800 / width));
  const canvas = await html2canvas(node, { useCORS: true, scale, backgroundColor: "#ffffff" });
  const jpeg = base64ToBytes(canvas.toDataURL("image/jpeg", 0.95).split(",")[1] ?? "");
  const pdf = jpegToPdf(jpeg, canvas.width, canvas.height);
  const url = URL.createObjectURL(new Blob([pdf as BlobPart], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${safeFileName(fileName)}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/**
 * PDF A4 qui contient exactement l'aperçu à l'écran : la vue est capturée
 * en PNG puis posée pleine page, sans marge (prête à imprimer).
 * Sur le web, le PDF est construit directement (téléchargement, sans boîte
 * d'impression ni en-tête/numéro de page) ; `webHtml` ne sert qu'en repli.
 */
export async function shareViewAsPdf(
  ref: RefObject<ViewInstance | null>,
  fileName: string,
  webHtml: () => Promise<string>,
) {
  if (Platform.OS === "web") {
    const node = ref.current as unknown as HTMLElement | null;
    if (node) {
      try {
        await downloadViewPdfOnWeb(node, fileName);
        return;
      } catch {
        // Capture impossible (navigateur ancien…) : impression du gabarit.
      }
    }
    await shareHtmlAsPdf(await webHtml(), fileName);
    return;
  }
  if (!ref.current) throw new Error("Aperçu pas encore prêt.");
  const base64 = await captureRef(ref.current, { format: "png", quality: 1, result: "base64" });
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<style>
@page { size: A4; margin: 0; }
* { margin: 0; padding: 0; }
html, body { width: ${A4.width}px; height: ${A4.height}px; overflow: hidden; background: #fff; }
img { display: block; width: ${A4.width}px; height: ${A4.height}px; object-fit: fill; }
</style></head><body><img src="data:image/png;base64,${base64}"/></body></html>`;
  await shareHtmlAsPdf(html, fileName);
}

/**
 * Image embarquée en data URI : iOS n'imprime pas les fichiers locaux
 * et une image distante peut manquer au moment du rendu PDF.
 */
export async function imageDataUri(source: number | string | null | undefined) {
  if (source == null || source === "") return null;
  try {
    if (Platform.OS === "web") {
      return typeof source === "number" ? Asset.fromModule(source).uri : source;
    }
    let localUri: string;
    let mime = "image/png";
    if (typeof source === "number") {
      const asset = await Asset.fromModule(source).downloadAsync();
      localUri = asset.localUri ?? asset.uri;
      const ext = (asset.type || localUri.split(".").pop() || "").toLowerCase();
      if (ext === "jpg" || ext === "jpeg") mime = "image/jpeg";
    } else {
      const dest = `${FileSystem.cacheDirectory ?? ""}pdf-img-${safeFileName(source).slice(-40)}`;
      const file = await FileSystem.downloadAsync(source, dest);
      localUri = file.uri;
      const type = file.headers["Content-Type"] ?? file.headers["content-type"];
      if (type?.startsWith("image/")) mime = type.split(";")[0];
    }
    const base64 = await FileSystem.readAsStringAsync(localUri, { encoding: "base64" });
    return `data:${mime};base64,${base64}`;
  } catch {
    return null;
  }
}

export function escapeHtml(value: string | null | undefined) {
  return (value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
