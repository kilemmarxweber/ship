import { variantKey } from "@/src/variant";
import { remoteMediaUrl } from "@/src/api";
import type { CartItem, CartPayload } from "@/src/cart";
import type {
    InboxComment,
    InboxConversation,
    InboxSnapshot,
} from "@/src/inbox";
import { inboxTotals } from "@/src/inbox-totals";
import type { CommentItem, FeedPage, Product } from "@/src/types";

/**
 * Toujours l'adresse distante : le lecteur cherche lui-même le fichier local.
 * Les anciens instantanés pouvaient contenir un chemin local, peut-être effacé.
 */
function remoteOnly(path: string | null | undefined) {
  const url = remoteMediaUrl(path);
  return url?.startsWith("file://") ? null : url;
}

export const FEED_CAP = 24;
export const INBOX_CAP = 20;
export const THREAD_CAP = 8;
export const COMMENT_CAP = 20;
export const PRODUCT_COMMENT_CAP = 10;

export type CompactProduct = {
  id: string;
  title: string;
  priceCents: number;
  currency: string;
  quantity: number;
  shopId: string;
  shopName: string;
  poster: string | null;
  videoUrl: string | null;
  audioUrl: string | null;
  audioTitle?: string;
  audioStartMs?: number;
  colors?: string[];
  sizes?: string[];
  viewsCount?: number;
};

export type CompactCartLine = {
  color?: string | null;
  size?: string | null;
  productId: string;
  qty: number;
  title: string;
  priceCents: number;
  currency: string;
  poster: string | null;
  shopId: string;
  shopName: string;
};

export type CompactInboxThread = {
  id: string;
  shopId: string;
  shopName: string;
  logoUrl: string | null;
  productTitle: string;
  lastBody: string;
  unread: number;
  urgent: boolean;
  updatedAt: string;
  buyerId: string;
  buyerName: string;
  buyerImage: string | null;
};

export type CompactInboxComment = {
  id: string;
  body: string;
  name: string;
  productId: string;
  productTitle: string;
  unread: boolean;
  createdAt: string;
};

export type CompactInbox = {
  conversations: CompactInboxThread[];
  comments: CompactInboxComment[];
  unreadComments: number;
};

type ChatMessage = {
  id: string;
  body: string;
  createdAt: string;
  senderId: string;
  sender?: { id: string; name: string };
};

