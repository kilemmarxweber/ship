import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import {
  router,
  useFocusEffect,
  useLocalSearchParams,
  type Href,
} from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
    Animated,
    AppState,
    Easing,
    FlatList,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, mediaUrl } from "@/src/api";
import { coverOf } from "@/src/media";
import { askConfirm } from "@/src/confirm";
import { formatMoney } from "@/src/format";
import { goBack } from "@/src/nav/back";
import { kvGet, kvSet } from "@/src/offline/db";
import { usePrefs } from "@/src/prefs";
import { useSession } from "@/src/session";
import { friendlyError } from "@/src/errors";

type ProductCard = {
  id: string;
  title: string;
  priceCents: number;
  currency?: string;
  images?: string[];
};

type AssistLink = {
  id: string;
  kind:
    | "product"
    | "shop"
    | "live"
    | "event"
    | "challenge"
    | "order"
    | "wanted"
    | "route";
  title: string;
  subtitle?: string | null;
  href: string;
  imageUrl?: string | null;
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  products?: ProductCard[];
  links?: AssistLink[];
  /** Questions de relance proposées après la réponse. */
  followUps?: string[];
};

/** Contexte de la conversation, renvoyé par le serveur à chaque réponse. */
type Focus = {
  shopSlug?: string | null;
  productId?: string | null;
  lastQuery?: string | null;
};

const HISTORY_KEY = "ai.chat.v1";
const HISTORY_MAX = 40;
/** Moment où l'utilisateur a quitté le chat (écran fermé ou app en fond). */
const LEFT_AT_KEY = "ai.chat.leftAt.v1";
/** Absent plus de 3 min : conversation effacée au retour. */
const IDLE_CLEAR_MS = 3 * 60_000;

function markLeft() {
  kvSet(LEFT_AT_KEY, String(Date.now()));
}

/** Vrai si l'utilisateur est parti depuis plus de 3 min (puis on oublie). */
function leftTooLong() {
  const at = Number(kvGet(LEFT_AT_KEY) ?? "");
  kvSet(LEFT_AT_KEY, "");
  return Number.isFinite(at) && at > 0 && Date.now() - at > IDLE_CLEAR_MS;
}

/** Sujets « comment ça marche » proposés à l'accueil. */
const QUICK_TOPICS = [
  "C’est quoi Kuetu Shop ?",
  "Comment acheter ?",
  "Quels moyens de paiement ?",
  "Comment se passe la livraison ?",
  "Comment vendre sur Kuetu Shop ?",
  "Comment fonctionne Je cherche ?",
];

/** Questions proposées quand on arrive depuis un produit. */
const PRODUCT_TOPICS = [
  "Ce produit est-il disponible ?",
  "Le Business est-il vérifié ?",
  "Est-elle ouverte maintenant ?",
  "Puis-je négocier le prix ?",
];

/** Espace insécable avant ? ! : ; — la ponctuation ne passe jamais seule à la ligne. */
function keepPunct(text: string) {
  return text.replace(/ ([?!:;»])/g, "\u00a0$1").replace(/« /g, "«\u00a0");
}

function loadHistory(): ChatMessage[] {
  try {
    if (leftTooLong()) {
      kvSet(HISTORY_KEY, "[]");
      return [];
    }
    const raw = kvGet(HISTORY_KEY);
    const rows = raw ? (JSON.parse(raw) as ChatMessage[]) : [];
    return Array.isArray(rows) ? rows.slice(-HISTORY_MAX) : [];
  } catch {
    return [];
  }
}

