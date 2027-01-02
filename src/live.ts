export type LiveChat = {
  id: string;
  body: string;
  user: { id: string; name: string; image?: string | null };
};

export type LiveGuest = {
  id: string;
  status: "PENDING" | "INVITED" | "ON_STAGE" | "REFUSED" | "LEFT" | string;
  cameraOn?: boolean;
  micOn?: boolean;
  handRaised?: boolean;
  hasFloor?: boolean;
  user: { id: string; name: string; image?: string | null };
};

export function matchOpenLive<
  T extends {
    status?: string;
    product?: { id?: string } | null;
    user?: { id?: string };
  },
>(
  lives: T[] | undefined,
  opts: { productId?: string | null; ownerUserId?: string | null },
): T | null {
  const open = (lives ?? []).filter((row) => row.status !== "ENDED");
  if (!open.length) return null;
  const liveNow = open.filter((row) => !row.status || row.status === "LIVE");
  const pool = liveNow.length ? liveNow : open;
  if (opts.productId) {
    const hit = pool.find((row) => row.product?.id === opts.productId);
    if (hit) return hit;
  }
  if (opts.ownerUserId) {
    return pool.find((row) => row.user?.id === opts.ownerUserId) ?? null;
  }
  return pool[0] ?? null;
}

export type LiveViewer = {
  peerKey: string;
  userId?: string | null;
  name: string;
  image?: string | null;
  joinedAt: string;
  lastSeenAt: string;
  qualified: boolean;
  online: boolean;
  watchedSeconds: number;
};

export type LiveDetail = {
  id: string;
  title: string;
  status: "LIVE" | "PAUSED" | "ENDED" | string;
  giftCents?: number;
  likeCount?: number;
  viewerPeak?: number;
  /** Spectateurs actuellement en ligne (heartbeat). */
  viewerCount?: number;
  /** Ont suivi le live ≥ 1 minute (session). */
  qualifiedViewerCount?: number;
  viewers?: LiveViewer[];
  startedAt?: string;
  pausedAt?: string | null;
  statusMessage?: string | null;
  cameraOn?: boolean;
  micOn?: boolean;
  sfu?: boolean;
  plannedMinutes?: number;
  pauseTimeoutMs?: number;
  pauseReason?: string | null;
  backdropUrl?: string | null;
  user?: { id: string; name?: string | null; image?: string | null };
  product?: {
    id: string;
    title: string;
    description?: string | null;
    images: string[];
    priceCents: number;
    currency?: string;
    shop?: {
      id?: string;
      name?: string;
      slug?: string;
      logoUrl?: string | null;
    };
  } | null;
  chats?: LiveChat[];
  guests?: LiveGuest[];
  myGuest?: LiveGuest | null;
  guestJoinLocked?: boolean;
  /** Disposition scène (rail | split | board) — sync web. */
  stageLayout?: string | null;
  overlays?: LiveOverlay[];
  catalogOpen?: boolean;
  presentedProductId?: string | null;
  catalogScrollY?: number;
  lastGiftBurst?: { id: string; amountCents: number } | null;
  /** Achats récents des viewers : effet cadeau + bannière chez tout le monde. */
  purchaseBursts?: LivePurchaseBurst[];
  /** Tenu par un promoteur (ShopCreator), pas par un vendeur de la boutique. */
  creatorPromo?: boolean;
  /** Boutique qui diffuse (nom, logo) — seul catalogue du live. */
  shop?: {
    id: string;
    name: string;
    slug?: string;
    logoUrl?: string | null;
  } | null;
  /** Articles choisis avant le direct, dans l'ordre : en tête de la liste. */
  showcaseProductIds?: string[];
  catalogProducts?: {
    id: string;
    title: string;
    description?: string | null;
    images: string[];
    priceCents: number;
    currency?: string;
    shop?: { id?: string; name?: string; slug?: string };
  }[];
};

/** Achat annoncé à tout le live (nom du client, produit, prix). */
export type LivePurchaseBurst = {
  id: string;
  buyerName: string;
  buyerImage?: string | null;
  productId: string;
  productTitle: string;
  productImage?: string | null;
  amountCents: number;
  currency: string;
  quantity: number;
  at: number;
};

/** Ligne de chat créée par le serveur quand un viewer achète. */
export const LIVE_PURCHASE_CHAT = /^🛍️\s*vient d'acheter\s*/u;

/** « Marie Kabila » → « Marie K. » (même règle que l'annonce serveur). */
export function livePurchaseBuyerName(name: string | null | undefined) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "Un client";
  const first = parts[0].slice(0, 24);
  const last = parts.length > 1 ? parts[parts.length - 1] : "";
  return last ? `${first} ${last.charAt(0).toUpperCase()}.` : first;
}

export type LiveOverlay =
  | {
      id: string;
      kind: "catalog";
      presentedProductId?: string | null;
    }
  | {
      id: string;
      kind: "product";
      productId: string;
      title: string;
      image?: string | null;
      priceCents: number;
      currency?: string;
      note?: string;
    }
  | {
      id: string;
      kind: "text";
      text: string;
    };

export type LiveSfuToken = {
  token: string;
  url: string;
  canPublish?: boolean;
  sfu?: boolean;
};

export function formatLiveClock(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}
