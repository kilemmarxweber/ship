import { useEventListener } from "expo";
import { Image } from "expo-image";
import { useIsFocused } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import {
  ActivityIndicator,
  AppState,
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useT } from "@/src/i18n";
import { useMediaHold } from "@/src/media-hold";
import { thumbUrl } from "@/src/media-thumb";
import {
  dropCachedMedia,
  holdDownloads,
  keepVideo,
  playbackSource,
  useKeepState,
} from "@/src/offline/media-cache";
import { lastOnline } from "@/src/offline/network";
import { usePlayableVideoUri } from "@/src/video-sources";

/**
 * Web : expo-video appelle `video.play()` sans gérer sa promesse. Si la vidéo
 * est retirée pendant le démarrage (glissement rapide, rechargement), le
 * navigateur rejette avec une AbortError : « play() request was interrupted »
 * (Chrome) ou « The fetching process for the media resource was aborted »
 * (Firefox, chargement abandonné). Sans gravité : on ignore exactement ces cas.
 */
if (Platform.OS === "web" && typeof window !== "undefined") {
  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason as { name?: string; message?: string } | null;
    if (
      reason?.name === "AbortError" &&
      /play\(\) request was interrupted|fetching process for the media resource was aborted/i.test(reason.message ?? "")
    ) {
      event.preventDefault();
    }
  });
}

/** Le lecteur natif peut déjà être libéré : ne jamais planter l'écran. */
function quiet(run: () => void) {
  try {
    run();
  } catch {
    /* lecteur déjà libéré */
  }
}

/** À l'écran : assez d'avance pour traverser un trou de réseau. */
const BUFFER_PLAYING = {
  preferredForwardBufferDuration: 20,
  minBufferForPlayback: 1.5,
  maxBufferBytes: 12 * 1024 * 1024,
};
/** Carte suivante, en pause : juste de quoi démarrer aussitôt. */
const BUFFER_WAITING = {
  preferredForwardBufferDuration: 4,
  minBufferForPlayback: 1.5,
  maxBufferBytes: 3 * 1024 * 1024,
};
/** Son : tout le fichier (moins de 1 Mo), donc complet hors ligne. */
const BUFFER_SOUND = { preferredForwardBufferDuration: 60 };

/** Carte pas encore à l'écran : on attend la fin du geste avant de charger. */
const PRELOAD_MS = 600;
/** Écran quitté : le lecteur est libéré pendant l'animation. */
const RELEASE_MS = 300;
/** Attente avant chaque relance après une erreur de lecture. */
const RETRY_MS = [300, 1500, 4000, 10000];
/** Après ce nombre d'erreurs, la galerie passe à la photo suivante. */
const GIVE_UP_AFTER = 3;
/** Lecture « prête » mais immobile : on relance, puis on recrée le lecteur. */
const STUCK_NUDGE_S = 3;
const STUCK_RESET_S = 8;
const STEADY_S = 5;
/**
 * Encart en haut à gauche, sous l'en-tête du fil et sa puce « Tendance »
 * (et sous la barre de la boutique) : en bas, il passait sous le texte.
 */
const BADGE_TOP = 92;

function useAppActive() {
  const [active, setActive] = useState(AppState.currentState !== "background");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) =>
      setActive(state !== "background"),
    );
    return () => sub.remove();
  }, []);
  return active;
}

/**
 * Vie d'un lecteur. Android n'a que quelques décodeurs vidéo, et un lecteur
 * dont la surface est détruite (écran recouvert) s'arrête pour toujours :
 * - il n'existe que si la carte joue, ou va jouer, sur l'écran affiché ;
 * - après une erreur il est recréé, à la même position.
 */
