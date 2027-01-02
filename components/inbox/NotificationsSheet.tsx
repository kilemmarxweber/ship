import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, useIsFocused, type Href } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CommentsSheet } from "@/components/feed/Sheets";
import { useFenetre } from "@/components/layout/Colonne";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";
import { SheetReduce } from "@/components/ui/SheetReduce";
import { ShipButton } from "@/components/ui/ShipButton";
import { api, mediaUrl } from "@/src/api";
import { useDeliveryChats, type DeliveryChatThread } from "@/src/delivery-chat";
import { compactCount } from "@/src/format";
import {
  conversationAvatar,
  conversationTitle,
  inboxQueryKey,
  markCommentsReadLocal,
  markConversationSeenLocal,
  removeCommentLocal,
  useInbox,
  type InboxComment,
  type InboxConversation,
} from "@/src/inbox";
import { conversationIsUnread } from "@/src/inbox-totals";
import { useMe } from "@/src/me";
import { resolveNotificationHref } from "@/src/notification-links";
import { getPushPermission } from "@/src/push";
import { translate } from "@/src/i18n";
import { useSession } from "@/src/session";
import { formatAgo } from "@/src/shop-users";
import { darkColors, lightColors, type ThemeColors } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import type { Product } from "@/src/types";
import { usePartnerAccount } from "@/src/work-account";
import { friendlyError } from "@/src/errors";

type MessageFilter = "all" | "unread";

function productFromInboxComment(row: InboxComment): Product {
  return {
    id: row.product.id,
    title: row.product.title,
    description: null,
    priceCents: 0,
    images: Array.isArray(row.product.images) ? row.product.images : [],
    colors: [],
    sizes: [],
    likesCount: 0,
    commentsCount: 0,
    likedByMe: false,
    shop: {
      id: row.product.shop?.id ?? "shop",
      name: row.product.shop?.name ?? "Business",
      slug: "",
      logoUrl: row.product.shop?.logoUrl ?? null,
    },
  };
}

