import { Ionicons } from "@expo/vector-icons";
import { FlashList } from "@shopify/flash-list";
import { useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ListSkeleton } from "@/components/motion/SkeletonShimmer";
import { api, mediaUrl } from "@/src/api";
import { useDeliveryChats, type DeliveryChatThread } from "@/src/delivery-chat";
import { compactCount } from "@/src/format";
import {
    conversationAvatar,
    conversationTitle,
    markConversationSeenLocal,
    removeConversationLocal,
    useInbox,
    type InboxConversation,
} from "@/src/inbox";
import { useMe } from "@/src/me";
import { useSession } from "@/src/session";
import { usePrefs } from "@/src/prefs";
import { palettes, type ThemeColors } from "@/src/theme";
import { useColors } from "@/src/use-colors";
import { showToast } from "@/src/toast";
import { friendlyError } from "@/src/errors";

type InboxFilter = "all" | "unread" | "read";

function timeLabel(iso?: string) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function isUnread(row: InboxConversation) {
  return (row.unreadCount ?? 0) > 0 || Boolean(row.urgentPending);
}

function Avatar({ uri, name }: { uri: string | null; name: string }) {
  const styles = useStyles();
  if (uri) {
    return (
      <Image
        source={{ uri: mediaUrl(uri) ?? uri }}
        style={styles.avatar}
        contentFit="cover"
      />
    );
  }
  return (
    <View style={styles.avatarFallback}>
      <Text style={styles.avatarLetter}>{name.slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}

export function InboxScreen() {
  const styles = useStyles();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const me = useMe();
  const inbox = useInbox();
  const myId = me.data?.id;
  const rows = useMemo(
    () => inbox.data?.conversations ?? [],
    [inbox.data?.conversations],
  );
  const roles = me.data?.roles ?? [];
  const isPlatformAdmin = roles.includes("ADMIN") || roles.includes("OWNER");
  const [target, setTarget] = useState<InboxConversation | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [filter, setFilter] = useState<InboxFilter>("all");
  // Discussions de livraison (acheteur, livreur, société du livreur).
  const delivery = useDeliveryChats();
  const threads = delivery.data?.threads ?? [];
  const refetchDelivery = delivery.refetch;
  // Relue quand l'onglet s'affiche, pas à intervalle fixe.
  useFocusEffect(
    useCallback(() => {
      void refetchDelivery();
    }, [refetchDelivery]),
  );

  const unreadMessages = inbox.data?.unreadMessages ?? 0;
  const unreadThreads = useMemo(
    () => rows.filter((row) => isUnread(row)).length,
    [rows],
  );
  const readThreads = Math.max(0, rows.length - unreadThreads);
  const filteredRows = useMemo(() => {
    if (filter === "unread") return rows.filter((row) => isUnread(row));
    if (filter === "read") return rows.filter((row) => !isUnread(row));
    return rows;
  }, [filter, rows]);

  async function confirmDelete() {
    if (!target || !token) return;
    setDeleting(true);
    try {
      await api(`/api/conversations/${target.id}`, { method: "DELETE" });
      removeConversationLocal(queryClient, token, target.id);
      setTarget(null);
      showToast("Conversation supprimée", "success");
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Suppression impossible",
        "error",
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <View
      style={[
        styles.wrap,
        { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 78 },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.title}>Messages</Text>
          {unreadMessages > 0 ? (
            <View style={styles.countPill}>
              <Text style={styles.countText}>
                {unreadMessages > 9 ? "9+" : compactCount(unreadMessages)}
              </Text>
            </View>
          ) : null}
        </View>
        <Pressable
          hitSlop={8}
          onPress={() => (token ? router.push("/ai-chat" as Href) : openAuth())}
          style={styles.aiBtn}
        >
          <Ionicons name="sparkles-outline" size={18} color={c.primary} />
          <Text style={styles.aiBtnText}>IA Chat</Text>
        </Pressable>
      </View>
      <Text style={styles.lead}>
        {unreadMessages > 0
          ? `${compactCount(unreadMessages)} non lu${unreadMessages > 1 ? "s" : ""} · ${compactCount(readThreads)} lu${readThreads > 1 ? "s" : ""}`
          : rows.length > 0
            ? `${compactCount(readThreads)} conversation${readThreads > 1 ? "s" : ""} lue${readThreads > 1 ? "s" : ""}`
            : "Conversations protégées — les urgences restent non lues jusqu’à réponse."}
      </Text>
      {token && threads.length > 0 && rows.length > 0 ? (
        <DeliveryThreads threads={threads} />
      ) : null}
      {token && rows.length > 0 ? (
        <View style={styles.filterRow}>
          {(
            [
              { id: "all", label: "Tous", count: rows.length },
              { id: "unread", label: "Non lus", count: unreadThreads },
              { id: "read", label: "Lus", count: readThreads },
            ] as const
          ).map((tab) => {
            const on = filter === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => setFilter(tab.id)}
                style={[styles.filterTab, on && styles.filterTabOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
              >
                <Text style={[styles.filterText, on && styles.filterTextOn]}>
                  {tab.label}
                </Text>
                <Text style={[styles.filterCount, on && styles.filterCountOn]}>
                  {compactCount(tab.count)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {!token ? (
        <View style={styles.guestCenter}>
          <Ionicons name="chatbubbles-outline" size={40} color={c.muted} />
          <Text style={styles.guestText}>
            Connecte-toi pour voir tes messages.
          </Text>
          <Pressable style={styles.cta} onPress={openAuth}>
            <Text style={styles.ctaText}>Se connecter</Text>
          </Pressable>
        </View>
      ) : inbox.isLoading ? (
        <ListSkeleton rows={7} style={{ paddingHorizontal: 16 }} />
      ) : rows.length === 0 ? (
        threads.length > 0 ? (
          <DeliveryThreads threads={threads} fill />
        ) : (
          <View style={styles.center}>
            <Ionicons name="chatbubbles-outline" size={36} color={c.muted} />
            <Text style={styles.empty}>Aucune conversation pour l’instant.</Text>
          </View>
        )
      ) : filteredRows.length === 0 ? (
        <View style={styles.center}>
          <Ionicons
            name={
              filter === "unread" ? "mail-open-outline" : "chatbubbles-outline"
            }
            size={36}
            color={c.muted}
          />
          <Text style={styles.empty}>
            {filter === "unread"
              ? "Aucun message non lu."
              : "Aucune conversation lue."}
          </Text>
        </View>
      ) : (
        <FlashList
          data={filteredRows}
          style={{ flex: 1 }}
          contentContainerStyle={styles.list}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <ThreadRow
              item={item}
              myId={myId}
              canDelete={
                item.buyer.id === myId ||
                item.shop.ownerUserId === myId ||
                isPlatformAdmin
              }
              onDelete={setTarget}
              onOpen={(row) => {
                markConversationSeenLocal(queryClient, token, row.id);
                router.push(`/messages/${row.id}` as Href);
              }}
            />
          )}
        />
      )}
      <ConfirmDialog
        open={Boolean(target)}
        title="Supprimer la conversation ?"
        message="Elle sera retirée de ta boîte de réception."
        busy={deleting}
        onCancel={() => setTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </View>
  );
}

function ThreadRow({
  item,
  myId,
  canDelete,
  onDelete,
  onOpen,
}: {
  item: InboxConversation;
  myId?: string | null;
  canDelete: boolean;
  onDelete: (item: InboxConversation) => void;
  onOpen: (item: InboxConversation) => void;
}) {
  const styles = useStyles();
  const c = useColors();
  const title = conversationTitle(item, myId);
  const last = item.messages[0];
  const unreadCount = item.unreadCount ?? 0;
  const unread = unreadCount > 0;
  const urgent = Boolean(item.urgentPending);
  const badgeLabel = unreadCount > 99 ? "99+" : compactCount(unreadCount);
  return (
    <View
      style={[
        styles.row,
        urgent && styles.rowUrgent,
        unread && !urgent && styles.rowUnread,
      ]}
    >
      <Pressable onPress={() => onOpen(item)} style={styles.rowMain}>
        <View style={styles.avatarWrap}>
          <Avatar uri={conversationAvatar(item, myId)} name={title} />
          {urgent ? (
            <View style={styles.urgentDot}>
              <Ionicons name="warning" size={10} color="#111" />
            </View>
          ) : unread ? (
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
            <View style={styles.meta}>
              <Text style={styles.time}>{timeLabel(last?.createdAt)}</Text>
              {unread ? (
                <View style={styles.rowBadge}>
                  <Text style={styles.rowBadgeText}>{badgeLabel}</Text>
                </View>
              ) : null}
            </View>
          </View>
          {item.wantedRequest ? (
            <Text style={styles.ctx} numberOfLines={1}>
              Je cherche · {item.wantedRequest.title}
            </Text>
          ) : null}
          {item.product ? (
            <Text style={styles.ctx} numberOfLines={1}>
              {item.product.title}
            </Text>
          ) : null}
          <Text
            style={[
              styles.preview,
              urgent && styles.previewUrgent,
              unread && !urgent && styles.previewUnread,
            ]}
            numberOfLines={2}
          >
            {urgent ? "⚠ " : ""}
            {last?.body ?? "Nouvelle conversation"}
          </Text>
        </View>
      </Pressable>
      {canDelete ? (
        <Pressable
          onPress={() => onDelete(item)}
          hitSlop={8}
          style={styles.deleteBtn}
          accessibilityLabel="Supprimer la conversation"
        >
          <Ionicons
            name="trash-outline"
            size={16}
            color={c.textMuted}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * Discussions de livraison. `fill` : seule liste de l'écran (livreur,
 * société) ; sinon les 3 plus récentes au-dessus des boutiques.
 */
function DeliveryThreads({ threads, fill = false }: { threads: DeliveryChatThread[]; fill?: boolean }) {
  const styles = useStyles();
  const [all, setAll] = useState(false);
  const shown = fill || all ? threads : threads.slice(0, 3);
  const body = (
    <>
      <Text style={styles.sectionTitle}>Livraisons</Text>
      {shown.map((row) => (
        <DeliveryRow key={row.orderId} row={row} />
      ))}
      {!fill && threads.length > 3 ? (
        <Pressable
          onPress={() => setAll((value) => !value)}
          style={styles.moreBtn}
          accessibilityRole="button"
        >
          <Text style={styles.moreText}>
            {all ? "Voir moins" : `Voir les ${threads.length} discussions`}
          </Text>
        </Pressable>
      ) : null}
    </>
  );
  if (fill) {
    return (
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.list}>
        {body}
      </ScrollView>
    );
  }
  return <View style={styles.deliveryBlock}>{body}</View>;
}

function DeliveryRow({ row }: { row: DeliveryChatThread }) {
  const styles = useStyles();
  const unread = row.unread > 0;
  const badgeLabel = row.unread > 99 ? "99+" : compactCount(row.unread);
  const from =
    row.last && row.role !== "company"
      ? (row.role === "buyer") === (row.last.from === "buyer")
        ? "Vous : "
        : ""
      : "";
  return (
    <Pressable
      onPress={() => router.push(`/orders/${row.orderId}/chat` as Href)}
      style={[styles.row, unread && styles.rowUnread]}
      accessibilityRole="button"
    >
      <View style={styles.avatarWrap}>
        <Avatar uri={row.image} name={row.title} />
        <View style={styles.deliveryMark}>
          <Ionicons name="bicycle" size={11} color="#04281c" />
        </View>
      </View>
      <View style={{ flex: 1 }}>
        <View style={styles.rowTop}>
          <Text style={[styles.name, unread && styles.nameUnread]} numberOfLines={1}>
            {row.name}
          </Text>
          <View style={styles.meta}>
            <Text style={styles.time}>{timeLabel(row.last?.createdAt)}</Text>
            {unread ? (
              <View style={styles.rowBadge}>
                <Text style={styles.rowBadgeText}>{badgeLabel}</Text>
              </View>
            ) : null}
          </View>
        </View>
        <Text style={styles.ctx} numberOfLines={1}>
          {row.role === "company" ? `Lecture seule · ${row.title}` : row.title}
        </Text>
        <Text style={[styles.preview, unread && styles.previewUnread]} numberOfLines={2}>
          {row.last ? `${from}${row.last.body}` : "Discussion de livraison"}
        </Text>
      </View>
    </Pressable>
  );
}

const makeStyles = (c: ThemeColors, dark: boolean) =>
  StyleSheet.create({
  sectionTitle: {
    color: c.muted,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  deliveryBlock: { gap: 8, marginBottom: 14 },
  moreBtn: { minHeight: 36, justifyContent: "center", alignSelf: "flex-start" },
  moreText: { color: c.emerald, fontWeight: "800", fontSize: 13 },
  deliveryMark: {
    position: "absolute",
    right: -3,
    bottom: -3,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: c.emerald,
    alignItems: "center",
    justifyContent: "center",
  },
  wrap: { flex: 1, backgroundColor: c.background, paddingHorizontal: 18 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 8,
  },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  aiBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,87,34,0.45)",
    backgroundColor: "rgba(255,87,34,0.12)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  aiBtnText: { color: c.primary, fontWeight: "700", fontSize: 12 },
  title: { color: c.text, fontSize: 28, fontWeight: "800" },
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
  lead: { color: c.muted, fontSize: 13, lineHeight: 20, marginBottom: 12 },
  filterRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 14,
  },
  filterTab: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(127,127,140,0.22)",
    backgroundColor: dark ? "rgba(255,255,255,0.04)" : c.card,
    paddingHorizontal: 10,
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  filterTabOn: {
    backgroundColor: "rgba(16,185,129,0.16)",
    borderColor: "rgba(16,185,129,0.45)",
  },
  filterText: {
    color: c.muted,
    fontWeight: "700",
    fontSize: 13,
  },
  filterTextOn: { color: c.text },
  filterCount: {
    color: c.muted,
    fontWeight: "700",
    fontSize: 11,
  },
  filterCountOn: { color: c.emerald },
  center: { gap: 12, marginTop: 24 },
  guestCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    paddingHorizontal: 28,
  },
  guestText: {
    color: c.muted,
    lineHeight: 22,
    textAlign: "center",
    fontSize: 15,
  },
  empty: { color: c.muted, lineHeight: 22 },
  cta: {
    alignSelf: "center",
    backgroundColor: c.emerald,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  ctaText: { color: "#04281c", fontWeight: "800" },
  list: { gap: 10, paddingBottom: 20 },
  row: {
    flexDirection: "row",
    gap: 10,
    backgroundColor: dark ? "rgba(255,255,255,0.06)" : c.card,
    borderRadius: 14,
    padding: 10,
    alignItems: "flex-start",
  },
  rowMain: {
    flex: 1,
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
  },
  deleteBtn: {
    alignSelf: "center",
    padding: 6,
  },
  rowUrgent: {
    backgroundColor: "rgba(245,158,11,0.12)",
    borderWidth: 1,
    borderColor: "rgba(245,158,11,0.35)",
  },
  rowUnread: { borderWidth: 1, borderColor: "rgba(255,77,141,0.35)" },
  avatarWrap: { position: "relative" },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: dark ? "#222" : "#E5E5EA",
  },
  avatarFallback: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: c.buyStart,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarLetter: { color: "#fff", fontWeight: "800", fontSize: 18 },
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
  urgentDot: {
    position: "absolute",
    right: -2,
    top: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "#f59e0b",
    alignItems: "center",
    justifyContent: "center",
  },
  rowTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { flex: 1, color: c.text, fontWeight: "700" },
  nameUnread: { fontWeight: "800" },
  meta: { flexDirection: "row", alignItems: "center", gap: 6 },
  time: { color: c.muted, fontSize: 11 },
  ctx: { color: c.emerald, fontWeight: "700", fontSize: 12, marginTop: 2 },
  preview: { color: c.muted, fontSize: 13, marginTop: 4, lineHeight: 18 },
  previewUrgent: { color: dark ? "#fcd34d" : "#B45309", fontWeight: "700" },
  previewUnread: { color: c.text, fontWeight: "600" },
});

const STYLES = {
  light: makeStyles(palettes.light, false),
  dark: makeStyles(palettes.dark, true),
};

function useStyles() {
  return STYLES[usePrefs((state) => state.theme)];
}
