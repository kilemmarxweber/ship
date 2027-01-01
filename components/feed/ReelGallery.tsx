import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";

import { useLargeurPage } from "@/components/layout/Colonne";
import { ReelCover, ReelVideo } from "@/components/feed/ReelVideo";
import { isVideoUrl } from "@/src/api";
import { colors } from "@/src/theme";

const AUTO_MS = 3200;
const IDLE_MS = 4500;
/**
 * Vidéo plein écran (fil, boutique) : encart de téléchargement et vidéo gardée
 * une fois lue jusqu'au bout. Les petites cartes du mur, muettes, n'en ont pas.
 */
const FULL_SHARE = 0.9;

function SlideMedia({
  uri,
  poster,
  active,
  playing,
  muted,
  loop,
  onEnded,
  full = false,
  fill = false,
}: {
  uri: string;
  poster?: string | null;
  active: boolean;
  playing: boolean;
  muted: boolean;
  loop?: boolean;
  onEnded?: () => void;
  full?: boolean;
  fill?: boolean;
}) {
  if (!isVideoUrl(uri)) {
    return <ReelCover uri={uri} fill={fill} />;
  }
  // Poster stays mounted under the video so play/pause never flashes black.
  // Le lecteur reste monté en pause : reprise immédiate, sans rechargement.
  return (
    <View style={styles.placeholder}>
      {poster && !isVideoUrl(poster) ? <ReelCover uri={poster} fill={fill} /> : null}
      {active ? (
        <ReelVideo
          uri={uri}
          playing={playing}
          muted={muted}
          loop={loop}
          onEnded={onEnded}
          keep={full}
          badge={full}
          fitWide={full && !fill}
          backdrop={poster && !isVideoUrl(poster) ? poster : null}
        />
      ) : null}
    </View>
  );
}

export function ReelGallery(props: ReelGalleryProps) {
  // Remount only when the product / slide set changes — never on active on/off.
  return (
    <ReelGalleryContent
      key={`${props.restartToken}:${props.urls.join("|")}`}
      {...props}
    />
  );
}

/** Glissement parti du texte ou de la carte, posés par-dessus les images. */
export type GallerySwipe = {
  /** Le doigt glisse : les images le suivent. */
  drag: (dx: number) => void;
  /** Doigt levé : image suivante, précédente, ou retour en place. */
  release: (dx: number, velocityX: number) => void;
};

type ReelGalleryProps = {
  swipeRef?: Ref<GallerySwipe>;
  urls: string[];
  playing: boolean;
  muted: boolean;
  width: number;
  height: number;
  /** Reçoit l'appui (position du doigt) : double appui « J'aime ». */
  onTap: (event: GestureResponderEvent) => void;
  dotsBottom: number;
  restartToken: string | number;
  poster?: string | null;
  /**
   * Carte du fil sur grand écran : elle n'occupe qu'une partie de la largeur
   * mais reste une carte du fil (vidéo gardée), remplie sans bandes.
   */
  fill?: boolean;
};