export function NotificationsSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const fenetre = useFenetre();
  const c = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const token = useSession((state) => state.token);
  const me = useMe();
  const inbox = useInbox();
  const [tab, setTab] = useState<"messages" | "comments" | "alerts">("messages");
  // Société de livraison : messages et alertes, pas de commentaires de produits.
  const partner = usePartnerAccount();
  // Client, boutique, livreur ou société : chacun retrouve ici ses alertes, même
  // si la notification du téléphone a été manquée ou effacée.
  const notices = useQuery({
    queryKey: ["notices", token ?? "guest"],
    enabled: Boolean(token) && open,
    staleTime: 10_000,
    queryFn: () => api<{ notices: Notice[]; unread: number }>("/api/notices"),
  });
  const unreadAlerts = notices.data?.unread ?? 0;
  const delivery = useDeliveryChats();
  const deliveryThreads = delivery.data?.threads ?? [];
  const refetchDelivery = delivery.refetch;
  // Relue à l'ouverture du panneau, pas à intervalle fixe.
  useEffect(() => {
    if (open) void refetchDelivery();
  }, [open, refetchDelivery]);
  const [messageFilter, setMessageFilter] = useState<MessageFilter>("all");
  const [commentTarget, setCommentTarget] = useState<InboxComment | null>(null);
  const [deletingComment, setDeletingComment] = useState(false);
  const [commentProduct, setCommentProduct] = useState<Product | null>(null);
  const focused = useIsFocused();
  /**
   * Un lien du panneau : il se retire tout de suite, mais n'est « fermé »
   * qu'une fois l'écran quitté. Fermé avant, le mur relançait son son le temps
   * de la navigation.
   */
  const [leaving, setLeaving] = useState(false);
  if (leaving && !open) setLeaving(false);
  useEffect(() => {
    if (!leaving) return;
    if (!focused) {
      onClose();
      return;
    }
    // Navigation restée sans effet : ne pas laisser le mur muet.
    const stuck = setTimeout(onClose, 1500);
    return () => clearTimeout(stuck);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving, focused]);
  function leaveFor(go: () => void) {
    setLeaving(true);
    go();
  }
  const myId = me.data?.id;
  const conversations = useMemo(
    () => inbox.data?.conversations ?? [],
    [inbox.data?.conversations],
  );
  const comments = inbox.data?.comments ?? [];
  // Tous les compteurs viennent de inboxTotals : mêmes chiffres que la
  // cloche, calculés sur les listes chargées ci-dessous.
  const unreadMessages = inbox.data?.unreadMessages ?? 0;
  const readThreads = inbox.data?.readMessages ?? 0;
  const unreadComments = inbox.data?.unreadComments ?? 0;
  const visibleConversations = useMemo(
    () =>
      messageFilter === "unread"
        ? conversations.filter((row) => conversationIsUnread(row))
        : conversations,
    [conversations, messageFilter],
  );
  // Alertes coupées (refus, « Plus tard ») : bandeau pour les réactiver.
  const [alertsOff, setAlertsOff] = useState(false);
  useEffect(() => {
    if (!open || Platform.OS === "web") return;
    let alive = true;
    void getPushPermission()
      .then((permission) => {
        if (alive) setAlertsOff(permission !== "granted" && permission !== "provisional");
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [open]);
  const roles = me.data?.roles ?? [];
  const isPlatformAdmin = roles.includes("ADMIN") || roles.includes("OWNER");

  function canDeleteComment(row: InboxComment) {
    return row.user.id === myId || isPlatformAdmin;
  }

  async function removeComment(row: InboxComment) {
    if (!token) return;
    setDeletingComment(true);
    try {
      await api(`/api/products/${row.product.id}/comments/${row.id}`, {
        method: "DELETE",
      });
      removeCommentLocal(queryClient, token, row.id, row.product.id);
      await queryClient.invalidateQueries({ queryKey: ["feed"] });
      setCommentTarget(null);
      showToast("Commentaire supprimé", "success");
    } catch (cause) {
      showToast(
        cause instanceof Error
          ? friendlyError(cause)
          : "Suppression impossible",
        "error",
      );
    } finally {
      setDeletingComment(false);
    }
  }

  async function openComments() {
    setTab("comments");
    const unreadIds = comments.filter((row) => row.unread).map((row) => row.id);
    if (!unreadIds.length || !token) return;
    markCommentsReadLocal(queryClient, token, unreadIds);
    try {
      await api("/api/comments/read", {
        method: "POST",
        body: JSON.stringify({ commentIds: unreadIds }),
      });
    } catch {
      void queryClient.invalidateQueries({ queryKey: inboxQueryKey(token) });
    }
  }

  /** `ids` absent : toutes les alertes. */
  function markAlertsRead(ids?: string[]) {
    void api("/api/notices", { method: "POST", body: JSON.stringify(ids ? { ids } : { all: true }) })
      .then(() => queryClient.invalidateQueries({ queryKey: ["notices"] }))
      .catch(() => undefined);
  }

  function openThread(id: string) {
    // Décompte immédiat sur avatar + carte « Non lus » avant navigation.
    markConversationSeenLocal(queryClient, token, id);
    leaveFor(() => {
      // Pose la liste messages sous la conversation (retour ≠ accueil).
      router.navigate("/messages" as Href);
      router.push(`/messages/${id}` as Href);
    });
  }

  function openCommentDetail(row: InboxComment) {
    setCommentProduct(productFromInboxComment(row));
  }

  const badge = inbox.data?.badge ?? 0;

  return (
    <>
      <Modal
        visible={open && !commentProduct && !leaving}
        animationType="slide"
        transparent
        statusBarTranslucent
        onRequestClose={onClose}
      >
        <View style={styles.frame}>
          <Pressable style={styles.backdrop} onPress={onClose} />
          <View
            style={[
              styles.sheet,
              { paddingBottom: Math.max(16, insets.bottom) },
              fenetre.feuille,
            ]}
          >
            <SheetReduce onPress={onClose} color={c.fieldBorder} />
            <View style={styles.header}>
              <Text style={styles.title}>Notifications</Text>
              {badge > 0 ? (
                <View style={styles.countPill}>
                  <Text style={styles.countText}>
                    {badge > 9 ? "9+" : compactCount(badge)}
                  </Text>
                </View>
              ) : null}
            </View>
            {/* Sous le titre, tout défile : sur un petit écran ou en gros caractères,
                le texte et les onglets ne doivent pas écraser la liste. */}
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.list}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={styles.hint}>
                {unreadMessages > 0 || readThreads > 0
                  ? `${compactCount(unreadMessages)} non lu${unreadMessages > 1 ? "s" : ""} · ${compactCount(readThreads)} lu${readThreads > 1 ? "s" : ""} — le compteur baisse dès qu’ils sont lus.`
                  : partner
                    ? "Messages et alertes de vos livraisons."
                    : "Messages et commentaires — le compteur baisse dès qu’ils sont lus."}
              </Text>
              {alertsOff ? (
                <Pressable
                  style={styles.alertsOff}
                  onPress={() => leaveFor(() => router.push("/notifications-onboarding" as Href))}
                  accessibilityRole="button"
                  accessibilityLabel={translate("alertsOffA11y")}
                >
                  <Ionicons name="notifications-off-outline" size={20} color={c === lightColors ? "#B45309" : "#fbbf24"} />
                  <Text style={styles.alertsOffText}>{translate("alertsOff")}</Text>
                  <Text style={styles.alertsOffCta}>{translate("alertsOffCta")}</Text>
                </Pressable>
              ) : null}
              <View style={styles.modeRow}>
                <Pressable
                  onPress={() => setTab("messages")}
                  style={[styles.mode, tab === "messages" && styles.modeOn]}
                >
                  <Ionicons
                    name="chatbubbles"
                    size={18}
                    color={tab === "messages" ? c.primaryForeground : c.muted}
                  />
                  <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15}
                    style={[
                      styles.modeText,
                      tab === "messages" && styles.modeTextOn,
                    ]}
                  >
                    Messages
                    {unreadMessages > 0
                      ? ` · ${compactCount(unreadMessages)}`
                      : ""}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setTab("alerts")}
                  style={[styles.mode, tab === "alerts" && styles.modeOn]}
                >
                  <Ionicons
                    name="notifications"
                    size={18}
                    color={tab === "alerts" ? c.primaryForeground : c.muted}
                  />
                  <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15} style={[styles.modeText, tab === "alerts" && styles.modeTextOn]}>
                    Alertes
                    {unreadAlerts > 0 ? ` · ${compactCount(unreadAlerts)}` : ""}
                  </Text>
                </Pressable>
                {partner ? null : (
                <Pressable
                  onPress={() => void openComments()}
                  style={[styles.mode, tab === "comments" && styles.modeOn]}
                >
                  <Ionicons
                    name="chatbubble-ellipses"
                    size={18}
                    color={tab === "comments" ? c.primaryForeground : c.muted}
                  />
                  <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15}
                    style={[
                      styles.modeText,
                      tab === "comments" && styles.modeTextOn,
                    ]}
                  >
                    Commentaires
                    {unreadComments > 0
                      ? ` · ${compactCount(unreadComments)}`
                      : ""}
                  </Text>
                </Pressable>
                )}
              </View>
              {tab === "messages" && conversations.length > 0 ? (
                <View style={styles.filterRow}>
                  <Pressable
                    onPress={() => setMessageFilter("all")}
                    style={[
                      styles.filterTab,
                      messageFilter === "all" && styles.filterTabOn,
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterText,
                        messageFilter === "all" && styles.filterTextOn,
                      ]}
                    >
                      Tous · {compactCount(conversations.length)}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setMessageFilter("unread")}
                    style={[
                      styles.filterTab,
                      messageFilter === "unread" && styles.filterTabOn,
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterText,
                        messageFilter === "unread" && styles.filterTextOn,
                      ]}
                    >
                      Non lus · {compactCount(unreadMessages)}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
              {tab === "alerts" ? (
                <AlertsList
                  loading={notices.isLoading}
                  failed={notices.isError && !notices.data}
                  rows={notices.data?.notices ?? []}
                  onReadAll={unreadAlerts > 0 ? () => markAlertsRead() : undefined}
                  onOpen={(row) => {
                    if (!row.readAt && !row.pinned) markAlertsRead([row.id]);
                    const href = resolveNotificationHref({ href: row.href });
                    if (href) leaveFor(() => router.push(href as Href));
                    else onClose();
                  }}
                />
              ) : tab === "messages" ? (
                conversations.length === 0 ? (
                  deliveryThreads.length > 0 ? (
                    // Livreur ou société : leurs messages sont ceux des livraisons.
                    deliveryThreads.map((row) => (
                      <DeliveryThreadRow
                        key={row.orderId}
                        row={row}
                        onPress={() => leaveFor(() => router.push(`/orders/${row.orderId}/chat` as Href))}
                      />
                    ))
                  ) : (
                    <Text style={styles.empty}>Aucun message</Text>
                  )
                ) : visibleConversations.length === 0 ? (
                  <Text style={styles.empty}>Aucun message non lu</Text>
                ) : (
                  visibleConversations.map((row) => (
                    <MessageRow
                      key={row.id}
                      row={row}
                      myId={myId}
                      onPress={() => openThread(row.id)}
                    />
                  ))
                )
              ) : comments.length === 0 ? (
                <Text style={styles.empty}>Aucun commentaire</Text>
              ) : (
                comments.map((row) => (
                  <CommentRow
                    key={row.id}
                    row={row}
                    canDelete={canDeleteComment(row)}
                    onPress={() => openCommentDetail(row)}
                    onDelete={() => setCommentTarget(row)}
                  />
                ))
              )}
            </ScrollView>
            <ShipButton
              label="Voir tous les messages"
              icon="chatbubbles"
              onPress={() => leaveFor(() => router.push("/messages"))}
              style={styles.pay}
            />
          </View>
        </View>
      </Modal>
      <ConfirmDialog
        open={Boolean(commentTarget)}
        title="Retirer ce commentaire ?"
        message="Cette action est définitive."
        busy={deletingComment}
        onCancel={() => setCommentTarget(null)}
        onConfirm={() => {
          if (commentTarget) void removeComment(commentTarget);
        }}
      />
      <CommentsSheet
        product={commentProduct}
        onClose={() => setCommentProduct(null)}
        onDeleted={() => {
          void queryClient.invalidateQueries({
            queryKey: inboxQueryKey(token),
          });
        }}
      />
    </>
  );
}

