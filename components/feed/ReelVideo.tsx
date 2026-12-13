import { useEventListener } from "expo";
import { Image } from "expo-image";
import { useIsFocused } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import {
  AppState,
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";

import { useMediaHold } from "@/src/media-hold";
import { thumbUrl } from "@/src/media-thumb";
import {
  dropCachedMedia,
  holdDownloads,
  playbackSource,
} from "@/src/offline/media-cache";
import { lastOnline } from "@/src/offline/network";

/**
 * Web : expo-video appelle `video.play()` sans gérer sa promesse. Si la vidéo
 * est retirée pendant le démarrage (glissement rapide, rechargement), le
 * navigateur rejette avec une AbortError « play() request was interrupted ».
 * Sans gravité : on ignore exactement ce cas, rien d'autre.
 */
if (Platform.OS === "web" && typeof window !== "undefined") {
  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason as { name?: string; message?: string } | null;
    if (
      reason?.name === "AbortError" &&
      /play\(\) request was interrupted/i.test(reason.message ?? "")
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
}: {
  uri: string;
  life: Life;
  playing: boolean;
  muted: boolean;
  loop: boolean;
  startAt?: number;
  sound?: boolean;
  onEnded?: () => void;
}) {
  // Choisie une seule fois : changer de source en cours de lecture la coupe.
  const [source] = useState(() => playbackSource(uri));
  const started = useRef(false);
  const ended = useRef(false);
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
    if (typeof source === "string" && source !== uri) dropCachedMedia(uri);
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

  useEventListener(player, "playToEnd", () => {
    ended.current = !loop;
    onEnded?.();
  });

  useEventListener(player, "timeUpdate", ({ currentTime }) => {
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

  return player;
}

type ReelVideoProps = {
  uri: string;
  playing: boolean;
  muted: boolean;
  loop?: boolean;
  onEnded?: () => void;
};

/**
 * Vidéo du mur. Transparente tant que sa 1re image n'est pas prête : la photo
 * de couverture, dessous, reste visible pendant un chargement ou une relance.
 */
export function ReelVideo(props: ReelVideoProps) {
  return <ReelVideoSlot key={props.uri} {...props} />;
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
  life,
}: ReelVideoProps & { life: Life }) {
  const [frameReady, setFrameReady] = useState(false);
  const player = useReelPlayer({
    uri,
    life,
    playing: life.playing,
    muted,
    loop,
    onEnded,
  });

  return (
    <View style={styles.videoLayer} pointerEvents="none">
      <VideoView
        player={player}
        nativeControls={false}
        contentFit="cover"
        surfaceType="textureView"
        allowsPictureInPicture={false}
        onFirstFrameRender={() => setFrameReady(true)}
        style={[styles.mediaPhoto, frameReady ? null : styles.hiddenUntilFrame]}
      />
    </View>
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
export function ReelCover({ uri }: { uri: string }) {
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
  const wide = reelNeedsContain(ratio, frameW / Math.max(frameH, 1));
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
  const player = useReelPlayer({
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
});