function ReelGalleryContent({
  urls,
  playing,
  muted,
  width,
  height,
  onTap,
  dotsBottom,
  poster,
  swipeRef,
  fill = false,
}: ReelGalleryProps) {
  const scrollRef = useRef<{
    scrollTo: (opts: { x: number; y?: number; animated?: boolean }) => void;
  } | null>(null);
  const indexRef = useRef(0);
  const dragging = useRef(false);
  const resumeAt = useRef(0);
  const [index, setIndex] = useState(0);
  const screenWidth = useLargeurPage();

  const canCarousel = urls.length > 1;
  const currentIsVideo = canCarousel && isVideoUrl(urls[index] ?? "");
  // Une vidéo qui joue ne se fait pas défiler, ni sur l'image ni sur le texte.
  const canSwipe = canCarousel && (!currentIsVideo || !playing);

  // Appareil plié, déplié ou tourné : la même image reste en face.
  const lastWidth = useRef(width);
  useEffect(() => {
    if (lastWidth.current === width) return;
    lastWidth.current = width;
    scrollRef.current?.scrollTo({
      x: indexRef.current * width,
      animated: false,
    });
  }, [width]);

  const goNext = useCallback(() => {
    if (!canCarousel) return;
    const next = (indexRef.current + 1) % urls.length;
    indexRef.current = next;
    setIndex(next);
    scrollRef.current?.scrollTo({ x: next * width, animated: true });
  }, [canCarousel, urls.length, width]);

  useEffect(() => {
    if (!playing || !canCarousel || currentIsVideo) return;
    const tick = setInterval(() => {
      if (dragging.current || Date.now() < resumeAt.current) return;
      if (isVideoUrl(urls[indexRef.current] ?? "")) return;
      goNext();
    }, AUTO_MS);
    return () => clearInterval(tick);
  }, [canCarousel, currentIsVideo, goNext, playing, urls]);

  function onMomentumEnd(event: NativeSyntheticEvent<NativeScrollEvent>) {
    dragging.current = false;
    resumeAt.current = Date.now() + IDLE_MS;
    const next = Math.round(
      event.nativeEvent.contentOffset.x / Math.max(width, 1),
    );
    const clamped = Math.max(0, Math.min(urls.length - 1, next));
    indexRef.current = clamped;
    setIndex(clamped);
  }

  useImperativeHandle(
    swipeRef,
    () => ({
      drag(dx) {
        // Sur le web, l'accroche des pages ramènerait l'image à chaque pas.
        if (!canSwipe || Platform.OS === "web") return;
        dragging.current = true;
        const x = indexRef.current * width - dx;
        scrollRef.current?.scrollTo({
          x: Math.max(0, Math.min(x, (urls.length - 1) * width)),
          animated: false,
        });
      },
      release(dx, velocityX) {
        if (!canSwipe) return;
        dragging.current = false;
        resumeAt.current = Date.now() + IDLE_MS;
        const far = Math.abs(dx) > width / 5 || Math.abs(velocityX) > 500;
        const step = far && dx !== 0 ? (dx < 0 ? 1 : -1) : 0;
        const next = Math.max(0, Math.min(urls.length - 1, indexRef.current + step));
        indexRef.current = next;
        setIndex(next);
        scrollRef.current?.scrollTo({ x: next * width, animated: true });
      },
    }),
    [canSwipe, urls.length, width],
  );

  if (urls.length === 0) {
    return <View style={[styles.frame, { width, height }]} />;
  }
  const full = fill || width >= screenWidth * FULL_SHARE;

  if (!canCarousel) {
    const only = urls[0];
    return (
      <Pressable style={[styles.frame, { width, height }]} onPress={onTap}>
        <SlideMedia
          uri={only}
          poster={poster}
          active
          playing={playing}
          muted={muted}
          full={full}
          fill={fill}
        />
      </Pressable>
    );
  }

  return (
    <View style={[styles.frame, { width, height }]}>
      <ScrollView
        ref={scrollRef as never}
        horizontal
        pagingEnabled
        nestedScrollEnabled
        directionalLockEnabled
        disableIntervalMomentum
        scrollEnabled={canSwipe}
        showsHorizontalScrollIndicator={false}
        onScrollBeginDrag={() => {
          dragging.current = true;
          resumeAt.current = Date.now() + IDLE_MS;
        }}
        onScrollEndDrag={onMomentumEnd}
        onMomentumScrollEnd={onMomentumEnd}
        keyboardShouldPersistTaps="handled"
      >
        {urls.map((uri, slide) => (
          <Pressable
            key={`${uri}-${slide}`}
            style={{ width, height }}
            onPress={onTap}
          >
            <SlideMedia
              uri={uri}
              poster={poster}
              active={index === slide}
              playing={playing}
              muted={muted}
              loop={false}
              onEnded={playing && index === slide ? goNext : undefined}
              full={full}
              fill={fill}
            />
          </Pressable>
        ))}
      </ScrollView>
      <View style={[styles.dots, { bottom: dotsBottom }]} pointerEvents="none">
        {urls.map((_, slide) => (
          <View
            key={slide}
            style={[styles.dot, slide === index && styles.dotOn]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    position: "absolute",
    top: 0,
    left: 0,
    overflow: "hidden",
  },
  placeholder: {
    ...StyleSheet.absoluteFill,
  },
  dots: {
    position: "absolute",
    left: 0,
    right: 64,
    flexDirection: "row",
    justifyContent: "center",
    gap: 5,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.35)",
  },
  dotOn: {
    width: 16,
    backgroundColor: colors.emerald,
  },
});
