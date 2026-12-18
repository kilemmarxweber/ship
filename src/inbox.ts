import { onlineManager, useQuery, useQueryClient } from "@tanstack/react-query";

import { ApiError, api } from "@/src/api";
import { inboxTotals } from "@/src/inbox-totals";
import { snapshotGet, snapshotSet } from "@/src/offline/db";
import { commentsSnapKey, inboxQueryKey } from "@/src/offline/keys";
import { useSession } from "@/src/session";
import type { CommentItem } from "@/src/types";

export { inboxQueryKey };

export type InboxConversation = {
  id: string;
  updatedAt: string;
  urgentPending?: boolean;
  unreadCount?: number;
  shop: {
    id: string;
    name: string;
    logoUrl?: string | null;
    ownerUserId?: string | null;
  };
  product?: { id: string; title: string; images: string[] } | null;
  wantedRequest?: { id: string; title: string } | null;
  buyer: { id: string; name: string; image?: string | null };
  messages: {
    body: string;
    createdAt: string;
    senderId: string;
    isUrgent?: boolean;
    requiresAck?: boolean;
  }[];
};

export type InboxComment = {
  id: string;
  body: string;
  createdAt: string;
  unread: boolean;
  user: { id: string; name: string; image: string | null };
  product: {
    id: string;
    title: string;
    images: string[];
    shop: { id: string; name: string; logoUrl: string | null };
  };
};

export type InboxSnapshot = {
  conversations: InboxConversation[];
  comments: InboxComment[];
  /** Conversations non lues parmi celles chargées (voir inbox-totals). */
  unreadMessages: number;
  readMessages: number;
  /** Commentaires non lus parmi ceux chargés. */
  unreadComments: number;
  urgentCount: number;
  badge: number;
};

export function sortInbox(list: InboxConversation[]) {
  return [...list].sort((a, b) => {
    const au = a.urgentPending ? 2 : (a.unreadCount ?? 0) > 0 ? 1 : 0;
    const bu = b.urgentPending ? 2 : (b.unreadCount ?? 0) > 0 ? 1 : 0;
    if (au !== bu) return bu - au;
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });
}

const totals = inboxTotals;

/** Empêche un refetch serveur de restaurer un compteur déjà lu localement. */
const recentlySeen = new Map<string, number>();
const SEEN_TTL_MS = 90_000;

function rememberSeen(conversationId: string) {
  recentlySeen.set(conversationId, Date.now());
}

/**
 * Lectures faites hors ligne, pas encore confirmées par le serveur.
 * Persistées (SQLite) : survivent à un redémarrage et sont vidées à la
 * déconnexion avec les autres snapshots (`wipeUserCache`).
 */
type PendingRead = {
  /** Heure de lecture locale (ms). */
  at: number;
  /** `createdAt` du dernier message vu à l'ouverture. */
  lastAt: string | null;
};

const PENDING_READS_KEY = "inbox:pending-reads";
let flushingReads: Promise<number> | null = null;

function pendingReads(): Record<string, PendingRead> {
  return snapshotGet<Record<string, PendingRead>>(PENDING_READS_KEY) ?? {};
}

function savePendingReads(next: Record<string, PendingRead>) {
  snapshotSet(PENDING_READS_KEY, next);
}

function lastMessageAt(row: InboxConversation | undefined): string | null {
  return row?.messages?.[0]?.createdAt ?? null;
}

/** Un message reçu APRÈS la lecture hors ligne redevient non lu. */
function coveredByPendingRead(row: InboxConversation, read: PendingRead) {
  const last = lastMessageAt(row);
  if (!last) return true;
  const lastMs = new Date(last).getTime();
  if (!Number.isFinite(lastMs)) return true;
  const seenMs = read.lastAt ? new Date(read.lastAt).getTime() : NaN;
  return lastMs <= Math.max(read.at, Number.isFinite(seenMs) ? seenMs : 0);
}

