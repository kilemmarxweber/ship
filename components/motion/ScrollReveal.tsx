import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";

import { useMotionEnabled } from "@/src/animations/motion.config";
import { EASE_OUT, staggerDelay } from "@/src/animations/motion.presets";
import { REVEAL } from "@/src/animations/motion.tokens";
import type { ScrollRevealScope } from "@/src/animations/useScrollReveal";

/**
 * Bloc qui apparaît quand il entre à l'écran (voir `useScrollReveal`).
 * Sans animation si le téléphone demande de les réduire.
 */
export function ScrollReveal({
  scope,
  id,
  visible,
  from = "bottom",
  delay = 0,
  style,
  children,
}: {
  scope: ScrollRevealScope;
  id: string;
  /**
   * Page plein écran : true quand c'est la page affichée. Elle est alors
   * toujours montrée, et sans animation si l'écran s'ouvre dessus.
   */
  visible?: boolean;
  from?: "bottom" | "right" | "grow";
  delay?: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const enabled = useMotionEnabled();
  const shown = useSharedValue(visible || scope.isSeen(id) ? 1 : 0);
  const opening = useRef(Boolean(visible));

  // Les listes réutilisent leurs cases : `id` change sans nouveau montage.
  useLayoutEffect(() => {
    const open = opening.current;
    opening.current = false;
    if (open || !enabled || scope.isSeen(id)) {
      shown.set(1);
      return;
    }
    shown.set(0);
    return scope.wait(id, (order) =>
      shown.set(
        withDelay(
          delay + staggerDelay(order),
          withTiming(1, { duration: REVEAL.duration, easing: EASE_OUT }),
        ),
      ),
    );
  }, [delay, enabled, id, scope, shown]);

  // Après les `wait` de tous les blocs de la page, pour les lancer ensemble.
  useEffect(() => {
    if (visible) scope.show([id]);
  }, [id, scope, visible]);

  const motion = useAnimatedStyle(() => {
    const hidden = 1 - shown.get();
    return {
      opacity: shown.get(),
      transform: [
        { translateX: from === "right" ? hidden * REVEAL.distance : 0 },
        { translateY: from === "right" ? 0 : hidden * REVEAL.distance },
        { scale: from === "grow" ? 1 - hidden * REVEAL.shrink : 1 },
      ],
    };
  });

  return <Animated.View style={[style, motion]}>{children}</Animated.View>;
}
