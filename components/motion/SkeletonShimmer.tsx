import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState } from "react";
import {
  StyleSheet,
  View,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

import { useMotionEnabled } from "@/src/animations/motion.config";
import { translate } from "@/src/i18n";
import { useColors } from "@/src/use-colors";

type BlockProps = {
  width?: DimensionValue;
  height?: DimensionValue;
  radius?: number;
  style?: StyleProp<ViewStyle>;
  /** `media` : reflet plus marqué, pour une image qui charge sur fond sombre. */
  tone?: "soft" | "media";
};

/**
 * Bloc de chargement avec reflet qui balaie. Une seule animation par bloc,
 * arrêtée au démontage. Sans animation si « Supprimer les animations ».
 */
export function SkeletonShimmer({
  width = "100%",
  height = 14,
  radius = 8,
  style,
  tone = "soft",
}: BlockProps) {
  const c = useColors();
  const enabled = useMotionEnabled();
  const [w, setW] = useState(0);
  const x = useSharedValue(0);

  useEffect(() => {
    if (!enabled || w === 0) return;
    x.set(0);
    x.set(withRepeat(
      withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) }),
      -1,
      false,
    ));
    return () => cancelAnimation(x);
  }, [enabled, w, x]);

  const sweep = useAnimatedStyle(() => ({
    transform: [{ translateX: -w + x.value * w * 2 }],
  }));

  const dark = tone === "media" || c.background === "#000000";
  const media = tone === "media";
  const base = dark
    ? `rgba(255,255,255,${media ? 0.08 : 0.07})`
    : "rgba(0,0,0,0.06)";
  const shine = dark
    ? `rgba(255,255,255,${media ? 0.2 : 0.1})`
    : "rgba(255,255,255,0.65)";

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[
        { width, height, borderRadius: radius, backgroundColor: base },
        styles.clip,
        style,
      ]}
    >
      {enabled && w > 0 ? (
        <Animated.View style={[StyleSheet.absoluteFill, sweep]}>
          <LinearGradient
            colors={["transparent", shine, "transparent"]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

/** Grille de cartes produits en chargement. */
export function ProductGridSkeleton({
  columns = 2,
  rows = 2,
  gap = 8,
  aspect = 1.45,
  style,
}: {
  columns?: number;
  rows?: number;
  gap?: number;
  /** hauteur / largeur de la carte */
  aspect?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const [w, setW] = useState(0);
  // floor : évite qu'un arrondi fasse passer la dernière carte à la ligne.
  const cell = w > 0 ? Math.floor((w - gap * (columns - 1)) / columns) : 0;
  return (
    <View
      accessibilityLabel={translate("loadingProducts")}
      accessibilityRole="progressbar"
      style={style}
    >
      {/* Mesure sans la marge intérieure éventuelle de `style`. */}
      <View
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        style={[styles.grid, { gap }]}
      >
      {cell > 0
        ? Array.from({ length: columns * rows }, (_, i) => (
            <View key={i} style={{ width: cell, gap: 8 }}>
              <SkeletonShimmer height={cell * aspect} radius={14} />
              <SkeletonShimmer width="80%" height={12} />
              <SkeletonShimmer width="45%" height={12} />
            </View>
          ))
        : null}
      </View>
    </View>
  );
}

/** Lignes de liste (conversations, commandes, boutiques, profils). */
export function ListSkeleton({
  rows = 6,
  avatar = 44,
  style,
}: {
  rows?: number;
  avatar?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      accessibilityLabel={translate("loading")}
      accessibilityRole="progressbar"
      style={[styles.list, style]}
    >
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.row}>
          {avatar > 0 ? (
            <SkeletonShimmer
              width={avatar}
              height={avatar}
              radius={avatar / 2}
            />
          ) : null}
          <View style={styles.lines}>
            <SkeletonShimmer width={i % 2 ? "55%" : "70%"} height={13} />
            <SkeletonShimmer width={i % 2 ? "85%" : "60%"} height={11} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  list: { gap: 18, paddingVertical: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  lines: { flex: 1, gap: 8 },
});
