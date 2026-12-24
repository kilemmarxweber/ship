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
import { shotTransform } from "@/src/montage/build";
import {
  MONTAGE_DURATIONS,
  MONTAGE_TEMPLATES,
  type MontageTemplate,
  type TemplateId,
} from "@/src/montage/templates";
import { colors, darkColors, lightColors, type ThemeColors } from "@/src/theme";
import { useColors } from "@/src/use-colors";

const ACCENT = colors.primary;
const THUMB_W = 84;
const THUMB_H = 112;

/** Durée d'un plan de vignette : rapide pour les modèles énergiques. */
function stepMs(tpl: MontageTemplate) {
  return tpl.energy === 3 ? 700 : tpl.energy === 2 ? 1100 : 1600;
}

/**
 * Vignette animée : enchaîne les plans du modèle sur la photo (mêmes
 * mouvements que la vidéo), pour voir la différence avant de choisir.
 */
function ModelThumb({ cover, tpl }: { cover: string; tpl: MontageTemplate }) {
  const styles = useStyles();
  const motionOn = useMotionEnabled();
  const progress = useSharedValue(0);
  const steps = Math.max(tpl.motions.length, Math.min(3, tpl.singleShots.length));
  const motions = tpl.motions;
  const shots = tpl.singleShots;
  const duration = stepMs(tpl);

  useEffect(() => {
    if (!motionOn) return;
    progress.value = 0;
    progress.value = withRepeat(
      withTiming(steps, { duration: duration * steps, easing: Easing.linear }),
      -1,
      false,
    );
    return () => cancelAnimation(progress);
  }, [duration, motionOn, progress, steps]);

  const style = useAnimatedStyle(() => {
    const index = Math.min(steps - 1, Math.floor(progress.value));
    const t = progress.value - index;
    const v = shotTransform(
      motions[index % motions.length]!,
      shots[index % shots.length]!,
      t,
    );
    return {
      transform: [
        { translateX: -(v.cx - 0.5) * THUMB_W * v.zoom },
        { translateY: -(v.cy - 0.5) * THUMB_H * v.zoom },
        { scale: v.zoom },
      ],
    };
  });

  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" />
      {tpl.look === "warm" ? <View style={[StyleSheet.absoluteFill, styles.warm]} /> : null}
    </Animated.View>
  );
}

function durationLabel(ms: number) {
  return `${Math.round(ms / 1000)} s`;
}

