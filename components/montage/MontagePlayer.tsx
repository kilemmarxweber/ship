/**
 * Vidéo produit jouée en direct à partir de la recette `MontageSpec` : la
 * même que le MP4 fabriqué par le serveur (mêmes plans, mêmes mouvements
 * via `shotTransform`, mêmes transitions, image de fin). Sert d'aperçu
 * instantané dans le studio et de lecture légère dans le fil.
 *
 * La photo garde exactement la taille qu'elle a sans animation sur l'écran
 * qui joue la vidéo (`framing`) : `ProductWallImage` dans le studio,
 * `ReelCover` dans le fil. Un léger zoom l'anime, jamais quand elle est
 * montrée entière. Les textes restent placés comme dans le MP4 (zone 9:16).
 */
import { Image } from "expo-image";
import { memo, useEffect, useMemo, useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { ReelCover, reelNeedsContain } from "@/components/feed/ReelVideo";
import { ProductWallImage } from "@/components/media/ProductWallImage";
import {
  shotTransform,
  transitionMs,
  type MontageSpec,
  type MontageText,
} from "@/src/montage/build";
import type { Focus, MontageTransition, ShotMotion } from "@/src/montage/templates";

const FULL: Focus = { x: 0.5, y: 0.5, zoom: 1 };
const BRAND_ORANGE = "#FF6600";

/**
 * Cadrage des photos fixes de l'écran : studio (mur), fil (plein écran) ou
 * carte du fil sur grand écran (remplie, sans bandes).
 */
type Framing = "wall" | "reel" | "fill";

/** Proportions des photos déjà chargées (largeur / hauteur). */
const photoRatios = new Map<string, number>();

type Segment = {
  kind: "cut" | "grid" | "end";
  image: number;
  startMs: number;
  endMs: number;
  motion: ShotMotion;
  focus: Focus;
  transition: MontageTransition;
};

/** Plans à jouer, dans l'ordre (mosaïque, plans, image de fin). */
function timeline(spec: MontageSpec): Segment[] {
  const list: Segment[] = [];
  if (spec.grid) {
    list.push({
      kind: "grid",
      image: 0,
      startMs: spec.grid.startMs,
      endMs: spec.grid.endMs,
      motion: "zoom-in",
      focus: FULL,
      transition: "cut",
    });
  }
  for (const cut of spec.cuts) {
    list.push({ kind: "cut", ...cut });
  }
  if (spec.endCard) {
    list.push({
      kind: "end",
      image: 0,
      startMs: spec.endCard.startMs,
      endMs: spec.endCard.endMs,
      motion: "still",
      focus: FULL,
      transition: "fade",
    });
  }
  return list.filter((seg) => seg.endMs > seg.startMs);
}

/**
 * Recette jouable telle quelle (fil, fiche article) : bonne version, au moins
 * un plan, et uniquement des photos (une vidéo importée garde son lecteur).
 */
export function playableMontage(
  montage: unknown,
  images: string[],
  isVideo: (url: string) => boolean,
): MontageSpec | null {
  if (!montage || typeof montage !== "object") return null;
  const spec = montage as Partial<MontageSpec>;
  if (spec.v !== 1 || !Array.isArray(spec.cuts) || !spec.cuts.length) return null;
  if (!Array.isArray(spec.texts) || typeof spec.beatMs !== "number") return null;
  if (!images.length || images.some(isVideo)) return null;
  return spec as MontageSpec;
}

type Props = {
  spec: MontageSpec;
  /** Adresses affichables des photos (dans l'ordre de l'article). */
  images: string[];
  playing?: boolean;
  logoUri?: string | null;
  /** Crédit du son (CC BY), affiché sur l'image de fin. */
  credit?: string | null;
  /** Aller au premier plan de cette photo (vignette touchée). */
  seekImage?: number | null;
  showTexts?: boolean;
  framing?: Framing;
  style?: StyleProp<ViewStyle>;
};

export const MontagePlayer = memo(function MontagePlayer({
  spec,
  images,
  playing = true,
  logoUri = null,
  credit = null,
  seekImage = null,
  showTexts = true,
  framing = "wall",
  style,
}: Props) {
  const segments = useMemo(() => timeline(spec), [spec]);
  const [box, setBox] = useState({ w: 0, h: 0 });
  // `tick` augmente à chaque plan : le plan courant a la clé tick, le
  // précédent (encore visible pendant la transition) la clé tick - 1.
  const [pos, setPos] = useState({ index: 0, tick: 0, prev: null as number | null });
  const [seen, setSeen] = useState({ spec, seekImage });

  // Nouvelle recette, ou vignette touchée : on repart au bon plan
  // (ajustement pendant le rendu, plutôt qu'un setState dans un effet).
  if (seen.spec !== spec || seen.seekImage !== seekImage) {
    setSeen({ spec, seekImage });
    const target =
      seekImage === null || seen.seekImage === seekImage
        ? 0
        : Math.max(
            0,
            segments.findIndex((seg) => seg.kind === "cut" && seg.image === seekImage),
          );
    setPos({ index: target, tick: pos.tick + 2, prev: null });
  }
  const index = Math.min(pos.index, Math.max(0, segments.length - 1));
  const current = segments[index];

  useEffect(() => {
    if (!playing || !current) return;
    const timer = setTimeout(() => {
      setPos((p) => ({
        index: (p.index + 1) % segments.length,
        tick: p.tick + 1,
        prev: p.index,
      }));
    }, current.endMs - current.startMs);
    return () => clearTimeout(timer);
  }, [current, playing, segments.length, pos.tick]);

  // Photo suivante chargée d'avance.
  useEffect(() => {
    const next = segments[(index + 1) % Math.max(1, segments.length)];
    const uri = next ? images[next.image % Math.max(1, images.length)] : null;
    if (uri) void Image.prefetch(uri).catch(() => undefined);
  }, [images, index, segments]);

  function onLayout(e: LayoutChangeEvent) {
    const { width, height } = e.nativeEvent.layout;
    setBox({ w: width, h: height });
  }

  // Textes placés comme dans le MP4 : zone 9:16 au centre de l'écran.
  const textW = Math.min(box.w, (box.h * 9) / 16);
  const textBox = { w: textW, h: (textW * 16) / 9 };

  // Un texte est montré pendant tout plan dont le milieu tombe dans sa durée.
  const mid = current ? (current.startMs + current.endMs) / 2 : 0;
  const texts = showTexts && current
    ? spec.texts.filter((t) => t.startMs <= mid && t.endMs > mid)
    : [];
  const prev = pos.prev !== null ? segments[pos.prev] : null;

  return (
    <View style={[styles.root, style]} onLayout={onLayout}>
      {box.w > 0 && current ? (
        <View style={{ width: box.w, height: box.h, overflow: "hidden" }}>
          {prev ? (
            <Layer
              key={`seg-${pos.tick - 1}`}
              seg={prev}
              images={images}
              box={box}
              playing={false}
              look={spec.look}
              logoUri={logoUri}
              framing={framing}
              transition="cut"
              transMs={0}
            />
          ) : null}
          <Layer
            key={`seg-${pos.tick}`}
            seg={current}
            images={images}
            box={box}
            playing={playing}
            look={spec.look}
            logoUri={logoUri}
            framing={framing}
            transition={prev ? current.transition : "cut"}
            transMs={prev ? transitionMs(current.transition, spec.beatMs) : 0}
            onEntered={() => setPos((p) => (p.prev === null ? p : { ...p, prev: null }))}
          />
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: (box.w - textBox.w) / 2,
              top: (box.h - textBox.h) / 2,
              width: textBox.w,
              height: textBox.h,
            }}
          >
            {texts.map((text) => (
              <TextBadge key={`${text.kind}-${text.startMs}`} text={text} box={textBox} />
            ))}
            {credit && current.kind === "end" ? (
              <Text
                style={[styles.credit, { bottom: textBox.h * 0.15, fontSize: 11 * (textBox.w / 360) }]}
                numberOfLines={1}
              >
                Son : {credit}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
});

function Layer({
  seg,
  images,
  box,
  playing,
  look,
  logoUri,
  framing,
  transition,
  transMs,
  onEntered,
}: {
  seg: Segment;
  images: string[];
  box: { w: number; h: number };
  playing: boolean;
  look: MontageSpec["look"];
  logoUri: string | null;
  framing: Framing;
  transition: MontageTransition;
  transMs: number;
  onEntered?: () => void;
}) {
  const p = useSharedValue(0);
  const enter = useSharedValue(transition === "cut" || transMs <= 0 ? 1 : 0);
  const motion = seg.motion;
  const focus = seg.focus;
  const { w, h } = box;
  const uri = images[seg.image % Math.max(1, images.length)] ?? null;
  const [ratio, setRatio] = useState(() => (uri ? (photoRatios.get(uri) ?? null) : null));
  // Photo montrée entière : immobile, rien n'est coupé sur les côtés.
  const entire =
    seg.kind === "cut" &&
    ratio !== null &&
    framing !== "fill" &&
    (framing === "reel" ? reelNeedsContain(ratio, w / Math.max(h, 1)) : ratio > 1);

  // En pause (ou devenu le plan précédent), le cadrage reste figé.
  useEffect(() => {
    if (!playing) {
      cancelAnimation(p);
      return;
    }
    p.value = 0;
    p.value = withTiming(1, { duration: seg.endMs - seg.startMs, easing: Easing.linear });
    return () => cancelAnimation(p);
  }, [p, playing, seg.endMs, seg.startMs]);

  useEffect(() => {
    if (enter.value >= 1) {
      onEntered?.();
      return;
    }
    enter.value = withTiming(1, { duration: transMs, easing: Easing.out(Easing.quad) }, (done) => {
      if (done && onEntered) runOnJS(onEntered)();
    });
    // Une seule entrée par plan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const motionStyle = useAnimatedStyle(() => {
    const v = entire ? { zoom: 1, cx: 0.5, cy: 0.5 } : shotTransform(motion, focus, p.value);
    return {
      transform: [
        { translateX: -(v.cx - 0.5) * w * v.zoom },
        { translateY: -(v.cy - 0.5) * h * v.zoom },
        { scale: v.zoom },
      ],
    };
  });

  const enterStyle = useAnimatedStyle(() => {
    const k = enter.value;
    switch (transition) {
      case "fade":
        return { opacity: k };
      case "slide-left":
        return { transform: [{ translateX: (1 - k) * w }] };
      case "slide-up":
        return { transform: [{ translateY: (1 - k) * h }] };
      case "zoom":
        return { opacity: k, transform: [{ scale: 1 + 0.2 * (1 - k) }] };
      default:
        return {};
    }
  });

  const flashStyle = useAnimatedStyle(() => ({
    opacity: transition === "flash" ? 1 - enter.value : 0,
  }));

  return (
    <Animated.View style={[StyleSheet.absoluteFill, enterStyle]}>
      <Animated.View style={[StyleSheet.absoluteFill, motionStyle]}>
        <Canvas
          seg={seg}
          images={images}
          box={box}
          look={look}
          logoUri={logoUri}
          framing={framing}
          onRatio={setRatio}
        />
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.flash, flashStyle]}
      />
    </Animated.View>
  );
}

/** Contenu d'un plan : photo, mosaïque ou image de fin. */
function Canvas({
  seg,
  images,
  box,
  look,
  logoUri,
  framing,
  onRatio,
}: {
  seg: Segment;
  images: string[];
  box: { w: number; h: number };
  look: MontageSpec["look"];
  logoUri: string | null;
  framing: Framing;
  onRatio: (ratio: number) => void;
}) {
  const uri = images[seg.image % Math.max(1, images.length)] ?? null;
  if (seg.kind === "grid") {
    const gap = Math.max(4, box.w * 0.011);
    const picks = images.slice(0, Math.min(4, images.length));
    const four = picks.length >= 4;
    const halfW = (box.w - gap * 3) / 2;
    const halfH = (box.h - gap * 3) / 2;
    const cells = four
      ? [0, 1, 2, 3].map((i) => ({
          left: gap + (i % 2) * (halfW + gap),
          top: gap + Math.floor(i / 2) * (halfH + gap),
          width: halfW,
          height: halfH,
        }))
      : [
          { left: gap, top: gap, width: box.w - gap * 2, height: halfH },
          { left: gap, top: gap * 2 + halfH, width: halfW, height: halfH },
          { left: gap * 2 + halfW, top: gap * 2 + halfH, width: halfW, height: halfH },
        ];
    return (
      <View style={[StyleSheet.absoluteFill, styles.dark]}>
        {cells.map((cell, i) => (
          <Image
            key={i}
            source={{ uri: picks[i % picks.length] }}
            style={{ position: "absolute", ...cell }}
            contentFit="cover"
          />
        ))}
        {look === "warm" ? <View style={[StyleSheet.absoluteFill, styles.warm]} /> : null}
      </View>
    );
  }
  if (seg.kind === "end") {
    const size = box.w * 0.28;
    return (
      <View style={[StyleSheet.absoluteFill, styles.dark]}>
        {uri ? (
          <Image
            source={{ uri }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            blurRadius={40}
          />
        ) : null}
        <View style={[StyleSheet.absoluteFill, styles.endShade]} />
        {logoUri ? (
          <Image
            source={{ uri: logoUri }}
            style={{
              position: "absolute",
              width: size,
              height: size,
              borderRadius: size / 2,
              borderWidth: 4,
              borderColor: "#FFFFFF",
              left: (box.w - size) / 2,
              top: box.h * 0.34 - size / 2,
            }}
            contentFit="cover"
          />
        ) : null}
      </View>
    );
  }
  return (
    <View style={[StyleSheet.absoluteFill, styles.dark]}>
      {uri ? <PhotoShot key={uri} uri={uri} framing={framing} onRatio={onRatio} /> : null}
      {look === "warm" ? <View style={[StyleSheet.absoluteFill, styles.warm]} /> : null}
    </View>
  );
}

/** La photo exactement comme elle est affichée sans animation sur cet écran. */
function PhotoShot({
  uri,
  framing,
  onRatio,
}: {
  uri: string;
  framing: Framing;
  onRatio: (ratio: number) => void;
}) {
  const report = (ratio: number) => {
    photoRatios.set(uri, ratio);
    onRatio(ratio);
  };
  if (framing !== "wall") {
    return <ReelCover uri={uri} fill={framing === "fill"} onRatio={report} />;
  }
  return (
    <ProductWallImage
      uri={uri}
      style={StyleSheet.absoluteFill}
      onLoad={(event) => {
        const { width, height } = event.source;
        if (width > 0 && height > 0) report(width / height);
      }}
    />
  );
}

/** Textes de la recette, placés comme dans le MP4 (écran 720 × 1280). */
function TextBadge({ text, box }: { text: MontageText; box: { w: number; h: number } }) {
  const k = box.w / 720;
  const at = (y: number) => y * k;
  if (text.kind === "badge") {
    const promo = /^-|PROMO/.test(text.text);
    return (
      <View
        style={[
          styles.pill,
          {
            left: 36 * k,
            top: at(150),
            backgroundColor: promo ? "#FF2D55" : "#00C853",
            paddingHorizontal: 18 * k,
            paddingVertical: 5 * k,
          },
        ]}
      >
        <Text style={[styles.pillText, { fontSize: 30 * k, color: promo ? "#FFFFFF" : "#000000" }]}>
          {text.text.toUpperCase()}
        </Text>
      </View>
    );
  }
  const centered = { left: 0, right: 0, alignItems: "center" as const };
  if (text.kind === "price") {
    const big = text.size === "xl";
    const style =
      text.position === "center"
        ? { top: box.h / 2 - (big ? 60 : 40) * k }
        : { bottom: box.h - at(980) };
    return (
      <View style={[styles.anchor, centered, style]}>
        <View
          style={[
            styles.pill,
            styles.inline,
            { backgroundColor: BRAND_ORANGE, paddingHorizontal: 26 * k, paddingVertical: 6 * k },
          ]}
        >
          <Text style={[styles.pillText, { fontSize: (big ? 70 : 44) * k, color: "#000000" }]}>
            {text.text}
          </Text>
        </View>
      </View>
    );
  }
  if (text.kind === "cta") {
    return (
      <View style={[styles.anchor, centered, { bottom: at(230) }]}>
        <Text style={[styles.cta, { fontSize: 32 * k }]}>{text.text}</Text>
      </View>
    );
  }
  const big = text.size === "xl";
  const style =
    text.position === "top"
      ? { top: at(150 + 70) }
      : text.position === "center"
        ? { top: box.h / 2 - 50 * k }
        : { bottom: box.h - at(980) };
  return (
    <View style={[styles.anchor, centered, style]}>
      <Text
        style={[
          styles.title,
          {
            fontSize: (big ? 60 : 44) * k,
            paddingHorizontal: 22 * k,
            paddingVertical: 12 * k,
            borderRadius: 20 * k,
            maxWidth: box.w * 0.9,
          },
        ]}
      >
        {text.text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: "center", justifyContent: "center", backgroundColor: "#000000" },
  dark: { backgroundColor: "#0B0B0B" },
  endShade: { backgroundColor: "rgba(0,0,0,0.6)" },
  warm: { backgroundColor: "rgba(255,140,40,0.08)" },
  flash: { backgroundColor: "#FFFFFF" },
  anchor: { position: "absolute" },
  inline: { position: "relative" },
  pill: { position: "absolute", borderRadius: 999, borderCurve: "continuous" },
  pillText: { fontWeight: "800" },
  title: {
    color: "#FFFFFF",
    fontWeight: "800",
    textAlign: "center",
    backgroundColor: "rgba(0,0,0,0.5)",
    overflow: "hidden",
  },
  cta: {
    color: "#FFFFFF",
    fontWeight: "700",
    textShadowColor: "rgba(0,0,0,0.6)",
    textShadowRadius: 6,
  },
  credit: {
    position: "absolute",
    left: 0,
    right: 0,
    textAlign: "center",
    color: "rgba(255,255,255,0.85)",
    fontWeight: "600",
  },
});
