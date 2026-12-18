import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useEffect } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

import { mediaUrl } from "@/src/api";
import { useMotionEnabled } from "@/src/animations/motion.config";
import { VIDEO_STYLE_MODELS, type VideoStyleModel } from "@/src/image-style";
import type { SlideMotion } from "@/src/soundtrack";

import { colors } from "@/src/theme";

const ACCENT = colors.primary;

const STEP_MS = 1600;

/** Position de la vignette pour un mouvement, t de 0 à 1. */
function motionFrame(motion: SlideMotion | undefined, t: number) {
  "worklet";
  switch (motion) {
    case "zoom-in":
      return { scale: 1 + 0.22 * t, x: 0, y: 0 };
    case "zoom-out":
      return { scale: 1.22 - 0.22 * t, x: 0, y: 0 };
    case "pan-left":
      return { scale: 1.25, x: 10 - 20 * t, y: 0 };
    case "pan-right":
      return { scale: 1.25, x: -10 + 20 * t, y: 0 };
    case "pan-up":
      return { scale: 1.25, x: 0, y: 12 - 24 * t };
    default:
      return { scale: 1, x: 0, y: 0 };
  }
}

/**
 * Vignette animée : joue en boucle les mouvements du modèle (zoom,
 * travelling…), pour voir la différence entre deux modèles avant de choisir.
 */
function ModelThumb({
  cover,
  motions,
}: {
  cover: string;
  motions: readonly SlideMotion[];
}) {
  const motionOn = useMotionEnabled();
  const progress = useSharedValue(0);
  const steps = Math.max(1, motions.length);
  const first = motions[0];
  const second = motions[1];

  useEffect(() => {
    if (!motionOn) return;
    progress.value = 0;
    progress.value = withRepeat(
      withTiming(steps, {
        duration: STEP_MS * steps,
        easing: Easing.inOut(Easing.quad),
      }),
      -1,
      false,
    );
    return () => cancelAnimation(progress);
  }, [motionOn, progress, steps]);

  const style = useAnimatedStyle(() => {
    const index = Math.min(steps - 1, Math.floor(progress.value));
    const t = progress.value - index;
    const frame = motionFrame(index === 0 ? first : second, t);
    return {
      transform: [
        { translateX: frame.x },
        { translateY: frame.y },
        { scale: frame.scale },
      ],
    };
  });

  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Image
        source={{ uri: cover }}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
      />
    </Animated.View>
  );
}

/** Panneau modèles (inline, au-dessus de Ma Story / Suivant). */
export function ArticleTemplatePanel({
  visible,
  selectedId,
  previewUrl,
  onSelect,
  onClose,
}: {
  visible: boolean;
  selectedId: string | null;
  previewUrl?: string | null;
  onSelect: (model: VideoStyleModel) => void;
  onClose: () => void;
}) {
  if (!visible) return null;
  const cover = previewUrl ? (mediaUrl(previewUrl) ?? previewUrl) : null;

  return (
    <View style={styles.sheet}>
      <View style={styles.head}>
        <Pressable
          onPress={onClose}
          hitSlop={10}
          accessibilityLabel="Sans modèle"
          style={styles.headBtn}
        >
          <Ionicons name="ban-outline" size={22} color="#FFFFFF" />
        </Pressable>
        <Text style={styles.headTitle}>Sélectionner un modèle</Text>
        <Pressable
          onPress={onClose}
          hitSlop={10}
          accessibilityLabel="Fermer"
          style={styles.headBtn}
        >
          <Ionicons name="close" size={22} color="#FFFFFF" />
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {VIDEO_STYLE_MODELS.map((model) => {
          const on = selectedId === model.id;
          return (
            <Pressable
              key={model.id}
              onPress={() => onSelect(model)}
              style={styles.item}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <View
                style={[
                  styles.thumb,
                  on && styles.thumbOn,
                  on && { borderColor: ACCENT },
                ]}
              >
                {cover ? (
                  <ModelThumb cover={cover} motions={model.motions} />
                ) : (
                  <View style={styles.placeholder}>
                    <Ionicons
                      name="images-outline"
                      size={22}
                      color="rgba(255,255,255,0.45)"
                    />
                  </View>
                )}
                {on ? <View style={styles.glow} /> : null}
              </View>
              <Text style={styles.label} numberOfLines={1}>
                {model.label}
              </Text>
              <Text style={styles.detail} numberOfLines={2}>
                {model.detail}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** @deprecated alias — le panneau est maintenant inline */
export const ArticleTemplateSheet = ArticleTemplatePanel;

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: "#121212",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderCurve: "continuous",
    paddingTop: 4,
    gap: 12,
    marginHorizontal: -12,
    paddingBottom: 4,
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    minHeight: 44,
  },
  headBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  headTitle: {
    flex: 1,
    textAlign: "center",
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },
  row: {
    paddingHorizontal: 16,
    gap: 12,
    paddingBottom: 8,
  },
  item: { width: 84, gap: 6, alignItems: "center" },
  thumb: {
    width: 84,
    height: 112,
    borderRadius: 10,
    borderCurve: "continuous",
    overflow: "hidden",
    backgroundColor: "#2A2A2E",
    borderWidth: 2,
    borderColor: "transparent",
  },
  thumbOn: {
    borderWidth: 2.5,
  },
  glow: {
    ...StyleSheet.absoluteFill,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.85)",
    borderRadius: 8,
  },
  placeholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  detail: {
    color: "rgba(255,255,255,0.55)",
    fontSize: 9,
    lineHeight: 11,
    textAlign: "center",
    width: "100%",
    marginTop: -3,
  },
  label: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "600",
    textAlign: "center",
    width: "100%",
  },
});
