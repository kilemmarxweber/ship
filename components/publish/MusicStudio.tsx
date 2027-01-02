import { Ionicons } from "@expo/vector-icons";
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from "expo-audio";
import { Image } from "expo-image";
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { MusicMixPanel } from "@/components/publish/MusicMixPanel";
import { OnlineMusicSection } from "@/components/publish/OnlineMusicSection";
import { Modal } from "@/components/ui/Modal";
import { SheetReduce } from "@/components/ui/SheetReduce";
import { api, apiUpload, isVideoUrl, mediaUrl } from "@/src/api";
import {
  archivePreviewUrl,
  AUDIO_INPUT_MAX_BYTES,
  clampSoundtrackStartMs,
  encodeSlideMotion,
  formatClipClock,
  isAudioLike,
  isVideoLike,
  LOCAL_SOUNDTRACK_ID,
  MONTAGE_MAX_MS,
  MOTION_LABELS,
  parseSlideMotion,
  playableFileUri,
  SLIDE_MOTIONS,
  slideshowWindow,
  VIDEO_INPUT_MAX_BYTES,
  viewerCountry,
  type CatalogTrack,
  type LocalSoundtrackClip,
  type OnlineTrackHit,
  type SlideMotion,
} from "@/src/soundtrack";
import {
  libraryFromClip,
  libraryFromHit,
  photoCategory,
  pickFreshSound,
  pushRecent,
  readFavorites,
  readPopular,
  readRecents,
  refreshPopularSounds,
  lastAutoSoundKey,
  rememberAutoSound,
  soundQueryForImage,
  suggestSounds,
  toggleFavorite,
  type LibrarySound,
} from "@/src/soundtrack-library";
import {
  fitsCategory,
  importedSound,
  libraryTrackById,
  libraryTrackSound,
  pickInstantSound,
  rankedForYou,
  readLibrary,
  syncSoundLibrary,
  type LibraryTrack,
} from "@/src/sound-library";
import { GENRE_CHIPS, GENRE_LABELS } from "@/src/sounds/genres";
import { usePrefs } from "@/src/prefs";
import { colors, HAIRLINE, palettes, type ThemeColors } from "@/src/theme";
import { showToast } from "@/src/toast";
import { appendUploadFile } from "@/src/upload-file";
import { useColors } from "@/src/use-colors";
import { friendlyError } from "@/src/errors";
import { DEFAULT_VIDEO_MIX, type VideoMixSettings } from "@/src/video-mix";

/**
 * expo-audio expose le volume comme propriété modifiable : on passe par une
 * fonction hors composant (le compilateur React interdit de muter une valeur
 * de hook dans un effet).
 */
function setPlayerVolume(player: { volume: number }, volume: number) {
  player.volume = volume;
}

/** « Musique » : musiques libres réelles (Openverse), morceau entier pour la vidéo. */
const SOUND_TABS = ["Pour toi", "Musique", "Tendances", "Favoris", "Récents"] as const;
type SoundTab = (typeof SOUND_TABS)[number];

/**
 * Son posé tout seul : s'il joue depuis moins de 6 s quand la photo est
 * lue, il est remplacé par un son plus adapté (personne n'y a touché).
 */
const AUTO_SWITCH_WINDOW_MS = 6_000;
/** Fondu d'entrée du son de fond : un changement de son reste doux. */
const BED_FADE_MS = 400;

/** Son libre trouvé en ligne (licence vérifiée par le serveur). */
type OnlineHit = {
  sourceKey: string;
  title: string;
  artist: string;
  previewUrl: string;
  creditUrl: string;
  license: string;
  genre: string | null;
  /** Album, s'il est connu (serveur récent). */
  album?: string | null;
};

/** Licence courte à afficher (« CC BY 3.0 ») à partir du crédit complet. */
function licenseOf(credit?: string | null) {
  return credit ? (credit.split(" · ").pop() ?? null) : null;
}