/** Trois points qui rebondissent pendant que l'assistant « écrit ». */
function TypingDots() {
  const { styles } = useAiTheme();
  const [dots] = useState(() => [0, 1, 2].map(() => new Animated.Value(0)));
  useEffect(() => {
    const loops = dots.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 140),
          Animated.timing(v, {
            toValue: 1,
            duration: 280,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(v, {
            toValue: 0,
            duration: 280,
            easing: Easing.in(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.delay((2 - i) * 140),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [dots]);
  return (
    <View style={[styles.bubble, styles.bubbleBot, styles.typingBubble]}>
      {dots.map((v, i) => (
        <Animated.View
          key={i}
          style={[
            styles.typingDot,
            {
              opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
              transform: [
                { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -4] }) },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
}

const ROBOT = require("@/assets/images/maquette/ia-robot.png");
const ICON_PHONE = require("@/assets/images/maquette/ia-icon-0.png");
const ICON_DRESS = require("@/assets/images/maquette/ia-icon-1.png");
const ICON_SEARCH = require("@/assets/images/maquette/ia-icon-2.png");

/** Cards maquette : icônes + libellés exacts. */
const SUGGESTIONS = [
  {
    icon: ICON_PHONE,
    label: "Quel est le meilleur smartphone ?",
    lines: ["Quel est le meilleur", "smartphone ?"],
    glow: "rgba(255,90,31,0.22)" as const,
  },
  {
    icon: ICON_DRESS,
    label: "Montre-moi des robes élégantes",
    lines: ["Montre-moi des robes", "élégantes"],
    glow: "rgba(168,85,247,0.22)" as const,
  },
  {
    icon: ICON_SEARCH,
    label: "Aide-moi à trouver un produit",
    lines: ["Aide-moi à trouver", "un produit"],
    glow: "rgba(34,211,238,0.20)" as const,
  },
];

const ORANGE = "#FF5A1F";

/** Couleurs de l'assistant selon le thème (sombre = maquette d'origine). */
type AiTokens = {
  bg: string;
  surface: string;
  text: string;
  muted: string;
  border: string;
  bubbleBot: string;
  bubbleBotBorder: string;
  tile: string;
  tileBorder: string;
  tileMedia: string;
  chip: string;
  suggestion: readonly [string, string, string];
  emptyMedia: readonly [string, string];
};

const AI_TOKENS: Record<"dark" | "light", AiTokens> = {
  dark: {
    bg: "#05080D",
    surface: "#12161F",
    text: "#F5F7FA",
    muted: "#9AA3B5",
    border: "rgba(255,255,255,0.08)",
    bubbleBot: "rgba(17,23,34,0.92)",
    bubbleBotBorder: "rgba(255,255,255,0.06)",
    tile: "#10151F",
    tileBorder: "rgba(255,255,255,0.07)",
    tileMedia: "#0B0F16",
    chip: "#121821",
    suggestion: ["rgba(255,255,255,0.07)", "rgba(18,22,31,0.95)", "rgba(12,15,22,0.98)"],
    emptyMedia: ["#1A2230", "#111722"],
  },
  light: {
    bg: "#F3F3F7",
    surface: "#FFFFFF",
    text: "#0F0F16",
    muted: "#5B6475",
    border: "rgba(0,0,0,0.08)",
    bubbleBot: "#FFFFFF",
    bubbleBotBorder: "rgba(0,0,0,0.06)",
    tile: "#FFFFFF",
    tileBorder: "rgba(0,0,0,0.07)",
    tileMedia: "#E9E9EF",
    chip: "#FFFFFF",
    suggestion: ["#FFFFFF", "#FFFFFF", "#F7F7FA"],
    emptyMedia: ["#ECECF2", "#E1E1E8"],
  },
};

function linkIcon(kind: AssistLink["kind"]): keyof typeof Ionicons.glyphMap {
  switch (kind) {
    case "shop":
      return "storefront-outline";
    case "live":
      return "radio-outline";
    case "event":
      return "ticket-outline";
    case "challenge":
      return "trophy-outline";
    case "order":
      return "receipt-outline";
    case "wanted":
      return "search-outline";
    case "route":
      return "compass-outline";
    default:
      return "pricetag-outline";
  }
}

export function AiChatScreen() {
  const { styles, t } = useAiTheme();
  const insets = useSafeAreaInsets();
  const token = useSession((s) => s.token);
  const openAuth = useSession((s) => s.openAuth);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const params = useLocalSearchParams<{ product?: string; shop?: string }>();
  const fromProduct = typeof params.product === "string" ? params.product : null;
  const fromShop = typeof params.shop === "string" ? params.shop : null;
  const [messages, setMessages] = useState<ChatMessage[]>(loadHistory);
  const [focus, setFocus] = useState<Focus>(() => ({
    productId: fromProduct,
    shopSlug: fromShop,
  }));
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const empty = messages.length === 0;
  const lastBot = [...messages].reverse().find((m) => m.role === "assistant");

  // Conversation conservée entre deux ouvertures (sans les fiches produits
  // lourdes au-delà des 40 derniers messages).
  useEffect(() => {
    kvSet(HISTORY_KEY, JSON.stringify(messages.slice(-HISTORY_MAX)));
  }, [messages]);

  function resetConversation() {
    setMessages([]);
    setFocus({ productId: fromProduct, shopSlug: fromShop });
  }

  // Quitter le chat (autre écran, app en arrière-plan) puis revenir après
  // plus de 3 min : tout est nettoyé.
  const resetRef = useRef(resetConversation);
  useEffect(() => {
    resetRef.current = resetConversation;
  });
  useFocusEffect(
    useCallback(() => {
      if (leftTooLong()) resetRef.current();
      const sub = AppState.addEventListener("change", (state) => {
        if (state === "active") {
          if (leftTooLong()) resetRef.current();
        } else if (state === "background") {
          markLeft();
        }
      });
      return () => {
        sub.remove();
        markLeft();
      };
    }, []),
  );

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    if (!token) {
      openAuth();
      return;
    }
    setInput("");
    setMessages((prev) => [
      ...prev,
      { id: `u_${Date.now()}`, role: "user", text: trimmed },
    ]);
    setBusy(true);
    try {
      const data = await api<{
        reply?: string;
        products?: ProductCard[];
        links?: AssistLink[];
        followUps?: string[];
        focus?: Focus;
      }>("/api/ai/chat", {
        method: "POST",
        body: JSON.stringify({ message: trimmed, focus }),
      });
      if (data.focus) setFocus(data.focus);
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: "assistant",
          text:
            data.reply ??
            "Je n’ai pas trouvé de réponse. Reformulez ou ouvrez Découvrir.",
          products: data.products ?? [],
          links: data.links ?? [],
          followUps: data.followUps ?? [],
        },
      ]);
    } catch (cause) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: "assistant",
          text:
            cause instanceof Error
              ? friendlyError(cause)
              : "Assistant indisponible. Réessayez plus tard.",
        },
      ]);
    } finally {
      setBusy(false);
      requestAnimationFrame(() =>
        listRef.current?.scrollToEnd({ animated: true }),
      );
    }
  }

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? insets.top : 0}
    >
      <View style={styles.header}>
        <Pressable
          onPress={() => goBack("/(tabs)" as Href)}
          hitSlop={10}
          style={styles.iconHit}
          accessibilityLabel="Retour"
        >
          <Ionicons name="chevron-back" size={24} color={t.text} />
        </Pressable>
        <View style={styles.headerId}>
          <View style={styles.headerAvatar}>
            <Image source={ROBOT} style={styles.headerAvatarImg} contentFit="contain" />
            <View style={styles.onlineDot} />
          </View>
          <View>
            <Text style={styles.title}>Assistant Kuetu Shop</Text>
            <Text style={styles.status}>
              {busy ? "écrit…" : "En ligne · réponse immédiate"}
            </Text>
          </View>
        </View>
        <Pressable
          onPress={() =>
            void askConfirm({ title: "Effacer cette conversation ?", confirmLabel: "Effacer" }).then((sure) => {
              if (sure) resetConversation();
            })
          }
          hitSlop={10}
          style={[styles.iconHit, empty && { opacity: 0 }]}
          disabled={empty}
          accessibilityLabel="Nouvelle conversation"
        >
          <Ionicons name="create-outline" size={22} color={t.text} />
        </Pressable>
      </View>

      <FlatList
        ref={listRef}
        data={empty ? [] : messages}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.list, empty && styles.listEmpty]}
        onContentSizeChange={() => {
          if (!empty) listRef.current?.scrollToEnd({ animated: true });
        }}
        ListHeaderComponent={
          empty ? (
            <View style={styles.emptyHero} testID="ai-chat-empty">
              <View style={styles.robotWrap}>
                <Image
                  source={ROBOT}
                  style={styles.robot}
                  contentFit="contain"
                  accessibilityLabel="Assistant Kuetu Shop"
                />
              </View>

              <View style={styles.welcomeBlock}>
                <Text style={styles.welcomeHi}>Bonjour !</Text>
                <Text style={styles.welcomeLead}>Je suis votre assistant</Text>
                <Text style={styles.welcomeBrand}>Kuetu Shop 🤖</Text>
                <Text style={styles.welcomeSub}>
                  Posez-moi une question, trouvez un produit{"\n"}ou demandez
                  conseil.
                </Text>
              </View>

              {fromProduct || fromShop ? (
                <View style={styles.contextCard}>
                  <Ionicons name="pricetag" size={16} color={ORANGE} />
                  <Text style={styles.contextText}>
                    Pose-moi une question sur ce {fromProduct ? "produit" : "vendeur"} et son Business.
                  </Text>
                </View>
              ) : null}
              <View style={styles.topicWrap}>
                {(fromProduct || fromShop ? PRODUCT_TOPICS : QUICK_TOPICS).map((topic) => (
                  <Pressable
                    key={topic}
                    onPress={() => void send(topic)}
                    style={({ pressed }) => [styles.topicChip, pressed && { opacity: 0.8 }]}
                    accessibilityRole="button"
                  >
                    <Text style={styles.topicText}>{keepPunct(topic)}</Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.suggestions}>
                {SUGGESTIONS.map((s) => (
                  <Pressable
                    key={s.label}
                    onPress={() => void send(s.label)}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.suggestionPress,
                      pressed && {
                        opacity: 0.88,
                        transform: [{ scale: 0.985 }],
                      },
                    ]}
                  >
                    <LinearGradient
                      colors={t.suggestion}
                      start={{ x: 0.5, y: 0 }}
                      end={{ x: 0.5, y: 1 }}
                      style={[styles.suggestion, { shadowColor: s.glow }]}
                    >
                      <View
                        style={[
                          styles.suggestionIconGlow,
                          { backgroundColor: s.glow },
                        ]}
                      >
                        <Image
                          source={s.icon}
                          style={styles.suggestionIcon}
                          contentFit="contain"
                        />
                      </View>
                      <Text style={styles.suggestionText}>
                        {s.lines[0]}
                        {"\n"}
                        {s.lines[1]}
                      </Text>
                    </LinearGradient>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : (
            <View style={{ height: 8 }} />
          )
        }
        ListFooterComponent={busy ? <TypingDots /> : undefined}
        renderItem={({ item }) => {
          const products = item.products ?? [];
          const extraLinks =
            item.links?.filter((link) => link.kind !== "product") ?? [];
          return (
            <View style={styles.messageBlock}>
              <View
                style={[
                  styles.bubble,
                  item.role === "user" ? styles.bubbleUser : styles.bubbleBot,
                ]}
              >
                <Text
                  style={[
                    styles.bubbleText,
                    { color: item.role === "user" ? "#fff" : t.text },
                  ]}
                >
                  {keepPunct(item.text)}
                </Text>
              </View>

              {products.length > 0 ? (
                <View style={styles.catalogBlock}>
                  <View style={styles.catalogHeader}>
                    <Text style={styles.catalogLabel}>Sélection</Text>
                    <Text style={styles.catalogCount}>
                      {products.length} article
                      {products.length > 1 ? "s" : ""}
                    </Text>
                  </View>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.catalogRail}
                    decelerationRate="fast"
                    snapToInterval={168}
                  >
                    {products.map((p) => (
                      <Pressable
                        key={`p-${p.id}`}
                        style={({ pressed }) => [
                          styles.productTile,
                          pressed && {
                            opacity: 0.92,
                            transform: [{ scale: 0.98 }],
                          },
                        ]}
                        onPress={() => router.push(`/product/${p.id}` as Href)}
                      >
                        <View style={styles.productMedia}>
                          {coverOf(p.images) ? (
                            <Image
                              source={{
                                uri: coverOf(p.images) ?? undefined,
                              }}
                              style={styles.productImg}
                              contentFit="cover"
                              transition={200}
                            />
                          ) : (
                            <LinearGradient
                              colors={t.emptyMedia}
                              style={[
                                styles.productImg,
                                styles.productImgEmpty,
                              ]}
                            >
                              <Ionicons
                                name="bag-handle-outline"
                                size={28}
                                color={t.muted}
                              />
                            </LinearGradient>
                          )}
                          <LinearGradient
                            colors={["transparent", "rgba(5,8,13,0.85)"]}
                            style={styles.productShade}
                          />
                          <View style={styles.pricePill}>
                            <Text style={styles.pricePillText}>
                              {formatMoney(p.priceCents, p.currency)}
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.productTitle} numberOfLines={2}>
                          {p.title}
                        </Text>
                        <View style={styles.productCta}>
                          <Text style={styles.productCtaText}>Voir</Text>
                          <Ionicons
                            name="arrow-forward"
                            size={12}
                            color={ORANGE}
                          />
                        </View>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              ) : null}

              {item.id === lastBot?.id && !busy && item.followUps?.length ? (
                <View style={styles.followWrap}>
                  {item.followUps.map((q) => (
                    <Pressable
                      key={q}
                      onPress={() => void send(q)}
                      style={({ pressed }) => [styles.followChip, pressed && { opacity: 0.8 }]}
                      accessibilityRole="button"
                    >
                      <Text style={styles.followText}>{keepPunct(q)}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              {extraLinks.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.linkRail}
                >
                  {extraLinks.map((link) => (
                    <Pressable
                      key={`${link.kind}-${link.id}`}
                      style={({ pressed }) => [
                        styles.linkChip,
                        pressed && { opacity: 0.88 },
                      ]}
                      onPress={() => router.push(link.href as Href)}
                    >
                      <View style={styles.linkIconWrap}>
                        {link.imageUrl ? (
                          <Image
                            source={{
                              uri: mediaUrl(link.imageUrl) ?? link.imageUrl,
                            }}
                            style={styles.linkAvatar}
                            contentFit="cover"
                          />
                        ) : (
                          <Ionicons
                            name={linkIcon(link.kind)}
                            size={16}
                            color={ORANGE}
                          />
                        )}
                      </View>
                      <Text style={styles.linkChipText} numberOfLines={1}>
                        {link.title}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}
            </View>
          );
        }}
      />


      <View
        style={[
          styles.composer,
          { paddingBottom: Math.max(14, insets.bottom + 4) },
        ]}
      >
        <View style={styles.inputWrap}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Pose ta question ou cherche un produit…"
            placeholderTextColor={t.muted}
            style={styles.input}
            editable={!busy}
            onSubmitEditing={() => void send(input)}
            returnKeyType="send"
          />
          <Pressable
            style={({ pressed }) => [
              styles.sendHit,
              pressed && { transform: [{ scale: 0.94 }] },
              { opacity: busy || !input.trim() ? 0.45 : 1 },
            ]}
            disabled={busy || !input.trim()}
            onPress={() => void send(input)}
            accessibilityLabel="Envoyer"
          >
            {/* Maquette : cercle orange + flèche send blanche (avion papier) */}
            <LinearGradient
              colors={["#FF7A3D", "#FF5A1F", "#E8460F"]}
              start={{ x: 0.2, y: 0 }}
              end={{ x: 0.85, y: 1 }}
              style={styles.send}
            >
              <Ionicons
                name="send"
                size={17}
                color="#FFFFFF"
                style={styles.sendIcon}
              />
            </LinearGradient>
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (t: AiTokens) =>
  StyleSheet.create({
  root: { flex: 1, backgroundColor: t.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
    paddingBottom: 6,
  },
  iconHit: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: t.text, fontSize: 20, fontWeight: "800", letterSpacing: 0.2 },
  list: { paddingHorizontal: 16, paddingBottom: 12, flexGrow: 1 },
  listEmpty: { justifyContent: "flex-start" },
  emptyHero: {
    alignItems: "center",
    paddingTop: 0,
    paddingBottom: 6,
  },
  robotWrap: {
    width: "100%",
    alignItems: "center",
    marginBottom: 0,
    overflow: "hidden",
  },
  robot: {
    width: 220,
    height: 162,
  },
  welcomeBlock: {
    alignItems: "center",
    paddingHorizontal: 18,
    marginBottom: 12,
    gap: 1,
  },
  welcomeHi: {
    color: t.text,
    fontSize: 24,
    fontWeight: "800",
    textAlign: "center",
    letterSpacing: 0.2,
    marginBottom: 2,
  },
  welcomeLead: {
    color: t.text,
    fontSize: 15,
    fontWeight: "500",
    textAlign: "center",
    lineHeight: 20,
  },
  welcomeBrand: {
    color: t.text,
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 5,
  },
  welcomeSub: {
    color: t.muted,
    fontSize: 12.5,
    fontWeight: "400",
    textAlign: "center",
    lineHeight: 18,
    maxWidth: 280,
  },
  suggestions: {
    width: "100%",
    gap: 8,
    paddingHorizontal: 2,
  },
  suggestionPress: {
    width: "100%",
  },
  suggestion: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: t.border,
    paddingLeft: 8,
    paddingRight: 16,
    paddingVertical: 6,
    minHeight: 58,
    overflow: "hidden",
    ...Platform.select({
      ios: {
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.35,
        shadowRadius: 12,
      },
      android: { elevation: 3 },
      default: {},
    }),
  },
  suggestionIconGlow: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  suggestionIcon: {
    width: 40,
    height: 40,
  },
  suggestionText: {
    flex: 1,
    color: t.text,
    fontSize: 13.5,
    fontWeight: "600",
    lineHeight: 18,
  },
  messageBlock: {
    marginBottom: 16,
    gap: 12,
  },
  bubble: {
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 11,
    maxWidth: "86%",
  },
  bubbleUser: {
    alignSelf: "flex-end",
    backgroundColor: ORANGE,
    borderBottomRightRadius: 6,
  },
  bubbleBot: {
    alignSelf: "flex-start",
    backgroundColor: t.bubbleBot,
    borderWidth: 1,
    borderColor: t.bubbleBotBorder,
    borderBottomLeftRadius: 6,
  },
  bubbleText: { fontSize: 14.5, lineHeight: 21, fontWeight: "500" },
  catalogBlock: { gap: 10 },
  catalogHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 2,
  },
  catalogLabel: {
    color: t.text,
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.3,
    textTransform: "uppercase",
  },
  catalogCount: { color: t.muted, fontSize: 12, fontWeight: "600" },
  catalogRail: {
    gap: 12,
    paddingRight: 8,
    paddingBottom: 2,
  },
  productTile: {
    width: 156,
    borderRadius: 20,
    backgroundColor: t.tile,
    borderWidth: 1,
    borderColor: t.tileBorder,
    overflow: "hidden",
    paddingBottom: 10,
  },
  productMedia: {
    width: "100%",
    height: 148,
    backgroundColor: t.tileMedia,
  },
  productImg: { width: "100%", height: "100%" },
  productImgEmpty: {
    alignItems: "center",
    justifyContent: "center",
  },
  productShade: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 56,
  },
  pricePill: {
    position: "absolute",
    left: 10,
    bottom: 10,
    backgroundColor: "rgba(5,8,13,0.78)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: "rgba(0,214,165,0.35)",
  },
  pricePillText: {
    color: "#00D6A5",
    fontSize: 12,
    fontWeight: "800",
  },
  productTitle: {
    color: t.text,
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 17,
    paddingHorizontal: 10,
    paddingTop: 8,
    minHeight: 42,
  },
  productCta: {
    marginTop: 4,
    marginHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  productCtaText: {
    color: ORANGE,
    fontSize: 12,
    fontWeight: "800",
  },
  linkRail: {
    gap: 8,
    paddingRight: 8,
  },
  linkChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: t.chip,
    borderRadius: 999,
    paddingVertical: 8,
    paddingLeft: 8,
    paddingRight: 14,
    borderWidth: 1,
    borderColor: t.tileBorder,
    maxWidth: 200,
  },
  linkIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(255,90,31,0.12)",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  linkAvatar: { width: 28, height: 28 },
  linkChipText: {
    flexShrink: 1,
    color: t.text,
    fontSize: 13,
    fontWeight: "600",
  },
  headerId: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  headerAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: t.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  headerAvatarImg: { width: 32, height: 32 },
  onlineDot: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#00D6A5",
    borderWidth: 2,
    borderColor: t.bg,
  },
  status: { color: "#00D6A5", fontSize: 11, fontWeight: "700", marginTop: 1 },
  contextCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    alignSelf: "stretch",
    marginTop: 14,
    padding: 12,
    borderRadius: 14,
    backgroundColor: "rgba(255,90,31,0.1)",
    borderWidth: 1,
    borderColor: "rgba(255,90,31,0.3)",
  },
  contextText: { flex: 1, color: t.text, fontSize: 13, fontWeight: "600" },
  // Questions proposées : toujours 2 par ligne, même largeur. La largeur ne
  // dépend plus de la mesure du texte (police constructeur, Android ≤ 11) :
  // une question longue passe sur 2 lignes dans sa case au lieu de pousser
  // les autres à la ligne.
  topicWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 14,
    marginBottom: 6,
    alignSelf: "stretch",
  },
  topicChip: {
    flexBasis: "40%",
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    minHeight: 44,
    justifyContent: "center",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: t.border,
    backgroundColor: t.surface,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  topicText: { color: t.text, fontSize: 13, lineHeight: 17, fontWeight: "700", textAlign: "center" },
  followWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignSelf: "stretch" },
  followChip: {
    flexBasis: "40%",
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    minHeight: 40,
    justifyContent: "center",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,90,31,0.45)",
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  followText: { color: ORANGE, fontSize: 13, lineHeight: 17, fontWeight: "700", textAlign: "center" },
  typingBubble: {
    flexDirection: "row",
    gap: 5,
    alignItems: "center",
    alignSelf: "flex-start",
    paddingVertical: 14,
    marginBottom: 12,
  },
  typingDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: t.muted },
  typing: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 18,
    paddingBottom: 6,
  },
  typingText: { color: t.muted, fontSize: 12 },
  composer: {
    paddingHorizontal: 14,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: t.border,
    backgroundColor: t.bg,
  },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: t.surface,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: t.border,
    paddingLeft: 18,
    paddingRight: 5,
    paddingVertical: 5,
    minHeight: 54,
    gap: 10,
  },
  input: {
    flex: 1,
    paddingVertical: Platform.OS === "ios" ? 11 : 9,
    color: t.text,
    fontSize: 15,
    fontWeight: "500",
  },
  sendHit: {
    borderRadius: 21,
  },
  send: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    ...Platform.select({
      ios: {
        shadowColor: ORANGE,
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.55,
        shadowRadius: 7,
      },
      android: { elevation: 5 },
      default: {},
    }),
  },
  /** Avion papier légèrement penché comme sur la maquette. */
  sendIcon: {
    marginLeft: 2,
    transform: [{ rotate: "-12deg" }],
  },
});

const STYLES = {
  light: makeStyles(AI_TOKENS.light),
  dark: makeStyles(AI_TOKENS.dark),
};

function useAiTheme() {
  const theme = usePrefs((state) => state.theme);
  return { styles: STYLES[theme], t: AI_TOKENS[theme] };
}
