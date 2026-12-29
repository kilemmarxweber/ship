/**
 * Jetons de mouvement Kwetu Shop : une seule source pour les durées, ressorts
 * et amplitudes. Valeurs courtes et sobres (Android entrée de gamme).
 */

/** Durées en millisecondes. */
export const DURATION = {
  instant: 90,
  fast: 160,
  base: 240,
  slow: 360,
} as const;

/** Ressorts (react-native-reanimated `withSpring`). */
export const SPRING = {
  /** Appui / relâchement d'un bouton ou d'une carte. */
  press: { damping: 18, stiffness: 340, mass: 0.6 },
  /** Petit « pop » (cœur, panier, compteur). */
  pop: { damping: 9, stiffness: 280, mass: 0.6 },
  /** Feuilles et toasts qui arrivent. */
  sheet: { damping: 22, stiffness: 220, mass: 0.9 },
  /** Indicateurs (onglets, étapes). */
  gentle: { damping: 20, stiffness: 180, mass: 0.8 },
} as const;

/** Échelles au toucher : un effet léger, jamais excessif. */
export const SCALE = {
  card: 0.97,
  button: 0.96,
  icon: 0.86,
  pop: 1.28,
  bump: 1.18,
} as const;

export const OPACITY = {
  pressed: 0.9,
  disabled: 0.45,
} as const;

/** Carte qui apparaît au défilement. */
export const REVEAL = {
  duration: 420,
  /** Trajet en pixels, et réduction de départ des cartes de grille. */
  distance: 36,
  shrink: 0.06,
} as const;

/** Apparition en cascade : limitée pour ne jamais faire attendre. */
export const STAGGER = {
  step: 45,
  /** Au-delà de cet index, les éléments apparaissent sans délai. */
  maxItems: 8,
  maxDelay: 320,
} as const;