function usePlayerLife(wantsPlay: boolean, onGiveUp?: () => void) {
  const focused = useIsFocused();
  const appActive = useAppActive();
  // Connexion / inscription ouverte : pause (le lecteur reste prêt à reprendre).
  const held = useMediaHold();
  const playing = wantsPlay && appActive && !held;
  const keep = focused || wantsPlay;
  const [mounted, setMounted] = useState(wantsPlay);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const failures = useRef(0);
  const positionRef = useRef<number | null>(null);

  useEffect(() => {
    const wait = wantsPlay ? 0 : keep ? PRELOAD_MS : RELEASE_MS;
    const timer = setTimeout(() => setMounted(keep), wait);
    return () => clearTimeout(timer);
  }, [keep, wantsPlay]);

  useEffect(() => {
    if (!failed || !playing) return;
    const wait = RETRY_MS[Math.min(failures.current, RETRY_MS.length) - 1];
    const timer = setTimeout(() => {
      setAttempt((value) => value + 1);
      setFailed(false);
    }, wait);
    return () => clearTimeout(timer);
  }, [failed, playing]);

  return {
    /** Faux : pas de lecteur, la photo de couverture reste visible. */
    alive: !failed && (mounted || wantsPlay),
    attempt,
    playing,
    resumeAt: () => positionRef.current,
    onFail: () => {
      failures.current += 1;
      // Hors ligne : on rejoue depuis le début la partie déjà enregistrée.
      if (!lastOnline()) positionRef.current = null;
      setFailed(true);
      if (failures.current === GIVE_UP_AFTER) onGiveUp?.();
    },
    /** `steady` : lecture stable, les erreurs passées sont oubliées. */
    onProgress: (at: number, steady: boolean) => {
      positionRef.current = at;
      if (steady) failures.current = 0;
    },
  };
}

type Life = ReturnType<typeof usePlayerLife>;

/**
 * Lecture / pause sans à-coup, avec surveillance :
 * - 1re lecture : depuis `startAt` (0 pour une vidéo, début choisi pour un son) ;
 * - pause : on garde la position, la reprise continue là où on était ;
 * - erreur ou image figée : le lecteur est signalé à `usePlayerLife`.
 */
function useReelPlayer({
  uri,
  life,
  playing,
  muted,
  loop,
  startAt = 0,
  sound = false,
  onEnded,
  onWatched,
  onBuffered,
}: {
  uri: string;
  life: Life;
  playing: boolean;
  muted: boolean;
  loop: boolean;
  startAt?: number;
  sound?: boolean;
  onEnded?: () => void;
  /** Lue jusqu'au bout (une fois par lecteur, boucle comprise). */
  onWatched?: () => void;
  /** Part de la vidéo déjà téléchargée, de 0 à 1 (null : inconnue). */
  onBuffered?: (share: number | null) => void;
}) {
  // Choisie une seule fois : changer de source en cours de lecture la coupe.
  const [source] = useState(() => playbackSource(uri));
  const started = useRef(false);
  const ended = useRef(false);
  const watched = useRef(false);
  const tick = useRef({ at: -1, still: 0, moving: 0 });
  const release = useRef<(() => void) | null>(null);
  const { resumeAt, onFail, onProgress } = life;
  const resumeRef = useRef(resumeAt);

  const player = useVideoPlayer(source, (next) => {
    next.loop = loop;
    next.volume = 1;
    next.audioMixingMode = "mixWithOthers";
    next.muted = muted;
    next.timeUpdateEventInterval = 1;
    next.bufferOptions = sound
      ? BUFFER_SOUND
      : playing
        ? BUFFER_PLAYING
        : BUFFER_WAITING;
  });

  function fail() {
    if (typeof source === "string" && source !== uri) {
      dropCachedMedia(uri, source);
    }
    onFail();
  }

  useEffect(() => {
    quiet(() => {
      player.loop = loop;
      player.muted = muted;
      if (!sound) {
        player.bufferOptions = playing ? BUFFER_PLAYING : BUFFER_WAITING;
      }
      if (!playing) {
        player.pause();
        return;
      }
      if (!started.current) {
        started.current = true;
        const from = resumeRef.current() ?? startAt;
        if (from > 0) player.currentTime = from;
      }
      player.play();
    });
  }, [loop, muted, player, playing, sound, startAt]);

  // Le lecteur affiché passe avant les téléchargements d'avance.
  const waitForNetwork = (waiting: boolean) => {
    if (waiting) release.current ??= holdDownloads();
    else {
      release.current?.();
      release.current = null;
    }
  };
  useEffect(
    () => () => {
      release.current?.();
      release.current = null;
    },
    [],
  );

  useEventListener(player, "statusChange", ({ status }) => {
    waitForNetwork(playing && status === "loading");
    if (status === "error") fail();
  });

  function reachedEnd() {
    if (watched.current) return;
    watched.current = true;
    onWatched?.();
  }

  useEventListener(player, "playToEnd", () => {
    ended.current = !loop;
    reachedEnd();
    onEnded?.();
  });

  useEventListener(player, "timeUpdate", ({ currentTime, bufferedPosition }) => {
    let duration = 0;
    quiet(() => {
      duration = player.duration;
    });
    if (onBuffered) {
      onBuffered(
        duration > 0 && bufferedPosition >= 0
          ? Math.min(1, bufferedPosition / duration)
          : null,
      );
    }
    // Android en boucle n'envoie pas « playToEnd » : on repère la fin, ou le
    // retour au début après les dernières secondes.
    if (playing && duration > 1 && !watched.current) {
      const before = tick.current.at;
      if (
        currentTime >= duration - 0.8 ||
        (before >= duration * 0.8 && currentTime + 1 < before)
      ) {
        reachedEnd();
      }
    }
    const last = tick.current;
    if (!playing || ended.current) {
      last.still = 0;
      return;
    }
    if (Math.abs(currentTime - last.at) > 0.01) {
      last.at = currentTime;
      last.still = 0;
      last.moving += 1;
      onProgress(currentTime, last.moving >= STEADY_S);
      return;
    }
    // Web : le navigateur peut bloquer la lecture automatique, c'est normal.
    if (Platform.OS === "web") return;
    let status = "";
    quiet(() => {
      status = player.status;
    });
    // Erreur survenue avant que l'écoute ne soit branchée.
    if (status === "error") return fail();
    // Attend le réseau : le lecteur s'en occupe.
    if (status !== "readyToPlay") return;
    last.still += 1;
    if (last.still === STUCK_NUDGE_S) quiet(() => player.play());
    if (last.still === STUCK_RESET_S) fail();
  });

  // Fichier du téléphone (vidéo gardée ou téléchargée d'avance) : pas de réseau.
  const local = typeof source === "string" && source !== uri;
  return { player, local };
}

