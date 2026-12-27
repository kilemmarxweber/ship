import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ReelCover, ReelVideo } from "@/components/feed/ReelVideo";
import { Modal } from "@/components/ui/Modal";
import { isVideoUrl, mediaUrl } from "@/src/api";
import { videoPoster } from "@/src/media";
import { kvGet, kvSet } from "@/src/offline/db";
import { colors } from "@/src/theme";
import type { GrowthStory } from "@/src/types";

/** Durée d'une story photo (comme un statut WhatsApp). */
const PHOTO_MS = 6000;
/** Plafond d'une story vidéo ; la fin de la vidéo passe à la suivante. */
const VIDEO_MS = 15000;
const SWIPE_PX = 50;
const NOTICE_KEY = "storyAutoplayNoticeSeen";

/** Marque l'instant d'un glissement (appelé depuis les gestes, hors rendu). */
function markNow(value: SharedValue<number>) {
  value.set(Date.now());
}

function sinceMs(value: SharedValue<number>) {
  return Date.now() - value.get();
}

type Cta = { label: string; run: () => void } | null;

/** Auteur affiché en en-tête (stories vendeur). Absent = stories partenaires. */
export type StoryAuthor = {
  name: string;
  logoUrl?: string | null;
  /** Vendeur connecté : peut retirer ou ajouter des stories. */
  canManage?: boolean;
  onAdd?: () => void;
  onDelete?: (storyId: string) => void;
  /** Visiteur : signaler la story (Google Play, contenus publiés). */
  onReport?: (storyId: string) => void;
};

function timeAgo(iso: string | null | undefined) {
  if (!iso) return null;
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return null;
  const minutes = Math.max(0, Math.round(ms / 60000));
  if (minutes < 1) return "à l’instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  return `il y a ${Math.floor(hours / 24)} j`;
}

function storyCta(story: GrowthStory, close: () => void): Cta {
  if (story.productId) {
    const id = story.productId;
    return {
      label: "Voir le produit",
      run: () => {
        close();
        router.push({ pathname: "/product/[id]", params: { id } });
      },
    };
  }
  const raw = story.ctaUrl?.trim();
  // Ancien lien « /discover » : Découvrir est l'onglet /boutique.
  const url = raw === "/discover" ? "/boutique" : raw;
  if (url?.startsWith("/")) {
    return {
      label: "Découvrir",
      run: () => {
        close();
        router.push(url as Href);
      },
    };
  }
  if (url && /^https?:\/\/\S+$/i.test(url)) {
    return {
      label: "Ouvrir le lien",
      run: () => void Linking.openURL(url).catch(() => undefined),
    };
  }
  return null; // lien absent ou invalide : pas de bouton trompeur
}

/**
 * Stories en plein écran (partenaires, ou celles d'une seule boutique quand
 * `author` est fourni), type statut WhatsApp / story Facebook :
 * lecture automatique en boucle, barres de progression, navigation
 * horizontale uniquement (glisser ou toucher gauche / droite).
 */
export function StoryViewer({
  stories,
  startIndex,
  onClose,
  author,
}: {
  stories: GrowthStory[];
  /** null = fermé. */
  startIndex: number | null;
  onClose: () => void;
  author?: StoryAuthor;
}) {
  return (
    <Modal
      visible={startIndex !== null}
      animationType="fade"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      {startIndex !== null && stories.length > 0 ? (
        <StoryPlayer
          key={startIndex}
          stories={stories}
          startIndex={Math.min(startIndex, stories.length - 1)}
          onClose={onClose}
          author={author}
        />
      ) : null}
    </Modal>
  );
}