type Notice = {
  id: string;
  title: string;
  body: string;
  href: string | null;
  readAt: string | null;
  createdAt?: string;
  /** Rappel de commande en cours : ni « lu » ni supprimé. */
  pinned?: boolean;
};

function AlertsList({
  loading,
  failed,
  rows,
  onOpen,
  onReadAll,
}: {
  loading: boolean;
  failed: boolean;
  rows: Notice[];
  onOpen: (row: Notice) => void;
  /** Absent : tout est déjà lu. */
  onReadAll?: () => void;
}) {
  const c = useColors();
  const styles = useStyles();
  if (loading) return <ActivityIndicator color={c.primary} style={{ marginVertical: 24 }} />;
  if (failed) return <Text style={styles.empty}>Alertes indisponibles pour le moment.</Text>;
  if (!rows.length) return <Text style={styles.empty}>Aucune alerte</Text>;
  return (
    <>
      {onReadAll ? (
        <Pressable onPress={onReadAll} hitSlop={6} accessibilityRole="button" style={styles.readAll}>
          <Text style={styles.readAllText}>Tout marquer comme lu</Text>
        </Pressable>
      ) : null}
      {rows.map((row) => {
        const unread = !row.readAt && !row.pinned;
        return (
          <Pressable
            key={row.id}
            onPress={() => onOpen(row)}
            style={[styles.item, unread && styles.itemUnread]}
            accessibilityRole="button"
          >
            <View style={styles.alertIcon}>
              <Ionicons name="notifications" size={18} color={c.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.name, unread && styles.nameUnread]} numberOfLines={2}>
                {row.title}
              </Text>
              <Text style={styles.preview} numberOfLines={3}>
                {row.body}
              </Text>
              <Text style={styles.alertWhen}>{row.pinned ? "En cours" : formatAgo(row.createdAt)}</Text>
            </View>
          </Pressable>
        );
      })}
    </>
  );
}