type ReelVideoProps = {
  uri: string;
  playing: boolean;
  muted: boolean;
  loop?: boolean;
  onEnded?: () => void;
  /** Lue jusqu'au bout : gardée sur le téléphone pour ce compte. */
  keep?: boolean;
  /** Encart « Téléchargement 42 % » (vidéo plein écran seulement). */
  badge?: boolean;
  /** Vidéo trop large pour l'écran : entière, au lieu d'être coupée. */
  fitWide?: boolean;
  /** Photo floutée autour d'une vidéo entière (sinon : noir). */
  backdrop?: string | null;
};

/**
 * Format (largeur / hauteur) de la vidéo en cours : piste vidéo sur le
 * téléphone, balise <video> sur le web (expo-video n'y donne pas la piste).
 */
function useVideoRatio(player: ReturnType<typeof useReelPlayer>["player"]) {
  const [ratio, setRatio] = useState<number | null>(null);
  const box = useRef<ComponentRef<typeof View>>(null);
  const read = (size?: { width: number; height: number } | null) => {
    if (size && size.width > 0 && size.height > 0) {
      setRatio(size.width / size.height);
    }
  };
  useEventListener(player, "sourceLoad", ({ availableVideoTracks }) => {
    read(availableVideoTracks?.[0]?.size);
  });
  useEventListener(player, "videoTrackChange", ({ videoTrack }) => {
    read(videoTrack?.size);
  });
  /** À la 1re image : les dimensions sont alors connues partout. */
  const measure = () => {
    if (Platform.OS !== "web") {
      quiet(() => read(player.videoTrack?.size));
      return;
    }
    const node = box.current as unknown as HTMLElement | null;
    const video = node?.querySelector("video");
    if (video) read({ width: video.videoWidth, height: video.videoHeight });
  };
  return { ratio, box, measure };
}

/**
 * Vidéo du mur. Transparente tant que sa 1re image n'est pas prête : la photo
 * de couverture, dessous, reste visible pendant un chargement ou une relance.
 */
export function ReelVideo(props: ReelVideoProps) {
  // Version 480p / 720p selon le réseau si le serveur en a une ; choisie
  // avant la 1re lecture (jamais changée en cours), sinon l'original.
  const uri = usePlayableVideoUri(props.uri, props.playing);
  return <ReelVideoSlot key={uri} {...props} uri={uri} />;
}

