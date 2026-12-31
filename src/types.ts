import type { ProductVariant } from "@/src/variants";
import type { ProductOptionGroup } from "@/src/options";

export type ShopCard = {
  id: string;
  name: string;
  slug: string;
  logoUrl?: string | null;
  ownerUserId?: string | null;
  followedByMe?: boolean;
  followersCount?: number;
  verified?: boolean | null;
  official?: boolean | null;
  /** Type de Business (null : boutique sans type). */
  businessType?: { id: string; label: string } | null;
};

export type Product = {
  id: string;
  title: string;
  description: string | null;
  priceCents: number;
  compareAtCents?: number | null;
  promoPercent?: number | null;
  promoTier?: string | null;
  /** ShopCreator : commission du promoteur, en points de base (1 000 = 10 %). */
  creatorCommissionBps?: number | null;
  currency?: string;
  quantity?: number;
  soldCount?: number;
  ordersCount?: number;
  canDelete?: boolean;
  status?: string;
  category?: string;
  images: string[];
  colors: string[];
  sizes: string[];
  /** Fiche : caractéristiques selon la catégorie (marque, RAM…), déjà en texte. */
  attributeLines?: { key: string; label: string; text: string }[];
  /** Titre des tailles côté acheteur (« Pointure », « Dimension ») ; absent : « Taille ». */
  sizeLabel?: string | null;
  /** Prix et stock par couleur × taille (src/variants.ts) ; vide : article simple. */
  variants?: ProductVariant[];
  /** Accompagnements, suppléments… (src/options.ts) ; vide : rien à choisir. */
  optionGroups?: ProductOptionGroup[];
  /** Stock suivi par lot (src/lots.ts) : il se règle sur l'écran des lots. */
  lotTracking?: boolean;
  /** Péremption « AAAA-MM-JJ » du prochain lot vendu, par variante ("" : article simple). */
  expiries?: Record<string, string>;
  /** Poids et dimensions d’un article, facultatifs (src/product-measures.ts). */
  weightGrams?: number | null;
  lengthCm?: number | null;
  widthCm?: number | null;
  heightCm?: number | null;
  likesCount: number;
  commentsCount: number;
  sharesCount?: number;
  viewsCount?: number;
  likedByMe: boolean;
  /** Favori (privé), séparé du « J'aime » */
  favoritedByMe?: boolean;
  favoritesCount?: number;
  soundtrack?: {
    id?: string;
    title?: string;
    audioUrl: string;
    durationMs?: number;
  } | null;
  soundtrackStartMs?: number;
  /** Vidéo produit faite à partir des photos : recette jouée en direct. */
  montage?: import("@/src/montage/build").MontageSpec | null;
  /** MP4 de cette vidéo (partage), quand le serveur l'a fabriqué. */
  montageVideoUrl?: string | null;
  montageStatus?: "QUEUED" | "RUNNING" | "READY" | "FAILED" | null;
  /** ShipBoost : carte sponsorisée (étiquette « Sponsorisé ») */
  sponsored?: boolean;
  /** Clé de ligne : un article boosté peut revenir plus loin dans le fil */
  rowKey?: string;
  /** Jeton de placement signé (suivi des impressions visibles) */
  boost?: { id: string; token: string; minMs?: number; minRatioPct?: number } | null;
  shop: ShopCard;
};

export type GrowthHighlight = {
  id: string;
  title: string;
  category: string;
  imageUrl: string | null;
  images?: string[];
  soundtrack?: { audioUrl: string; durationMs?: number } | null;
  hasVideo: boolean;
  likesCount: number;
  viewsCount: number;
  creator: { name: string; image: string | null };
};

export type GrowthStory = {
  id: string;
  title: string;
  body: string | null;
  mediaUrl: string | null;
  productId: string | null;
  /** Lien d'action du partenaire (route interne « /… » ou URL https). */
  ctaUrl?: string | null;
  category?: string | null;
  objective?: string | null;
  /** Stories vendeur : date de publication (affichée « il y a 3 h »). */
  createdAt?: string | null;
};

export type GrowthChallenge = {
  id: string;
  title: string;
  body: string;
  category: string | null;
  city?: string | null;
  /** Fin du challenge (ISO). */
  endsAt?: string | null;
  completions: number;
  done: boolean;
  coverUrl?: string | null;
  coverCandidates?: string[];
  participants?: { name: string; image: string | null }[];
  spotlight?: {
    url: string;
    kind: "image" | "video";
    posterUrl?: string | null;
  } | null;
  product?: {
    kind: "catalog" | "teaser";
    id: string | null;
    title: string;
    priceCents: number | null;
    currency: string;
    shopName: string | null;
    image: string | null;
    href: string | null;
  } | null;
  event?: {
    id: string;
    title: string;
    imageUrl?: string | null;
    currency: string;
    fxCdfPerUsd?: number;
    fxKwPerUsd?: number;
    organizerName?: string;
    organizerKind?: string;
    status?: string;
    fromPriceCents?: number | null;
    /** Date de l'événement (ISO), lieu et ville. */
    startsAt?: string | null;
    venue?: string | null;
    city?: string | null;
  } | null;
};

export type GrowthLive = {
  id: string;
  title?: string;
  status?: string;
  viewerPeak?: number;
  followedByMe?: boolean;
  hostKind?: "OWNER" | "ADMIN" | "INFLUENCER" | "CREATOR";
  hostLabel?: string;
  shop?: { name?: string; slug?: string; logoUrl?: string | null } | null;
  user: { id?: string; name?: string; image?: string | null };
  product?: {
    id?: string;
    title?: string;
    images?: string[];
  } | null;
};

export type GrowthSurface = {
  challenges?: GrowthChallenge[];
  highlights?: GrowthHighlight[];
  stories?: GrowthStory[];
  lives?: GrowthLive[];
};

export type FeedPage = {
  products: Product[];
  nextCursor: string | null;
};

export type LiveTeaser = {
  id: string;
  title?: string;
  status?: string;
  viewerPeak?: number;
  viewerCount?: number;
  hostKind?: "OWNER" | "ADMIN" | "INFLUENCER" | "CREATOR";
  hostLabel?: string;
  shop?: { name?: string; slug?: string; logoUrl?: string | null } | null;
  user: { id: string; name?: string | null; image?: string | null };
  product: { id: string } | null;
};

export type CommentItem = {
  id: string;
  body: string;
  createdAt: string;
  user: { id: string; name: string; image: string | null };
};