function DeliveryThreadRow({ row, onPress }: { row: DeliveryChatThread; onPress: () => void }) {
  const c = useColors();
  const styles = useStyles();
  const unread = row.unread > 0;
  return (
    <Pressable onPress={onPress} style={[styles.item, unread && styles.itemUnread]} accessibilityRole="button">
      <View style={styles.alertIcon}>
        <Ionicons name="bicycle" size={18} color={c.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.name, unread && styles.nameUnread]} numberOfLines={1}>
          {row.name}
        </Text>
        <Text style={styles.ctx} numberOfLines={1}>
          {row.role === "company" ? `Lecture seule · ${row.title}` : row.title}
        </Text>
        <Text style={[styles.preview, unread && styles.previewUnread]} numberOfLines={2}>
          {row.last?.body ?? "Discussion de livraison"}
        </Text>
      </View>
    </Pressable>
  );
}

function MessageRow({
  row,
  myId,
  onPress,
}: {
  row: InboxConversation;
  myId?: string | null;
  onPress: () => void;
}) {
  const styles = useStyles();
  const title = conversationTitle(row, myId);
  const uri = conversationAvatar(row, myId);
  const unreadCount = row.unreadCount ?? 0;
  const unread = unreadCount > 0;
  const last = row.messages[0];
  const badgeLabel = unreadCount > 99 ? "99+" : compactCount(unreadCount);
  return (
    <Pressable
      onPress={onPress}
      style={[styles.item, unread && styles.itemUnread]}
    >
      <View style={styles.avatarWrap}>
        {uri ? (
          <Image
            source={{ uri: mediaUrl(uri) ?? uri }}
            style={styles.avatar}
            contentFit="cover"
          />
        ) : (
          <View style={styles.avatarFallback}>
            <Text style={styles.letter}>{title.slice(0, 1).toUpperCase()}</Text>
          </View>
        )}
        {unread ? (
          <View style={styles.avatarBadge}>
            <Text style={styles.avatarBadgeText}>{badgeLabel}</Text>
          </View>
        ) : null}
      </View>
      <View style={{ flex: 1 }}>
        <View style={styles.rowTop}>
          <Text
            style={[styles.name, unread && styles.nameUnread]}
            numberOfLines={1}
          >
            {title}
          </Text>
          {unread ? (
            <View style={styles.rowBadge}>
              <Text style={styles.rowBadgeText}>{badgeLabel}</Text>
            </View>
          ) : null}
        </View>
        {row.product ? (
          <Text style={styles.ctx} numberOfLines={1}>
            {row.product.title}
          </Text>
        ) : null}
        <Text
          style={[styles.preview, unread && styles.previewUnread]}
          numberOfLines={2}
        >
          {last?.body ?? "Nouvelle conversation"}
        </Text>
      </View>
    </Pressable>
  );
}