function ReelVideoSlot(props: ReelVideoProps) {
  const life = usePlayerLife(props.playing, props.onEnded);
  if (!life.alive) return null;
  return <ReelVideoLayer key={life.attempt} {...props} life={life} />;
}

function ReelVideoLayer({
  uri,
  muted,
  loop = true,
  onEnded,
  keep = false,
  badge = false,
  fitWide = false,
  backdrop,
  life,
}: ReelVideoProps & { life: Life }) {
  const [frameReady, setFrameReady] = useState(false);
  // Plus haute part téléchargée vue : en boucle, le lecteur repart de son
  // cache et la valeur redescend, sans rien retélécharger.
  const [buffered, setBuffered] = useState<number | null>(null);
  const { player, local } = useReelPlayer({
    uri,
    life,
    playing: life.playing,
    muted,
    loop,
    onEnded,
    onWatched: keep ? () => keepVideo(uri) : undefined,
    onBuffered: badge
      ? (share) => {
          if (share == null) return;
          const next = Math.round(share * 100) / 100;
          setBuffered((prev) => (prev == null || next > prev ? next : prev));
        }
      : undefined,
  });

  const { ratio, box, measure } = useVideoRatio(player);
  const window = useWindowDimensions();
  const safe = useContext(ReelSafeArea);
  const [frame, setFrame] = useState<{ w: number; h: number } | null>(null);
  const frameW = frame?.w ?? window.width;
  const frameH = frame?.h ?? window.height;
  // Même règle que les photos du mur : plein écran si le format s'y prête,
  // sinon entière dans la zone libre (sous l'en-tête, au-dessus de la carte).
  const wide = fitWide && reelNeedsContain(ratio, frameW / Math.max(frameH, 1));
  const freeH = frameH - safe.top - safe.bottom;
  const zone =
    wide && freeH >= frameH * 0.45 ? { top: safe.top, height: freeH } : null;

  return (
    <View
      ref={box}
      style={styles.videoLayer}
      pointerEvents="none"
      onLayout={(event) => {
        const { width: w, height: h } = event.nativeEvent.layout;
        if (w > 0 && h > 0 && (frame?.w !== w || frame?.h !== h)) {
          setFrame({ w, h });
        }
      }}
    >
      {wide ? (
        <View style={[styles.mediaPhoto, styles.wideBack]}>
          {backdrop ? (
            <Image
              source={{ uri: backdrop }}
              style={styles.mediaPhoto}
              contentFit="cover"
              blurRadius={36}
              cachePolicy="memory-disk"
            />
          ) : null}
        </View>
      ) : null}
      <VideoView
        player={player}
        nativeControls={false}
        contentFit={wide ? "contain" : "cover"}
        surfaceType="textureView"
        allowsPictureInPicture={false}
        onFirstFrameRender={() => {
          measure();
          setFrameReady(true);
        }}
        style={[
          styles.mediaPhoto,
          zone,
          frameReady ? null : styles.hiddenUntilFrame,
        ]}
      />
      {badge ? (
        <LoadBadge
          uri={uri}
          playing={life.playing}
          local={local}
          buffered={buffered}
        />
      ) : null}
    </View>
  );
}

/**
 * Encart en haut à gauche de la vidéo affichée : seulement « Téléchargement
 * 42 % » tant qu'un téléchargement est en cours (lecture depuis le réseau, ou
 * copie sur le téléphone après une lecture complète). Rien ne dit que la vidéo
 * est gardée : une fois le téléchargement fini, ou déjà sur le téléphone, rien.
 */