function StoryPlayer({
  stories,
  startIndex,
  onClose,
  author,
}: {
  stories: GrowthStory[];
  startIndex: number;
  onClose: () => void;
  author?: StoryAuthor;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // `cycle` relance aussi la lecture quand une seule story boucle sur elle-même.
  const [{ index: rawIndex, cycle }, setPos] = useState({
    index: startIndex,
    cycle: 0,
  });
  // Une story retirée raccourcit la liste : rester dans les bornes.
  const index = Math.min(rawIndex, Math.max(0, stories.length - 1));
  const [held, setHeld] = useState(false);
  // Avertissement affiché une seule fois : la lecture attend qu'il soit lu.
  const [notice, setNotice] = useState(() => kvGet(NOTICE_KEY) !== "1");
  const progress = useSharedValue(0);
  /** Heure du dernier glissement : le relâchement ne compte pas comme un toucher. */
  const swipedAt = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Temps déjà lu de la story en cours (reprise après une pause). */
  const elapsed = useRef({ cycle: -1, ms: 0 });

  const story = stories[index];
  const uri = story?.mediaUrl
    ? (mediaUrl(story.mediaUrl) ?? story.mediaUrl)
    : null;
  const video = Boolean(uri && isVideoUrl(uri));
  const duration = video ? VIDEO_MS : PHOTO_MS;
  const paused = held || notice;

  // Boucle : après la dernière on revient à la première, et inversement.
  const go = useCallback(
    (direction: 1 | -1) => {
      progress.set(0);
      setPos((current) => ({
        index: (current.index + direction + stories.length) % stories.length,
        cycle: current.cycle + 1,
      }));
    },
    [progress, stories.length],
  );

  // Minuterie de lecture : repart du temps déjà écoulé après une pause.
  useEffect(() => {
    if (elapsed.current.cycle !== cycle) elapsed.current = { cycle, ms: 0 };
    if (paused) return;
    const remaining = Math.max(0, duration - elapsed.current.ms);
    const startedAt = Date.now();
    progress.set(withTiming(1, { duration: remaining, easing: Easing.linear }));
    timer.current = setTimeout(() => go(1), remaining);
    return () => {
      if (timer.current) clearTimeout(timer.current);
      cancelAnimation(progress);
      if (elapsed.current.cycle === cycle) {
        elapsed.current.ms += Date.now() - startedAt;
      }
    };
  }, [cycle, duration, go, paused, progress]);

  // Web : flèches gauche / droite et Échap.
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") go(1);
      else if (event.key === "ArrowLeft") go(-1);
      else if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, onClose]);

  const swipe = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-15, 15])
    .failOffsetY([-30, 30])
    .onStart(() => {
      markNow(swipedAt);
    })
    .onEnd((event) => {
      markNow(swipedAt);
      if (event.translationX <= -SWIPE_PX) go(1);
      else if (event.translationX >= SWIPE_PX) go(-1);
    });

  function closeNotice() {
    kvSet(NOTICE_KEY, "1");
    setNotice(false);
  }

  if (!story) return null;
  const cta = storyCta(story, onClose);
  const authorLogo = author?.logoUrl
    ? (mediaUrl(author.logoUrl) ?? author.logoUrl)
    : null;
  const ago = timeAgo(story.createdAt);

  return (
    <GestureDetector gesture={swipe}>
      <View style={[styles.root, { width, height }]}>
        {uri ? (
          video ? (
            <>
              <ReelCover uri={videoPoster(uri)} />
              <ReelVideo
                key={`${story.id}:${cycle}`}
                uri={uri}
                playing={!paused}
                muted={false}
                loop={false}
                onEnded={() => go(1)}
              />
            </>
          ) : (
            <ReelCover key={story.id} uri={uri} />
          )
        ) : (
          <LinearGradient
            colors={[colors.emerald, "#0B3D2A"]}
            style={StyleSheet.absoluteFill}
          />
        )}
        <LinearGradient
          colors={[
            "rgba(0,0,0,0.55)",
            "transparent",
            "transparent",
            "rgba(0,0,0,0.8)",
          ]}
          locations={[0, 0.25, 0.55, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        {/* Zones de toucher : gauche = précédente, droite = suivante, maintenir = pause. */}
        <Pressable
          style={StyleSheet.absoluteFill}
          delayLongPress={220}
          onLongPress={() => setHeld(true)}
          onPressOut={() => setHeld(false)}
          onPress={(event) => {
            if (sinceMs(swipedAt) < 400) return;
            go(event.nativeEvent.locationX < width / 3 ? -1 : 1);
          }}
          accessibilityRole="button"
          accessibilityLabel="Story suivante"
        />

        {/* En-tête : progression, retour, statut de lecture. */}
        <View
          style={[styles.top, { paddingTop: insets.top + 8 }]}
          pointerEvents="box-none"
        >
          <View style={styles.bars} pointerEvents="none">
            {stories.map((row, i) => (
              <ProgressBar
                key={row.id}
                state={i < index ? "done" : i === index ? "active" : "todo"}
                progress={progress}
              />
            ))}
          </View>
          <View style={styles.headRow}>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              style={styles.back}
              accessibilityRole="button"
              accessibilityLabel="Fermer les stories"
            >
              <Ionicons name="chevron-back" size={24} color="#fff" />
            </Pressable>
            <View style={styles.avatar}>
              {author ? (
                authorLogo ? (
                  <Image
                    source={{ uri: authorLogo }}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                  />
                ) : (
                  <Text style={styles.avatarLetter}>
                    {author.name.trim().slice(0, 1).toUpperCase() || "S"}
                  </Text>
                )
              ) : (
                <Ionicons name="megaphone" size={15} color="#fff" />
              )}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.headTitle} numberOfLines={1}>
                {author ? author.name : "Stories partenaires"}
              </Text>
              <Text style={styles.headSub} numberOfLines={1}>
                {author ? (ago ?? "Story") : "Sponsorisé"} · {index + 1}/
                {stories.length}
              </Text>
            </View>
            {author?.canManage && author.onAdd ? (
              <Pressable
                onPress={author.onAdd}
                hitSlop={8}
                style={styles.headBtn}
                accessibilityRole="button"
                accessibilityLabel="Ajouter une story"
              >
                <Ionicons name="add" size={20} color="#fff" />
              </Pressable>
            ) : null}
            {author?.canManage && author.onDelete ? (
              <Pressable
                onPress={() => author.onDelete?.(story.id)}
                hitSlop={8}
                style={styles.headBtn}
                accessibilityRole="button"
                accessibilityLabel="Retirer cette story"
              >
                <Ionicons name="trash-outline" size={18} color="#fff" />
              </Pressable>
            ) : null}
            {!author?.canManage && author?.onReport ? (
              <Pressable
                onPress={() => author.onReport?.(story.id)}
                hitSlop={8}
                style={styles.headBtn}
                accessibilityRole="button"
                accessibilityLabel="Signaler cette story"
              >
                <Ionicons name="flag-outline" size={18} color="#fff" />
              </Pressable>
            ) : null}
            <View style={styles.autoPill}>
              <Ionicons
                name={paused ? "pause" : "play"}
                size={11}
                color="#fff"
              />
              <Text style={styles.autoText}>
                {paused ? "En pause" : "Lecture auto"}
              </Text>
            </View>
          </View>
        </View>

        {/* Contenu de la story. */}
        <View
          style={[styles.bottom, { paddingBottom: insets.bottom + 18 }]}
          pointerEvents="box-none"
        >
          {story.category ? (
            <View style={styles.tag}>
              <Text style={styles.tagText}>{story.category}</Text>
            </View>
          ) : null}
          {story.title ? (
            <Text style={styles.title} numberOfLines={3}>
              {story.title}
            </Text>
          ) : null}
          {story.body ? (
            <Text style={styles.body} numberOfLines={4}>
              {story.body}
            </Text>
          ) : null}
          {cta ? (
            <Pressable
              onPress={cta.run}
              style={styles.cta}
              accessibilityRole="button"
            >
              <Text style={styles.ctaText}>{cta.label}</Text>
              <Ionicons name="arrow-forward" size={18} color="#0B2A1E" />
            </Pressable>
          ) : null}
          <Text style={styles.help} pointerEvents="none">
            Glisse ← → pour changer · maintiens pour mettre en pause
          </Text>
        </View>

        {notice ? (
          <View style={styles.noticeWrap}>
            <View style={styles.notice}>
              <View style={styles.noticeIcon}>
                <Ionicons name="play-circle" size={30} color={colors.emerald} />
              </View>
              <Text style={styles.noticeTitle}>Lecture automatique</Text>
              <Text style={styles.noticeText}>
                {author ? "Les stories" : "Les stories partenaires"} défilent
                toutes seules et en boucle, comme les statuts WhatsApp ou les
                stories Facebook. Le son des vidéos est activé.
              </Text>
              <View style={styles.noticeList}>
                <NoticeRow
                  icon="hand-right-outline"
                  text="Touche à droite : story suivante · à gauche : précédente"
                />
                <NoticeRow
                  icon="swap-horizontal"
                  text="Glisse de droite à gauche pour avancer"
                />
                <NoticeRow
                  icon="pause-circle-outline"
                  text="Maintiens le doigt pour mettre en pause"
                />
                {author ? null : (
                  <NoticeRow
                    icon="megaphone-outline"
                    text="Contenu sponsorisé par nos partenaires"
                  />
                )}
              </View>
              <Pressable
                onPress={closeNotice}
                style={styles.noticeBtn}
                accessibilityRole="button"
              >
                <Text style={styles.noticeBtnText}>J’ai compris, lancer</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>
    </GestureDetector>
  );
}

function NoticeRow({
  icon,
  text,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
}) {
  return (
    <View style={styles.noticeRow}>
      <Ionicons name={icon} size={18} color={colors.emerald} />
      <Text style={styles.noticeRowText}>{text}</Text>
    </View>
  );
}

function ProgressBar({
  state,
  progress,
}: {
  state: "done" | "active" | "todo";
  progress: SharedValue<number>;
}) {
  const fill = useAnimatedStyle(() => ({
    width: `${(state === "done" ? 1 : state === "active" ? progress.get() : 0) * 100}%`,
  }));
  return (
    <View style={styles.bar}>
      <Animated.View style={[styles.barFill, fill]} />
    </View>
  );
}

const shadow = {
  textShadowColor: "rgba(0,0,0,0.5)",
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 3,
} as const;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000", overflow: "hidden" },
  top: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 10,
    gap: 10,
  },
  bars: { flexDirection: "row", gap: 4 },
  bar: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.3)",
    overflow: "hidden",
  },
  barFill: { height: "100%", backgroundColor: "#fff" },
  headRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(0,0,0,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.emerald,
    borderWidth: 2,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarLetter: { color: "#fff", fontSize: 14, fontWeight: "900" },
  headBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(0,0,0,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  headTitle: { color: "#fff", fontSize: 14, fontWeight: "800", ...shadow },
  headSub: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 11,
    fontWeight: "600",
    ...shadow,
  },
  autoPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.4)",
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  autoText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  bottom: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 18,
    gap: 8,
  },
  tag: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(255,255,255,0.2)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  tagText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "800",
    textTransform: "capitalize",
  },
  title: {
    color: "#fff",
    fontSize: 26,
    fontWeight: "900",
    lineHeight: 31,
    ...shadow,
  },
  body: {
    color: "rgba(255,255,255,0.92)",
    fontSize: 15,
    lineHeight: 21,
    ...shadow,
  },
  cta: {
    marginTop: 6,
    height: 50,
    borderRadius: 16,
    backgroundColor: "#fff",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  ctaText: { color: "#0B2A1E", fontSize: 15, fontWeight: "900" },
  help: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 11,
    textAlign: "center",
    marginTop: 4,
  },
  noticeWrap: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
    padding: 22,
  },
  notice: {
    width: "100%",
    maxWidth: 380,
    backgroundColor: "#fff",
    borderRadius: 24,
    padding: 20,
    gap: 10,
  },
  noticeIcon: {
    alignSelf: "center",
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#E8F5EC",
    alignItems: "center",
    justifyContent: "center",
  },
  noticeTitle: {
    color: "#0F2A1C",
    fontSize: 19,
    fontWeight: "900",
    textAlign: "center",
  },
  noticeText: {
    color: "#4A5A52",
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
  },
  noticeList: { gap: 9, marginTop: 4 },
  noticeRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  noticeRowText: { flex: 1, color: "#1F2D27", fontSize: 13, fontWeight: "600" },
  noticeBtn: {
    marginTop: 8,
    height: 50,
    borderRadius: 16,
    backgroundColor: colors.emerald,
    alignItems: "center",
    justifyContent: "center",
  },
  noticeBtnText: { color: "#fff", fontSize: 15, fontWeight: "900" },
});
