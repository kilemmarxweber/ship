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
 * `pulse` : chaque nouvelle valeur relance le « pop », même déjà actif
 * (cœurs du double appui qui arrivent sur un article déjà aimé).
 */
export function useFavoriteAnimation(active: boolean, pulse = 0) {
  const enabled = useMotionEnabled();
  const scale = useSharedValue(1);
  const burst = useSharedValue(0);
  const previous = useRef(active);
  const previousPulse = useRef(pulse);

  useEffect(() => {
    if (previousPulse.current === pulse) return;
    previousPulse.current = pulse;
    if (!enabled || !pulse) return;
    scale.set(withSequence(
      withTiming(SCALE.pop, { duration: DURATION.instant + 20 }),
      withSpring(1, SPRING.pop),
    ));
    burst.set(0);
    burst.set(withTiming(1, { duration: DURATION.slow + 60 }));
  }, [pulse, enabled, scale, burst]);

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
