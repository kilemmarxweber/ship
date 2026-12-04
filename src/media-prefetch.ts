import { Image } from "expo-image";

import { isVideoUrl } from "@/src/api";

/**
 * Préchargement des images, à la manière de TikTok :
 *
 * - on charge ce qui VA être vu (les prochains produits dans le sens du
 *   défilement), jamais tout le catalogue ;
 * - la demande la plus récente passe devant (l'utilisateur a bougé : ce qui
 *   était demandé avant est moins urgent) ;
 * - quelques téléchargements en parallèle seulement, pour ne pas saturer le
 *   réseau ni voler la bande passante de l'image affichée ;
 * - chaque URL n'est chargée qu'une fois (cache mémoire + disque d'expo-image).
 */
const MAX_PARALLEL = 4;
/** Au-delà, les demandes les plus anciennes ne sont plus pertinentes. */
const MAX_QUEUE = 48;

const done = new Set<string>();
const inFlight = new Set<string>();
let queue: string[] = [];

function pump() {
  while (inFlight.size < MAX_PARALLEL && queue.length) {
    const url = queue.shift()!;
    if (done.has(url) || inFlight.has(url)) continue;
    inFlight.add(url);
    Image.prefetch(url, { cachePolicy: "memory-disk" })
      .then((ok) => {
        if (ok) done.add(url);
      })
      .catch(() => undefined)
      .finally(() => {
        inFlight.delete(url);
        pump();
      });
  }
}

/**
 * Ajoute des images à précharger, la première étant la plus urgente.
 * Les vidéos sont ignorées (leur affiche .jpg peut être passée à la place).
 */
export function prefetchImages(urls: (string | null | undefined)[]) {
  const fresh = urls.filter(
    (url): url is string =>
      Boolean(url) &&
      !isVideoUrl(url!) &&
      !done.has(url!) &&
      !inFlight.has(url!),
  );
  if (!fresh.length) return;
  const head = new Set(fresh);
  queue = [...fresh, ...queue.filter((url) => !head.has(url))].slice(
    0,
    MAX_QUEUE,
  );
  pump();
}

/**
 * Prochains éléments dans le sens du défilement, du plus proche au plus loin.
 * `from`/`to` : premier et dernier index visibles. `direction` : 1 vers le
 * bas, -1 vers le haut.
 */
export function aheadIndexes(
  from: number,
  to: number,
  direction: 1 | -1,
  count: number,
  length: number,
) {
  const out: number[] = [];
  const start = direction === 1 ? to + 1 : from - 1;
  for (let k = 0; k < count; k += 1) {
    const index = start + k * direction;
    if (index < 0 || index >= length) break;
    out.push(index);
  }
  return out;
}
