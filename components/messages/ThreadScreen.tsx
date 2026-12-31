import { Ionicons } from "@expo/vector-icons";
import { onlineManager, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
    ActivityIndicator,
    Keyboard,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
    type ScrollViewInstance,
    type TextInputInstance,
} from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CallBubble, type CallTrace } from "@/components/calls/CallBubble";
import { CallButton } from "@/components/calls/CallButton";
import { ShipDealCard, type ShipDealSnippet } from "@/components/messages/ShipDealCard";
import { ShipDealComposer } from "@/components/messages/ShipDealComposer";
import { askConfirm } from "@/src/confirm";
import type { OfferOptions } from "@/src/shipdeal";
import type { ShopKind } from "@/src/shop-words";
import { PressableScale } from "@/components/motion/PressableScale";
import { IssueRunCard, type OpenRun } from "@/components/orders/IssueRunCard";
import { ListSkeleton } from "@/components/motion/SkeletonShimmer";
import { ActionSheet } from "@/components/ui/ActionSheet";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Face } from "@/components/ui/Face";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { PhotoRow } from "@/components/ui/PhotoInput";
import { useMotionEnabled } from "@/src/animations/motion.config";
import { motion } from "@/src/animations/motion.presets";
import { SCALE } from "@/src/animations/motion.tokens";
import { api } from "@/src/api";
import {
  CALLS_PREVIEW,
  startOrResumeCall,
  type CallPeer,
} from "@/src/calls/store";
import { useT } from "@/src/i18n";
import { markConversationRead, removeConversationLocal } from "@/src/inbox";
import { useMe } from "@/src/me";
import { snapshotGet } from "@/src/offline/db";
import { threadSnapKey } from "@/src/offline/keys";
import { persistThread } from "@/src/offline/persist";
import { openReport } from "@/src/report";
import { requestOrQueue } from "@/src/offline/writes";
import { dismissConversationNotifications, setActiveConversation } from "@/src/push";
import { usePrefs, type UserLocale } from "@/src/prefs";
import { useSession } from "@/src/session";
import { useTabBarMetrics } from "@/src/tab-bar-metrics";
import { BRAND, HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { friendlyError } from "@/src/errors";
import { statusWord } from "@/src/status-words";

/** Messages d'une même personne à moins de 5 min : un seul bloc. */
const GROUP_GAP_MS = 5 * 60_000;

const LOCALE_TAGS: Record<UserLocale, string> = {
  fr: "fr-FR",
  en: "en-GB",
  pt: "pt-PT",
};

/** Couleurs de la conversation : vert Kuetu Shop pour mes messages. */
function chatPalette(dark: boolean) {
  return dark
    ? {
        canvas: "#000000",
        text: "#FFFFFF",
        sub: "rgba(255,255,255,0.55)",
        accent: BRAND.green,
        line: "rgba(255,255,255,0.08)",
        incoming: "#1C1C1F",
        incomingBorder: "transparent",
        incomingText: "#FFFFFF",
        meta: "rgba(255,255,255,0.5)",
        mine: "#0E3D29",
        mineText: "#FFFFFF",
        mineMeta: "rgba(255,255,255,0.62)",
        read: BRAND.green,
        chip: "rgba(255,255,255,0.08)",
        chipText: "rgba(255,255,255,0.72)",
        input: "#141416",
        inputBorder: "rgba(255,255,255,0.1)",
        placeholder: "rgba(255,255,255,0.4)",
        send: BRAND.green,
        sendIcon: "#04281C",
        sendOff: "rgba(255,255,255,0.1)",
        face: "#1F4D38",
        urgentFlag: "#fcd34d",
        urgentText: "#FFFFFF",
      }
    : {
        canvas: "#F3F3F7",
        text: "#0F0F16",
        sub: "#5A5A6C",
        accent: BRAND.greenDeep,
        line: HAIRLINE,
        incoming: "#FFFFFF",
        incomingBorder: "rgba(15,15,22,0.06)",
        incomingText: "#0F0F16",
        meta: "rgba(15,15,22,0.45)",
        mine: "#D6F5E3",
        mineText: "#0F0F16",
        mineMeta: "rgba(15,15,22,0.5)",
        read: BRAND.greenDeep,
        chip: "rgba(15,15,22,0.06)",
        chipText: "#4A4A5C",
        input: "#FFFFFF",
        inputBorder: "rgba(15,15,22,0.1)",
        placeholder: "#8E8E93",
        send: BRAND.greenDeep,
        sendIcon: "#FFFFFF",
        sendOff: "rgba(15,15,22,0.08)",
        face: BRAND.greenDeep,
        urgentFlag: "#B45309",
        urgentText: "#1C1C1E",
      };
}

function clock(date: Date) {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function timeOf(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : clock(date);
}

function localDay(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

/** « Aujourd'hui », « Hier », « Lundi », puis « Lun. 14 décembre ». */
function dayLabel(
  iso: string,
  locale: UserLocale,
  words: { today: string; yesterday: string },
  now = new Date(),
) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const start = (value: Date) =>
    new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const gap = Math.round((start(now) - start(date)) / 86_400_000);
  if (gap === 0) return words.today;
  if (gap === 1) return words.yesterday;
  const options: Intl.DateTimeFormatOptions =
    gap > 1 && gap < 7
      ? { weekday: "long" }
      : {
          weekday: "short",
          day: "numeric",
          month: "long",
          ...(date.getFullYear() !== now.getFullYear()
            ? { year: "numeric" as const }
            : null),
        };
  let label: string;
  try {
    label = date.toLocaleDateString(LOCALE_TAGS[locale] ?? "fr-FR", options);
  } catch {
    label = date.toDateString();
  }
  return label.charAt(0).toUpperCase() + label.slice(1);
}

type ChatMessage = {
  id: string;
  body: string;
  createdAt: string;
  senderId: string;
  /** Lu par l'autre personne (mes messages). */
  readAt?: string | null;
  isUrgent?: boolean;
  requiresAck?: boolean;
  kind?: string | null;
  shipDeal?: ShipDealSnippet | null;
  /** Message `kind: "CALL"` : issue et durée de l'appel. */
  call?: CallTrace | null;
  sender: { id: string; name: string };
};

/** Bulle de texte simple : se regroupe avec ses voisines. */
function groupable(row: ChatMessage) {
  return !row.shipDeal && row.kind !== "SHIPDEAL" && row.kind !== "CALL";
}

function sameGroup(a?: ChatMessage, b?: ChatMessage) {
  if (!a || !b) return false;
  if (a.senderId !== b.senderId || !groupable(a) || !groupable(b)) return false;
  if (localDay(a.createdAt) !== localDay(b.createdAt)) return false;
  const gap = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  return Number.isFinite(gap) && Math.abs(gap) < GROUP_GAP_MS;
}

type OpenIssue = {
  id: string;
  orderId: string;
  type: string;
  description: string;
  status: string;
  /** Absents : ancien serveur. */
  photos?: string[];
  returnState?: "NONE" | "AUTHORIZED" | "RECEIVED";
};

type IssueAction = "authorize_return" | "confirm_return" | "confirm_change" | "reject" | "resolve";

const ISSUE_DONE: Record<IssueAction, string> = {
  authorize_return: "Proposé : le client est prévenu",
  confirm_return: "Article reçu : le client est prévenu",
  confirm_change: "Changement confirmé",
  reject: "Signalement refusé",
  resolve: "Signalement clôturé",
};

type Conversation = {
  id: string;
  shop: {
    id: string;
    name: string;
    ownerUserId?: string | null;
    logoUrl?: string | null;
    businessType?: ShopKind | null;
  };
  product: {
    id: string;
    title: string;
    priceCents?: number;
    images?: string[];
  } | null;
  wantedRequest?: { id: string; title: string } | null;
  buyer: { id: string; name: string; image?: string | null };
};

export function ThreadScreen({ id }: { id: string }) {
  const insets = useSafeAreaInsets();
  const tabBar = useTabBarMetrics();
  const t = useT();
  const locale = usePrefs((state) => state.locale);
  const dark = usePrefs((state) => state.theme) !== "light";
  const pal = chatPalette(dark);
  const queryClient = useQueryClient();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const me = useMe();
  const myId = me.data?.id;
  const scrollRef = useRef<ScrollViewInstance>(null);
  const inputRef = useRef<TextInputInstance>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [runs, setRuns] = useState<Record<string, OpenRun>>({});
  const [acting, setActing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [keyboard, setKeyboard] = useState(0);
  const [messageToDelete, setMessageToDelete] = useState<ChatMessage | null>(
    null,
  );
  const [conversationToDelete, setConversationToDelete] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [localMessages, setLocalMessages] = useState<ChatMessage[] | null>(
    null,
  );
  const [offerOpen, setOfferOpen] = useState(false);

  const thread = useQuery({
    queryKey: ["conversation", id, token ?? "guest"],
    enabled: Boolean(token && id),
    staleTime: 30_000,
    gcTime: 24 * 60 * 60 * 1000,
    networkMode: "offlineFirst",
    refetchInterval: () => (onlineManager.isOnline() ? 8_000 : false),
    placeholderData: () => {
      const messages = snapshotGet<ChatMessage[]>(threadSnapKey(id));
      return messages?.length ? { messages } : undefined;
    },
    queryFn: async () => {
      const data = await api<{
        conversation?: Conversation;
        messages?: ChatMessage[];
        openIssues?: OpenIssue[];
        offerOptions?: OfferOptions | null;
      }>(`/api/conversations/${id}`);
      if (data.messages) persistThread(id, data.messages);
      return data;
    },
  });

  // Conversation à l'écran : pas de bannière pour elle, et ses
  // notifications déjà affichées disparaissent de la barre système.
  useFocusEffect(
    useCallback(() => {
      setActiveConversation(id);
      void dismissConversationNotifications(id);
      return () => setActiveConversation(null);
    }, [id]),
  );

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      // Décompte immédiat avatar / « Non lus », puis sync serveur.
      void markConversationRead(queryClient, token, id);
      const focusTimer = setTimeout(() => inputRef.current?.focus(), 280);
      const scrollTimer = setTimeout(
        () => scrollRef.current?.scrollToEnd({ animated: false }),
        120,
      );
      return () => {
        clearTimeout(focusTimer);
        clearTimeout(scrollTimer);
      };
    }, [id, queryClient, token]),
  );

  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      (event) => {
        setKeyboard(event.endCoordinates.height);
        requestAnimationFrame(() =>
          scrollRef.current?.scrollToEnd({ animated: true }),
        );
      },
    );
    const hide = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setKeyboard(0),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const conversation = thread.data?.conversation ?? null;
  const remoteMessages = thread.data?.messages ?? [];
  const messages = localMessages ?? remoteMessages;
  // Messages présents au chargement : affichés sans animation. Seuls les
  // nouveaux (envoyés ou reçus ensuite) apparaissent en douceur.
  const motionOn = useMotionEnabled();
  const [baseline, setBaseline] = useState<Set<string> | null>(null);
  if (baseline === null && !thread.isLoading) {
    setBaseline(new Set(messages.map((row) => row.id)));
  }
  const issues = thread.data?.openIssues ?? [];

  useEffect(() => {
    if (!messages.length) return;
    const timer = setTimeout(
      () => scrollRef.current?.scrollToEnd({ animated: true }),
      60,
    );
    return () => clearTimeout(timer);
  }, [messages.length]);

  const dockPad =
    keyboard > 0
      ? Math.max(10, 8)
      : tabBar.barBody + Math.max(insets.bottom, 8) + 8;

  const isBuyer = conversation?.buyer.id === myId;
  const title = isBuyer ? conversation?.shop.name : conversation?.buyer.name;
  const hasUrgent = messages.some((row) => row.isUrgent && row.requiresAck);

  const roles = me.data?.roles ?? [];
  const isPlatformAdmin = roles.includes("ADMIN") || roles.includes("OWNER");
  const isShopOwner = Boolean(
    myId && conversation?.shop.ownerUserId === myId,
  );
  // Appels : le client et le propriétaire de la boutique seulement.
  const canCall =
    CALLS_PREVIEW && Boolean(conversation && myId) && (isBuyer || isShopOwner);

  function canDeleteMessage(row: ChatMessage) {
    if (row.id.startsWith("temp:")) return false;
    return row.senderId === myId || isPlatformAdmin;
  }

  function canDeleteConversation() {
    if (!conversation || !myId) return false;
    return (
      conversation.buyer.id === myId ||
      conversation.shop.ownerUserId === myId ||
      isPlatformAdmin
    );
  }

  async function deleteMessage(row: ChatMessage) {
    if (!token) return;
    setDeleting(true);
    const next = (localMessages ?? remoteMessages).filter(
      (item) => item.id !== row.id,
    );
    try {
      await api(`/api/conversations/${id}/messages/${row.id}`, {
        method: "DELETE",
      });
      setLocalMessages(next);
      persistThread(id, next);
      queryClient.setQueryData(
        ["conversation", id, token],
        (current: unknown) =>
          current && typeof current === "object"
            ? { ...(current as Record<string, unknown>), messages: next }
            : current,
      );
      setMessageToDelete(null);
      await markConversationRead(queryClient, token, id);
      await thread.refetch();
      setLocalMessages(null);
      showToast("Message supprimé", "success");
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Suppression impossible",
        "error",
      );
    } finally {
      setDeleting(false);
    }
  }

  async function deleteConversation() {
    if (!token) return;
    setDeleting(true);
    try {
      await api(`/api/conversations/${id}`, { method: "DELETE" });
      removeConversationLocal(queryClient, token, id);
      queryClient.removeQueries({ queryKey: ["conversation", id, token] });
      persistThread(id, []);
      setConversationToDelete(false);
      showToast("Conversation supprimée", "success");
      router.replace("/messages" as Href);
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Suppression impossible",
        "error",
      );
    } finally {
      setDeleting(false);
    }
  }

  async function send() {
    const text = draft.trim();
    if (!text || sending || !token) return;
    const tempId = `temp:${Date.now()}`;
    const optimistic: ChatMessage = {
      id: tempId,
      body: text,
      createdAt: new Date().toISOString(),
      senderId: myId ?? "me",
      sender: { id: myId ?? "me", name: "Moi" },
    };
    setDraft("");
    setSending(true);
    setLocalMessages([...(localMessages ?? remoteMessages), optimistic]);
    try {
      const result = await requestOrQueue<{ message?: ChatMessage }>({
        kind: "message",
        path: `/api/conversations/${id}`,
        method: "POST",
        body: { body: text },
      });
      if (result.queued) {
        persistThread(id, [...(localMessages ?? remoteMessages), optimistic]);
        return;
      }
      if (!result.data.message) throw new Error("Envoi impossible");
      setLocalMessages((current) =>
        (current ?? []).map((row) =>
          row.id === tempId ? result.data.message! : row,
        ),
      );
      persistThread(id, [
        ...(localMessages ?? remoteMessages).filter((row) => row.id !== tempId),
        result.data.message,
      ]);
      await markConversationRead(queryClient, token, id);
      await thread.refetch();
      setLocalMessages(null);
    } catch (cause) {
      setLocalMessages((current) =>
        (current ?? []).filter((row) => row.id !== tempId),
      );
      setDraft(text);
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Envoi impossible",
        "error",
      );
    } finally {
      setSending(false);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        scrollRef.current?.scrollToEnd({ animated: true });
      });
    }
  }

  async function resolveIssue(
    issue: OpenIssue,
    action: IssueAction,
  ) {
    setActing(true);
    try {
      await api(`/api/orders/${issue.orderId}/issues/${issue.id}`, {
        method: "PATCH",
        body: JSON.stringify({ action }),
      });
      showToast(ISSUE_DONE[action], "success");
      await thread.refetch();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Action impossible",
        "error",
      );
    } finally {
      setActing(false);
    }
  }

  const peerName =
    (isBuyer ? conversation?.shop.name : conversation?.buyer.name) || "…";
  const peerImage = isBuyer
    ? conversation?.shop.logoUrl
    : conversation?.buyer.image;
  const roleLabel = isBuyer ? t("chatRoleShop") : t("chatRoleBuyer");
  const subtitle = conversation?.wantedRequest
    ? `Je cherche · ${conversation.wantedRequest.title}`
    : conversation?.product
      ? conversation.product.title
      : conversation
        ? roleLabel
        : null;
  const callPeer: CallPeer = {
    name: peerName,
    image: peerImage ?? null,
    context: roleLabel,
    conversationId: id,
  };

  function callBack() {
    router.push(`/call/${startOrResumeCall(callPeer)}` as Href);
  }

  if (!token) {
    return (
      <View
        style={[
          styles.wrap,
          { paddingTop: insets.top + 4, backgroundColor: pal.canvas },
        ]}
      >
        <View style={[styles.header, { borderBottomColor: pal.line }]}>
          <IconBackButton
            color={pal.accent}
            onPress={() => router.replace("/messages" as Href)}
          />
          <Text style={[styles.title, { color: pal.text }]}>Messages</Text>
        </View>
        <View style={styles.guestCenter}>
          <Ionicons name="chatbubbles-outline" size={40} color={pal.sub} />
          <Text style={[styles.guestText, { color: pal.sub }]}>
            Connecte-toi pour écrire.
          </Text>
          <Pressable
            style={[styles.loginBtn, { backgroundColor: pal.send }]}
            onPress={openAuth}
          >
            <Text style={[styles.loginText, { color: pal.sendIcon }]}>
              Se connecter
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const canSend = Boolean(draft.trim()) && !sending;
  const empty = !thread.isLoading && messages.length === 0 && conversation;

  return (
    <KeyboardAvoidingView
      style={[
        styles.wrap,
        { paddingTop: insets.top + 4, backgroundColor: pal.canvas },
      ]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? insets.top : 0}
    >
      <View style={[styles.header, { borderBottomColor: pal.line }]}>
        <IconBackButton
          color={pal.accent}
          onPress={() => router.replace("/messages" as Href)}
        />
        <View style={styles.peer}>
          <Face
            uri={peerImage}
            name={peerName}
            size={38}
            fallbackColor={pal.face}
          />
          <View style={styles.peerText}>
            <Text
              style={[styles.title, { color: pal.text }]}
              numberOfLines={1}
              accessibilityRole="header"
            >
              {title ?? "Conversation"}
            </Text>
            {subtitle ? (
              <Text
                style={[styles.sub, { color: pal.sub }]}
                numberOfLines={1}
              >
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>
        {hasUrgent ? (
          <View style={styles.urgentPill}>
            <Ionicons name="warning" size={12} color={pal.urgentFlag} />
            <Text style={[styles.urgentText, { color: pal.urgentFlag }]}>
              Urgent
            </Text>
          </View>
        ) : null}
        {canCall ? <CallButton peer={callPeer} dark={dark} /> : null}
        {conversation ? (
          <Pressable
            onPress={() => setMenuOpen(true)}
            hitSlop={6}
            style={({ pressed }) => [
              styles.headerAction,
              pressed && { opacity: 0.6 },
            ]}
            accessibilityRole="button"
            accessibilityLabel={t("chatMore")}
          >
            <Ionicons name="ellipsis-vertical" size={20} color={pal.text} />
          </Pressable>
        ) : null}
      </View>

      {!isBuyer && issues.length > 0 ? (
        <ScrollView style={styles.issuesBox} contentContainerStyle={styles.issues} keyboardShouldPersistTaps="handled">
          {issues.map((issue) => (
            <View key={issue.id} style={styles.issue}>
              <Text style={[styles.issueTitle, { color: pal.urgentFlag }]}>
                {statusWord("issue", issue.type)}
              </Text>
              <Text style={[styles.issueBody, { color: pal.sub }]}>
                {issue.description}
              </Text>
              <PhotoRow photos={issue.photos} />
              {!runs[issue.id] && (issue.returnState === "AUTHORIZED" || issue.returnState === "RECEIVED") ? (
                <Text style={[styles.issueBody, { color: pal.text }]}>
                  {issue.returnState === "AUTHORIZED"
                    ? "Le client peut rapporter l’article : confirme quand tu l’as en main."
                    : "Article rendu : fais-le livrer à nouveau, confirme le changement, ou clôture."}
                </Text>
              ) : null}
              <View style={styles.issueRow}>
                {(issue.returnState === "AUTHORIZED"
                  ? runs[issue.id] === "BACK"
                    ? []
                    : ([["confirm_return", "J’ai reçu l’article"]] as const)
                  : runs[issue.id]
                    ? []
                    : ([
                      ["confirm_change", "Confirmer"],
                      ...(issue.returnState === "NONE"
                        ? ([["authorize_return", "Proposer de rapporter l’article"]] as const)
                        : []),
                    ] as const)
                ).map(([action, label]) => (
                  <Pressable
                    key={action}
                    disabled={acting}
                    hitSlop={8}
                    accessibilityRole="button"
                    onPress={() => void resolveIssue(issue, action)}
                  >
                    <Text style={[styles.issueAct, { color: pal.accent }]}>{label}</Text>
                  </Pressable>
                ))}
                {runs[issue.id]?.endsWith("MOVING") ? null : (
                  <Pressable
                    disabled={acting}
                    hitSlop={8}
                    accessibilityRole="button"
                    onPress={() => {
                      const action = issue.returnState === "AUTHORIZED" ? "reject" : "resolve";
                      const label = action === "reject" ? "Refuser" : "Clôturer";
                      void askConfirm({ title: `${label} ce signalement ?`, confirmLabel: label }).then((sure) => {
                        if (sure) void resolveIssue(issue, action);
                      });
                    }}
                  >
                    <Text style={[styles.issueGhost, !dark && { color: "#C62828" }]}>
                      {issue.returnState === "AUTHORIZED" ? "Refuser" : "Clôturer"}
                    </Text>
                  </Pressable>
                )}
              </View>
              <IssueRunCard
                orderId={issue.orderId}
                issueId={issue.id}
                viewer="SHOP"
                onRun={(run) => setRuns((all) => (all[issue.id] === run ? all : { ...all, [issue.id]: run }))}
                returnState={issue.returnState}
                onReturnState={() => void thread.refetch()}
              />
            </View>
          ))}
        </ScrollView>
      ) : null}

      {thread.isLoading && !messages.length ? (
        <ListSkeleton rows={5} avatar={30} style={styles.skeleton} />
      ) : (
        <ScrollView
          ref={scrollRef}
          style={styles.threadScroll}
          contentContainerStyle={[styles.thread, empty && styles.threadEmpty]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentInsetAdjustmentBehavior="automatic"
          onContentSizeChange={() =>
            scrollRef.current?.scrollToEnd({ animated: false })
          }
        >
          {empty ? (
            <View style={styles.empty}>
              <Face
                uri={peerImage}
                name={peerName}
                size={64}
                fallbackColor={pal.face}
              />
              <Text style={[styles.emptyTitle, { color: pal.text }]}>
                {t("chatEmptyTitle")}
              </Text>
              <Text style={[styles.emptyHint, { color: pal.sub }]}>
                {t("chatEmptyHint").replace("{name}", peerName)}
              </Text>
            </View>
          ) : null}
          {messages.map((row, index) => {
            const mine = row.senderId === myId;
            const urgent = Boolean(row.isUrgent);
            const previous = messages[index - 1];
            const following = messages[index + 1];
            const newDay =
              !previous || localDay(previous.createdAt) !== localDay(row.createdAt);
            const joinPrev = !newDay && sameGroup(previous, row);
            const joinNext = sameGroup(row, following);
            const deletable = canDeleteMessage(row);
            const time = timeOf(row.createdAt);
            // Le message confirmé remplace le brouillon : pas de 2e animation.
            const fresh =
              motionOn &&
              baseline !== null &&
              !baseline.has(row.id) &&
              (row.id.startsWith("temp:") || !mine);
            const pending = row.id.startsWith("temp:");
            const read = mine && Boolean(row.readAt);
            const metaColor = urgent ? pal.sub : mine ? pal.mineMeta : pal.meta;
            const statusLabel = pending
              ? t("chatStatusSending")
              : read
                ? t("chatStatusRead")
                : t("chatStatusSent");
            const corners = mine
              ? {
                  borderTopRightRadius: joinPrev ? 6 : 18,
                  borderBottomRightRadius: joinNext ? 6 : 18,
                }
              : {
                  borderTopLeftRadius: joinPrev ? 6 : 18,
                  borderBottomLeftRadius: joinNext ? 6 : 18,
                };

            let content;
            if (row.kind === "CALL" && row.call) {
              content = (
                <CallBubble
                  trace={row.call}
                  mine={mine}
                  time={time}
                  colors={{
                    bubble: mine ? pal.mine : pal.incoming,
                    text: mine ? pal.mineText : pal.incomingText,
                    meta: mine ? pal.mineMeta : pal.meta,
                    accent: pal.accent,
                  }}
                  onCallBack={
                    canCall && row.call.status !== "ENDED" ? callBack : undefined
                  }
                />
              );
            } else if (row.shipDeal || row.kind === "SHIPDEAL") {
              content = (
                <View style={{ maxWidth: "82%" }}>
                  {row.shipDeal ? (
                    <ShipDealCard
                      deal={row.shipDeal}
                      isBuyer={Boolean(isBuyer)}
                      shopKind={conversation?.shop.businessType}
                    />
                  ) : (
                    <Pressable
                      disabled={!deletable}
                      delayLongPress={380}
                      onLongPress={
                        deletable ? () => setMessageToDelete(row) : undefined
                      }
                      style={[
                        styles.bubble,
                        { backgroundColor: pal.incoming, maxWidth: "100%" },
                      ]}
                    >
                      <Text
                        selectable
                        style={[styles.body, { color: pal.incomingText }]}
                      >
                        {row.body}
                      </Text>
                    </Pressable>
                  )}
                </View>
              );
            } else {
              content = (
                <Pressable
                  disabled={!deletable}
                  delayLongPress={380}
                  onLongPress={
                    deletable ? () => setMessageToDelete(row) : undefined
                  }
                  accessibilityHint={
                    deletable ? "Appui long pour supprimer" : undefined
                  }
                  style={({ pressed }) => [
                    styles.bubble,
                    corners,
                    {
                      backgroundColor: urgent
                        ? "rgba(245,158,11,0.2)"
                        : mine
                          ? pal.mine
                          : pal.incoming,
                      opacity: pressed && deletable ? 0.82 : 1,
                    },
                    !mine && !urgent
                      ? {
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: pal.incomingBorder,
                        }
                      : null,
                    urgent && styles.bubbleUrgent,
                  ]}
                >
                  {urgent ? (
                    <Text style={[styles.urgentFlag, { color: pal.urgentFlag }]}>
                      Urgence{row.requiresAck ? " · non lu" : ""}
                    </Text>
                  ) : null}
                  <Text
                    selectable
                    style={[
                      styles.body,
                      {
                        color: urgent
                          ? pal.urgentText
                          : mine
                            ? pal.mineText
                            : pal.incomingText,
                      },
                    ]}
                  >
                    {row.body}
                  </Text>
                  <View style={styles.meta}>
                    <Text style={[styles.time, { color: metaColor }]}>
                      {time}
                    </Text>
                    {mine ? (
                      <Ionicons
                        name={
                          pending
                            ? "time-outline"
                            : read
                              ? "checkmark-done"
                              : "checkmark"
                        }
                        size={pending ? 12 : 15}
                        color={read ? pal.read : metaColor}
                        accessibilityLabel={statusLabel}
                      />
                    ) : null}
                  </View>
                </Pressable>
              );
            }

            return (
              <Animated.View
                key={row.id}
                entering={fresh ? motion.bubbleIn() : undefined}
                style={{ marginTop: newDay ? 0 : joinPrev ? 2 : 10 }}
              >
                {newDay ? (
                  <View style={styles.dayWrap}>
                    <Text
                      style={[
                        styles.day,
                        { backgroundColor: pal.chip, color: pal.chipText },
                      ]}
                    >
                      {dayLabel(row.createdAt, locale, {
                        today: t("chatToday"),
                        yesterday: t("chatYesterday"),
                      })}
                    </Text>
                  </View>
                ) : null}
                <View style={[styles.line, mine && styles.lineMine]}>
                  {mine ? null : joinNext ? (
                    <View style={styles.faceGap} />
                  ) : (
                    <Face
                      uri={peerImage}
                      name={peerName}
                      size={28}
                      fallbackColor={pal.face}
                    />
                  )}
                  {content}
                </View>
              </Animated.View>
            );
          })}
        </ScrollView>
      )}

      <View
        style={[
          styles.dock,
          {
            paddingBottom: dockPad,
            backgroundColor: pal.canvas,
            borderTopColor: pal.line,
          },
        ]}
      >
        {!isBuyer && conversation?.product?.id ? (
          <Pressable
            onPress={() => setOfferOpen(true)}
            style={styles.offerBtn}
            accessibilityRole="button"
            accessibilityLabel="Faire une offre ShopDeal"
          >
            <Ionicons name="pricetag" size={14} color={BRAND.orange} />
            <Text style={styles.offerBtnText}>Faire une offre</Text>
          </Pressable>
        ) : null}
        <View style={styles.composer}>
          <View
            style={[
              styles.inputWrap,
              { backgroundColor: pal.input, borderColor: pal.inputBorder },
            ]}
          >
            <TextInput
              ref={inputRef}
              value={draft}
              onChangeText={setDraft}
              placeholder={
                !isBuyer && hasUrgent
                  ? t("chatPlaceholderUrgent")
                  : t("chatPlaceholder")
              }
              placeholderTextColor={pal.placeholder}
              style={[
                styles.input,
                {
                  color: pal.text,
                  ...(Platform.OS === "web"
                    ? ({ outlineStyle: "none", outlineWidth: 0 } as object)
                    : null),
                },
              ]}
              multiline
              textAlignVertical="center"
              autoFocus
              blurOnSubmit={false}
            />
          </View>
          <PressableScale
            onPress={() => void send()}
            disabled={!canSend}
            haptic="tap"
            scaleTo={SCALE.icon}
            pressedOpacity={1}
            accessibilityRole="button"
            accessibilityLabel={t("chatSend")}
            accessibilityState={{ disabled: !canSend }}
            style={[
              styles.sendBtn,
              { backgroundColor: canSend || sending ? pal.send : pal.sendOff },
            ]}
          >
            {sending ? (
              <ActivityIndicator color={pal.sendIcon} />
            ) : (
              <Ionicons
                name="send"
                size={18}
                color={canSend ? pal.sendIcon : pal.placeholder}
              />
            )}
          </PressableScale>
        </View>
      </View>

      {conversation?.product?.id && conversation.product.priceCents != null ? (
        <ShipDealComposer
          open={offerOpen}
          onClose={() => setOfferOpen(false)}
          conversationId={id}
          productId={conversation.product.id}
          publicPriceCents={conversation.product.priceCents}
          offerOptions={thread.data?.offerOptions ?? null}
          onCreated={() => {
            void thread.refetch();
            setLocalMessages(null);
          }}
        />
      ) : null}

      <ActionSheet
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onSelect={(key) => {
          if (key === "report") {
            openReport({
              type: "CONVERSATION",
              id,
              label: title ? `Conversation avec ${title}` : null,
            });
          } else {
            setConversationToDelete(true);
          }
        }}
        options={[
          { key: "report", label: t("chatReport"), icon: "flag-outline" },
          ...(canDeleteConversation()
            ? [
                {
                  key: "delete" as const,
                  label: t("chatDelete"),
                  icon: "trash-outline" as const,
                  destructive: true,
                },
              ]
            : []),
        ]}
      />
      <ConfirmDialog
        open={Boolean(messageToDelete)}
        title="Supprimer ce message ?"
        message="Cette action est définitive pour tous les participants."
        busy={deleting}
        onCancel={() => setMessageToDelete(null)}
        onConfirm={() => {
          if (messageToDelete) void deleteMessage(messageToDelete);
        }}
      />
      <ConfirmDialog
        open={conversationToDelete}
        title="Supprimer la conversation ?"
        message="Elle sera retirée de ta boîte de réception."
        busy={deleting}
        onCancel={() => setConversationToDelete(false)}
        onConfirm={() => void deleteConversation()}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingLeft: 12,
    paddingRight: 8,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  peer: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minWidth: 0,
  },
  peerText: { flex: 1, minWidth: 0 },
  title: { fontSize: 17, fontWeight: "700" },
  sub: { fontWeight: "500", fontSize: 12, marginTop: 1 },
  urgentPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(245,158,11,0.2)",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  urgentText: { color: "#fcd34d", fontSize: 10, fontWeight: "800" },
  headerAction: {
    width: 40,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  /** La conversation reste visible dessous, même avec plusieurs signalements. */
  issuesBox: { flexGrow: 0, maxHeight: "50%" },
  issues: { gap: 8, paddingTop: 10, paddingHorizontal: 12 },
  issue: {
    borderRadius: 16,
    borderCurve: "continuous",
    borderWidth: 1,
    borderColor: "rgba(245,158,11,0.28)",
    backgroundColor: "rgba(245,158,11,0.1)",
    padding: 14,
    gap: 6,
  },
  issueTitle: { fontWeight: "800", fontSize: 12 },
  issueBody: { fontSize: 12, lineHeight: 18 },
  issueRow: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 4 },
  issueAct: { fontWeight: "800" },
  issueGhost: { color: "#ff8a8a", fontWeight: "700" },
  skeleton: { flex: 1, paddingHorizontal: 16, paddingTop: 16 },
  threadScroll: { flex: 1 },
  guestCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    paddingHorizontal: 28,
  },
  guestText: {
    lineHeight: 22,
    textAlign: "center",
    fontSize: 15,
  },
  loginBtn: {
    alignSelf: "center",
    borderRadius: 14,
    borderCurve: "continuous",
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 44,
    justifyContent: "center",
  },
  loginText: { fontWeight: "800" },
  thread: {
    flexGrow: 1,
    paddingHorizontal: 12,
    paddingBottom: 16,
    paddingTop: 4,
  },
  threadEmpty: { justifyContent: "center" },
  empty: {
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 32,
    paddingVertical: 24,
  },
  emptyTitle: { fontSize: 17, fontWeight: "800", marginTop: 6 },
  emptyHint: { fontSize: 14, lineHeight: 20, textAlign: "center" },
  dayWrap: { alignItems: "center", marginTop: 16, marginBottom: 10 },
  day: {
    fontSize: 12,
    fontWeight: "600",
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    overflow: "hidden",
  },
  line: {
    width: "100%",
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 6,
  },
  lineMine: { justifyContent: "flex-end" },
  faceGap: { width: 28 },
  bubble: {
    maxWidth: "78%",
    borderRadius: 18,
    borderCurve: "continuous",
    paddingHorizontal: 12,
    paddingTop: 7,
    paddingBottom: 6,
  },
  bubbleUrgent: {
    borderWidth: 1,
    borderColor: "rgba(245,158,11,0.45)",
  },
  urgentFlag: {
    fontSize: 10,
    fontWeight: "800",
    marginBottom: 4,
  },
  body: { fontSize: 16, lineHeight: 21, fontWeight: "400" },
  meta: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-end",
    gap: 3,
    marginTop: 2,
    marginLeft: 12,
  },
  time: { fontSize: 11, fontWeight: "500", fontVariant: ["tabular-nums"] },
  dock: {
    paddingTop: 8,
    paddingHorizontal: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  offerBtn: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,102,0,0.45)",
    backgroundColor: "rgba(255,102,0,0.12)",
  },
  offerBtnText: {
    color: BRAND.orange,
    fontWeight: "700",
    fontSize: 12,
  },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  inputWrap: {
    flex: 1,
    minHeight: 44,
    borderRadius: 22,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  input: {
    maxHeight: 110,
    paddingVertical: Platform.OS === "ios" ? 11 : 8,
    fontSize: 15,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
});
