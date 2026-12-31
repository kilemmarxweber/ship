/**
 * Lots et péremption (pharmacie, parapharmacie) : mêmes règles que le serveur
 * (`src/lib/lots/lots.ts` du site), qui reste seul juge. Ici : affichage,
 * saisie de la date et appels de l'API.
 */
import type { Href } from "expo-router";

import { api } from "@/src/api";

export type LotSlot = {
  variantKey: string;
  optionColor: string | null;
  optionSize: string | null;
  quantity: number;
  /** Unités en vente qui ne sont dans aucun lot valable. */
  untracked: number;
};

export type ProductLot = {
  id: string;
  variantKey: string;
  optionColor: string | null;
  optionSize: string | null;
  lotNumber: string;
  /** Dernier jour de vente « AAAA-MM-JJ » ; null : sans péremption. */
  expiresOn: string | null;
  quantity: number;
  initialQuantity: number;
  expiredQuantity: number;
  soldQuantity: number;
  expired: boolean;
  note: string | null;
};

export type LotsView = {
  product: { id: string; title: string; quantity: number; lotTracking: boolean };
  today: string;
  nearExpiryDays: number;
  stock: LotSlot[];
  /** Dans l'ordre de vente : le lot qui expire le premier d'abord. */
  lots: ProductLot[];
};

/** Lot d'une commande (numéro et péremption figés à la vente). */
export type OrderLotLine = { lotNumber: string; expiresOn: string | null; quantity: number };

export const LOT_NUMBER_MAX = 40;
export const LOT_NOTE_MAX = 200;
const NEAR_EXPIRY_DAYS = 30;

export const lotsHref = (productId: string) => `/shops/lots?productId=${encodeURIComponent(productId)}` as Href;

/** Catégories où le lien vers les lots est proposé (péremption fréquente). */
export const LOT_CATEGORIES = new Set(["Santé", "Aliment", "Beauté", "Parfum", "Savon", "Lotion"]);

/** « AAAA-MM-JJ » d'une date ISO ou d'une colonne date. */
export function dayKey(value: string | null | undefined) {
  return value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;
}

/** « 03/2027 », comme sur les emballages. */
export function expiryLabel(value: string | null | undefined) {
  const key = dayKey(value);
  return key ? `${key.slice(5, 7)}/${key.slice(0, 4)}` : null;
}

/** « 31/03/2027 ». */
export function dateLabel(value: string | null | undefined) {
  const key = dayKey(value);
  return key ? `${key.slice(8, 10)}/${key.slice(5, 7)}/${key.slice(0, 4)}` : null;
}

const time = (key: string) => new Date(`${key}T00:00:00.000Z`).getTime();

export function daysLeft(expiresOn: string | null | undefined, today: string) {
  const key = dayKey(expiresOn);
  return key === null ? null : Math.round((time(key) - time(today)) / 86_400_000);
}

export type LotState = "ok" | "soon" | "expired" | "empty";

export function lotState(lot: { quantity: number; expiresOn: string | null }, today: string): LotState {
  const key = dayKey(lot.expiresOn);
  if (key !== null && key < today) return "expired";
  if (lot.quantity <= 0) return "empty";
  const left = daysLeft(lot.expiresOn, today);
  return left !== null && left <= NEAR_EXPIRY_DAYS ? "soon" : "ok";
}

/**
 * Date tapée par le vendeur → « AAAA-MM-JJ ». « 03/2027 » (mois seul, comme
 * « EXP 03/2027 » sur une boîte) vaut le dernier jour du mois ; « 31/03/2027 »
 * le jour donné. Vide : sans péremption (null). Invalide : undefined.
 */
export function parseExpiryInput(text: string): string | null | undefined {
  const value = text.trim().replace(/[.\-\s]+/g, "/");
  if (!value) return null;
  const month = /^(\d{1,2})\/(\d{4})$/.exec(value);
  if (month) {
    const m = Number(month[1]);
    const y = Number(month[2]);
    if (m < 1 || m > 12) return undefined;
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return `${y}-${String(m).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
  }
  const day = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (!day) return undefined;
  const key = `${day[3]}-${day[2].padStart(2, "0")}-${day[1].padStart(2, "0")}`;
  const date = new Date(`${key}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key ? key : undefined;
}

/** Variante lisible (« Rouge · L ») ; "" pour un article simple. */
export const variantName = (row: { optionColor: string | null; optionSize: string | null }) =>
  [row.optionColor, row.optionSize].filter(Boolean).join(" · ");

/** Lots d'une commande : « Lot L24A · pér. 03/2027 ». */
export function orderLotsLabel(lots: readonly OrderLotLine[] | null | undefined) {
  if (!lots?.length) return null;
  const several = lots.length > 1;
  return lots
    .map((lot) => {
      const expiry = expiryLabel(lot.expiresOn);
      return [`Lot ${lot.lotNumber}`, expiry ? `pér. ${expiry}` : null, several ? `× ${lot.quantity}` : null]
        .filter(Boolean)
        .join(" · ");
    })
    .join(" ; ");
}

const base = (productId: string) => `/api/products/${encodeURIComponent(productId)}/lots`;

export const fetchLots = (productId: string) => api<LotsView>(base(productId));

export const setLotTracking = (productId: string, tracking: boolean) =>
  api<LotsView>(base(productId), { method: "PATCH", body: JSON.stringify({ tracking }) });

export type NewLot = {
  lotNumber: string;
  expiresOn: string | null;
  quantity: number;
  optionColor?: string | null;
  optionSize?: string | null;
  /** RECEIPT : arrivée (le stock monte) ; UNTRACKED : stock déjà là, rangé. */
  source: "RECEIPT" | "UNTRACKED";
  note?: string;
};

export const addLot = (productId: string, lot: NewLot) =>
  api<LotsView>(base(productId), { method: "POST", body: JSON.stringify(lot) });

export const updateLot = (productId: string, lotId: string, change: { quantity?: number; note?: string }) =>
  api<LotsView>(`${base(productId)}/${encodeURIComponent(lotId)}`, { method: "PATCH", body: JSON.stringify(change) });
