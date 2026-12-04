import {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInUp,
  FadeOut,
  FadeOutDown,
  FadeOutUp,
  LinearTransition,
  ZoomIn,
  ZoomOut,
} from "react-native-reanimated";

import { DURATION, SPRING, STAGGER } from "@/src/animations/motion.tokens";

/** Courbe « sortie douce » commune à toutes les entrées. */
export const EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1);
export const EASE_IN = Easing.bezier(0.4, 0, 1, 1);

/** Délai de cascade borné : jamais plus de STAGGER.maxDelay. */
export function staggerDelay(index: number) {
  if (index < 0 || index >= STAGGER.maxItems) return 0;
  return Math.min(index * STAGGER.step, STAGGER.maxDelay);
}

/**
 * Animations d'entrée / sortie (layout animations Reanimated).
 * Toutes respectent « Supprimer les animations » du système.
 */
export const motion = {
  /** Carte, ligne de liste : monte légèrement en apparaissant. */
  fadeInUp: (delay = 0) =>
    FadeInUp.duration(DURATION.base).delay(delay).easing(EASE_OUT),
  /** Élément venant du haut (toast, bannière). */
  fadeInDown: (delay = 0) =>
    FadeInDown.duration(DURATION.base).delay(delay).easing(EASE_OUT),
  fadeIn: (delay = 0) => FadeIn.duration(DURATION.fast).delay(delay),
  fadeOut: () => FadeOut.duration(DURATION.fast),
  fadeOutUp: () => FadeOutUp.duration(DURATION.fast).easing(EASE_IN),
  fadeOutDown: () => FadeOutDown.duration(DURATION.fast).easing(EASE_IN),
  /** Modale / badge : léger zoom + fondu. */
  zoomIn: (delay = 0) =>
    ZoomIn.duration(DURATION.base).delay(delay).easing(EASE_OUT),
  zoomOut: () => ZoomOut.duration(DURATION.fast).easing(EASE_IN),
  /** Bulle de discussion : ressort court. */
  bubbleIn: () =>
    FadeInUp.springify()
      .damping(SPRING.sheet.damping)
      .stiffness(SPRING.sheet.stiffness),
  /** Réorganisation douce quand un élément apparaît / disparaît. */
  layout: () => LinearTransition.duration(DURATION.base).easing(EASE_OUT),
} as const;