async function pickSoundtrackFile() {
  const DocumentPicker = await import("expo-document-picker");
  const result = await DocumentPicker.getDocumentAsync({
    type: ["audio/*", "video/*"],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.[0]?.uri) return null;
  return result.assets[0];
}

/** Styles du studio selon le thème clair / sombre (un jeu par thème). */
const STUDIO_STYLES = {
  light: makeStyles(palettes.light),
  dark: makeStyles(palettes.dark),
};

export function useStudioStyles() {
  return STUDIO_STYLES[usePrefs((state) => state.theme)];
}

function ClipPreview({
  uri,
  durationMs,
  startMs,
  onStartMs,
  onDurationMs,
  onPlaying,
  paused,
  autoPlay,
}: {
  uri: string;
  durationMs: number;
  startMs: number;
  onStartMs: (ms: number) => void;
  onDurationMs?: (ms: number) => void;
  onPlaying?: (playing: boolean) => void;
  paused?: boolean;
  autoPlay?: boolean;
}) {
  const c = useColors();
  const styles = useStudioStyles();
  const player = useAudioPlayer(playableFileUri(uri), {
    updateInterval: 200,
    downloadFirst: !uri.startsWith("http"),
  });
  const status = useAudioPlayerStatus(player);
  const barWidth = useRef(1);
  const playGen = useRef(0);
  const startRef = useRef(0);
  const loadedMs = Math.round((status.duration || 0) * 1000);
  const total = Math.max(1000, loadedMs > 400 ? loadedMs : durationMs);
  const clipMs = Math.min(MONTAGE_MAX_MS, total);
  const maxStart = Math.max(0, total - clipMs);
  const start = clampSoundtrackStartMs(startMs, total);
  const end = start + clipMs;
  const leftPct = (start / total) * 100;
  const widthPct = (clipMs / total) * 100;
  const playheadPct =
    total > 0 ? ((status.currentTime * 1000) / total) * 100 : 0;

  useEffect(() => {
    if (loadedMs > 400) onDurationMs?.(loadedMs);
  }, [loadedMs, onDurationMs]);

  useEffect(() => {
    onPlaying?.(status.playing);
  }, [onPlaying, status.playing]);

  useEffect(() => {
    if (paused && status.playing) player.pause();
  }, [paused, player, status.playing]);

  const ready = status.isLoaded && loadedMs > 400;

  // Début d'extrait courant, lu au moment de lancer la lecture.
  useEffect(() => {
    startRef.current = start;
  }, [start]);

  useEffect(() => {
    if (!autoPlay) {
      playGen.current += 1;
      try {
        player.pause();
      } catch {
        /* released */
      }
      return;
    }
    if (paused || !ready) {
      if (paused) {
        playGen.current += 1;
        try {
          player.pause();
        } catch {
          /* released */
        }
      }
      return;
    }
    const gen = playGen.current + 1;
    playGen.current = gen;
    const from = startRef.current / 1000;
    setPlayerVolume(player, 0.8);
    void player.seekTo(from).then(() => {
      if (playGen.current !== gen) return;
      player.play();
    });
    return () => {
      playGen.current += 1;
    };
  }, [autoPlay, paused, player, ready]);

  useEffect(() => {
    const current = player;
    return () => {
      playGen.current += 1;
      try {
        current.pause();
      } catch {
        /* released */
      }
    };
  }, [player]);

  useEffect(() => {
    if (!status.playing) return;
    const from = start / 1000;
    const to = end / 1000;
    if (status.currentTime >= to - 0.05) {
      void player.seekTo(from);
    }
  }, [end, player, start, status.currentTime, status.playing]);

  function applyStart(next: number) {
    const clamped = clampSoundtrackStartMs(next, total);
    onStartMs(clamped);
    if (status.playing) void player.seekTo(clamped / 1000);
  }

  function seekFromX(x: number) {
    const ratio = Math.max(0, Math.min(1, x / barWidth.current));
    applyStart(ratio * maxStart);
  }

  async function toggle() {
    if (status.playing) {
      player.pause();
      return;
    }
    if (!status.isLoaded) {
      showToast("Chargement du son… patiente une seconde", "info");
    }
    setPlayerVolume(player, 0.8);
    await player.seekTo(start / 1000);
    player.play();
  }

  return (
    <View style={styles.clipBox}>
      <View style={styles.clipHead}>
        <Text style={styles.clipTitle}>Couper l’extrait (1 min)</Text>
        <Text style={styles.clipClock}>
          {formatClipClock(start)} → {formatClipClock(end)}
        </Text>
      </View>
      <Text style={styles.hint}>
        Fais glisser pour choisir la minute jouée. Écoute avant de publier.
      </Text>
      <Pressable
        style={styles.barHit}
        onLayout={(e) => {
          barWidth.current = Math.max(1, e.nativeEvent.layout.width);
        }}
        onPress={(e) => seekFromX(e.nativeEvent.locationX)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderMove={(e) => seekFromX(e.nativeEvent.locationX)}
      >
        <View style={styles.barTrack}>
          <View
            style={[
              styles.barWindow,
              { left: `${leftPct}%`, width: `${widthPct}%` },
            ]}
          />
          <View style={[styles.playhead, { left: `${playheadPct}%` }]} />
        </View>
      </Pressable>
      <View style={styles.cutRow}>
        <Pressable
          style={styles.nudge}
          onPress={() => applyStart(start - 5000)}
          disabled={maxStart <= 0}
        >
          <Text style={styles.nudgeText}>−5 s</Text>
        </Pressable>
        <Text style={styles.cutMeta}>
          {loadedMs > 400
            ? `Piste ${formatClipClock(total)}`
            : "Lecture de la durée…"}
        </Text>
        <Pressable
          style={styles.nudge}
          onPress={() => applyStart(start + 5000)}
          disabled={maxStart <= 0}
        >
          <Text style={styles.nudgeText}>+5 s</Text>
        </Pressable>
      </View>
      <Pressable
        style={[styles.playBtn, !status.isLoaded && { opacity: 0.75 }]}
        onPress={() => void toggle()}
      >
        {!status.isLoaded && !status.playing ? (
          <ActivityIndicator color={c.primaryForeground} />
        ) : (
          <Ionicons
            name={status.playing ? "pause" : "play"}
            size={16}
            color={c.primaryForeground}
          />
        )}
        <Text style={styles.playText}>
          {status.playing
            ? "Pause"
            : status.isLoaded
              ? "Écouter l’extrait"
              : "Chargement du son"}
        </Text>
      </Pressable>
    </View>
  );
}

function HitPreview({ uri }: { uri: string }) {
  const c = useColors();
  const styles = useStudioStyles();
  const player = useAudioPlayer(uri, {
    updateInterval: 400,
    downloadFirst: false,
  });
  const status = useAudioPlayerStatus(player);

  useEffect(() => {
    void setAudioModeAsync({
      playsInSilentMode: true,
      interruptionMode: "mixWithOthers",
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!status.isLoaded) return;
    setPlayerVolume(player, 0.8);
    player.play();
  }, [player, status.isLoaded]);

  useEffect(() => {
    return () => {
      try {
        player.pause();
      } catch {
        /* released */
      }
    };
  }, [player]);

  return (
    <View style={styles.hitPlay}>
      {status.isLoaded ? (
        <Ionicons name="pause" size={16} color={c.primary} />
      ) : (
        <ActivityIndicator color={c.primary} />
      )}
    </View>
  );
}

function KenImage({
  uri,
  motion,
  slotMs,
}: {
  uri: string;
  motion?: SlideMotion;
  slotMs: number;
}) {
  const styles = useStudioStyles();
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = 0;
    if (!motion) return;
    t.value = withRepeat(
      withTiming(1, {
        duration: Math.max(800, slotMs),
        easing: Easing.inOut(Easing.quad),
      }),
      -1,
      true,
    );
  }, [motion, slotMs, t, uri]);

  const style = useAnimatedStyle(() => {
    if (motion === "zoom-in") {
      return { transform: [{ scale: 1 + t.value * 0.12 }] };
    }
    if (motion === "zoom-out") {
      return { transform: [{ scale: 1.12 - t.value * 0.12 }] };
    }
    if (motion === "pan-left") {
      return {
        transform: [{ scale: 1.12 }, { translateX: 16 - t.value * 32 }],
      };
    }
    if (motion === "pan-right") {
      return {
        transform: [{ scale: 1.12 }, { translateX: t.value * 32 - 16 }],
      };
    }
    if (motion === "pan-up") {
      return {
        transform: [{ scale: 1.12 }, { translateY: 16 - t.value * 32 }],
      };
    }
    return { transform: [{ scale: 1 }] };
  });

  return (
    <Animated.View style={[styles.kenFill, style]}>
      <Image source={{ uri }} style={styles.kenFill} contentFit="cover" />
    </Animated.View>
  );
}

function MontageSlides({
  images,
  motions,
  onMotions,
  playing,
}: {
  images: string[];
  motions: string[];
  onMotions: (next: string[]) => void;
  playing: boolean;
}) {
  const c = useColors();
  const styles = useStudioStyles();
  const list = images.slice(0, 12);
  const [picked, setPicked] = useState(0);
  const [liveState, setLiveState] = useState({ key: "", index: 0 });
  const count = list.length;
  const liveKey = `${playing}:${count}`;
  const live = liveState.key === liveKey ? liveState.index : 0;
  const index = playing ? live : picked;
  const src = list[index] ?? list[0];
  const videoSlide = src ? isVideoUrl(src) : false;
  const motion = videoSlide ? undefined : parseSlideMotion(motions[index]);
  const win = slideshowWindow(index, count);

  useEffect(() => {
    if (!playing || count <= 1) return;
    const slot = slideshowWindow(0, count).slot;
    const timer = setInterval(() => {
      setLiveState((current) => {
        const index = current.key === liveKey ? current.index : 0;
        return { key: liveKey, index: (index + 1) % count };
      });
    }, slot);
    return () => clearInterval(timer);
  }, [playing, count, liveKey]);

  function cycleMotion(i: number) {
    const url = list[i];
    if (!url || isVideoUrl(url)) return;
    const current = parseSlideMotion(motions[i]);
    const copy = list.map((_, idx) => motions[idx] ?? "");
    if (!current) {
      copy[i] = encodeSlideMotion(SLIDE_MOTIONS[0]!);
    } else {
      const at = SLIDE_MOTIONS.indexOf(current);
      copy[i] =
        at >= SLIDE_MOTIONS.length - 1
          ? ""
          : encodeSlideMotion(SLIDE_MOTIONS[at + 1]!);
    }
    onMotions(copy);
  }

  if (!src) return null;

  return (
    <View style={styles.clipBox}>
      <Text style={styles.clipTitle}>Images sur 1 minute</Text>
      <Text style={styles.hint}>
        Les photos défilent sur la minute de son. Une vidéo déjà filmée n’est
        pas animée.
      </Text>
      <View style={styles.kenFrame}>
        <KenImage
          uri={mediaUrl(src) ?? src}
          motion={playing ? motion : motion}
          slotMs={win.slot}
        />
        <View style={styles.kenBadge}>
          <Text style={styles.kenBadgeText}>
            {formatClipClock(win.start)} → {formatClipClock(win.end)}
          </Text>
        </View>
      </View>
      <ScrollView
        horizontal
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.slideRow}
      >
        {list.map((url, i) => {
          const range = slideshowWindow(i, count);
          const active = i === index;
          return (
            <Pressable
              key={`${url}-${i}`}
              onPress={() => setPicked(i)}
              style={[styles.slideThumb, active && styles.slideThumbOn]}
            >
              <Image
                source={{ uri: mediaUrl(url) ?? url }}
                style={styles.slideImg}
                contentFit="cover"
              />
              <Text style={styles.slideTime}>{formatClipClock(range.end)}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Pressable
        style={[styles.importBtn, videoSlide && { opacity: 0.45 }]}
        disabled={videoSlide}
        onPress={() => cycleMotion(index)}
      >
        <Ionicons name="sparkles-outline" size={16} color={c.text} />
        <Text style={styles.importText}>
          {videoSlide
            ? "Vidéo inchangée"
            : motion
              ? `Animation : ${MOTION_LABELS[motion]}`
              : "Animation : aucune"}
        </Text>
      </Pressable>
    </View>
  );
}

/** Lecture de fond hors sheet — images seules, son déjà choisi. */
function StudioBedPlayer({
  uri,
  startMs,
  durationMs,
}: {
  uri: string;
  startMs: number;
  durationMs: number;
}) {
  const player = useAudioPlayer(playableFileUri(uri), {
    updateInterval: 250,
    downloadFirst: !uri.startsWith("http"),
  });
  const status = useAudioPlayerStatus(player);
  const loadedMs = Math.round((status.duration || 0) * 1000);
  const total = Math.max(1000, loadedMs > 400 ? loadedMs : durationMs);
  const clipMs = Math.min(MONTAGE_MAX_MS, total);
  const start = clampSoundtrackStartMs(startMs, total);
  const end = start + clipMs;
  const ready = status.isLoaded && (loadedMs > 400 || durationMs > 400);
  const gen = useRef(0);

  useEffect(() => {
    void setAudioModeAsync({
      playsInSilentMode: true,
      interruptionMode: "mixWithOthers",
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const token = gen.current + 1;
    gen.current = token;
    let fade: ReturnType<typeof setInterval> | null = null;
    setPlayerVolume(player, 0);
    void player.seekTo(start / 1000).then(() => {
      if (gen.current !== token) return;
      player.play();
      // Fondu d'entrée : un son qui en remplace un autre arrive en douceur.
      const began = Date.now();
      fade = setInterval(() => {
        const k = Math.min(1, (Date.now() - began) / BED_FADE_MS);
        try {
          setPlayerVolume(player, 0.75 * k);
        } catch {
          /* released */
        }
        if (k >= 1 && fade) clearInterval(fade);
      }, 40);
    });
    return () => {
      gen.current += 1;
      if (fade) clearInterval(fade);
      try {
        player.pause();
      } catch {
        /* released */
      }
    };
  }, [player, ready, start, uri]);

  useEffect(() => {
    if (!status.playing) return;
    if (status.currentTime >= end / 1000 - 0.05) {
      void player.seekTo(start / 1000);
    }
  }, [end, player, start, status.currentTime, status.playing]);

  return null;
}

export type MusicStudioHandle = {
  open: () => void;
  close: () => void;
};

export const MusicStudio = forwardRef<
  MusicStudioHandle,
  {
    productTitle?: string;
    images: string[];
    soundtrackId: string | null;
    onSoundtrackId: (id: string | null) => void;
    startMs: number;
    onStartMs: (ms: number) => void;
    localClip: LocalSoundtrackClip | null;
    onLocalClip: (clip: LocalSoundtrackClip | null) => void;
    imageMotions: string[];
    onImageMotions: (next: string[]) => void;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    hideEntry?: boolean;
    storyChrome?: boolean;
    onTrackLabel?: (label: string | null) => void;
    /** Autoplay hors sheet quand le studio n’a que des images. */
    bedAutoPlay?: boolean;
    /**
     * Son posé automatiquement selon la photo (création). Désactivé en
     * modification : le vendeur choisit lui-même d'ajouter un son.
     */
    autoPick?: boolean;
    /** Son déjà attaché à l'article (modification). */
    currentTrack?: {
      id: string;
      title?: string | null;
      audioUrl: string;
      durationMs?: number | null;
    } | null;
    /**
     * Article « vidéo seulement » : vidéo (adresse lisible) sur laquelle la
     * musique sera mixée, et réglages du mixage (volumes, fondus).
     */
    mixVideoUri?: string | null;
    videoMix?: VideoMixSettings | null;
    onVideoMix?: (next: VideoMixSettings) => void;
    /** Musique choisie (adresse lisible et durée), pour l'aperçu du canevas. */
    onSelectedMusic?: (music: { uri: string; durationMs: number } | null) => void;
  }
>(function MusicStudio(
  {
    productTitle,
    images,
    soundtrackId,
    onSoundtrackId,
    startMs,
    onStartMs,
    localClip,
    onLocalClip,
    imageMotions,
    onImageMotions,
    open: openProp,
    onOpenChange,
    hideEntry = false,
    storyChrome = false,
    onTrackLabel,
    bedAutoPlay = false,
    autoPick = true,
    currentTrack = null,
    mixVideoUri = null,
    videoMix = null,
    onVideoMix,
    onSelectedMusic,
  },
  ref,
) {
  const fenetre = useFenetre();
  const c = useColors();
  const styles = useStudioStyles();
  const insets = useSafeAreaInsets();
  const [internalOpen, setInternalOpen] = useState(false);
  const controlled = openProp !== undefined;
  const open = controlled ? Boolean(openProp) : internalOpen;

  function setOpen(next: boolean) {
    if (!controlled) setInternalOpen(next);
    onOpenChange?.(next);
  }

  useImperativeHandle(ref, () => ({
    open: () => setOpen(true),
    close: () => setOpen(false),
  }));
  const [suggestions, setSuggestions] = useState<OnlineTrackHit[]>([]);
  /** Requête dont les suggestions sont arrivées (chargement = clé différente). */
  const [suggestedKey, setSuggestedKey] = useState<string | null>(null);
  const [soundTab, setSoundTab] = useState<SoundTab>("Pour toi");
  const [popular, setPopular] = useState<LibrarySound[]>(() => readPopular());
  /** Bibliothèque Kuetu Shop (cache SQLite), base de « Pour toi ». */
  const [library, setLibrary] = useState<LibraryTrack[]>(() => readLibrary());
  /** Catégorie lue sur la photo principale (Mode, Beauté…). */
  const [photoCat, setPhotoCat] = useState<string | null>(null);
  const [genreChip, setGenreChip] = useState<string | null>(null);
  const [libHits, setLibHits] = useState<LibraryTrack[]>([]);
  const [onlineHits, setOnlineHits] = useState<OnlineHit[]>([]);
  /** « Instrumental » : seulement des sons sans voix (filtre serveur). */
  const [instrumentalOnly, setInstrumentalOnly] = useState(false);
  /** Message quand la source en ligne n'a pas pu répondre (saturée, panne). */
  const [onlineNote, setOnlineNote] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<LibrarySound[]>(() =>
    readFavorites(),
  );
  const [recents, setRecents] = useState<LibrarySound[]>(() => readRecents());
  const [librarySound, setLibrarySound] = useState<LibrarySound | null>(null);
  const [searchDraft, setSearchDraft] = useState<{
    title: string;
    value: string;
  } | null>(null);
  const [searching, setSearching] = useState(false);
  const [hits, setHits] = useState<OnlineTrackHit[]>([]);
  const [fetchingId, setFetchingId] = useState<string | null>(null);
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [clipPlaying, setClipPlaying] = useState(false);
  const [playNonce, setPlayNonce] = useState(0);
  const openRef = useRef(false);
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  function requestPlay() {
    if (!openRef.current && !bedAutoPlay) return;
    setPlayNonce((n) => n + 1);
  }
  const searchQ =
    searchDraft?.title === (productTitle ?? "")
      ? searchDraft.value
      : (productTitle?.trim() ?? "");

  function setSearchQ(value: string) {
    setSearchDraft({ title: productTitle ?? "", value });
  }

  const adoptLibraryRef = useRef<(sound: LibrarySound) => void>(() => {});
  /**
   * Retour dans le studio avec le son tiré au sort plus tôt : il reste
   * « automatique » (un nouvel import le re-tire), et les médias déjà là ne
   * comptent pas comme un import.
   */
  const [mountState] = useState(() => {
    const auto =
      autoPick && soundtrackId && lastAutoSoundKey() === `track:${soundtrackId}`
        ? libraryTrackById(soundtrackId)
        : null;
    return { auto, mediaAtMount: soundtrackId ? images : [] };
  });
  /** Médias déjà vus : un média nouveau = un import (nouveau tirage du son). */
  const seenMedia = useRef<Set<string> | null>(null);
  /** Un son déjà présent (article existant) ou choisi à la main : pas d'auto. */
  const userPicked = useRef(Boolean(soundtrackId) && !mountState.auto);
  /** Vrai pendant une pose automatique (ne compte pas comme choix manuel). */
  const autoAdopting = useRef(false);
  /** Photo pour laquelle le son automatique a été posé (non nul : un son auto a été posé). */
  const autoFor = useRef<string | null>(mountState.auto ? "retour" : null);
  const country = viewerCountry();
  const tasteQ = productTitle?.trim() || "afrobeats";

  useEffect(() => {
    if (!open) return;
    void setAudioModeAsync({
      playsInSilentMode: true,
      interruptionMode: "mixWithOthers",
    }).catch(() => undefined);
  }, [open]);

  /**
   * Dès que la page d'upload est visible : Populaire rafraîchi et
   * « Pour toi » préchargé, la feuille des sons s'ouvre déjà remplie.
   */
  useEffect(() => {
    let alive = true;
    void refreshPopularSounds()
      .then(() => {
        if (alive) setPopular(readPopular());
      })
      .catch(() => undefined);
    // Bibliothèque relue (10 min au plus) et sons probables préchargés.
    void syncSoundLibrary().then((tracks) => {
      if (alive) setLibrary(tracks);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    void suggestSounds(tasteQ, country).then((hits) => {
      if (alive) setSuggestions(hits);
    });
    return () => {
      alive = false;
    };
  }, [country, tasteQ]);

  /** L'utilisateur retire le son posé automatiquement : on respecte. */
  useEffect(() => {
    if (soundtrackId === null && autoFor.current) userPicked.current = true;
  }, [soundtrackId]);

  /** Son posé automatiquement en ce moment, et quand. */
  const autoTrack = useRef<LibraryTrack | null>(mountState.auto);
  const autoAt = useRef(0);
  /** Numéro du tirage en cours : un import plus récent annule l'ancien. */
  const autoRound = useRef(0);
  /** Dernière catégorie lue sur une photo (tirage instantané du prochain import). */
  const lastCategory = useRef<string | null>(null);
  /** Ambiance de secours (titre, pays) lue au moment voulu, sans relancer le choix. */
  const fallbackRef = useRef({ tasteQ, country });
  useEffect(() => {
    fallbackRef.current = { tasteQ, country };
  }, [country, tasteQ]);

  /**
   * Son automatique, tiré au sort à chaque article et à chaque import de
   * contenu (galerie ou caméra), tant que la personne n'a pas choisi :
   * 1. tout de suite, sans réseau, depuis la bibliothèque du téléphone,
   *    jamais le son déjà posé (un import change vraiment de son) ;
   * 2. la photo principale est lue en parallèle : si elle appelle une autre
   *    ambiance (dans les 6 premières secondes), un son plus adapté, lui
   *    aussi tiré au sort, le remplace.
   * Vidéo en couverture : elle garde son propre son. Média retiré, remis ou
   * déplacé : pas de nouveau tirage.
   */
  const coverStill = images[0] && !isVideoUrl(images[0]) ? images[0] : null;
  useEffect(() => {
    seenMedia.current ??= new Set(mountState.mediaAtMount);
    const seen = seenMedia.current;
    const added = images.filter((url) => !seen.has(url));
    for (const url of images) seen.add(url);
    if (!autoPick || !coverStill || userPicked.current || !added.length) return;
    autoFor.current = coverStill;
    const round = ++autoRound.current;
    // Un autre import est arrivé entre-temps : ce tirage ne compte plus.
    const stale = () => autoRound.current !== round;
    const previous = autoTrack.current;
    const exclude = previous ? [previous.id] : [];
    const adoptAuto = (track: LibraryTrack) => {
      // Même son (bibliothèque d'un seul son) : la lecture continue.
      if (autoTrack.current?.id === track.id) return;
      autoTrack.current = track;
      autoAt.current = Date.now();
      rememberAutoSound(`track:${track.id}`);
      autoAdopting.current = true;
      try {
        adoptLibraryRef.current(libraryTrackSound(track));
      } finally {
        autoAdopting.current = false;
      }
    };
    const instant = pickInstantSound({ category: lastCategory.current, exclude });
    if (instant) adoptAuto(instant);
    void (async () => {
      const [category, tracks] = await Promise.all([
        photoCategory(coverStill),
        instant ? Promise.resolve(null) : syncSoundLibrary(),
      ]);
      if (stale()) return;
      if (category) {
        setPhotoCat(category);
        lastCategory.current = category;
      }
      if (tracks) setLibrary(tracks);
      if (userPicked.current) return;
      const current = autoTrack.current;
      if (current && current !== previous) {
        // Tirage de cet import déjà posé : remplacé seulement s'il ne va pas
        // avec la photo, et seulement au début de l'écoute.
        if (!category || fitsCategory(current, category)) return;
        if (Date.now() - autoAt.current > AUTO_SWITCH_WINDOW_MS) return;
        const better = pickInstantSound({ category, exclude: [current.id, ...exclude] });
        if (better && fitsCategory(better, category)) adoptAuto(better);
        return;
      }
      const chosen = pickInstantSound({ category, exclude });
      if (chosen) {
        adoptAuto(chosen);
        return;
      }
      if (current) return;
      // Bibliothèque encore vide (premier lancement hors ligne) : ancien chemin.
      const { tasteQ: taste, country: where } = fallbackRef.current;
      const mood = await soundQueryForImage(coverStill);
      const hits = await suggestSounds(mood ?? taste, where);
      if (stale() || userPicked.current) return;
      if (!mood) await refreshPopularSounds().catch(() => undefined);
      if (stale() || userPicked.current) return;
      const choice =
        pickFreshSound(hits.map(libraryFromHit)) ??
        pickFreshSound(readPopular());
      if (!choice) return;
      rememberAutoSound(choice.key);
      autoAdopting.current = true;
      try {
        adoptLibraryRef.current(choice);
      } finally {
        autoAdopting.current = false;
      }
    })();
  }, [autoPick, coverStill, images, mountState]);

  // À chaque ouverture : listes relues (ajustement pendant le rendu,
  // recommandé par React plutôt qu'un setState dans un effet).
  const [seenOpen, setSeenOpen] = useState(open);
  if (seenOpen !== open) {
    setSeenOpen(open);
    if (open) {
      setPopular(readPopular());
      setFavorites(readFavorites());
      setRecents(readRecents());
    }
  }

  const suggestKey = `${country}|${tasteQ}`;
  const suggestActive = open && soundTab === "Pour toi";
  const suggesting = suggestActive && suggestedKey !== suggestKey;
  useEffect(() => {
    if (!suggestActive) return;
    let alive = true;
    void suggestSounds(tasteQ, country)
      .then((hits) => {
        if (alive) setSuggestions(hits);
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setSuggestedKey(suggestKey);
      });
    return () => {
      alive = false;
    };
  }, [country, suggestActive, suggestKey, tasteQ]);

  const selectedTrack = useMemo(() => {
    if (soundtrackId === LOCAL_SOUNDTRACK_ID && localClip) {
      return {
        id: LOCAL_SOUNDTRACK_ID,
        title: localClip.title,
        artist: "Temporaire — extrait à la publication",
        durationMs: localClip.durationMs,
        audioUrl: localClip.uri,
      };
    }
    if (
      librarySound?.soundtrackId &&
      soundtrackId === librarySound.soundtrackId
    ) {
      return {
        id: librarySound.soundtrackId,
        title: librarySound.title,
        artist: librarySound.artist,
        durationMs: librarySound.durationMs,
        audioUrl: librarySound.uri,
      };
    }
    if (currentTrack && soundtrackId === currentTrack.id) {
      return {
        id: currentTrack.id,
        title: currentTrack.title || "Son actuel",
        artist: "Son de l’article",
        // Durée inconnue : 1 min (la coupe reste utilisable).
        durationMs: currentTrack.durationMs || 60_000,
        audioUrl: currentTrack.audioUrl,
      };
    }
    return null;
  }, [currentTrack, librarySound, localClip, soundtrackId]);

  useEffect(() => {
    onTrackLabel?.(selectedTrack?.title ?? null);
  }, [onTrackLabel, selectedTrack?.title]);

  const previewUri = selectedTrack
    ? playableFileUri(
        mediaUrl(selectedTrack.audioUrl) ?? selectedTrack.audioUrl,
      )
    : null;

  function adoptLocal(clip: LocalSoundtrackClip) {
    if (!autoAdopting.current) userPicked.current = true;
    setLibrarySound(null);
    setPreviewKey(null);
    onLocalClip(clip);
    onSoundtrackId(LOCAL_SOUNDTRACK_ID);
    onStartMs(0);
    if (!autoAdopting.current) setRecents(pushRecent(libraryFromClip(clip)));
    requestPlay();
  }

  function adoptOnline(hit: OnlineTrackHit) {
    if (!autoAdopting.current) userPicked.current = true;
    const hook = hit.hookMs ?? 0;
    setLibrarySound(null);
    setPreviewKey(null);
    onLocalClip({
      uri: hit.previewUrl || archivePreviewUrl(hit.identifier, hit.file),
      title: hit.title,
      artist: hit.artist,
      fileName: hit.file,
      mimeType: "audio/mpeg",
      durationMs: MONTAGE_MAX_MS,
      hookMs: hook,
      remote: { identifier: hit.identifier, file: hit.file },
    });
    onSoundtrackId(LOCAL_SOUNDTRACK_ID);
    onStartMs(hook);
    if (!autoAdopting.current) setRecents(pushRecent(libraryFromHit(hit)));
    requestPlay();
  }

  function adoptLibrary(sound: LibrarySound) {
    if (!autoAdopting.current) userPicked.current = true;
    if (sound.remote && !sound.soundtrackId) {
      adoptOnline({
        identifier: sound.remote.identifier,
        title: sound.title,
        artist: sound.artist,
        file: sound.remote.file,
        previewUrl: sound.uri,
        hookMs: sound.hookMs,
      });
      return;
    }
    if (!sound.soundtrackId) {
      adoptLocal({
        uri: sound.uri,
        title: sound.title,
        artist: sound.artist,
        fileName: sound.title,
        mimeType: "audio/mpeg",
        durationMs: sound.durationMs,
        hookMs: sound.hookMs,
      });
      return;
    }
    setPreviewKey(null);
    setLibrarySound(sound);
    onLocalClip(null);
    onSoundtrackId(sound.soundtrackId);
    onStartMs(sound.hookMs);
    if (!autoAdopting.current) setRecents(pushRecent(sound));
    requestPlay();
  }
  // Dernière version de adoptLibrary pour le choix automatique (asynchrone).
  useEffect(() => {
    adoptLibraryRef.current = adoptLibrary;
  });

  function soundSelected(sound: LibrarySound) {
    if (sound.soundtrackId && soundtrackId === sound.soundtrackId) return true;
    if (
      sound.remote &&
      soundtrackId === LOCAL_SOUNDTRACK_ID &&
      localClip?.remote?.identifier === sound.remote.identifier &&
      localClip.remote.file === sound.remote.file
    ) {
      return true;
    }
    return (
      !sound.soundtrackId &&
      !sound.remote &&
      soundtrackId === LOCAL_SOUNDTRACK_ID &&
      localClip?.uri === sound.uri
    );
  }

  /** Recherche intelligente (serveur) : bout de titre, artiste, album, style, fautes tolérées. */
  async function searchOnline(instrumental = instrumentalOnly) {
    const q = searchQ.trim() || productTitle?.trim() || "";
    if (q.length < 2) {
      showToast("Indique un titre ou un style (ex. rumba, jazz)", "error");
      return;
    }
    setSearching(true);
    setPreviewKey(null);
    try {
      const data = await api<{
        tracks?: OnlineTrackHit[];
        library?: LibraryTrack[];
        online?: OnlineHit[];
        /** Absent sur un ancien serveur. */
        onlineStatus?: "ok" | "busy" | "unavailable";
        /** Rien pour le texte : sons des styles de la catégorie de la photo. */
        fallback?: { category: string; genres: string[] } | null;
        error?: string;
      }>(
        `/api/soundtracks/search?q=${encodeURIComponent(q)}${
          instrumental ? "&instrumental=1" : ""
        }${photoCat ? `&category=${encodeURIComponent(photoCat)}` : ""}`,
      );
      const lib = data.library ?? [];
      const online = (data.online ?? []).filter((hit) => hit.sourceKey && hit.previewUrl);
      // Ancien serveur : résultats au format archive.org seulement.
      const legacy = data.library || data.online ? [] : (data.tracks ?? []);
      const offline = data.onlineStatus === "busy" || data.onlineStatus === "unavailable";
      setLibHits(lib);
      setOnlineHits(online);
      setHits(legacy);
      // Recherche en ligne impossible : le dire, au lieu de « aucun son ».
      const offlineNote = offline
        ? data.onlineStatus === "busy"
          ? "Recherche en ligne saturée pour le moment : réessaie dans quelques minutes."
          : "Recherche en ligne indisponible pour le moment : réessaie plus tard."
        : null;
      // Suggestions : dire que ce ne sont pas des résultats pour le texte tapé.
      const fallbackNote = data.fallback
        ? `Rien pour « ${q} ». Sons ${data.fallback.genres.join(" et ")} proposés pour ta photo (${data.fallback.category}).`
        : null;
      setOnlineNote([fallbackNote, offlineNote].filter(Boolean).join(" ") || null);
      if (!lib.length && !online.length && !legacy.length) {
        showToast(
          offline
            ? "Recherche en ligne indisponible pour le moment — réessaie plus tard"
            : instrumental
              ? "Aucun instrumental libre trouvé — essaie un autre style"
              : "Aucun son libre trouvé — essaie un autre style",
          "info",
        );
      }
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Recherche impossible",
        "error",
      );
    } finally {
      setSearching(false);
    }
  }

  async function downloadOnlineHit(hit: OnlineTrackHit) {
    setFetchingId(hit.identifier);
    try {
      adoptOnline(hit);
      showToast("Extrait prêt — la minute part du passage choisi", "success");
    } catch (cause) {
      showToast(
        cause instanceof Error
          ? friendlyError(cause)
          : "Téléchargement impossible",
        "error",
      );
    } finally {
      setFetchingId(null);
    }
  }

  /**
   * Son libre trouvé en ligne : le serveur relit sa licence, le coupe à
   * 1 min au refrain et l'ajoute à la bibliothèque (une seule fois).
   */
  async function adoptOnlineSound(hit: OnlineHit) {
    setFetchingId(hit.sourceKey);
    setPreviewKey(null);
    try {
      const posted = await api<{
        soundtrack?: {
          id: string;
          title: string;
          artist: string;
          durationMs: number;
          audioUrl: string;
        };
        error?: string;
      }>("/api/soundtracks/clip", {
        method: "POST",
        body: JSON.stringify({ sourceKey: hit.sourceKey }),
      });
      const track = posted.soundtrack;
      if (!track?.id) throw new Error(posted.error ?? "Son indisponible");
      adoptLibrary(importedSound(track, hit.license));
      void syncSoundLibrary({ force: true }).then(setLibrary);
      showToast("Son prêt — coupé au meilleur passage", "success");
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Son indisponible",
        "error",
      );
    } finally {
      setFetchingId(null);
    }
  }

  async function importFromDevice() {
    setImporting(true);
    try {
      const asset = await pickSoundtrackFile();
      if (!asset) return;
      const name = asset.name ?? "import";
      const mime = asset.mimeType ?? null;
      const video = isVideoLike(name, mime);
      const audio = isAudioLike(name, mime);
      if (!video && !audio) {
        throw new Error(
          "Importe une musique (MP3, M4A…) ou une vidéo (MP4, MOV…)",
        );
      }

      const maxBytes = video ? VIDEO_INPUT_MAX_BYTES : AUDIO_INPUT_MAX_BYTES;
      if ((asset.size ?? 0) > maxBytes) {
        throw new Error(
          video
            ? "Vidéo trop lourde (max 100 Mo)"
            : "Fichier audio trop lourd (max 25 Mo)",
        );
      }
      adoptLocal({
        uri: playableFileUri(asset.uri),
        title:
          name
            .replace(/\.[^.]+$/, "")
            .trim()
            .slice(0, 80) || "Import",
        fileName: name,
        mimeType: mime || (video ? "video/mp4" : "audio/mpeg"),
        durationMs: MONTAGE_MAX_MS,
      });
      showToast("Son importé — coupe la minute voulue", "success");
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Import impossible",
        "error",
      );
    } finally {
      setImporting(false);
    }
  }

  function closeStudio() {
    setOpen(false);
    setPreviewKey(null);
  }

  function toggleLocal() {
    if (!localClip) return;
    setPreviewKey(null);
    if (soundtrackId === LOCAL_SOUNDTRACK_ID) {
      onSoundtrackId(null);
      onStartMs(0);
      return;
    }
    onSoundtrackId(LOCAL_SOUNDTRACK_ID);
    onStartMs(0);
    requestPlay();
  }

  const forYou = useMemo(
    () => rankedForYou(library, photoCat, genreChip).slice(0, 20),
    [genreChip, library, photoCat],
  );
  const tabSounds =
    soundTab === "Tendances"
      ? popular
      : soundTab === "Favoris"
        ? favorites
        : soundTab === "Récents"
          ? recents
          : [];

  /** Ligne d'un son : choisir, voir sa licence, le garder en favori. */
  function soundRow(sound: LibrarySound, hit?: OnlineTrackHit) {
    const on = soundSelected(sound);
    const fav = favorites.some((item) => item.key === sound.key);
    const license = licenseOf(sound.credit);
    return (
      <View
        key={sound.key}
        style={[
          styles.hit,
          on && { borderColor: c.primary, backgroundColor: `${c.primary}18` },
        ]}
      >
        <Pressable
          onPress={() => (hit ? adoptOnline(hit) : adoptLibrary(sound))}
          accessibilityRole="button"
          accessibilityState={{ selected: on }}
          style={styles.hitMain}
        >
          <View style={styles.hitPlay}>
            <Ionicons
              name={on ? "checkmark" : "musical-notes"}
              size={16}
              color={c.primary}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.hitTitle} numberOfLines={1}>
              {sound.title}
            </Text>
            <Text style={styles.hitArtist} numberOfLines={1}>
              {sound.artist}
              {license ? ` · ${license}` : ""}
              {sound.uses
                ? ` · ${sound.uses} boutique${sound.uses > 1 ? "s" : ""}`
                : ""}
            </Text>
          </View>
        </Pressable>
        <Pressable
          onPress={() => setFavorites(toggleFavorite(sound))}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={fav ? "Retirer des favoris" : "Ajouter aux favoris"}
        >
          <Ionicons
            name={fav ? "heart" : "heart-outline"}
            size={20}
            color={fav ? c.primary : c.textMuted}
          />
        </Pressable>
      </View>
    );
  }

  const bedUri =
    bedAutoPlay && !open && previewUri && selectedTrack ? previewUri : null;
  const selectedMs = selectedTrack?.durationMs ?? 0;
  useEffect(() => {
    onSelectedMusic?.(previewUri && selectedMs ? { uri: previewUri, durationMs: selectedMs } : null);
  }, [onSelectedMusic, previewUri, selectedMs]);

  return (
    <>
      {bedUri && selectedTrack ? (
        <StudioBedPlayer
          key={`bed-${selectedTrack.id}-${bedUri}`}
          uri={bedUri}
          startMs={startMs}
          durationMs={selectedTrack.durationMs}
        />
      ) : null}

      {hideEntry ? null : (
        <Pressable style={styles.entry} onPress={() => setOpen(true)}>
          <View style={styles.entryIcon}>
            <Ionicons name="musical-notes" size={18} color={c.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.entryTitle}>Studio musique</Text>
            <Text style={styles.entrySub} numberOfLines={1}>
              {selectedTrack
                ? selectedTrack.title
                : "Son, coupe 1 min et animations"}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
        </Pressable>
      )}

      <Modal
        visible={open}
        animationType="slide"
        transparent
        statusBarTranslucent
        onRequestClose={closeStudio}
      >
        <View style={styles.frame}>
          <Pressable style={styles.backdrop} onPress={closeStudio} />
          <View
            style={[
              styles.sheet,
              storyChrome && styles.storySheet,
              { paddingBottom: insets.bottom + 16 },
              fenetre.feuille,
            ]}
          >
            <SheetReduce onPress={closeStudio} />
            {storyChrome ? (
              <View style={styles.storyTabs}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.storyTabsScroll}
                  style={{ flex: 1 }}
                >
                {SOUND_TABS.map((tab) => (
                  <Pressable
                    key={tab}
                    onPress={() => setSoundTab(tab)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: soundTab === tab }}
                    style={styles.storyTabHit}
                  >
                    <Text
                      style={[
                        styles.storyTab,
                        soundTab === tab && styles.storyTabOn,
                      ]}
                    >
                      {tab}
                    </Text>
                  </Pressable>
                ))}
                </ScrollView>
                <Ionicons name="search" size={18} color={c.text} />
              </View>
            ) : (
              <View style={styles.head}>
                <View style={styles.entryIcon}>
                  <Ionicons name="disc" size={18} color={c.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sheetTitle}>Studio musique</Text>
                  <Text style={styles.hint}>
                    Écoute, coupe 1 minute, anime tes images
                  </Text>
                </View>
                <Pressable onPress={closeStudio} hitSlop={10}>
                  <Ionicons name="close" size={20} color={c.text} />
                </Pressable>
              </View>
            )}

            <ScrollView
              keyboardShouldPersistTaps="handled"
              nestedScrollEnabled
              showsVerticalScrollIndicator
              contentContainerStyle={styles.body}
            >
              {storyChrome ? (
                <View style={styles.searchCard}>
                  {soundTab === "Musique" ? (
                    <OnlineMusicSection
                      selectedSoundtrackId={soundtrackId}
                      paused={!open}
                      onAdd={(sound) => {
                        adoptLibrary(sound);
                        if (mixVideoUri && !videoMix) onVideoMix?.(DEFAULT_VIDEO_MIX);
                      }}
                    />
                  ) : soundTab === "Pour toi" ? (
                    <>
                      <Text style={styles.entryTitle}>Pour toi</Text>
                      <Text style={styles.hint}>
                        {photoCat
                          ? `Choisis pour ta photo (${photoCat}), déjà coupés à 1 min.`
                          : "Sons du moment, déjà coupés à 1 min."}
                      </Text>
                      {library.length ? (
                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={styles.genreRow}
                        >
                          {[null, ...GENRE_CHIPS].map((genre) => {
                            const on = genreChip === genre;
                            return (
                              <Pressable
                                key={genre ?? "all"}
                                onPress={() => setGenreChip(genre)}
                                accessibilityRole="button"
                                accessibilityState={{ selected: on }}
                                style={[styles.chip, on && styles.chipOn]}
                              >
                                <Text
                                  style={[styles.chipText, on && styles.chipTextOn]}
                                >
                                  {genre ? GENRE_LABELS[genre] : "Tout"}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </ScrollView>
                      ) : null}
                      {library.length && forYou.length === 0 ? (
                        <Text style={styles.hint}>
                          Pas encore de son dans ce style.
                        </Text>
                      ) : null}
                      {forYou.map((track) => soundRow(libraryTrackSound(track)))}
                      {!library.length && suggesting && suggestions.length === 0 ? (
                        <View style={styles.hit}>
                          <ActivityIndicator color={c.primary} />
                          <Text style={styles.hint}>
                            Chargement des extraits…
                          </Text>
                        </View>
                      ) : null}
                      {!library.length && !suggesting && suggestions.length === 0 ? (
                        <Text style={styles.hint}>
                          Aucune proposition pour le moment.
                        </Text>
                      ) : null}
                      {library.length
                        ? null
                        : suggestions.map((hit) => {
                            const sound = libraryFromHit(hit);
                            return soundRow(sound, hit);
                          })}
                    </>
                  ) : (
                    <>
                      <Text style={styles.entryTitle}>{soundTab}</Text>
                      <Text style={styles.hint}>
                        {soundTab === "Tendances"
                          ? "Les sons les plus utilisés par les Business ces 14 derniers jours."
                          : soundTab === "Favoris"
                            ? "Gardés sur cet appareil."
                            : "Tes derniers sons, sur cet appareil."}
                      </Text>
                      {tabSounds.length === 0 ? (
                        <Text style={styles.hint}>
                          {soundTab === "Tendances"
                            ? "Aucun son tendance en cache."
                            : soundTab === "Favoris"
                              ? "Touche le cœur pour garder un son ici."
                              : "Tes derniers sons s’afficheront ici."}
                        </Text>
                      ) : null}
                      {tabSounds.map((sound) => soundRow(sound))}
                    </>
                  )}
                </View>
              ) : null}
              {storyChrome && soundTab === "Musique" ? null : (
              <View style={styles.searchCard}>
                <View style={styles.searchHead}>
                  <View style={styles.globe}>
                    <Ionicons
                      name="globe-outline"
                      size={18}
                      color={c.primary}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.entryTitle}>
                      Trouver un son en ligne
                    </Text>
                    <Text style={styles.hint}>
                      Un bout de titre, d’artiste ou d’album, un style ou une ambiance :
                      écoute, puis utilise le son.
                    </Text>
                  </View>
                </View>
                <View style={styles.searchRow}>
                  <TextInput
                    value={searchQ}
                    onChangeText={setSearchQ}
                    placeholder="Titre, artiste, album, style… (ex. rumba)"
                    placeholderTextColor={c.textMuted}
                    style={styles.searchInput}
                    returnKeyType="search"
                    onSubmitEditing={() => void searchOnline()}
                  />
                  <Pressable
                    style={styles.searchBtn}
                    disabled={searching}
                    onPress={() => void searchOnline()}
                  >
                    {searching ? (
                      <ActivityIndicator color={c.primaryForeground} />
                    ) : (
                      <Ionicons
                        name="search"
                        size={16}
                        color={c.primaryForeground}
                      />
                    )}
                    <Text style={styles.searchBtnText}>
                      {searching ? "…" : "Chercher"}
                    </Text>
                  </Pressable>
                </View>
                <View style={styles.chips}>
                  <Pressable
                    accessibilityRole="switch"
                    accessibilityState={{ checked: instrumentalOnly }}
                    disabled={searching}
                    style={[styles.chip, instrumentalOnly && styles.chipOn]}
                    onPress={() => {
                      const next = !instrumentalOnly;
                      setInstrumentalOnly(next);
                      // Résultats déjà affichés : relancer avec le nouveau filtre.
                      if (libHits.length || onlineHits.length) void searchOnline(next);
                    }}
                  >
                    <Text style={[styles.chipText, instrumentalOnly && styles.chipTextOn]}>
                      Instrumental (sans voix)
                    </Text>
                  </Pressable>
                </View>
                {onlineNote ? <Text style={styles.hint}>{onlineNote}</Text> : null}
                {libHits.length > 0 ? (
                  <View style={styles.hitsInner}>
                    {libHits.map((track) => soundRow(libraryTrackSound(track)))}
                  </View>
                ) : null}
                {onlineHits.length > 0 ? (
                  <ScrollView
                    nestedScrollEnabled
                    keyboardShouldPersistTaps="handled"
                    style={styles.hits}
                    contentContainerStyle={styles.hitsInner}
                    showsVerticalScrollIndicator
                    persistentScrollbar={Platform.OS === "android"}
                  >
                    {onlineHits.map((hit) => {
                      const key = hit.sourceKey;
                      const listening = previewKey === key;
                      return (
                        <View key={key} style={styles.hit}>
                          <Pressable
                            style={styles.hitPlay}
                            accessibilityRole="button"
                            accessibilityLabel={listening ? "Arrêter l'écoute" : "Écouter"}
                            onPress={() =>
                              setPreviewKey((cur) => (cur === key ? null : key))
                            }
                          >
                            {listening ? (
                              <HitPreview uri={hit.previewUrl} />
                            ) : (
                              <Ionicons name="play" size={16} color={c.primary} />
                            )}
                          </Pressable>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.hitTitle} numberOfLines={1}>
                              {hit.title}
                            </Text>
                            <Text style={styles.hitArtist} numberOfLines={1}>
                              {hit.artist}
                              {hit.album ? ` · ${hit.album}` : ""} · {hit.license}
                            </Text>
                          </View>
                          <Pressable
                            disabled={fetchingId === key}
                            onPress={() => void adoptOnlineSound(hit)}
                            hitSlop={8}
                          >
                            {fetchingId === key ? (
                              <ActivityIndicator color={c.primary} />
                            ) : (
                              <Text style={styles.use}>Utiliser</Text>
                            )}
                          </Pressable>
                        </View>
                      );
                    })}
                  </ScrollView>
                ) : null}
                {hits.length > 0 ? (
                  <ScrollView
                    nestedScrollEnabled
                    keyboardShouldPersistTaps="handled"
                    style={styles.hits}
                    contentContainerStyle={styles.hitsInner}
                    showsVerticalScrollIndicator
                    persistentScrollbar={Platform.OS === "android"}
                  >
                    {hits.map((hit) => {
                      const key = `${hit.identifier}-${hit.file}`;
                      const listening = previewKey === key;
                      return (
                        <View key={key} style={styles.hit}>
                          <Pressable
                            style={styles.hitPlay}
                            onPress={() =>
                              setPreviewKey((cur) => (cur === key ? null : key))
                            }
                          >
                            {listening ? (
                              <HitPreview
                                uri={
                                  hit.previewUrl ||
                                  archivePreviewUrl(hit.identifier, hit.file)
                                }
                              />
                            ) : (
                              <Ionicons
                                name="play"
                                size={16}
                                color={c.primary}
                              />
                            )}
                          </Pressable>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.hitTitle} numberOfLines={1}>
                              {hit.title}
                            </Text>
                            <Text style={styles.hitArtist} numberOfLines={1}>
                              {hit.artist}
                            </Text>
                          </View>
                          <Pressable
                            disabled={fetchingId === hit.identifier}
                            onPress={() => void downloadOnlineHit(hit)}
                            hitSlop={8}
                          >
                            {fetchingId === hit.identifier ? (
                              <ActivityIndicator color={c.primary} />
                            ) : (
                              <Text style={styles.use}>Utiliser</Text>
                            )}
                          </Pressable>
                        </View>
                      );
                    })}
                  </ScrollView>
                ) : null}
              </View>
              )}

              <Pressable
                style={styles.importBtn}
                disabled={importing}
                onPress={() => void importFromDevice()}
              >
                {importing ? (
                  <ActivityIndicator color={c.text} />
                ) : (
                  <Ionicons
                    name="cloud-upload-outline"
                    size={16}
                    color={c.text}
                  />
                )}
                <Text style={styles.importText}>
                  {importing ? "Import…" : "Importer musique ou vidéo"}
                </Text>
              </Pressable>

              {localClip && !localClip.remote ? (
                <View style={styles.chips}>
                  <Pressable
                    onPress={toggleLocal}
                    style={[
                      styles.chip,
                      soundtrackId === LOCAL_SOUNDTRACK_ID && styles.chipOn,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        soundtrackId === LOCAL_SOUNDTRACK_ID &&
                          styles.chipTextOn,
                      ]}
                    >
                      {localClip.title}
                    </Text>
                  </Pressable>
                </View>
              ) : null}

              {previewUri && selectedTrack && mixVideoUri && onVideoMix ? (
                <MusicMixPanel
                  key={`mix-${selectedTrack.id}`}
                  videoUri={mixVideoUri}
                  musicUri={previewUri}
                  musicTitle={selectedTrack.title}
                  musicDurationMs={selectedTrack.durationMs}
                  hookMs={librarySound?.soundtrackId === selectedTrack.id ? librarySound.hookMs : 0}
                  startMs={startMs}
                  onStartMs={onStartMs}
                  settings={videoMix ?? DEFAULT_VIDEO_MIX}
                  onSettings={onVideoMix}
                  active={open && !previewKey}
                  onReplace={() => setSoundTab("Musique")}
                  onRemove={() => {
                    setLibrarySound(null);
                    onSoundtrackId(null);
                    onStartMs(0);
                  }}
                />
              ) : previewUri && selectedTrack ? (
                <ClipPreview
                  key={`${selectedTrack.id}-${previewUri}-${playNonce}`}
                  uri={previewUri}
                  durationMs={selectedTrack.durationMs}
                  startMs={startMs}
                  onStartMs={onStartMs}
                  paused={Boolean(previewKey)}
                  autoPlay={open}
                  onPlaying={setClipPlaying}
                  onDurationMs={(ms) => {
                    if (
                      soundtrackId === LOCAL_SOUNDTRACK_ID &&
                      localClip &&
                      Math.abs(localClip.durationMs - ms) > 400
                    ) {
                      onLocalClip({ ...localClip, durationMs: ms });
                    }
                  }}
                />
              ) : (
                <Text style={styles.hint}>Sans musique — optionnel.</Text>
              )}

              {images.length > 0 ? (
                <MontageSlides
                  images={images}
                  motions={imageMotions}
                  onMotions={onImageMotions}
                  playing={clipPlaying && Boolean(selectedTrack) && !previewKey}
                />
              ) : (
                <Text style={styles.hint}>
                  Ajoute des photos pour choisir les animations du montage.
                </Text>
              )}

              <Pressable style={styles.done} onPress={closeStudio}>
                <Text style={styles.doneText}>Terminé</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
});

export async function uploadLocalSoundtrack(
  clip: LocalSoundtrackClip,
  startMs: number,
) {
  if (clip.remote) {
    const posted = await api<{ soundtrack?: CatalogTrack; error?: string }>(
      "/api/soundtracks/clip",
      {
        method: "POST",
        body: JSON.stringify({
          identifier: clip.remote.identifier,
          file: clip.remote.file,
          startMs,
          title: clip.title,
          artist: clip.artist,
        }),
      },
    );
    if (!posted.soundtrack?.id) {
      throw new Error(posted.error ?? "Extrait audio impossible");
    }
    return posted.soundtrack.id;
  }
  const form = new FormData();
  await appendUploadFile(form, {
    uri: clip.uri,
    fileName: clip.fileName,
    mimeType: clip.mimeType,
  });
  form.append("startMs", String(startMs));
  form.append("title", clip.title);
  const posted = await apiUpload<{ soundtrack?: CatalogTrack; error?: string }>(
    "/api/soundtracks",
    form,
  );
  if (!posted.soundtrack?.id) {
    throw new Error(posted.error ?? "Extrait audio impossible");
  }
  return posted.soundtrack.id;
}

function makeStyles(c: ThemeColors = colors) {
  return StyleSheet.create({
    entry: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 56,
      borderRadius: 16,
      paddingHorizontal: 12,
      backgroundColor: c.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: HAIRLINE,
    },
    entryIcon: {
      width: 36,
      height: 36,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: `${c.primary}22`,
    },
    entryTitle: { color: c.text, fontWeight: "800", fontSize: 14 },
    entrySub: { color: c.textMuted, fontSize: 12, marginTop: 2 },
    frame: { flex: 1, justifyContent: "flex-end" },
    backdrop: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: "rgba(0,0,0,0.45)",
    },
    sheet: {
      maxHeight: "92%",
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      backgroundColor: c.sheet,
      paddingHorizontal: 16,
      paddingTop: 8,
    },
    storySheet: {
      backgroundColor: c.sheet,
      maxHeight: "78%",
    },
    storyTabs: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 4,
      paddingBottom: 6,
      marginBottom: 4,
    },
    storyTabsScroll: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
    },
    storyTabHit: {
      minHeight: 44,
      justifyContent: "center",
      paddingHorizontal: 6,
    },
    storyTab: {
      // Sombre : teinte d'origine inchangée.
      color: c === palettes.dark ? "rgba(255,255,255,0.45)" : c.textMuted,
      fontSize: 14,
      fontWeight: "600",
    },
    storyTabOn: {
      color: c.text,
      fontWeight: "800",
      borderBottomWidth: 2,
      borderBottomColor: c.text,
      paddingBottom: 4,
    },
    head: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      marginBottom: 8,
    },
    sheetTitle: { color: c.text, fontWeight: "800", fontSize: 18 },
    body: { gap: 12, paddingBottom: 8 },
    searchCard: {
      borderRadius: 16,
      padding: 12,
      gap: 10,
      backgroundColor: `${c.primary}14`,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: `${c.primary}44`,
    },
    searchHead: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
    globe: {
      width: 36,
      height: 36,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: `${c.primary}22`,
    },
    searchRow: { flexDirection: "row", gap: 8 },
    searchInput: {
      flex: 1,
      height: 44,
      borderRadius: 12,
      paddingHorizontal: 12,
      color: c.text,
      backgroundColor: c.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: HAIRLINE,
    },
    searchBtn: {
      height: 44,
      borderRadius: 12,
      paddingHorizontal: 12,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      backgroundColor: c.primary,
    },
    searchBtnText: {
      color: c.primaryForeground,
      fontWeight: "800",
      fontSize: 13,
    },
    hits: {
      height: 280,
      borderRadius: 12,
      backgroundColor: c.card,
    },
    hitsInner: { paddingVertical: 4, paddingBottom: 12 },
    hit: {
      minHeight: 52,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: "rgba(127,127,140,0.18)",
    },
    hitMain: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    hitPlay: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: `${c.primary}22`,
    },
    hitTitle: { color: c.text, fontWeight: "700", fontSize: 13 },
    hitArtist: { color: c.textMuted, fontSize: 11, marginTop: 1 },
    use: { color: c.primary, fontWeight: "800", fontSize: 12 },
    importBtn: {
      minHeight: 44,
      borderRadius: 14,
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: HAIRLINE,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      paddingHorizontal: 12,
    },
    importText: { color: c.text, fontWeight: "700", fontSize: 13 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    genreRow: { flexDirection: "row", gap: 8, paddingVertical: 4 },
    chip: {
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 999,
      backgroundColor: c.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: HAIRLINE,
    },
    chipOn: { backgroundColor: c.primary, borderColor: c.primary },
    chipText: { color: c.text, fontWeight: "800", fontSize: 12 },
    chipTextOn: { color: c.primaryForeground },
    hint: { color: c.textMuted, fontSize: 12, lineHeight: 16 },
    clipBox: {
      gap: 8,
      borderRadius: 14,
      padding: 12,
      backgroundColor: c.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: HAIRLINE,
    },
    clipHead: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
    clipTitle: { color: c.text, fontWeight: "800", fontSize: 13 },
    clipClock: {
      color: c.textMuted,
      fontSize: 11,
      fontVariant: ["tabular-nums"],
    },
    barHit: { minHeight: 44, justifyContent: "center" },
    barTrack: {
      height: 12,
      borderRadius: 999,
      backgroundColor: HAIRLINE,
      overflow: "hidden",
    },
    barWindow: {
      position: "absolute",
      top: 0,
      bottom: 0,
      borderRadius: 999,
      backgroundColor: c.primary,
    },
    playhead: {
      position: "absolute",
      top: -2,
      bottom: -2,
      width: 2,
      marginLeft: -1,
      backgroundColor: c.text,
    },
    cutRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    nudge: {
      minHeight: 44,
      minWidth: 64,
      paddingHorizontal: 12,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: c.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: HAIRLINE,
    },
    nudgeText: { color: c.text, fontWeight: "800", fontSize: 13 },
    cutMeta: { color: c.textMuted, fontSize: 12, fontWeight: "700" },
    playBtn: {
      minHeight: 44,
      borderRadius: 12,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      backgroundColor: c.primary,
    },
    playText: { color: c.primaryForeground, fontWeight: "800" },
    kenFrame: {
      height: 220,
      borderRadius: 12,
      overflow: "hidden",
      backgroundColor: "#000",
    },
    kenFill: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      width: "100%",
      height: "100%",
    },
    kenBadge: {
      position: "absolute",
      left: 8,
      bottom: 8,
      borderRadius: 999,
      backgroundColor: "rgba(0,0,0,0.6)",
      paddingHorizontal: 8,
      paddingVertical: 4,
    },
    kenBadgeText: { color: "#fff", fontSize: 10, fontWeight: "700" },
    slideRow: { gap: 8, paddingVertical: 2 },
    slideThumb: {
      width: 52,
      height: 68,
      borderRadius: 8,
      overflow: "hidden",
      borderWidth: 1,
      borderColor: "rgba(255,255,255,0.16)",
    },
    slideThumbOn: { borderColor: c.primary, borderWidth: 2 },
    slideImg: { width: 52, height: 68 },
    slideTime: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      textAlign: "center",
      color: "#fff",
      fontSize: 8,
      fontWeight: "700",
      backgroundColor: "rgba(0,0,0,0.65)",
    },
    done: {
      minHeight: 48,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: c.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: HAIRLINE,
    },
    doneText: { color: c.text, fontWeight: "800", fontSize: 15 },
  });
}