function applySeenShield(list: InboxConversation[]) {
  const now = Date.now();
  for (const [id, at] of recentlySeen) {
    if (now - at > SEEN_TTL_MS) recentlySeen.delete(id);
  }
  const pending = pendingReads();
  return list.map((row) => {
    if ((row.unreadCount ?? 0) === 0) {
      recentlySeen.delete(row.id);
      return row;
    }
    const read = pending[row.id];
    if (read && coveredByPendingRead(row, read)) {
      return { ...row, unreadCount: 0 };
    }
    if (!recentlySeen.has(row.id)) return row;
    return { ...row, unreadCount: 0 };
  });
}

export async function fetchInbox(): Promise<InboxSnapshot> {
  const [conv, summary] = await Promise.all([
    api<{ conversations?: InboxConversation[] }>("/api/conversations"),
    api<{ unreadComments?: number; comments?: InboxComment[] }>(
      "/api/inbox/summary",
    ).catch(() => ({ unreadComments: 0, comments: [] })),
  ]);
  const conversations = sortInbox(applySeenShield(conv.conversations ?? []));
  const comments = summary.comments ?? [];
  const snapshot = {
    conversations,
    comments,
    ...totals(conversations, comments),
  };
  const token = useSession.getState().token;
  void import("@/src/offline/persist").then(({ persistInbox }) => {
    persistInbox(token, snapshot);
  });
  return snapshot;
}

export function useInbox() {
  const token = useSession((state) => state.token);
  return useQuery({
    queryKey: inboxQueryKey(token),
    enabled: Boolean(token),
    refetchInterval: () => (onlineManager.isOnline() ? 25_000 : false),
    staleTime: 30_000,
    gcTime: 24 * 60 * 60 * 1000,
    networkMode: "offlineFirst",
    queryFn: fetchInbox,
  });
}

export function markConversationSeenLocal(
  queryClient: ReturnType<typeof useQueryClient>,
  token: string | null,
  conversationId: string,
) {
  rememberSeen(conversationId);
  // Le badge reste éteint même si l'accusé part plus tard (hors ligne) ou
  // si l'app redémarre avant : il est en file jusqu'à confirmation serveur.
  const row = queryClient
    .getQueryData<InboxSnapshot>(inboxQueryKey(token))
    ?.conversations.find((item) => item.id === conversationId);
  savePendingReads({
    ...pendingReads(),
    [conversationId]: { at: Date.now(), lastAt: lastMessageAt(row) },
  });
  queryClient.setQueryData<InboxSnapshot>(inboxQueryKey(token), (current) => {
    if (!current) return current;
    const conversations = current.conversations.map((row) => {
      if (row.id !== conversationId) return row;
      if ((row.unreadCount ?? 0) === 0) return row;
      return { ...row, unreadCount: 0 };
    });
    const next = {
      ...current,
      conversations,
      ...totals(conversations, current.comments),
    };
    void import("@/src/offline/persist").then(({ persistInbox }) => {
      persistInbox(token, next);
    });
    return next;
  });
}

/** Envoie un accusé « lu ». Vrai si le serveur l'a pris (ou si la
 * conversation n'existe plus : rien à rejouer). */
async function sendRead(conversationId: string): Promise<boolean> {
  try {
    await api(`/api/conversations/${conversationId}/read`, {
      method: "POST",
      body: JSON.stringify({}),
    });
    return true;
  } catch (cause) {
    const status = cause instanceof ApiError ? cause.status : 0;
    // Réseau absent / serveur indisponible : on garde en file.
    if (status === 0 || status === 408 || status === 429 || status >= 500) {
      return false;
    }
    if (status === 401) return false;
    if (status === 403 || status === 410) return true;
    // 404 / 405 : endpoint absent sur une ancienne API → GET marque lu.
    try {
      await api(`/api/conversations/${conversationId}`, { method: "GET" });
      return true;
    } catch (fallback) {
      const fallbackStatus =
        fallback instanceof ApiError ? fallback.status : 0;
      return fallbackStatus === 403 || fallbackStatus === 404;
    }
  }
}