function str(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function num(value: unknown, fallback = 0) {
  const next = Number(value);
  return Number.isFinite(next) ? next : fallback;
}

const VIDEO_RE = /\.(mp4|webm|mov|m4v|mkv|avi|3gp)(\?|$)/i;
const AUDIO_RE = /\.(mp3|m4a|aac|wav|ogg|opus|flac|caf)(\?|$)/i;

export function compactProduct(product: Product): CompactProduct {
  const images = Array.isArray(product.images) ? product.images : [];
  const poster =
    images.find((url) => url && !VIDEO_RE.test(url) && !AUDIO_RE.test(url)) ??
    images[0] ??
    null;
  const videoUrl = images.find((url) => url && VIDEO_RE.test(url)) ?? null;
  const audioUrl =
    product.soundtrack?.audioUrl?.trim() ||
    images.find((url) => url && AUDIO_RE.test(url)) ||
    null;
  return {
    id: product.id,
    title: product.title,
    priceCents: num(product.priceCents),
    currency: str(product.currency, "USD"),
    quantity: Math.max(0, num(product.quantity ?? product.soldCount, 0)),
    shopId: str(product.shop?.id, "shop"),
    shopName: str(product.shop?.name, "Boutique"),
    poster,
    videoUrl,
    audioUrl,
    audioTitle: product.soundtrack?.title,
    audioStartMs: product.soundtrackStartMs,
    colors: (product.colors ?? []).slice(0, 5),
    sizes: (product.sizes ?? []).slice(0, 4),
    viewsCount: Math.max(0, num(product.viewsCount, 0)),
  };
}

export function expandProduct(row: CompactProduct): Product {
  const poster = remoteOnly(row.poster);
  const videoUrl = remoteOnly(row.videoUrl);
  const audioUrl = remoteOnly(row.audioUrl);
  // Preserve reel order: poster then video so offline gallery keeps the same feel.
  const images = [poster, videoUrl].filter((url): url is string =>
    Boolean(url),
  );
  return {
    id: row.id,
    title: row.title,
    description: null,
    priceCents: row.priceCents,
    currency: row.currency,
    quantity: row.quantity,
    status: "ACTIVE",
    images,
    colors: row.colors ?? [],
    sizes: row.sizes ?? [],
    likesCount: 0,
    commentsCount: 0,
    viewsCount: row.viewsCount ?? 0,
    likedByMe: false,
    soundtrack: audioUrl ? { audioUrl, title: row.audioTitle } : null,
    soundtrackStartMs: row.audioStartMs,
    shop: {
      id: row.shopId,
      name: row.shopName,
      slug: "",
    },
  };
}

export function compactFeedPages(pages: FeedPage[] | undefined) {
  const products = (pages ?? [])
    .flatMap((page) => page.products)
    .slice(0, FEED_CAP)
    .map(compactProduct);
  return { products };
}

export function expandFeedPages(
  compact: { products?: CompactProduct[] } | null,
) {
  const products = (compact?.products ?? [])
    .slice(0, FEED_CAP)
    .map(expandProduct);
  return {
    pages: [{ products, nextCursor: null }] satisfies FeedPage[],
    pageParams: [""],
  };
}

export function compactCart(payload: CartPayload): CompactCartLine[] {
  return payload.items.slice(0, 40).map((item) => ({
    productId: item.productId,
    qty: item.quantity,
    color: item.optionColor ?? null,
    size: item.optionSize ?? null,
    title: item.product.title,
    priceCents: item.product.priceCents,
    currency: item.product.currency ?? "USD",
    poster: item.product.images[0] ?? null,
    shopId: item.product.shop.id,
    shopName: item.product.shop.name,
  }));
}

export function expandCart(lines: CompactCartLine[] | null): CartPayload {
  const items: CartItem[] = (lines ?? []).map((line) => ({
    id: `${line.productId}${variantKey(line.color, line.size)}`,
    productId: line.productId,
    optionColor: line.color ?? null,
    optionSize: line.size ?? null,
    quantity: Math.max(1, line.qty),
    product: {
      id: line.productId,
      title: line.title,
      priceCents: line.priceCents,
      currency: line.currency,
      images: line.poster ? [line.poster] : [],
      shop: { id: line.shopId, name: line.shopName, slug: "" },
    },
  }));
  const totalCents = items.reduce(
    (sum, item) => sum + item.product.priceCents * item.quantity,
    0,
  );
  return { items, totalCents, count: items.length };
}

export function compactInbox(snapshot: InboxSnapshot): CompactInbox {
  const conversations = snapshot.conversations
    .slice(0, INBOX_CAP)
    .map((row) => {
      const last = row.messages?.[row.messages.length - 1];
      return {
        id: row.id,
        shopId: row.shop.id,
        shopName: row.shop.name,
        logoUrl: row.shop.logoUrl ?? null,
        productTitle: row.product?.title ?? row.wantedRequest?.title ?? "",
        lastBody: last?.body ?? "",
        unread: row.unreadCount ?? 0,
        urgent: Boolean(row.urgentPending),
        updatedAt: row.updatedAt,
        buyerId: row.buyer.id,
        buyerName: row.buyer.name,
        buyerImage: row.buyer.image ?? null,
      };
    });
  return {
    conversations,
    comments: snapshot.comments.slice(0, COMMENT_CAP).map((row) => ({
      id: row.id,
      body: row.body,
      name: row.user.name,
      productId: row.product.id,
      productTitle: row.product.title,
      unread: row.unread,
      createdAt: row.createdAt,
    })),
    unreadComments: snapshot.unreadComments,
  };
}

export function expandInbox(
  compact: CompactInbox | null,
): InboxSnapshot | null {
  if (!compact) return null;
  const conversations: InboxConversation[] = (compact.conversations ?? []).map(
    (row) => ({
      id: row.id,
      updatedAt: row.updatedAt,
      urgentPending: row.urgent,
      unreadCount: row.unread,
      shop: {
        id: row.shopId,
        name: row.shopName,
        logoUrl: row.logoUrl,
      },
      product: row.productTitle
        ? { id: "cached", title: row.productTitle, images: [] }
        : null,
      buyer: {
        id: row.buyerId,
        name: row.buyerName,
        image: row.buyerImage,
      },
      messages: row.lastBody
        ? [
            {
              body: row.lastBody,
              createdAt: row.updatedAt,
              senderId: "",
            },
          ]
        : [],
    }),
  );
  const comments: InboxComment[] = (compact.comments ?? [])
    .slice(0, COMMENT_CAP)
    .map((row) => ({
      id: row.id,
      body: row.body,
      createdAt: row.createdAt,
      unread: row.unread,
      user: { id: "cached", name: row.name, image: null },
      product: {
        id: row.productId,
        title: row.productTitle,
        images: [],
        shop: { id: "cached", name: "", logoUrl: null },
      },
    }));
  return {
    conversations,
    comments,
    ...inboxTotals(conversations, comments),
  };
}

export function compactComments(items: CommentItem[]) {
  return items.slice(-PRODUCT_COMMENT_CAP);
}

export function compactThread(messages: ChatMessage[]) {
  return messages.slice(-THREAD_CAP);
}
