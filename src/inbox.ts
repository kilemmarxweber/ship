import { onlineManager, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "@/src/api";
import { inboxTotals } from "@/src/inbox-totals";
import { snapshotGet } from "@/src/offline/db";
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

function applySeenShield(list: InboxConversation[]) {
  const now = Date.now();
  for (const [id, at] of recentlySeen) {
    if (now - at > SEEN_TTL_MS) recentlySeen.delete(id);
  }
  return list.map((row) => {
    if (!recentlySeen.has(row.id)) return row;
    if ((row.unreadCount ?? 0) === 0) {
      recentlySeen.delete(row.id);
      return row;
    }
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

/** Marque lu côté API (best-effort) puis rafraîchit l’inbox sans remonter le compteur. */
export async function markConversationRead(
  queryClient: ReturnType<typeof useQueryClient>,
  token: string | null,
  conversationId: string,
) {
  markConversationSeenLocal(queryClient, token, conversationId);
  try {
    await api(`/api/conversations/${conversationId}/read`, {
      method: "POST",
      body: JSON.stringify({}),
    });
  } catch {
    try {
      await api(`/api/conversations/${conversationId}`, { method: "GET" });
    } catch {
      // Offline / endpoint absent : le shield local garde le décompte.
    }
  }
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