function LoadBadge({
  uri,
  playing,
  local,
  buffered,
}: {
  uri: string;
  playing: boolean;
  local: boolean;
  buffered: number | null;
}) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const keep = useKeepState(uri);

  if (!playing) return null;
  const share =
    keep && "saving" in keep
      ? keep.saving
      : keep || local || (buffered != null && buffered >= 0.99)
        ? undefined
        : buffered;
  if (share === undefined) return null;

  const label = t("videoDownloading");
  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      exiting={FadeOut.duration(220)}
      style={[styles.badge, { top: insets.top + BADGE_TOP }]}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={
        share == null ? undefined : { min: 0, max: 100, now: Math.round(share * 100) }
      }
    >
      <ActivityIndicator size="small" color="#fff" style={styles.badgeSpin} />
      {/* Texte étiré, pourcentage à largeur fixe : rien n'est coupé. */}
      <Text style={styles.badgeText} numberOfLines={1}>
        {label}
      </Text>
      <Text style={styles.badgePct} numberOfLines={1}>
        {share == null ? "" : `${Math.round(share * 100)} %`}
      </Text>
      {share == null ? null : (
        <View style={styles.badgeTrack}>
          <View
            style={[styles.badgeFill, { width: `${Math.round(share * 100)}%` }]}
          />
        </View>
      )}
    </Animated.View>
  );
}

/** Aspect ratios are expensive to resolve (network round-trip), so keep them. */
const ratioCache = new Map<string, number>();
const RATIO_CACHE_MAX = 400;

function cacheRatio(uri: string, ratio: number) {
  if (ratioCache.size >= RATIO_CACHE_MAX) {
    const oldest = ratioCache.keys().next().value;
    if (oldest !== undefined) ratioCache.delete(oldest);
  }
  ratioCache.set(uri, ratio);
}

/**
 * Plein écran (`cover`) seulement si la photo a presque le format du cadre :
 * on accepte de couper au plus ~23 % de la largeur. Une photo nettement plus
 * large que l'écran (2:3, 3:4, carrée, paysage, montages côte à côte) est
 * affichée entière, sur fond flou de la même photo.
 * Ex. écran 9:20 (0,45) : 9:16 (0,56) → plein écran ; 2:3 (0,67) → entière.
 */
export const REEL_COVER_TOLERANCE = 1.3;

export function reelNeedsContain(
  ratio: number | null | undefined,
  frameRatio = 9 / 19.5,
) {
  if (ratio == null) return false;
  return ratio > frameRatio * REEL_COVER_TOLERANCE;
}

/**
 * Zone libre du mur (sous l'en-tête, au-dessus de la carte produit) : une
 * photo affichée entière y est centrée pour ne pas passer sous les overlays.
 */
export const ReelSafeArea = createContext<{ top: number; bottom: number }>({
  top: 0,
  bottom: 0,
});

/** Délai avant l'aperçu : une photo déjà en cache s'affiche plus vite. */
const PREVIEW_MS = 250;

/**
 * Réseau lent : miniature floue (~10 Ko) en attendant la vraie photo, au lieu
 * d'un écran noir.
 */
function QuickPreview({ uri }: { uri: string }) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), PREVIEW_MS);
    return () => clearTimeout(timer);
  }, []);
  const small = thumbUrl(uri, 80);
  if (!late || !small || small === uri) return null;
  return (
    <Image
      source={{ uri: small }}
      style={styles.mediaPhoto}
      contentFit="cover"
      blurRadius={12}
      cachePolicy="memory-disk"
    />
  );
}

/**
 * Mur : la photo n'apparaît qu'une fois son format connu, donc directement
 * avec le bon cadrage (pas de saut cover → contain). Format en cache :
 * affichage immédiat.
 */
