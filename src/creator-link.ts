import { Share } from "react-native";

import { api, ApiError, apiOrigin } from "@/src/api";
import { kvGet, kvSet } from "@/src/offline/db";
import { useSession } from "@/src/session";
import type { Product } from "@/src/types";

/*
 * ShopCreator côté application (contrat : docs/shopcreator-contrat-serveur.md).
 * - Partager : le lien du produit porte le code du promoteur (`?via=CODE`,
 *   paramètre déjà lu par le site).
 * - Ouvrir : l'ouverture est signalée au serveur, qui seul attribue la vente.
 * Rien n'est ajouté au paiement : un lien falsifié ne change jamais un montant.
 */

type SharedProduct = Pick<Product, "id" | "title"> &
  Partial<Pick<Product, "creatorCommissionBps">> & { own?: boolean };

type Visit = {
  productId: string;
  code?: string;
  liveId?: string;
  at: number;
};

const VISITS_KEY = "creator.visits";
/** Au-delà, une ouverture jamais envoyée est oubliée. */
const VISIT_TTL_MS = 7 * 86_400_000;
const VISITS_MAX = 50;
const CODE_FORMAT = /^[A-Za-z0-9_-]{3,32}$/;

let myCode: string | null = null;

/** Code du compte connecté, lu dans son profil (null : aucun compte ou ancien serveur). */
export function setCreatorCode(code: unknown) {
  myCode = typeof code === "string" && CODE_FORMAT.test(code) ? code : null;
}

export function creatorCode() {
  return myCode;
}

/** Commission touchée sur une vente, calculée comme par le serveur (jamais plus que le prix). */
export function creatorGain(priceCents: number, bps: number | null | undefined) {
  if (!bps || bps <= 0) return 0;
  const cap = Math.max(0, priceCents);
  return Math.min(cap, Math.floor((cap * bps) / 10_000));
}

/** Lien public d'un produit, avec mon code s'il rapporte une commission. */
export function productUrl(product: SharedProduct) {
  const url = `${apiOrigin()}/product/${product.id}`;
  const earns = (product.creatorCommissionBps ?? 0) > 0 && !product.own;
  return earns && myCode ? `${url}?via=${encodeURIComponent(myCode)}` : url;
}

/** Feuille de partage du téléphone. true : partagé, false : annulé. */
export async function shareProductLink(product: SharedProduct) {
  const url = productUrl(product);
  const result = await Share.share({
    message: `${product.title} sur Kuetu Shop\n${url}`,
    url,
  });
  return result.action !== Share.dismissedAction;
}

function readVisits(): Visit[] {
  try {
    const rows = JSON.parse(kvGet(VISITS_KEY) ?? "[]") as unknown;
    if (!Array.isArray(rows)) return [];
    const now = Date.now();
    return (rows as Visit[]).filter(
      (row) => Boolean(row?.productId) && now - row.at < VISIT_TTL_MS,
    );
  } catch {
    return [];
  }
}

function writeVisits(rows: Visit[]) {
  kvSet(VISITS_KEY, JSON.stringify(rows.slice(-VISITS_MAX)));
}

const sameVisit = (a: Visit, b: Visit) =>
  a.productId === b.productId &&
  a.code === b.code &&
  a.liveId === b.liveId &&
  a.at === b.at;

/** Refus définitif : renvoyer la même ouverture ne servirait à rien. */
function refused(error: unknown) {
  return error instanceof ApiError && [400, 409, 410, 422].includes(error.status);
}

let flushing = false;

/** Envoie les ouvertures en attente, de la plus ancienne à la plus récente. */
export async function flushCreatorVisits() {
  if (flushing || !useSession.getState().token) return;
  flushing = true;
  try {
    // Borné : si le téléphone n'arrive plus à écrire, on ne tourne pas sans fin.
    for (let sent = 0; sent < VISITS_MAX; sent += 1) {
      const visit = readVisits()[0];
      if (!visit) return;
      try {
        await api("/api/growth/creator/visits", {
          method: "POST",
          body: JSON.stringify({
            productId: visit.productId,
            code: visit.code,
            liveId: visit.liveId,
            // Âge et non date : l'horloge du téléphone peut être fausse.
            ageMs: Math.max(0, Date.now() - visit.at),
          }),
        });
      } catch (error) {
        if (!refused(error)) return;
      }
      writeVisits(readVisits().filter((row) => !sameVisit(row, visit)));
    }
  } finally {
    flushing = false;
  }
}

function recordVisit(visit: Omit<Visit, "at">) {
  // Dernière ouverture seulement pour un même produit et une même origine.
  const others = readVisits().filter(
    (row) =>
      row.productId !== visit.productId ||
      row.code !== visit.code ||
      row.liveId !== visit.liveId,
  );
  writeVisits([...others, { ...visit, at: Date.now() }]);
  void flushCreatorVisits();
}

/** Fiche ouverte par le lien d'un promoteur. Sans compte : envoyé à la connexion. */
export function openedCreatorLink(productId: string, via: string | string[] | undefined) {
  const code = Array.isArray(via) ? via[0] : via;
  if (!code || !CODE_FORMAT.test(code) || code === myCode) return;
  recordVisit({ productId, code });
}

/** Produit choisi pendant le live d'un promoteur. */
export function openedInCreatorLive(productId: string, liveId: string) {
  recordVisit({ productId, liveId });
}
