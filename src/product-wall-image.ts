import { Image, Platform } from "react-native";

/** Ratio largeur/hauteur du mur d’accueil (plein écran type Stories / Reels). */
export const PRODUCT_WALL_RATIO = 9 / 16;

/** Canvas serveur / affichage : 1080×1920. */
export const PRODUCT_WALL_WIDTH = 1080;
export const PRODUCT_WALL_HEIGHT = 1920;

/** Fond letterbox (évite le blanc « trou » sur le mur sombre). */
export const PRODUCT_WALL_BG = "#0E0E14";

/**
 * Une image plus large que le mur (ex. 4:5, 1:1, paysage)
 * est coupée gauche/droite avec `contentFit: "cover"`.
 */
export function wallNeedsContain(
  imageWidth: number,
  imageHeight: number,
  wallRatio = PRODUCT_WALL_RATIO,
) {
  if (imageWidth <= 0 || imageHeight <= 0) return false;
  return imageWidth / imageHeight > wallRatio * 1.02;
}

export function fitInsideWall(
  width: number,
  height: number,
  maxW = PRODUCT_WALL_WIDTH,
  maxH = PRODUCT_WALL_HEIGHT,
) {
  const scale = Math.min(maxW / Math.max(1, width), maxH / Math.max(1, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function probeSize(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    Image.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      (error) => reject(error ?? new Error("Taille image indisponible")),
    );
  });
}

/** Côté le plus long d'une photo envoyée (net en plein écran, fichier léger). */
export const PRODUCT_PHOTO_MAX_SIDE = 1920;

/** Taille réduite : côté le plus long à 1920 au plus, proportions gardées. */
export function photoUploadSize(width: number, height: number, maxSide = PRODUCT_PHOTO_MAX_SIDE) {
  const scale = Math.min(1, maxSide / Math.max(1, width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

async function downscaleOnWeb(uri: string, width: number, height: number): Promise<string> {
  const photo = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Chargement image impossible"));
    img.src = uri;
  });
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas indisponible");
  ctx.drawImage(photo, 0, 0, width, height);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (next) => (next ? resolve(next) : reject(new Error("Export JPEG impossible"))),
      "image/jpeg",
      0.82,
    );
  });
  return URL.createObjectURL(blob);
}

/**
 * Prépare une photo produit avant l'envoi : proportions d'origine gardées
 * (jamais de bandes ajoutées dans le fichier), réduite si elle dépasse
 * 1920 px, recompressée en JPEG.
 *
 * C'est l'affichage qui cadre, comme avant : photo en hauteur ou carrée en
 * plein écran (coupée à gauche et à droite si besoin), photo en largeur
 * entière sur un fond flou (ProductWallImage, vidéo de l'article).
 */
export async function normalizeProductWallStill(uri: string): Promise<string> {
  try {
    const size = await probeSize(uri);
    const target = photoUploadSize(size.width, size.height);
    const needsDownscale = target.width < size.width || target.height < size.height;

    if (Platform.OS === "web") {
      return needsDownscale ? await downscaleOnWeb(uri, target.width, target.height) : uri;
    }

    const ImageManipulator = await import("expo-image-manipulator");
    const result = await ImageManipulator.manipulateAsync(
      uri,
      needsDownscale
        ? [
            target.width >= target.height
              ? { resize: { width: target.width } }
              : { resize: { height: target.height } },
          ]
        : [],
      { compress: needsDownscale ? 0.86 : 0.82, format: ImageManipulator.SaveFormat.JPEG },
    );
    return result.uri || uri;
  } catch {
    return uri;
  }
}
