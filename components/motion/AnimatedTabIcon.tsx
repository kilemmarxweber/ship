import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { useEffect } from "react";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

import { useMotionEnabled } from "@/src/animations/motion.config";
import { SPRING } from "@/src/animations/motion.tokens";
import { useBumpOnIncrease } from "@/src/animations/useCartAnimation";

type IconName = ComponentProps<typeof Ionicons>["name"];

/**
 * Icône d'onglet : grossit légèrement et remonte quand l'onglet devient
 * actif ; rebondit quand `count` augmente (panier, messages non lus).
 */
export function AnimatedTabIcon({
  name,
  focusedName,
  focused,
  size,
  color,
  count = 0,
}: {
  name: IconName;
  focusedName: IconName;
  focused: boolean;
  size: number;
  color: string;
  count?: number;
}) {
  const enabled = useMotionEnabled();
  const active = useSharedValue(focused ? 1 : 0);

  useEffect(() => {
    active.set(enabled
      ? withSpring(focused ? 1 : 0, SPRING.gentle)
      : focused
        ? 1
        : 0);
  }, [focused, enabled, active]);

  const focusStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: -1.5 * active.value },
      { scale: 1 + 0.08 * active.value },
    ],
  }));
  const bump = useBumpOnIncrease(count);

  return (
    <Animated.View style={bump}>
      <Animated.View style={focusStyle}>
        <Ionicons name={focused ? focusedName : name} size={size} color={color} />
      </Animated.View>
    </Animated.View>
  );
}
