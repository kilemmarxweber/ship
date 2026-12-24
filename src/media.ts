import { isVideoUrl, mediaUrl } from "@/src/api";

const VIDEO_EXT = /\.(mp4|webm|mov|m4v|mkv|avi|3gp)(\?|$)/i;

/** Vignette d'une vidéo : le serveur crée un .jpg du même nom. */
export function videoPoster(url: string) {
  return url.replace(VIDEO_EXT, ".jpg$2");
}

export function mediaList(images: string[] | null | undefined) {
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const raw of images ?? []) {
    if (typeof raw !== "string" || !raw.trim()) continue;
    const url = mediaUrl(raw);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    urls.push(url);
  }
  return urls;
}

/**
 * Médias sans les vignettes des vidéos : à l'envoi, une vidéo arrive avec
 * sa vignette (même nom en .jpg), qui n'est pas une photo de plus.
 */
export function withoutVideoPosters(urls: string[] | null | undefined) {
  const list = urls ?? [];
  const posters = new Set(list.filter((url) => isVideoUrl(url)).map(videoPoster));
  return list.filter((url) => !posters.has(url));
}

/**
 * Image fixe d'un produit : photo, sinon la vignette .jpg de la vidéo.
 * Jamais la vidéo elle-même : un composant image la téléchargerait en entier.
 */
export function coverOf(images: string[] | null | undefined) {
  const list = mediaList(images);
  const image = list.find((url) => !isVideoUrl(url));
  if (image) return image;
  const video = list.find((url) => isVideoUrl(url));
  return video ? videoPoster(video) : null;
}

/** Nom utilisé par les murs plein écran. */
export const stillOf = coverOf;

export function productHasAudio(product: {
  images?: string[] | null;
  soundtrack?: { audioUrl?: string | null } | null;
}) {
  const images = product.images ?? [];
  return (
    Boolean(product.soundtrack?.audioUrl) ||
    images.some(
      (url) => typeof url === "string" && isVideoUrl(mediaUrl(url) ?? url),
    )
  );
}
