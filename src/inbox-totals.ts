/**
 * Compteurs de la cloche / de l'inbox, calculés UNIQUEMENT sur ce qui est
 * chargé (et donc affiché) : le badge correspond toujours à la liste.
 *
 * Unité = conversation (pas message) : une conversation avec 5 messages non
 * lus compte pour 1, comme une ligne dans la liste « Non lus ».
 */
type CountableConversation = {
  unreadCount?: number;
  urgentPending?: boolean;
};

type CountableComment = { unread: boolean };

export function conversationIsUnread(row: CountableConversation) {
  return (row.unreadCount ?? 0) > 0 || Boolean(row.urgentPending);
}

export function inboxTotals(
  conversations: CountableConversation[],
  comments: CountableComment[],
) {
  const unreadMessages = conversations.filter(conversationIsUnread).length;
  const unreadComments = comments.filter((row) => row.unread).length;
  return {
    /** Conversations non lues (chargées). */
    unreadMessages,
    /** Conversations lues (chargées). */
    readMessages: conversations.length - unreadMessages,
    /** Commentaires non lus (chargés). */
    unreadComments,
    urgentCount: conversations.filter((row) => row.urgentPending).length,
    badge: unreadMessages + unreadComments,
  };
}
