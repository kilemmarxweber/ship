import { useEventListener } from "expo";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, View, useWindowDimensions } from "react-native";

type Player = ReturnType<typeof useVideoPlayer>;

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

function safePlay(player: Player) {
  try {
    player.play();
  } catch {
    /* lecteur déjà libéré */
  }
}

/**
 * Lecture / pause sans à-coup :
 * - 1re lecture : depuis `startAt` (0 pour une vidéo, début choisi pour un son) ;
 * - pause : on garde la position, la reprise continue là où on était ;
 * - le lecteur reste monté en pause (pas de rechargement réseau).
 */
function bindPlayer(
  player: Player,
  playing: boolean,
  muted: boolean,
  loop: boolean,
  started: { current: boolean },
  startAt = 0,
) {
  player.loop = loop;
  player.volume = 1;
  player.audioMixingMode = "mixWithOthers";
  player.muted = muted;
  if (playing) {
    if (!started.current) {
      started.current = true;
      player.currentTime = startAt;
    }
    safePlay(player);
  } else {
    player.pause();
  }
}

/** Tampon : quelques secondes d'avance pour une lecture fluide. */
const VIDEO_BUFFER = {
  preferredForwardBufferDuration: 8,
  minBufferForPlayback: 0.8,
  maxBufferBytes: 16 * 1024 * 1024,
};

export function ReelVideo({
  uri,
  playing,
  muted,
  loop = true,
  onEnded,
  poster,
}: {
  uri: string;
  playing: boolean;
  muted: boolean;
  loop?: boolean;
  onEnded?: () => void;
  /** Still image shown on top of the player until the first video frame is ready. */
  poster?: string | null;
}) {
  const started = useRef(false);
  const [frameReady, setFrameReady] = useState(false);
  // Créé dès le montage (même en pause) : la vidéo se charge à l'avance.
  const player = useVideoPlayer(uri, (next) => {
    next.loop = loop;
    next.volume = 1;
    next.audioMixingMode = "mixWithOthers";
    next.muted = muted;
    next.bufferOptions = VIDEO_BUFFER;
    if (playing) {
      started.current = true;
      safePlay(next);
    }
  });

  useEffect(() => {
    bindPlayer(player, playing, muted, loop, started);
  }, [loop, muted, player, playing]);

  useEventListener(player, "playToEnd", () => {
    onEnded?.();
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

export function ReelSoundtrack({
  uri,
  playing,
  muted,
  startMs = 0,
}: {
  uri: string;
  playing: boolean;
  muted: boolean;
  /** Début du son choisi par le vendeur. */
  startMs?: number;
}) {
  const started = useRef(false);
  // Créé dès le montage : le son est prêt quand la carte arrive à l'écran.
  const player = useVideoPlayer(uri, (next) => {
    next.loop = true;
    next.volume = 1;
    next.audioMixingMode = "mixWithOthers";
    next.muted = muted;
  });

  useEffect(() => {
    bindPlayer(
      player,
      playing && !muted,
      muted,
      true,
      started,
      Math.max(0, startMs) / 1000,
    );
  }, [muted, player, playing, startMs]);

  return (
    <View pointerEvents="none" style={styles.hiddenAudio}>
      <VideoView
        player={player}
        nativeControls={false}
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