export function ReelCover({
  uri,
  fill = false,
  onRatio,
}: {
  uri: string;
  /** Grand écran : la photo remplit la carte, jamais de bandes autour. */
  fill?: boolean;
  /** Proportions de la photo, une fois lue (lecteur de la vidéo produit). */
  onRatio?: (ratio: number) => void;
}) {
  const [measured, setMeasured] = useState<{
    uri: string;
    ratio: number;
  } | null>(null);
  const window = useWindowDimensions();
  const safe = useContext(ReelSafeArea);
  const [frame, setFrame] = useState<{ w: number; h: number } | null>(null);
  const frameW = frame?.w ?? window.width;
  const frameH = frame?.h ?? window.height;
  const ratio =
    ratioCache.get(uri) ?? (measured?.uri === uri ? measured.ratio : null);
  const wide = !fill && reelNeedsContain(ratio, frameW / Math.max(frameH, 1));
  const known = ratio !== null;
  // Photo entière : toujours dans la zone libre (sous l'en-tête, au-dessus de
  // la carte produit), quelle que soit la taille du téléphone. Sur un petit
  // écran elle rétrécit (bandes floues sur les côtés) au lieu de passer sous
  // la carte. Zone trop petite (paysage, clavier…) : tout le cadre.
  const freeH = frameH - safe.top - safe.bottom;
  const useFree = wide && freeH >= frameH * 0.45;
  // Hauteur explicite : le style de base (height 100 %) ignorerait `bottom`.
  const containStyle = useFree ? { top: safe.top, height: freeH } : null;

  return (
    <View
      style={styles.videoLayer}
      pointerEvents="none"
      onLayout={(event) => {
        const { width: w, height: h } = event.nativeEvent.layout;
        if (w > 0 && h > 0 && (frame?.w !== w || frame?.h !== h)) {
          setFrame({ w, h });
        }
      }}
    >
      {known ? null : <QuickPreview key={uri} uri={uri} />}
      {wide ? (
        <Image
          source={{ uri }}
          style={styles.mediaPhoto}
          contentFit="cover"
          contentPosition="center"
          blurRadius={36}
          cachePolicy="memory-disk"
          recyclingKey={`${uri}-wide-bg`}
        />
      ) : null}
      <Image
        source={{ uri }}
        style={[
          styles.mediaPhoto,
          wide ? containStyle : null,
          known ? null : styles.hiddenUntilFrame,
        ]}
        contentFit={wide ? "contain" : "cover"}
        contentPosition={wide ? "center" : "top"}
        cachePolicy="memory-disk"
        recyclingKey={uri}
        onLoad={(event) => {
          const nextW = event.source.width;
          const nextH = event.source.height;
          const next = nextW > 0 && nextH > 0 ? nextW / nextH : 0.5625;
          cacheRatio(uri, next);
          if (!known) setMeasured({ uri, ratio: next });
          onRatio?.(next);
        }}
        onError={() => {
          // Format inconnu : on montre quand même (plein écran par défaut).
          if (!known) setMeasured({ uri, ratio: 0.5625 });
        }}
      />
    </View>
  );
}

type ReelSoundtrackProps = {
  uri: string;
  playing: boolean;
  muted: boolean;
  /** Début du son choisi par le vendeur. */
  startMs?: number;
};

export function ReelSoundtrack(props: ReelSoundtrackProps) {
  return <ReelSoundtrackSlot key={props.uri} {...props} />;
}

function ReelSoundtrackSlot(props: ReelSoundtrackProps) {
  const life = usePlayerLife(props.playing);
  if (!life.alive) return null;
  return <ReelSoundtrackLayer key={life.attempt} {...props} life={life} />;
}

function ReelSoundtrackLayer({
  uri,
  muted,
  startMs = 0,
  life,
}: ReelSoundtrackProps & { life: Life }) {
  const { player } = useReelPlayer({
    uri,
    life,
    playing: life.playing && !muted,
    muted,
    loop: true,
    startAt: Math.max(0, startMs) / 1000,
    sound: true,
  });

  return (
    <View pointerEvents="none" style={styles.hiddenAudio}>
      <VideoView
        player={player}
        nativeControls={false}
        surfaceType="textureView"
        allowsPictureInPicture={false}
        style={styles.hiddenAudio}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  videoLayer: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "transparent",
  },
  hiddenUntilFrame: {
    opacity: 0,
  },
  wideBack: { backgroundColor: "#000" },
  mediaPhoto: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: "100%",
    height: "100%",
  },
  hiddenAudio: { width: 1, height: 1, opacity: 0, position: "absolute" },
  badge: {
    position: "absolute",
    left: 12,
    width: 212,
    height: 30,
    borderRadius: 15,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 10,
    overflow: "hidden",
    backgroundColor: "rgba(0,0,0,0.58)",
  },
  badgeSpin: { transform: [{ scale: 0.75 }], width: 16, height: 16 },
  badgeText: {
    flex: 1,
    color: "#fff",
    fontSize: 12,
    fontWeight: "700",
    includeFontPadding: false,
  },
  badgePct: {
    width: 40,
    textAlign: "right",
    color: "#fff",
    fontSize: 12,
    fontWeight: "800",
    includeFontPadding: false,
  },
  badgeTrack: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 2,
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  badgeFill: { height: 2, backgroundColor: "#fff" },
});
