import { useReducedMotion } from "react-native-reanimated";
import { create } from "zustand";

/**
 * Réglages globaux du mouvement.
 *
 * Reanimated respecte déjà « Supprimer les animations » du système
 * (ReduceMotion.System par défaut) : les animations sautent alors
 * directement à leur état final. Ces réglages ajoutent un interrupteur
 * applicatif (tests, appareils très lents) et le retour tactile.
 */
type MotionSettings = {
  /** false : toutes les animations Kuetu Shop deviennent instantanées. */
  animations: boolean;
  /** Retour tactile discret sur les actions importantes. */
  haptics: boolean;
  setAnimations: (on: boolean) => void;
  setHaptics: (on: boolean) => void;
};

export const useMotionSettings = create<MotionSettings>((set) => ({
  animations: true,
  haptics: true,
  setAnimations: (animations) => set({ animations }),
  setHaptics: (haptics) => set({ haptics }),
}));

/** true si l'on peut animer (réglage système + réglage applicatif). */
export function useMotionEnabled() {
  const reduced = useReducedMotion();
  const animations = useMotionSettings((state) => state.animations);
  return animations && !reduced;
}
