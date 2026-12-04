import { useEffect, useRef } from "react";
import {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { useMotionEnabled } from "@/src/animations/motion.config";
import { DURATION, SCALE, SPRING } from "@/src/animations/motion.tokens";

/**
 * Léger rebond quand `value` augmente (compteur du panier, badge non lus).
 * Ne réagit qu'aux vraies hausses : jamais au montage ni aux baisses.
 */
export function useBumpOnIncrease(value: number) {
  const enabled = useMotionEnabled();
  const scale = useSharedValue(1);
  const lift = useSharedValue(0);
  const previous = useRef(value);

  useEffect(() => {
    const before = previous.current;
    previous.current = value;
    if (!enabled || value <= before) return;
    scale.set(withSequence(
      withTiming(SCALE.bump, { duration: DURATION.instant + 30 }),
      withSpring(1, SPRING.pop),
    ));
    lift.set(withSequence(
      withTiming(-4, { duration: DURATION.instant + 30 }),
      withSpring(0, SPRING.pop),
    ));
  }, [value, enabled, scale, lift]);

  return useAnimatedStyle(() => ({
    transform: [{ translateY: lift.value }, { scale: scale.value }],
  }));
}

/** Alias explicite pour l'icône du panier. */
export const useCartAnimation = useBumpOnIncrease;
