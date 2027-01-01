import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Face } from "@/components/ui/Face";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { Modal } from "@/components/ui/Modal";
import { api } from "@/src/api";
import { useMe } from "@/src/me";
import { snapshotGet } from "@/src/offline/db";
import { commentsSnapKey } from "@/src/offline/keys";
import { persistComments } from "@/src/offline/persist";
import { requestOrQueue } from "@/src/offline/writes";
import { openReport } from "@/src/report";
import { usePrefs } from "@/src/prefs";
import { useSession } from "@/src/session";
import { useEcran } from "@/src/useEcran";
import { colors, HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import type { CommentItem, Product } from "@/src/types";
import { useColors } from "@/src/use-colors";
import { friendlyError } from "@/src/errors";

function commentAge(iso: string) {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const mins = Math.max(0, Math.round((Date.now() - then) / 60_000));
  if (mins < 1) return "à l'instant";
  if (mins < 60) return `${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} j`;
  const weeks = Math.round(days / 7);
  if (weeks < 5) return `${weeks} sem`;
  return new Date(iso).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
  });
}

/** Largeur des commentaires sur grand écran. */
const COMMENTS_MAX = 720;

export function CommentsSheet({
  product,
  onClose,
  onPosted,
  onDeleted,
}: {
  product: Product | null;
  onClose: () => void;
  onPosted?: (productId: string) => void;
  onDeleted?: (productId: string) => void;
}) {
  return (
    <Modal
      visible={Boolean(product)}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      {product ? (
        <CommentsBody
          key={product.id}
          product={product}
          onClose={onClose}
          onPosted={onPosted}
          onDeleted={onDeleted}
        />
      ) : null}
    </Modal>
  );
}