/** Panneau modèles vidéo (inline, au-dessus de Ma Story / Suivant). */
export function ArticleTemplatePanel({
  visible,
  selectedId,
  durationMs,
  imageCount,
  previewUrl,
  onSelect,
  onDuration,
  onNone,
  onClose,
}: {
  visible: boolean;
  selectedId: TemplateId | null;
  durationMs: number;
  imageCount: number;
  previewUrl?: string | null;
  onSelect: (id: TemplateId) => void;
  onDuration: (ms: number) => void;
  /** « Sans modèle » : photos fixes, sans vidéo. */
  onNone: () => void;
  onClose: () => void;
}) {
  const c = useColors();
  const styles = useStyles();
  if (!visible) return null;
  const cover = previewUrl ? (mediaUrl(previewUrl) ?? previewUrl) : null;

  return (
    <View style={styles.sheet}>
      <View style={styles.head}>
        <Pressable
          onPress={onNone}
          hitSlop={10}
          accessibilityLabel="Sans modèle"
          accessibilityState={{ selected: selectedId === null }}
          style={[styles.headBtn, selectedId === null && styles.headBtnOn]}
        >
          <Ionicons name="ban-outline" size={22} color={c.text} />
        </Pressable>
        <Text style={styles.headTitle}>Modèle de vidéo</Text>
        <Pressable
          onPress={onClose}
          hitSlop={10}
          accessibilityLabel="Fermer"
          style={styles.headBtn}
        >
          <Ionicons name="close" size={22} color={c.text} />
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {MONTAGE_TEMPLATES.map((tpl) => {
          const on = selectedId === tpl.id;
          // Mosaïque seulement à partir de 3 photos : on le dit.
          const detail =
            tpl.grid && imageCount < 3 ? "Mosaïque dès 3 photos" : tpl.detail;
          return (
            <Pressable
              key={tpl.id}
              onPress={() => onSelect(tpl.id)}
              style={styles.item}
              accessibilityRole="button"
              accessibilityLabel={`Modèle ${tpl.label}`}
              accessibilityState={{ selected: on }}
            >
              <View style={[styles.thumb, on && styles.thumbOn, on && { borderColor: ACCENT }]}>
                {cover ? (
                  <ModelThumb cover={cover} tpl={tpl} />
                ) : (
                  <View style={styles.placeholder}>
                    <Ionicons name="images-outline" size={22} color={c.textMuted} />
                  </View>
                )}
                {tpl.badge ? (
                  <View style={[styles.badge, tpl.badge === "PROMO" ? styles.badgePromo : styles.badgeNew]}>
                    <Text
                      style={[styles.badgeText, tpl.badge !== "PROMO" && styles.badgeTextDark]}
                      numberOfLines={1}
                    >
                      {tpl.badge}
                    </Text>
                  </View>
                ) : null}
                {on ? <View style={styles.glow} /> : null}
              </View>
              <Text style={styles.label} numberOfLines={1}>
                {tpl.label}
              </Text>
              <Text style={styles.detail} numberOfLines={2}>
                {detail}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {selectedId ? (
        <View style={styles.durations} accessibilityRole="radiogroup">
          <Text style={styles.durationsLabel}>Durée</Text>
          {MONTAGE_DURATIONS.map((ms) => {
            const on = Math.abs(durationMs - ms) < 500;
            return (
              <Pressable
                key={ms}
                onPress={() => onDuration(ms)}
                style={[styles.chip, on && styles.chipOn]}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`Durée ${durationLabel(ms)}`}
              >
                <Text style={[styles.chipText, on && styles.chipTextOn]}>{durationLabel(ms)}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/** @deprecated alias — le panneau est maintenant inline */
export const ArticleTemplateSheet = ArticleTemplatePanel;

function useStyles() {
  return useColors() === lightColors ? SHEETS.light : SHEETS.dark;
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
  sheet: {
    backgroundColor: c.sheet,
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
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  headBtnOn: { backgroundColor: "rgba(127,127,140,0.18)" },
  headTitle: {
    flex: 1,
    textAlign: "center",
    color: c.text,
    fontSize: 16,
    fontWeight: "700",
  },
  row: {
    paddingHorizontal: 16,
    gap: 12,
    paddingBottom: 4,
  },
  item: { width: THUMB_W, gap: 6, alignItems: "center" },
  thumb: {
    width: THUMB_W,
    height: THUMB_H,
    borderRadius: 10,
    borderCurve: "continuous",
    overflow: "hidden",
    backgroundColor: "rgba(127,127,140,0.18)",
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
  warm: { backgroundColor: "rgba(255,140,40,0.12)" },
  placeholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: 6,
    left: 6,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 999,
  },
  badgePromo: { backgroundColor: "#FF2D55" },
  badgeNew: { backgroundColor: "#00C853" },
  badgeText: { color: "#FFFFFF", fontSize: 8, fontWeight: "800" },
  badgeTextDark: { color: "#000000" },
  detail: {
    color: c.textMuted,
    fontSize: 9,
    lineHeight: 11,
    textAlign: "center",
    width: "100%",
    marginTop: -3,
  },
  label: {
    color: c.text,
    fontSize: 11,
    fontWeight: "600",
    textAlign: "center",
    width: "100%",
  },
  durations: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  durationsLabel: {
    color: c.textMuted,
    fontSize: 12,
    fontWeight: "600",
    marginRight: 4,
  },
  chip: {
    minHeight: 32,
    paddingHorizontal: 14,
    borderRadius: 999,
    justifyContent: "center",
    backgroundColor: "rgba(127,127,140,0.16)",
  },
  chipOn: { backgroundColor: c.text },
  chipText: { color: c.text, fontSize: 13, fontWeight: "700" },
  chipTextOn: { color: c.sheet },
});

const SHEETS = {
  light: makeStyles(lightColors),
  dark: makeStyles(darkColors),
};
