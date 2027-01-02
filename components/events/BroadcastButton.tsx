import { Ionicons } from "@expo/vector-icons";
import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

import { useMotionEnabled } from "@/src/animations/motion.config";

const RED = "#dc2626";

/** « Diffuser cet événement en direct » : rouge, avec un halo et un battement. */
export function BroadcastButton({ label, onPress }: { label: string; onPress: () => void }) {
  const motion = useMotionEnabled();
  const pulse = useSharedValue(0);
  useEffect(() => {
    if (!motion) return;
    pulse.set(0);
    pulse.set(withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1, false));
    return () => cancelAnimation(pulse);
  }, [motion, pulse]);
  const ring = useAnimatedStyle(() => ({
    opacity: interpolate(pulse.get(), [0, 1], [0.7, 0]),
    transform: [
      { scaleX: interpolate(pulse.get(), [0, 1], [1, 1.05]) },
      { scaleY: interpolate(pulse.get(), [0, 1], [1, 1.4]) },
    ],
  }));
  const beat = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(pulse.get(), [0, 0.25, 0.5, 1], [1, 1.025, 1, 1]) }],
  }));

  return (
    <View style={styles.wrap}>
      {motion ? <Animated.View pointerEvents="none" style={[styles.ring, ring]} /> : null}
      <Animated.View style={beat}>
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, pressed && { opacity: 0.85 }]}
        >
          <Ionicons name="radio" size={22} color="#fff" />
          <Text style={styles.label}>{label}</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Marge autour : le halo ne touche pas les blocs voisins.
  wrap: { marginVertical: 6 },
  ring: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: RED,
  },
  button: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: RED,
    shadowColor: RED,
    shadowOpacity: 0.5,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  label: { flexShrink: 1, color: "#fff", fontSize: 16, fontWeight: "900", textAlign: "center" },
});