export function hasPendingReads() {
  return Object.keys(pendingReads()).length > 0;
}

/**
 * Rejoue les lectures faites hors ligne (boot, retour au premier plan,
 * retour du réseau). Renvoie le nombre encore en attente.
 */
export function flushPendingReads(): Promise<number> {
  if (flushingReads) return flushingReads;
  flushingReads = (async () => {
    const queued = pendingReads();
    let remaining = 0;
    for (const [conversationId, read] of Object.entries(queued)) {
      const ok = await sendRead(conversationId);
      if (!ok) {
        remaining++;
        continue;
      }
      // Une nouvelle lecture ajoutée pendant l'envoi reste en file.
      const latest = pendingReads();
      if (latest[conversationId]?.at === read.at) {
        delete latest[conversationId];
        savePendingReads(latest);
      }
    }
    return remaining;
  })().finally(() => {
    flushingReads = null;
  });
  return flushingReads;
}

/** Marque lu tout de suite en local, puis côté API (rejoué si hors ligne). */
export async function markConversationRead(
  queryClient: ReturnType<typeof useQueryClient>,
  token: string | null,
  conversationId: string,
) {
  markConversationSeenLocal(queryClient, token, conversationId);
  const remaining = await flushPendingReads();
  // Hors ligne : le cache local fait foi, pas de refetch qui échouerait.
  if (remaining > 0) return;
  await queryClient.invalidateQueries({ queryKey: inboxQueryKey(token) });
}

export function markCommentsReadLocal(
  queryClient: ReturnType<typeof useQueryClient>,
  token: string | null,
  commentIds: string[],
) {
  const ids = new Set(commentIds);
  queryClient.setQueryData<InboxSnapshot>(inboxQueryKey(token), (current) => {
    if (!current) return current;
    const comments = current.comments.map((row) =>
      ids.has(row.id) && row.unread ? { ...row, unread: false } : row,
    );
    return {
      ...current,
      comments,
      ...totals(current.conversations, comments),
    };
  });
}

/** Retire immédiatement une conversation supprimée de l'inbox locale. */
export function removeConversationLocal(
  queryClient: ReturnType<typeof useQueryClient>,
  token: string | null,
  conversationId: string,
) {
  queryClient.setQueryData<InboxSnapshot>(inboxQueryKey(token), (current) => {
    if (!current) return current;
    const conversations = current.conversations.filter(
      (row) => row.id !== conversationId,
    );
    const next = {
      ...current,
      conversations,
      ...totals(conversations, current.comments),
    };
    void import("@/src/offline/persist").then(({ persistInbox }) => {
      persistInbox(token, next);
    });
    return next;
  });
}

/** Retire immédiatement un commentaire supprimé de l'inbox locale. */
export function removeCommentLocal(
  queryClient: ReturnType<typeof useQueryClient>,
  token: string | null,
  commentId: string,
  productId?: string,
) {
  queryClient.setQueryData<InboxSnapshot>(inboxQueryKey(token), (current) => {
    if (!current) return current;
    const comments = current.comments.filter((row) => row.id !== commentId);
    const next = {
      ...current,
      comments,
      ...totals(current.conversations, comments),
    };
    void import("@/src/offline/persist").then(({ persistInbox }) => {
      persistInbox(token, next);
    });
    return next;
  });
  if (productId) {
    const cached = snapshotGet<CommentItem[]>(commentsSnapKey(productId));
    if (cached) {
      void import("@/src/offline/persist").then(({ persistComments }) => {
        persistComments(
          productId,
          cached.filter((row) => row.id !== commentId),
        );
      });
    }
  }
}

export function conversationTitle(
  row: InboxConversation,
  myId: string | null | undefined,
) {
  if (!myId) return row.shop.name;
  return row.buyer.id === myId ? row.shop.name : row.buyer.name;
}

export function conversationAvatar(
  row: InboxConversation,
  myId: string | null | undefined,
) {
  if (myId && row.buyer.id === myId) return row.shop.logoUrl ?? null;
  return row.buyer.image ?? null;
}