function CommentRow({
  row,
  canDelete,
  onPress,
  onDelete,
}: {
  row: InboxComment;
  canDelete: boolean;
  onPress: () => void;
  onDelete: () => void;
}) {
  const c = useColors();
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      style={[styles.item, row.unread && styles.itemUnread]}
      accessibilityLabel={`Voir les commentaires de ${row.product.title}`}
    >
      <View style={styles.avatarFallback}>
        <Ionicons name="chatbubble-ellipses" size={16} color="#fff" />
      </View>
      <View style={{ flex: 1 }}>
        <Text
          style={[styles.name, row.unread && styles.nameUnread]}
          numberOfLines={1}
        >
          {row.user.name} · {row.product.title}
        </Text>
        <Text
          style={[styles.preview, row.unread && styles.previewUnread]}
          numberOfLines={2}
        >
          {row.body}
        </Text>
      </View>
      {canDelete ? (
        <Pressable
          onPress={(event) => {
            event.stopPropagation?.();
            onDelete();
          }}
          hitSlop={8}
          style={styles.deleteBtn}
          accessibilityLabel="Retirer le commentaire"
        >
          <Ionicons
            name="trash-outline"
            size={16}
            color={c.textMuted}
          />
        </Pressable>
      ) : (
        <Ionicons
          name="chevron-forward"
          size={16}
          color={c.textMuted}
          style={{ alignSelf: "center" }}
        />
      )}
    </Pressable>
  );
}

function useStyles() {
  return useColors() === lightColors ? SHEETS.light : SHEETS.dark;
}