function CommentsBody({
  product,
  onClose,
  onPosted,
  onDeleted,
}: {
  product: Product;
  onClose: () => void;
  onPosted?: (productId: string) => void;
  onDeleted?: (productId: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const { large, width } = useEcran();
  const c = useColors();
  const dark = usePrefs((state) => state.theme) !== "light";
  const token = useSession((state) => state.token);
  const me = useMe();
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const profile = useQuery({
    queryKey: ["profile", token ?? "guest"],
    enabled: Boolean(token),
    staleTime: 60_000,
    queryFn: () =>
      api<{ user?: { name?: string; image?: string | null } }>("/api/profile"),
  });
  const myName = profile.data?.user?.name || "Moi";
  const myImage = profile.data?.user?.image ?? null;
  const listRef = useRef<FlatList<CommentItem>>(null);
  const [items, setItems] = useState<CommentItem[]>(
    () => snapshotGet<CommentItem[]>(commentsSnapKey(product.id)) ?? [],
  );
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [keyboard, setKeyboard] = useState(0);
  const [commentToDelete, setCommentToDelete] = useState<CommentItem | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);
  const [replyName, setReplyName] = useState<string | null>(null);
  const [reaction, setReaction] = useState<Record<string, "up" | "down">>({});

  const myId = me.data?.id;
  const roles = me.data?.roles ?? [];
  const isPlatformAdmin = roles.includes("ADMIN") || roles.includes("OWNER");
  function canDelete(comment: CommentItem) {
    if (comment.id.startsWith("temp:")) return false;
    return comment.user.id === myId || isPlatformAdmin;
  }

  async function removeComment(comment: CommentItem) {
    setDeleting(true);
    try {
      await api(`/api/products/${product.id}/comments/${comment.id}`, {
        method: "DELETE",
      });
      setItems((current) => {
        const next = current.filter((row) => row.id !== comment.id);
        persistComments(product.id, next);
        return next;
      });
      setCommentToDelete(null);
      onDeleted?.(product.id);
      showToast("Commentaire supprimé", "success");
    } catch (cause) {
      showToast(
        cause instanceof Error
          ? friendlyError(cause)
          : "Suppression impossible",
        "error",
      );
    } finally {
      setDeleting(false);
    }
  }

  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      (event) => {
        setKeyboard(event.endCoordinates.height);
        requestAnimationFrame(() =>
          listRef.current?.scrollToEnd({ animated: true }),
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

  useEffect(() => {
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 320);
    const scrollTimer = setTimeout(
      () => listRef.current?.scrollToEnd({ animated: false }),
      120,
    );
    return () => {
      clearTimeout(focusTimer);
      clearTimeout(scrollTimer);
    };
  }, [product.id]);

  useEffect(() => {
    if (!items.length) return;
    const timer = setTimeout(
      () => listRef.current?.scrollToEnd({ animated: true }),
      60,
    );
    return () => clearTimeout(timer);
  }, [items.length]);

  useEffect(() => {
    let cancel = false;
    const cached = snapshotGet<CommentItem[]>(commentsSnapKey(product.id));
    void api<{ comments: CommentItem[] }>(
      `/api/products/${product.id}/comments`,
    )
      .then((data) => {
        if (cancel) return;
        const next = data.comments ?? [];
        setItems(next);
        persistComments(product.id, next);
      })
      .catch((cause: unknown) => {
        if (cancel || (cached && cached.length > 0)) return;
        setError(
          cause instanceof Error
            ? friendlyError(cause)
            : "Commentaires indisponibles",
        );
      });
    return () => {
      cancel = true;
    };
  }, [product.id]);

  async function send() {
    if (!product || !body.trim()) return;
    const text = body.trim();
    setBody("");
    const optimistic: CommentItem = {
      id: `temp:${Date.now()}`,
      body: text,
      createdAt: new Date().toISOString(),
      user: { id: myId ?? "me", name: myName, image: myImage },
    };
    setItems((current) => {
      const next = [...current, optimistic];
      persistComments(product.id, next);
      return next;
    });
    try {
      const result = await requestOrQueue<{ comment: CommentItem }>({
        kind: "comment",
        path: `/api/products/${product.id}/comments`,
        method: "POST",
        body: { body: text },
      });
      if (!result.queued && result.data.comment) {
        setItems((current) => {
          const next = current.map((row) =>
            row.id === optimistic.id ? result.data.comment : row,
          );
          persistComments(product.id, next);
          return next;
        });
      }
      onPosted?.(product.id);
      setReplyName(null);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        listRef.current?.scrollToEnd({ animated: true });
      });
    } catch (cause) {
      setItems((current) => current.filter((row) => row.id !== optimistic.id));
      setError(
        cause instanceof Error ? friendlyError(cause) : "Envoi impossible",
      );
    }
  }

  function reply(name: string) {
    setReplyName(name);
    setBody((current) => {
      const mention = `@${name} `;
      if (current.startsWith(mention)) return current;
      return `${mention}${current.replace(/^@\S+\s+/, "")}`;
    });
    inputRef.current?.focus();
  }

  function toggleReaction(id: string, next: "up" | "down") {
    setReaction((current) => {
      if (current[id] === next) {
        const copy = { ...current };
        delete copy[id];
        return copy;
      }
      return { ...current, [id]: next };
    });
  }

  const ready = Boolean(body.trim());
  const dockPad = keyboard > 0 ? 8 : Math.max(12, insets.bottom + 8);

  return (
    <KeyboardAvoidingView
      style={[
        styles.commentsRoot,
        {
          paddingTop: insets.top + 4,
          backgroundColor: c.background,
        },
        // Grand écran : une colonne lisible au milieu, pas des lignes de 1280.
        large && { paddingHorizontal: Math.max(16, (width - COMMENTS_MAX) / 2) },
      ]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? insets.top : 0}
    >
      <View style={styles.commentsHeader}>
        <IconBackButton color={c.text} onPress={onClose} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.commentsTitle, { color: c.text }]}>
            Commentaires
          </Text>
          <Text
            style={[styles.commentsSub, { color: c.textMuted }]}
            numberOfLines={1}
          >
            {product.title}
          </Text>
        </View>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <FlatList
        ref={listRef}
        data={items}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        style={{ flex: 1 }}
        contentContainerStyle={styles.commentsList}
        onContentSizeChange={() =>
          listRef.current?.scrollToEnd({ animated: false })
        }
        renderItem={({ item }) => {
          const mark = reaction[item.id];
          return (
            <View
              style={[
                styles.commentCard,
                {
                  backgroundColor: c.card,
                  boxShadow: dark
                    ? "0 1px 2px rgba(0,0,0,0.45)"
                    : "0 1px 3px rgba(15,15,22,0.08)",
                },
              ]}
            >
              <Face uri={item.user.image} name={item.user.name} size={36} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text
                  style={[styles.commentName, { color: c.text }]}
                  numberOfLines={1}
                >
                  {item.user.name}
                </Text>
                <Text
                  selectable
                  style={[styles.commentBody, { color: c.text }]}
                >
                  {item.body}
                </Text>
                <View style={styles.commentMeta}>
                  <Text style={[styles.commentTime, { color: c.textMuted }]}>
                    {commentAge(item.createdAt)}
                  </Text>
                  <Pressable
                    onPress={() => reply(item.user.name)}
                    accessibilityRole="button"
                    accessibilityLabel={`Répondre à ${item.user.name}`}
                    hitSlop={8}
                  >
                    <Text style={[styles.commentReply, { color: c.textMuted }]}>
                      Répondre
                    </Text>
                  </Pressable>
                  {myId && item.user.id !== myId && !item.id.startsWith("temp:") ? (
                    <Pressable
                      onPress={() => {
                        // Ferme les commentaires : une seule fenêtre modale à la fois.
                        onClose();
                        openReport({
                          type: "COMMENT",
                          id: item.id,
                          label: `Commentaire de ${item.user.name}`,
                        });
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Signaler le commentaire de ${item.user.name}`}
                      hitSlop={8}
                    >
                      <Text style={[styles.commentReply, { color: c.textMuted }]}>
                        Signaler
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
              <View style={styles.commentActs}>
                <Pressable
                  onPress={() => toggleReaction(item.id, "up")}
                  accessibilityRole="button"
                  accessibilityLabel="J'aime"
                  accessibilityState={{ selected: mark === "up" }}
                  hitSlop={6}
                  style={styles.commentIcon}
                >
                  <Ionicons
                    name={mark === "up" ? "heart" : "heart-outline"}
                    size={18}
                    color={mark === "up" ? c.live : c.textMuted}
                  />
                </Pressable>
                <Pressable
                  onPress={() => toggleReaction(item.id, "down")}
                  accessibilityRole="button"
                  accessibilityLabel="Je n'aime pas"
                  accessibilityState={{ selected: mark === "down" }}
                  hitSlop={6}
                  style={styles.commentIcon}
                >
                  <Ionicons
                    name={
                      mark === "down" ? "thumbs-down" : "thumbs-down-outline"
                    }
                    size={18}
                    color={c.textMuted}
                  />
                </Pressable>
                {canDelete(item) ? (
                  <Pressable
                    onPress={() => setCommentToDelete(item)}
                    hitSlop={6}
                    style={styles.commentIcon}
                    accessibilityLabel="Retirer le commentaire"
                  >
                    <Ionicons
                      name="trash-outline"
                      size={16}
                      color={c.textMuted}
                    />
                  </Pressable>
                ) : null}
              </View>
            </View>
          );
        }}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: c.textMuted }]}>
            Aucun commentaire
          </Text>
        }
      />

      <View
        style={[
          styles.composerDock,
          {
            paddingBottom: dockPad,
            borderTopColor: dark ? "rgba(255,255,255,0.08)" : HAIRLINE,
            backgroundColor: c.background,
          },
        ]}
      >
        {replyName ? (
          <View style={styles.replyBar}>
            <Text
              style={[styles.replyHint, { color: c.textMuted, flex: 1 }]}
              numberOfLines={1}
            >
              Réponse à {replyName}
            </Text>
            <Pressable
              onPress={() => {
                setReplyName(null);
                setBody((current) => current.replace(/^@\S+\s+/, ""));
              }}
              hitSlop={8}
              accessibilityLabel="Annuler la réponse"
            >
              <Ionicons name="close" size={16} color={c.textMuted} />
            </Pressable>
          </View>
        ) : null}
        <View style={styles.composerRow}>
          <Face uri={myImage} name={myName} size={30} />
          <TextInput
            ref={inputRef}
            value={body}
            onChangeText={setBody}
            placeholder="Ajouter un commentaire…"
            placeholderTextColor={dark ? "rgba(255,255,255,0.35)" : "#6E6E78"}
            style={[
              styles.composerInput,
              {
                backgroundColor: dark ? "#1C1C1E" : "#F2F2F7",
                color: dark ? "#fff" : c.text,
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
          <Pressable
            onPress={() => void send()}
            disabled={!ready}
            accessibilityRole="button"
            accessibilityLabel="Publier le commentaire"
            style={[styles.composerSend, { opacity: ready ? 1 : 0.35 }]}
          >
            <Ionicons name="send" size={18} color="#fff" />
          </Pressable>
        </View>
      </View>

      <ConfirmDialog
        open={Boolean(commentToDelete)}
        title="Retirer ce commentaire ?"
        message="Cette action est définitive."
        busy={deleting}
        onCancel={() => setCommentToDelete(null)}
        onConfirm={() => {
          if (commentToDelete) void removeComment(commentToDelete);
        }}
      />
    </KeyboardAvoidingView>
  );
}

export { BuySheet } from "@/components/feed/BuySheet";

const styles = StyleSheet.create({
  frame: { flex: 1, justifyContent: "flex-end" },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  commentsRoot: { flex: 1, paddingHorizontal: 12 },
  commentsHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginBottom: 8,
  },
  commentsTitle: { fontSize: 17, fontWeight: "700" },
  commentsSub: { fontWeight: "500", fontSize: 12, marginTop: 1 },
  commentsList: { gap: 10, paddingBottom: 8, flexGrow: 1 },
  commentCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    borderRadius: 18,
    borderCurve: "continuous",
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  commentName: { fontSize: 15, fontWeight: "700" },
  commentBody: { fontSize: 15, lineHeight: 21, fontWeight: "400" },
  commentMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginTop: 4,
  },
  commentTime: { fontSize: 13, fontWeight: "500" },
  commentReply: { fontSize: 13, fontWeight: "700" },
  commentActs: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
  },
  commentIcon: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  replyHint: { fontSize: 12, fontWeight: "600" },
  replyBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  },
  composerDock: {
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  composerRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  composerInput: {
    flex: 1,
    minHeight: 34,
    maxHeight: 88,
    borderRadius: 17,
    borderCurve: "continuous",
    paddingHorizontal: 12,
    paddingVertical: 6,
    fontSize: 14,
  },
  composerSend: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#0A84FF",
    alignItems: "center",
    justifyContent: "center",
  },
  empty: { color: colors.muted, paddingVertical: 12 },
  sendText: { color: "#04281c", fontWeight: "800" },
  error: { color: "#ff8a8a", paddingHorizontal: 4 },
  ok: { color: colors.emerald, fontWeight: "700" },
  cover: { width: 72, height: 72, borderRadius: 12 },
  price: { fontSize: 18, fontWeight: "800", color: colors.emerald },
});
