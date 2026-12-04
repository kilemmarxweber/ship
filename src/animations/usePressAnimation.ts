import { useCallback } from "react";
import {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

import { useMotionEnabled } from "@/src/animations/motion.config";
import { SCALE, SPRING } from "@/src/animations/motion.tokens";

/**
 * Scale léger à l'appui, ressort au relâchement (thread UI).
 * Retourne le style animé et les deux callbacks à brancher sur Pressable.
 */
export function usePressAnimation({
  scaleTo = SCALE.button,
  opacityTo = 1,
  disabled = false,
}: { scaleTo?: number; opacityTo?: number; disabled?: boolean } = {}) {
  const enabled = useMotionEnabled();
  const pressed = useSharedValue(0);

  const style = useAnimatedStyle(() => ({
    opacity: interpolate(pressed.value, [0, 1], [1, opacityTo]),
    transform: [{ scale: interpolate(pressed.value, [0, 1], [1, scaleTo]) }],
  }));

  const onPressIn = useCallback(() => {
    if (disabled) return;
    pressed.set(enabled ? withSpring(1, SPRING.press) : 1);
  }, [disabled, enabled, pressed]);

  const onPressOut = useCallback(() => {
    pressed.set(enabled ? withSpring(0, SPRING.press) : 0);
  }, [enabled, pressed]);

  return { style, onPressIn, onPressOut };
}
