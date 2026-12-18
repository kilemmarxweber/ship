/**
 * Produits déjà vus sur cet appareil (fil « Pour toi »), même sans compte.
 * À l'ouverture suivante, ils passent derrière : le fil commence par du neuf.
 */
import { Platform } from "react-native";

import { kvGet, kvSet } from "@/src/offline/db";

const KEY = "feed.seen.v1";
const MAX = 80;

/** Web : le kv n'est qu'en mémoire → localStorage pour survivre au rechargement. */
function getRaw() {
  if (Platform.OS === "web") {
    try {
      return globalThis.localStorage?.getItem(KEY) ?? null;
    } catch {
      return null;
    }
  }
  return kvGet(KEY);
}

function setRaw(value: string) {
  if (Platform.OS === "web") {
    globalThis.localStorage?.setItem(KEY, value);
    return;
  }
  kvSet(KEY, value);
}

function readSeen(): string[] {
  try {
    const raw = getRaw();
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list)
      ? list.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

/** Mémorise un produit affiché (le plus récent en premier). */
export function markFeedSeen(id: string) {
  const list = readSeen();
  if (list[0] === id) return;
  const next = [id, ...list.filter((x) => x !== id)].slice(0, MAX);
  try {
    setRaw(JSON.stringify(next));
  } catch {
    /* stockage plein : sans gravité */
  }
}

/**
 * Liste figée pour toute la session : le serveur classe les pages d'une même
 * session avec les mêmes données (pas de doublon entre les pages).
 */
let sessionSkip: string[] | null = null;

export function feedSkipIds() {
  sessionSkip ??= readSeen();
  return sessionSkip;
}

/** Rafraîchissement : tout ce qui a été vu jusqu'ici passe derrière. */
export function renewFeedSkip() {
  sessionSkip = readSeen();
  return sessionSkip;
}

/** Met les produits déjà vus à la fin (cache affiché à l'ouverture). */
export function unseenFirst<T extends { id: string }>(products: T[]) {
  const seen = new Set(feedSkipIds());
  if (!seen.size) return products;
  return [
    ...products.filter((p) => !seen.has(p.id)),
    ...products.filter((p) => seen.has(p.id)),
  ];
}
