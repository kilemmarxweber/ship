import { useCallback, useEffect, useState } from "react";

import { useMotionEnabled } from "@/src/animations/motion.config";
import { motion, staggerDelay } from "@/src/animations/motion.presets";
import { STAGGER } from "@/src/animations/motion.tokens";

/**
 * Apparition en cascade pour une grille ou une liste.
 *
 * - Seuls les STAGGER.maxItems premiers éléments ont un délai.
 * - Seul le premier affichage s'anime : passé STAGGER.windowMs, les
 *   éléments ajoutés (pagination, rafraîchissement, recyclage FlashList)
 *   apparaissent sans animation. Pas de rejouage à chaque mise à jour.
 *
 * `ready` : passer true quand les données sont là (la fenêtre démarre
 * alors, et non au montage de l'écran pendant le chargement).
 *
 * Usage : `const enter = useEntranceAnimation({ ready: rows.length > 0 });`
 *         `<Animated.View entering={enter(index)}>`
 */
export function useEntranceAnimation({
  disabled = false,
  ready = true,
}: { disabled?: boolean; ready?: boolean } = {}) {
  const enabled = useMotionEnabled();
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => setSettled(true), STAGGER.windowMs);
    return () => clearTimeout(timer);
  }, [ready]);

  const live = enabled && !disabled && !settled;
  return useCallback(
    (index: number) => (live ? motion.fadeInUp(staggerDelay(index)) : undefined),
    [live],
  );
}