const makeStyles = (c: ThemeColors) => {
  const warn = c === lightColors ? "#B45309" : "#fbbf24";
  return StyleSheet.create({
  alertsOff: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: "rgba(251,191,36,0.12)",
  },
  alertsOffText: { flex: 1, color: c.text, fontSize: 13, lineHeight: 18 },
  alertsOffCta: { color: warn, fontWeight: "800" },
  frame: { flex: 1, justifyContent: "flex-end" },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  sheet: {
    backgroundColor: c.background,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 18,
    paddingTop: 10,
    gap: 12,
    maxHeight: "88%",
    shadowColor: "#000",
    shadowOpacity: 0.28,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
    elevation: 18,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  title: { color: c.text, fontSize: 28, fontWeight: "800", flex: 1 },
  countPill: {
    minWidth: 24,
    height: 24,
    paddingHorizontal: 8,
    borderRadius: 12,
    backgroundColor: c.buyStart,
    alignItems: "center",
    justifyContent: "center",
  },
  countText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  hint: { color: c.muted, fontSize: 13, lineHeight: 20 },
  modeRow: { flexDirection: "row", gap: 8, alignItems: "stretch" },
  mode: {
    flex: 1,
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 72,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.fieldBorder,
    backgroundColor: c.fieldBg,
    paddingVertical: 10,
    paddingHorizontal: 2,
  },
  modeOn: { backgroundColor: c.buyStart, borderColor: c.buyStart },
  modeText: {
    color: c.text,
    fontWeight: "800",
    // Trois onglets : « Commentaires » doit tenir sur un petit écran.
    fontSize: 12,
    lineHeight: 17,
    textAlign: "center",
  },
  modeTextOn: { color: c.primaryForeground },
  filterRow: { flexDirection: "row", gap: 8 },
  filterTab: {
    flex: 1,
    minHeight: 40,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(127,127,140,0.22)",
    backgroundColor: c.fieldBg,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  filterTabOn: {
    backgroundColor: "rgba(16,185,129,0.16)",
    borderColor: "rgba(16,185,129,0.45)",
  },
  filterText: {
    color: c.textMuted,
    fontWeight: "700",
    fontSize: 13,
  },
  filterTextOn: { color: c.text },
  scroll: { marginTop: -4 },
  list: { gap: 10, paddingBottom: 8 },
  empty: {
    color: c.textMuted,
    textAlign: "center",
    paddingVertical: 28,
    lineHeight: 22,
  },
  item: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.cardBorder,
    borderRadius: 14,
    padding: 10,
  },
  itemUnread: { borderWidth: 1, borderColor: "rgba(255,77,141,0.35)" },
  alertIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,102,0,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  deleteBtn: { alignSelf: "center", padding: 6 },
  avatarWrap: { position: "relative" },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#222",
  },
  avatarFallback: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: c.buyStart,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarBadge: {
    position: "absolute",
    right: -6,
    top: -6,
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: 6,
    backgroundColor: "#FF2D55",
    borderWidth: 2.5,
    borderColor: c.background,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
    elevation: 4,
    shadowColor: "#FF2D55",
    shadowOpacity: 0.55,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  avatarBadgeText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "900",
    lineHeight: 13,
  },
  letter: { color: "#fff", fontWeight: "800", fontSize: 18 },
  rowTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  name: { flex: 1, color: c.text, fontWeight: "700" },
  nameUnread: { fontWeight: "800" },
  rowBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    backgroundColor: "#FF2D55",
    alignItems: "center",
    justifyContent: "center",
  },
  rowBadgeText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "900",
  },
  ctx: { color: c.emerald, fontWeight: "700", fontSize: 12, marginTop: 2 },
  preview: { color: c.muted, fontSize: 13, marginTop: 4, lineHeight: 18 },
  previewUnread: { color: c.text, fontWeight: "600" },
  alertWhen: { color: c.muted, fontSize: 11, marginTop: 4 },
  readAll: { alignSelf: "flex-end", minHeight: 32, justifyContent: "center", paddingHorizontal: 6 },
  readAllText: { color: c.primary, fontWeight: "800", fontSize: 13 },
  pay: {
    borderRadius: 999,
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  payText: {
    color: "#fff",
    fontWeight: "800",
    textAlign: "center",
    fontSize: 15,
    lineHeight: 20,
  },
});
};

const SHEETS = {
  light: makeStyles(lightColors),
  dark: makeStyles(darkColors),
};
