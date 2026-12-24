/**
 * Discussion d'une livraison. L'acheteur écrit au livreur (ici, sur WhatsApp
 * ou par appel) ; le livreur lui répond ; la société du livreur lit sans
 * écrire. L'écran écoute les changements (voir useDeliveryChatLive).
 */
import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useEffect, useRef, useState } from "react";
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
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Face } from "@/components/ui/Face";
import { IconBackButton } from "@/components/ui/IconBackButton";
import {
  callPhone,
  deliveryChatKey,
  openWhatsApp,
  sendDeliveryMessage,
  useDeliveryChat,
  useDeliveryChatLive,
  type DeliveryChat,
  type DeliveryChatMessage,
} from "@/src/delivery-chat";
import { friendlyError } from "@/src/errors";
import { usePrefs } from "@/src/prefs";
import { useSession } from "@/src/session";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

const SENT = "#0A84FF";
const INCOMING_DARK = "#3A3A3C";
const INCOMING_LIGHT = "#E5E5EA";
const WHATSAPP = "#25D366";
const MAX = 1000;

function timeText(iso: string) {
  const date = new Date(iso);
  const today = new Date().toDateString() === date.toDateString();
  const time = date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  return today ? time : `${date.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} · ${time}`;
}

export function DeliveryChatScreen({ orderId }: { orderId: string }) {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const dark = usePrefs((state) => state.theme) !== "light";
  const token = useSession((state) => state.token);
  const queryClient = useQueryClient();
  const chat = useDeliveryChat(orderId);
  // Nouveaux messages et « Lu » dès qu'ils arrivent, sans relecture régulière.
  useDeliveryChatLive(orderId, chat.data?.version);
  const scrollRef = useRef<ScrollViewInstance>(null);
  // Vrai tant que l'utilisateur est en bas de la discussion : on ne le fait
  // pas redescendre pendant qu'il relit d'anciens messages.
  const atBottom = useRef(true);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  const data = chat.data;
  const count = data?.messages.length ?? 0;
  useEffect(() => {
    if (!count) return;
    const timer = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
    return () => clearTimeout(timer);
  }, [count]);

  // Clavier ouvert : le dernier message reste visible au-dessus du champ.
  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      () => {
        setKeyboardOpen(true);
        requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
      },
    );
    const hide = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setKeyboardOpen(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // Les messages lus ici font baisser le compteur de l'onglet Messages.
  useEffect(() => {
    if (data) void queryClient.invalidateQueries({ queryKey: ["delivery-chats"] });
  }, [count, data, queryClient]);

  async function send() {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const { message } = await sendDeliveryMessage(orderId, body);
      setDraft("");
      queryClient.setQueryData<DeliveryChat>(deliveryChatKey(token, orderId), (prev) =>
        prev ? { ...prev, messages: [...prev.messages, message] } : prev,
      );
      void queryClient.invalidateQueries({ queryKey: ["delivery-chats"] });
    } catch (error) {
      showToast(friendlyError(error, "Message non envoyé"), "error");
      void chat.refetch();
    } finally {
      setSending(false);
    }
  }

  const other =
    data?.role === "buyer"
      ? { name: data.courier?.name ?? "Votre livreur", image: data.courier?.image ?? null }
      : data?.role === "courier"
        ? { name: data.buyer.name, image: data.buyer.image }
        : data
          ? { name: `${data.buyer.name} et ${data.courier?.name ?? "le livreur"}`, image: null }
          : null;
  const phone = data?.role === "buyer" ? (data.courier?.phone ?? null) : null;
  const intro = data ? `Bonjour, je vous écris au sujet de ma commande ShipShop « ${data.order.title} ».` : "";

  return (
    <KeyboardAvoidingView
      style={[styles.wrap, { paddingTop: insets.top + 4, backgroundColor: c.background }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? insets.top : 0}
    >
      <View style={[styles.header, { borderBottomColor: HAIRLINE }]}>
        <IconBackButton
          color={c.text}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/messages" as Href))}
        />
        {other ? <Face uri={other.image} name={other.name} size={36} /> : null}
        <View style={styles.flex}>
          <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
            {other?.name ?? "Discussion"}
          </Text>
          <Text style={[styles.sub, { color: c.textMuted }]} numberOfLines={1}>
            {data ? `Livraison · ${data.order.title}` : " "}
          </Text>
        </View>
        {phone ? (
          <>
            <Pressable
              onPress={() =>
                void openWhatsApp(phone, intro).then(
                  (done) => done || showToast("WhatsApp ne s’ouvre pas sur cet appareil", "error"),
                )
              }
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Écrire ou appeler sur WhatsApp"
              style={[styles.round, { backgroundColor: "rgba(37,211,102,0.16)" }]}
            >
              <Ionicons name="logo-whatsapp" size={20} color={WHATSAPP} />
            </Pressable>
            <Pressable
              onPress={() => void callPhone(phone)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Appeler le livreur"
              style={[styles.round, { backgroundColor: c.card, borderColor: HAIRLINE, borderWidth: 1 }]}
            >
              <Ionicons name="call" size={18} color={c.text} />
            </Pressable>
          </>
        ) : null}
      </View>

      {chat.isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={c.primary} />
        </View>
      ) : !data ? (
        <View style={styles.center}>
          <Ionicons name="cloud-offline-outline" size={34} color={c.textMuted} />
          <Text style={[styles.empty, { color: c.text }]}>{friendlyError(chat.error, "Discussion indisponible")}</Text>
          <Pressable onPress={() => void chat.refetch()} accessibilityRole="button" style={styles.retry}>
            <Text style={[styles.retryText, { color: c.primary }]}>Réessayer</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          scrollEventThrottle={100}
          onScroll={(event) => {
            const { contentOffset, layoutMeasurement, contentSize } = event.nativeEvent;
            atBottom.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 80;
          }}
          // 1er affichage, « Lu », champ qui grandit : rester sur le dernier message.
          onContentSizeChange={() => {
            if (atBottom.current) scrollRef.current?.scrollToEnd({ animated: false });
          }}
        >
          <Text style={[styles.notice, { color: c.textMuted }]}>
            {noticeText(data)}
          </Text>
          {data.messages.map((row) => (
            <Bubble key={row.id} row={row} data={data} dark={dark} />
          ))}
        </ScrollView>
      )}

      {data?.canWrite ? (
        <View
          style={[
            styles.dock,
            // Clavier ouvert : pas de marge de barre de navigation sous le champ.
            { paddingBottom: keyboardOpen ? 8 : Math.max(insets.bottom, 10), borderTopColor: HAIRLINE },
          ]}
        >
          <TextInput
            value={draft}
            onChangeText={(text) => setDraft(text.slice(0, MAX))}
            placeholder={data.role === "buyer" ? "Écrire au livreur" : "Écrire au client"}
            placeholderTextColor={dark ? "rgba(255,255,255,0.35)" : "#6E6E78"}
            style={[
              styles.input,
              {
                // Clair : champ blanc bordé, visible sur le fond gris.
                backgroundColor: dark ? "#1C1C1E" : "#FFFFFF",
                borderColor: HAIRLINE,
                borderWidth: dark ? 0 : 1,
                color: c.text,
                ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null),
              },
            ]}
            multiline
            maxLength={MAX}
            textAlignVertical="center"
          />
          <Pressable
            onPress={() => void send()}
            disabled={sending || !draft.trim()}
            accessibilityRole="button"
            accessibilityLabel="Envoyer"
            style={[styles.send, { opacity: sending || !draft.trim() ? 0.4 : 1 }]}
          >
            {sending ? <ActivityIndicator color="#fff" /> : <Ionicons name="send" size={18} color="#fff" />}
          </Pressable>
        </View>
      ) : data ? (
        <View style={[styles.closed, { paddingBottom: Math.max(insets.bottom, 12), borderTopColor: HAIRLINE }]}>
          <Text style={[styles.closedText, { color: c.textMuted }]}>{closedText(data)}</Text>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

function noticeText(data: DeliveryChat) {
  if (data.role === "company") {
    return "Vous lisez la discussion entre le client et votre livreur. Seuls eux deux peuvent écrire.";
  }
  if (data.role === "courier") {
    return "Le client voit vos messages dans son suivi de livraison.";
  }
  return "Vos messages arrivent dans l’app du livreur. Sa société peut les lire.";
}

function closedText(data: DeliveryChat) {
  if (data.role === "company") return "Lecture seule : seuls le client et le livreur écrivent.";
  if (!data.open) return "La course est terminée : la discussion est fermée.";
  return "Ce livreur n’a pas l’app ShipShop : appelez-le ou écrivez-lui sur WhatsApp.";
}

function Bubble({ row, data, dark }: { row: DeliveryChatMessage; data: DeliveryChat; dark: boolean }) {
  const c = useColors();
  // Pour la société, « à droite » = le livreur (son équipe).
  const right = data.role === "company" ? row.from === "courier" : row.mine;
  const who =
    data.role === "company" ? (row.from === "courier" ? (data.courier?.name ?? "Livreur") : data.buyer.name) : null;
  return (
    <View style={[styles.line, right && styles.lineRight]}>
      <View
        style={[
          styles.bubble,
          { backgroundColor: right ? SENT : dark ? INCOMING_DARK : INCOMING_LIGHT },
        ]}
      >
        {who ? (
          <Text style={[styles.who, { color: right ? "rgba(255,255,255,0.8)" : c.textMuted }]}>{who}</Text>
        ) : null}
        <Text style={[styles.body, { color: right ? "#fff" : c.text }]}>{row.body}</Text>
        <Text style={[styles.time, { color: right ? "rgba(255,255,255,0.75)" : c.textMuted }]}>
          {timeText(row.createdAt)}
          {row.mine && row.readAt ? " · Lu" : ""}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 16, lineHeight: 21, fontWeight: "800" },
  sub: { fontSize: 12, lineHeight: 16, fontWeight: "500" },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, padding: 24 },
  empty: { fontSize: 15, lineHeight: 21, fontWeight: "700", textAlign: "center" },
  retry: { minHeight: 44, justifyContent: "center", paddingHorizontal: 16 },
  retryText: { fontSize: 15, fontWeight: "800" },
  list: { padding: 14, gap: 8 },
  notice: { fontSize: 12, lineHeight: 17, textAlign: "center", marginBottom: 6, paddingHorizontal: 12 },
  line: { flexDirection: "row" },
  lineRight: { justifyContent: "flex-end" },
  bubble: { maxWidth: "80%", borderRadius: 18, borderCurve: "continuous", paddingHorizontal: 12, paddingVertical: 7 },
  who: { fontSize: 11, fontWeight: "800", marginBottom: 2 },
  body: { fontSize: 16, lineHeight: 21 },
  time: { fontSize: 11, marginTop: 3, alignSelf: "flex-end" },
  dock: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 110,
    borderRadius: 20,
    borderCurve: "continuous",
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontSize: 15,
  },
  send: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: SENT,
    alignItems: "center",
    justifyContent: "center",
  },
  closed: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  closedText: { fontSize: 13, lineHeight: 18, textAlign: "center" },
});
