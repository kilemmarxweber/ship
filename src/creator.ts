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
};

/** 750 → « 7,5 % ». */
export const percentLabel = (bps: number) => `${String(bps / 100).replace(".", ",")} %`;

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
