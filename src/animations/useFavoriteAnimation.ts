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
 * Cœur « pop » quand `active` passe à true, petit rebond inverse quand il
 * repasse à false. Suit l'état réel (y compris un retour arrière après
 * une erreur API) : aucune animation n'est lancée au premier rendu.
 */
export function useFavoriteAnimation(active: boolean) {
  const enabled = useMotionEnabled();
  const scale = useSharedValue(1);
  const burst = useSharedValue(0);
  const previous = useRef(active);

  useEffect(() => {
    if (previous.current === active) return;
    previous.current = active;
    if (!enabled) return;
    if (active) {
      scale.set(withSequence(
        withTiming(SCALE.pop, { duration: DURATION.instant + 20 }),
        withSpring(1, SPRING.pop),
      ));
      burst.set(0);
      burst.set(withTiming(1, { duration: DURATION.slow + 60 }));
    } else {
      scale.set(withSequence(
        withTiming(SCALE.icon, { duration: DURATION.instant }),
        withSpring(1, SPRING.press),
      ));
    }
  }, [active, enabled, scale, burst]);

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return { iconStyle, burst };
}
