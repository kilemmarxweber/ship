import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";

import { BRAND } from "@/src/theme";

const SIZE = 64;

/**
 * Livreur à moto, vue de trois quarts, caisson Kuetu Shop à l'arrière.
 * `facing` retourne l'illustration selon le cap (vers la gauche / droite),
 * plus lisible qu'une icône qui tourne sur elle-même.
 */
export function RiderMarker({
  facing = "right",
  live = true,
  dimmed = false,
}: {
  facing?: "left" | "right";
  live?: boolean;
  dimmed?: boolean;
}) {
  const pulse = useSharedValue(0);
  const bob = useSharedValue(0);

  useEffect(() => {
    if (!live) {
      pulse.value = 0;
      bob.value = 0;
      return;
    }
    pulse.value = withRepeat(
      withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }),
      -1,
      false,
    );
    bob.value = withRepeat(
      withTiming(1, { duration: 420, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
  }, [live, pulse, bob]);

  const halo = useAnimatedStyle(() => ({
    opacity: 0.45 * (1 - pulse.value),
    transform: [{ scale: 0.6 + pulse.value * 0.9 }],
  }));
  const ride = useAnimatedStyle(() => ({
    transform: [{ translateY: -1.2 * bob.value }],
  }));

  return (
    <View style={styles.wrap} pointerEvents="none">
      <Animated.View style={[styles.halo, halo]} />
      <View style={styles.glow} />
      <View
        style={[
          styles.rider,
          { opacity: dimmed ? 0.55 : 1 },
          facing === "left" ? { transform: [{ scaleX: -1 }] } : null,
        ]}
      >
      <Animated.View style={[styles.rider, ride]}>
        <Svg width={SIZE} height={SIZE} viewBox="0 0 64 64">
          {/* Ombre au sol */}
          <Ellipse cx="33" cy="58" rx="22" ry="3.2" fill="rgba(0,0,0,0.22)" />
          {/* Roues */}
          <G>
            <Circle cx="16" cy="50" r="7.5" fill="#1F2933" />
            <Circle cx="16" cy="50" r="3.2" fill="#C9D1D9" />
            <Circle cx="50" cy="50" r="7.5" fill="#1F2933" />
            <Circle cx="50" cy="50" r="3.2" fill="#C9D1D9" />
          </G>
          {/* Caisson de livraison */}
          <Rect x="5" y="20" width="20" height="17" rx="3.5" fill={BRAND.greenDeep} />
          <Rect x="7" y="22" width="16" height="13" rx="2.5" fill={BRAND.green} />
          <Circle cx="15" cy="28.5" r="4" fill="#FFFFFF" />
          <Path
            d="M16.6 26.6c-.4-.5-1-.7-1.6-.7-.9 0-1.6.5-1.6 1.2 0 1.6 3.3.9 3.3 2.6 0 .8-.8 1.3-1.8 1.3-.7 0-1.4-.3-1.8-.8"
            stroke={BRAND.greenDeep}
            strokeWidth="1"
            fill="none"
            strokeLinecap="round"
          />
          {/* Scooter */}
          <Path
            d="M10 43c0-3 2-5 5-5h17l4-8h6l-2 8c4 0 8 2 10 6l1 2H10z"
            fill={BRAND.green}
          />
          <Path d="M22 40h14" stroke="#0B3D2A" strokeWidth="3" strokeLinecap="round" />
          <Path d="M42 30l4 12" stroke="#1F2933" strokeWidth="2.4" strokeLinecap="round" />
          <Path d="M41 29h6" stroke="#1F2933" strokeWidth="2.6" strokeLinecap="round" />
          <Circle cx="49.5" cy="36" r="1.6" fill="#FFE082" />
          {/* Pilote */}
          <Path
            d="M27 38c-1-6 0-12 4-15 3-2 6-1 8 1l3 6-5 2-2-3-1 9z"
            fill="#0F5132"
          />
          <Path d="M36 27l7 2" stroke="#0F5132" strokeWidth="3.4" strokeLinecap="round" />
          <Path d="M30 37l6 4 2 5" stroke="#183B2B" strokeWidth="3.6" strokeLinecap="round" fill="none" />
          {/* Casque */}
          <Circle cx="35" cy="15" r="7.5" fill={BRAND.green} />
          <Path d="M36 12.5h6.2a1.8 1.8 0 0 1 0 3.6H36z" fill="#0B2A1E" />
          <Path d="M29 12c2-4 7-5 10-3" stroke="#FFFFFF" strokeWidth="1.2" opacity="0.6" fill="none" />
        </Svg>
      </Animated.View>
      </View>
    </View>
  );
}

export const RIDER_MARKER_SIZE = SIZE;

const styles = StyleSheet.create({
  wrap: {
    width: SIZE,
    height: SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  halo: {
    position: "absolute",
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: BRAND.green,
  },
  glow: {
    position: "absolute",
    bottom: 2,
    width: 46,
    height: 14,
    borderRadius: 23,
    backgroundColor: "rgba(0,200,83,0.28)",
  },
  rider: { width: SIZE, height: SIZE },
});
