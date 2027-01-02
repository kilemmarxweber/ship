/**
 * ShopCreator côté écrans : ce que le serveur renvoie et son affichage.
 * Les liens et les ouvertures sont dans `creator-link` ; seul le serveur décide
 * à qui revient une commission.
 */

/** Article ouvert au partage par son Business. */
export type PromoProduct = {
  id: string;
  title: string;
  images: string[];
  priceCents: number;
  currency?: string;
  category?: string;
  creatorCommissionBps: number;
  shop: { id: string; name: string; slug?: string };
};

/** Ce qu'il faut pour partager un article. */
export type ShareableProduct = {
  id: string;
  title: string;
  priceCents: number;
  currency: string;
  bps: number;
  gainCents: number;
  shopName: string;
  shopId?: string;
};

export type Sale = {
  id: string;
  productTitle: string;
  shopName: string;
  source: "LINK" | "LIVE";
  status: "PENDING" | "CONFIRMED" | "CANCELLED";
  amountCents: number;
  currency: string;
};

export type Earnings = {
  opens: number;
  orders: number;
  /** Ventes confirmées (absent : serveur plus ancien). */
  delivered?: number;
  /** Une ligne par devise. */
  totals: { currency: string; confirmedCents: number; pendingCents: number }[];
  sales: Sale[];
};

/** Business à présenter en live, et l'état de ma demande. */
export type PromoShop = {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  status: "PENDING" | "ACCEPTED" | "REFUSED" | "REVOKED" | null;
  /** Ma part une fois accepté, en live et par lien (null : le taux de chaque article). */
  liveCommissionBps?: number | null;
  /** Part sur les articles en promotion (null : la part habituelle). */
  promoBps?: number | null;
};

/** 750 → « 7,5 % ». */
export const percentLabel = (bps: number) => `${String(bps / 100).replace(".", ",")} %`;

/** Ce que touche un promoteur accepté, en une phrase (null : pas de part fixée). */
export function shareText(agreedBps: number | null | undefined, promoBps: number | null | undefined) {
  const parts = [
    agreedBps == null ? null : `${percentLabel(agreedBps)} par vente`,
    promoBps == null ? null : promoBps === 0 ? "rien sur les promotions" : `${percentLabel(promoBps)} sur les promotions`,
  ].filter(Boolean);
  // Espace insécable : « 5 % » ne se coupe pas en fin de ligne.
  return parts.length ? parts.join(" · ").replaceAll(" %", "\u00a0%") : null;
}

/** Ce que le promoteur voit pendant son propre direct. */
export type PromoLive = {
  orders: number;
  /** Commission en attente, une ligne par devise. */
  pending: { currency: string; cents: number }[];
  products: {
    id: string;
    title: string;
    images: string[];
    priceCents: number;
    currency?: string;
    creatorCommissionBps: number;
  }[];
};

/** Nom de la promotion d’articles sans stock (menu « publier » et son écran). */
export const PROMO_NAME = "Partage et gagne";
