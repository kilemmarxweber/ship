export type UserTheme = "light" | "dark";

/**
 * Identité Kuetu Shop — 3 couleurs de base (refs marketing) :
 * Noir · Vert confiance · Orange action.
 */
export type ThemeColors = {
  background: string;
  /** Vert confiance / prix / succès (sur fond sombre). */
  emerald: string;
  /** Vert plus sombre pour texte sur fond clair. */
  emeraldDeep: string;
  /** Orange action / CTA / Shop. */
  primary: string;
  /** Texte sur bouton orange (noir — contraste AA). */
  primaryForeground: string;
  /** CTA fill (orange unifié, plus de rose). */
  buyStart: string;
  buyEnd: string;
  live: string;
  white: string;
  muted: string;
  card: string;
  sheet: string;
  ink: string;
  tabBar: string;
  text: string;
  textMuted: string;
  /** Surface carte sombre (ShipNeed). */
  cardElevated: string;
  /** Bordure carte. */
  cardBorder: string;
  /** Zone de saisie : fond et contour bien visibles dans les deux thèmes. */
  fieldBg: string;
  fieldBorder: string;
};

export const HAIRLINE = "rgba(127,127,140,0.22)";

/** Hex canoniques des 3 bases. */
export const BRAND = {
  black: "#000000",
  green: "#00C853",
  greenDeep: "#00855A",
  orange: "#FF6600",
  orangeHot: "#FF7A00",
} as const;

export const darkColors: ThemeColors = {
  background: BRAND.black,
  emerald: BRAND.green,
  emeraldDeep: BRAND.greenDeep,
  primary: BRAND.orange,
  primaryForeground: BRAND.black,
  buyStart: BRAND.orange,
  buyEnd: BRAND.orangeHot,
  live: "#FF453A",
  white: "#FFFFFF",
  muted: "rgba(255,255,255,0.72)",
  card: "#121212",
  sheet: "#121212",
  ink: "#141418",
  tabBar: "#0E0E0E",
  text: "#FFFFFF",
  textMuted: "rgba(160,160,176,1)",
  cardElevated: "#121212",
  cardBorder: "rgba(255,255,255,0.10)",
  fieldBg: "#1C1C1E",
  fieldBorder: "rgba(255,255,255,0.18)",
};

export const lightColors: ThemeColors = {
  background: "#F3F3F7",
  emerald: BRAND.greenDeep,
  emeraldDeep: "#006B48",
  primary: BRAND.orange,
  primaryForeground: BRAND.black,
  buyStart: BRAND.orange,
  buyEnd: BRAND.orangeHot,
  live: "#FF3B30",
  white: "#FFFFFF",
  muted: "rgba(20,20,24,0.62)",
  card: "#FFFFFF",
  sheet: "#FFFFFF",
  ink: "#0F0F16",
  tabBar: "#FFFFFF",
  text: "#0F0F16",
  textMuted: "#4A4A5C",
  cardElevated: "#FFFFFF",
  cardBorder: "rgba(0,0,0,0.08)",
  fieldBg: "#FFFFFF",
  fieldBorder: "rgba(20,20,24,0.22)",
};

export const palettes: Record<UserTheme, ThemeColors> = {
  dark: darkColors,
  light: lightColors,
};

/** Palette sombre par défaut (feed / reels). */
export const colors = darkColors;

export function paletteOf(theme: UserTheme) {
  return palettes[theme];
}

export const radius = {
  sm: 10,
  md: 16,
  lg: 22,
  xl: 28,
  pill: 999,
} as const;

export const categories = [
  "Tech",
  "Vêtements",
  "Chaussures",
  "Sacs & bijoux",
  "Aliment",
  "Beauté",
  "Parfum",
  "Savon",
  "Lotion",
  "Coiffure",
  /** Parapharmacie et matériel : pas de médicaments pour l'instant. */
  "Santé",
  "Maison",
  "Gaming",
  "Auto",
  "Livres",
  "Sport",
] as const;

/** Choix à part de « Beauté & soins », comme le site. */
const CARE = ["Parfum", "Savon", "Lotion"];

/** Rangement du choix de catégorie : la mode et la beauté se détaillent. */
export const CATEGORY_GROUPS = [
  { title: "Mode", items: ["Vêtements", "Chaussures", "Sacs & bijoux"] },
  { title: "Beauté et santé", items: ["Parfum", "Savon", "Lotion", "Beauté", "Coiffure", "Santé"] },
  { title: "Maison et autres", items: ["Tech", "Maison", "Aliment", "Auto", "Gaming", "Livres", "Sport"] },
];

/** Nom affiché : « Beauté » garde la pommade, le maquillage et le reste. */
export function categoryLabel(category: string) {
  return category === "Beauté" ? "Beauté & soins" : category;
}

/**
 * Catégories d'un filtre, comme le site (src/lib/categories.ts). « Mode » n'est
 * plus proposée : ses anciens articles se retrouvent dans « Vêtements ».
 */
export function inCategory(category: string, filter: string) {
  return (
    category === filter ||
    (filter === "Vêtements" && category === "Mode") ||
    (filter === "Beauté" && CARE.includes(category))
  );
}

export const categoryLooks: Record<
  (typeof categories)[number],
  {
    icon:
      | "phone-portrait"
      | "shirt"
      | "footsteps"
      | "bag-handle"
      | "fast-food"
      | "sparkles"
      | "flask"
      | "cube"
      | "water"
      | "cut"
      | "medkit"
      | "home"
      | "game-controller"
      | "car-sport"
      | "book"
      | "barbell";
    colors: [string, string];
  }
> = {
  Tech: { icon: "phone-portrait", colors: [BRAND.green, BRAND.green] },
  Vêtements: { icon: "shirt", colors: [BRAND.orange, BRAND.orange] },
  Chaussures: { icon: "footsteps", colors: [BRAND.greenDeep, BRAND.greenDeep] },
  "Sacs & bijoux": { icon: "bag-handle", colors: [BRAND.orangeHot, BRAND.orangeHot] },
  Aliment: { icon: "fast-food", colors: [BRAND.orangeHot, BRAND.orangeHot] },
  Beauté: { icon: "sparkles", colors: [BRAND.green, BRAND.orange] },
  Parfum: { icon: "flask", colors: [BRAND.orangeHot, BRAND.orange] },
  Savon: { icon: "cube", colors: [BRAND.greenDeep, BRAND.greenDeep] },
  Lotion: { icon: "water", colors: [BRAND.orange, BRAND.orange] },
  Coiffure: { icon: "cut", colors: [BRAND.orange, BRAND.orangeHot] },
  Santé: { icon: "medkit", colors: [BRAND.greenDeep, BRAND.green] },
  Maison: { icon: "home", colors: [BRAND.greenDeep, BRAND.green] },
  Gaming: { icon: "game-controller", colors: [BRAND.orange, BRAND.green] },
  Auto: { icon: "car-sport", colors: ["#636366", "#636366"] },
  Livres: { icon: "book", colors: [BRAND.orangeHot, BRAND.orangeHot] },
  Sport: { icon: "barbell", colors: [BRAND.green, BRAND.green] },
};
