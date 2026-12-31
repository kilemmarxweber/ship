/**
 * Type des Business déjà vus, gardé sur l'appareil : « Chargement de ma
 * pharmacie… » s'affiche avant que le serveur ait répondu.
 */
import { Platform } from "react-native";

import { snapshotGet, snapshotSet } from "@/src/offline/db";
import type { ShopKind } from "@/src/shop-words";

type KnownShop = { id?: string; slug?: string | null; businessType?: ShopKind | null };

export type MyShopsAnswer = {
  shops?: KnownShop[];
  pendingShops?: KnownShop[];
  /** Boutiques du compte lui-même (l'équipe Kuetu Shop les reçoit toutes). */
  ownShopIds?: string[];
  isPlatformOwner?: boolean;
};

/** `team` : Business où le compte est équipier, pas propriétaire. */
type MyShop = { slug: string | null; kind: ShopKind | null; team?: boolean };

const slugKey = (slug: string) => `shop.kind:${slug}`;
const mineKey = (token: string) => `shop.mine:${token}`;

// Sur le web, la base de l'app ne garde rien après un rechargement.
function read<T>(key: string): T | null {
  if (Platform.OS !== "web") return snapshotGet<T>(key);
  try {
    const raw = globalThis.localStorage?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  if (Platform.OS !== "web") return snapshotSet(key, value);
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    /* stockage plein ou refusé : le mot « boutique » servira */
  }
}

const kindOf = (shop: KnownShop): ShopKind | null =>
  shop.businessType ? { id: shop.businessType.id, label: shop.businessType.label } : null;

/** Sans `businessType` dans la réponse, on ne sait rien : on ne touche à rien. */
export function rememberShop(shop: KnownShop | null | undefined) {
  if (!shop?.slug || shop.businessType === undefined) return;
  write(slugKey(shop.slug), kindOf(shop));
}

export function shopKindOf(slug: string): ShopKind | null {
  return slug ? read<ShopKind>(slugKey(slug)) : null;
}

/** `team` : la réponse a été demandée avec les Business où le compte est équipier. */
export function rememberMyShops(
  token: string | null | undefined,
  data: MyShopsAnswer | null | undefined,
  { team = false } = {},
) {
  if (!token || !data?.shops) return;
  const own = new Set(data.ownShopIds ?? []);
  let list = data.shops.filter((shop) => shop.id && own.has(shop.id));
  let asTeam = false;
  if (!list.length && !data.isPlatformOwner) {
    // Demandée sans l'équipe, la réponse n'en dit rien : on garde ce qu'on savait.
    if (!team && !data.shops.length && myShops(token).some((shop) => shop.team)) return;
    // Équipe d'une boutique : elle n'en est pas propriétaire mais c'est la sienne.
    list = data.shops;
    asTeam = team && list.length > 0;
  }
  if (!list.length) list = data.pendingShops ?? [];
  list.forEach(rememberShop);
  write(
    mineKey(token),
    list.map((shop): MyShop => ({ slug: shop.slug ?? null, kind: kindOf(shop), ...(asTeam ? { team: true } : {}) })),
  );
}

const myShops = (token: string | null | undefined) => (token ? (read<MyShop[]>(mineKey(token)) ?? []) : []);

export function myShopKinds(token: string | null | undefined) {
  return myShops(token).map((shop) => shop.kind);
}

export function isMyShop(token: string | null | undefined, slug: string) {
  return myShops(token).some((shop) => shop.slug === slug);
}
