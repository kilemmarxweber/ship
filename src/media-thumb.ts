import { PixelRatio } from "react-native";

import { isVideoUrl } from "@/src/api";

/** Largeurs servies par le serveur (`/uploads/…?w=`), voir api/uploads. */
const WIDTHS = [240, 360, 480, 720] as const;

/**
 * URL d'une miniature adaptée à la case affichée (largeur en points).
 * Une case de mur fait ~130–200 pt : inutile de télécharger et décoder la
 * photo 1080 px. Plein écran (fil, fiche produit) : garder l'URL d'origine.
 *
 * - Uploads Kuetu Shop (`/uploads/…`) : `?w=` (WebP redimensionné, en cache).
 * - picsum.photos (données de test) : taille dans le chemin.
 * - Autres URL, vidéos, fichiers locaux : inchangées.
 */
export function thumbUrl(uri: string | null | undefined, widthPt: number) {
  if (!uri) return null;
  if (isVideoUrl(uri) || !/^https?:\/\//i.test(uri)) return uri;
  const px = Math.round(widthPt * Math.min(PixelRatio.get(), 3));
  const w = WIDTHS.find((size) => size >= px) ?? WIDTHS[WIDTHS.length - 1];

  if (/\/uploads\//.test(uri)) {
    const [base, query = ""] = uri.split("?");
    const params = new URLSearchParams(query);
    params.set("w", String(w));
    return `${base}?${params.toString()}`;
  }
  const picsum = /^(https?:\/\/picsum\.photos\/seed\/[^/]+)\/(\d+)\/(\d+)$/i.exec(
    uri,
  );
  if (picsum) {
    const h = Math.round((w * Number(picsum[3])) / Number(picsum[2]));
    return `${picsum[1]}/${w}/${h}`;
  }
  return uri;
}
