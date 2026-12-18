/**
 * Couleurs de produit saisies librement par les vendeurs (« Bleu nuit »,
 * « Noir et blanc », « Léopard »…) → teintes à afficher dans les pastilles.
 * Les clés sont normalisées : minuscules, sans accents, apostrophe droite.
 */
const NAMED: Record<string, string> = {
  // Noirs, blancs, gris
  noir: "#111111",
  black: "#111111",
  preto: "#111111",
  blanc: "#F7F7F5",
  blanche: "#F7F7F5",
  white: "#F7F7F5",
  branco: "#F7F7F5",
  ecru: "#EFE6D2",
  ivoire: "#FFFDF0",
  ivory: "#FFFDF0",
  creme: "#F3E9D2",
  cream: "#F3E9D2",
  gris: "#9CA3AF",
  grey: "#9CA3AF",
  gray: "#9CA3AF",
  cinza: "#9CA3AF",
  "gris clair": "#D1D5DB",
  "gris fonce": "#4B5563",
  "gris souris": "#8A8D91",
  anthracite: "#374151",
  "gris anthracite": "#374151",
  argent: "#C0C0C0",
  argente: "#C0C0C0",
  silver: "#C0C0C0",
  prata: "#C0C0C0",
  prateado: "#C0C0C0",

  // Bleus
  bleu: "#2563EB",
  blue: "#2563EB",
  azul: "#2563EB",
  "bleu ciel": "#7DC4EA",
  "sky blue": "#7DC4EA",
  ciel: "#7DC4EA",
  "bleu clair": "#93C5FD",
  "light blue": "#93C5FD",
  "azul claro": "#93C5FD",
  "bleu fonce": "#1E3A8A",
  "dark blue": "#1E3A8A",
  "azul escuro": "#1E3A8A",
  "bleu nuit": "#1C2541",
  "bleu marine": "#1E2A55",
  marine: "#1E2A55",
  navy: "#1E2A55",
  "azul marinho": "#1E2A55",
  "bleu roi": "#1D4ED8",
  "royal blue": "#1D4ED8",
  "bleu canard": "#0E6E78",
  "bleu petrole": "#155E63",
  petrole: "#155E63",
  "bleu electrique": "#2D5BFF",
  "bleu jean": "#3B5B8C",
  jean: "#3B5B8C",
  jeans: "#3B5B8C",
  denim: "#3B5B8C",
  "jean brut": "#22355A",
  "jean fonce": "#22355A",
  "jean clair": "#7DA0C8",
  indigo: "#3F3D99",
  turquoise: "#1FBFBF",
  turquesa: "#1FBFBF",
  teal: "#0F766E",
  cyan: "#22D3EE",

  // Verts
  vert: "#16A34A",
  green: "#16A34A",
  verde: "#16A34A",
  "vert clair": "#86EFAC",
  "vert fonce": "#14532D",
  "vert anis": "#B5D33D",
  anis: "#B5D33D",
  "vert pomme": "#8DB600",
  "vert sauge": "#9CAF88",
  sauge: "#9CAF88",
  sage: "#9CAF88",
  "vert emeraude": "#059669",
  emeraude: "#059669",
  emerald: "#059669",
  "vert d'eau": "#A8E6CF",
  menthe: "#98E2C6",
  mint: "#98E2C6",
  "vert bouteille": "#0B4D2C",
  "vert olive": "#708238",
  olive: "#708238",
  "vert kaki": "#6B6B3A",
  kaki: "#7A7A3A",
  khaki: "#7A7A3A",
  caqui: "#7A7A3A",

  // Rouges, roses, violets
  rouge: "#DC2626",
  red: "#DC2626",
  vermelho: "#DC2626",
  bordeaux: "#6D1A2C",
  burgundy: "#6D1A2C",
  "rouge bordeaux": "#6D1A2C",
  maroon: "#6D1A2C",
  bordo: "#6D1A2C",
  cerise: "#C2185B",
  framboise: "#C72C48",
  brique: "#B5482E",
  rouille: "#A44A1F",
  corail: "#FF6F61",
  coral: "#FF6F61",
  saumon: "#FA8072",
  salmon: "#FA8072",
  rose: "#EC4899",
  pink: "#EC4899",
  rosa: "#EC4899",
  "rose clair": "#F9C9D4",
  "rose pale": "#F9C9D4",
  "rose poudre": "#F2C4C4",
  poudre: "#F2C4C4",
  "vieux rose": "#C08081",
  "rose fuchsia": "#E11D74",
  fuchsia: "#E11D74",
  fushia: "#E11D74",
  magenta: "#D6249F",
  violet: "#7C3AED",
  violette: "#7C3AED",
  purple: "#7C3AED",
  roxo: "#7C3AED",
  mauve: "#B784A7",
  lilas: "#C8A2C8",
  lilac: "#C8A2C8",
  lavande: "#B4A7D6",
  lavender: "#B4A7D6",
  prune: "#6E2C5E",
  aubergine: "#4B1E3F",
  plum: "#6E2C5E",

  // Jaunes, oranges
  jaune: "#FACC15",
  yellow: "#FACC15",
  amarelo: "#FACC15",
  moutarde: "#D4A017",
  mustard: "#D4A017",
  "jaune moutarde": "#D4A017",
  citron: "#F4E04D",
  orange: "#F97316",
  laranja: "#F97316",
  peche: "#FFB38A",
  peach: "#FFB38A",
  abricot: "#F4A460",

  // Bruns, beiges
  marron: "#7B4A2A",
  brown: "#7B4A2A",
  castanho: "#7B4A2A",
  marrom: "#7B4A2A",
  brun: "#6B4226",
  chocolat: "#5C3317",
  chocolate: "#5C3317",
  cafe: "#6F4E37",
  coffee: "#6F4E37",
  "marron clair": "#A47551",
  "marron fonce": "#4A2C17",
  cognac: "#9A463D",
  caramel: "#B5651D",
  camel: "#C19A6B",
  beige: "#D9C3A0",
  bege: "#D9C3A0",
  sable: "#D8C39A",
  sand: "#D8C39A",
  nude: "#E3BC9A",
  taupe: "#8B7D6B",
  bois: "#A0703C",
  wood: "#A0703C",
  terracotta: "#C65D3B",

  // Métaux
  or: "#D4AF37",
  dore: "#D4AF37",
  gold: "#D4AF37",
  golden: "#D4AF37",
  dourado: "#D4AF37",
  bronze: "#CD7F32",
  cuivre: "#B87333",
  copper: "#B87333",
  "or rose": "#E0A899",
  "rose gold": "#E0A899",
};

/** Motifs : plusieurs teintes dans la même pastille. */
const PATTERNS: Record<string, string[]> = {
  multicolore: ["#DC2626", "#FACC15", "#16A34A", "#2563EB"],
  multicolor: ["#DC2626", "#FACC15", "#16A34A", "#2563EB"],
  multicolour: ["#DC2626", "#FACC15", "#16A34A", "#2563EB"],
  multicor: ["#DC2626", "#FACC15", "#16A34A", "#2563EB"],
  wax: ["#F97316", "#FACC15", "#16A34A", "#2563EB"],
  arc: ["#DC2626", "#FACC15", "#16A34A", "#2563EB"],
  "arc en ciel": ["#DC2626", "#FACC15", "#16A34A", "#2563EB"],
  rainbow: ["#DC2626", "#FACC15", "#16A34A", "#2563EB"],
  leopard: ["#D4A253", "#3B2414"],
  leopardo: ["#D4A253", "#3B2414"],
  panthere: ["#D4A253", "#3B2414"],
  zebre: ["#F7F7F5", "#111111"],
  zebra: ["#F7F7F5", "#111111"],
  camouflage: ["#4B5320", "#8A7F4F", "#3B2F1E"],
  camo: ["#4B5320", "#8A7F4F", "#3B2F1E"],
  militaire: ["#4B5320", "#8A7F4F", "#3B2F1E"],
};

/** Teinte neutre quand le nom n'est pas reconnu (visible sur les 2 thèmes). */
const UNKNOWN = "#A3A3AD";
/** « à pois » sans couleur précisée : pois blancs. */
const DOTS = "#F7F7F5";

function normalize(name: string) {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’`]/g, "'")
    .replace(/[-_]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** « noirs », « blanches », « dorées », « grise » → forme de base. */
function forms(word: string) {
  return [
    word,
    word.replace(/s$/, ""),
    word.replace(/es$/, ""),
    word.replace(/e$/, ""),
  ];
}

function lookup(chunk: string): string[] | null {
  for (const form of forms(chunk)) {
    if (NAMED[form]) return [NAMED[form]];
    if (PATTERNS[form]) return PATTERNS[form];
  }
  return null;
}

/** Une couleur simple : nom exact, accordé, puis la plus longue partie reconnue. */
function resolveOne(part: string): string[] | null {
  const key = part.trim();
  if (!key) return null;
  const exact = lookup(key);
  if (exact) return exact;
  const words = key.split(" ");
  // « Bleu nuit profond » → « bleu nuit », puis « bleu »
  for (let size = words.length - 1; size >= 1; size -= 1) {
    for (let start = 0; start + size <= words.length; start += 1) {
      const found = lookup(words.slice(start, start + size).join(" "));
      if (found) return found;
    }
  }
  return null;
}

/**
 * Teintes d'une couleur de produit : une seule en général, deux pour
 * « Noir et blanc » ou « Blanc à pois noirs », plusieurs pour un motif.
 */
export function colorFills(name: string): string[] {
  const raw = name.trim();
  if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(raw)) return [raw];
  if (/^(rgb|hsl)a?\(/i.test(raw)) return [raw];
  const key = normalize(raw);
  const whole = NAMED[key] ? [NAMED[key]] : PATTERNS[key];
  if (whole) return whole;

  // « Blanc à pois noirs », « Marron à pois »
  const dots = key.split(/ (?:a|with) (?:pois|points|dots) ?/);
  if (dots.length === 2) {
    const base = resolveOne(dots[0]) ?? [UNKNOWN];
    const spot = resolveOne(dots[1]) ?? [DOTS];
    return [base[0], spot[0]];
  }

  // « Noir et blanc », « Bleu/Rouge », « Noir & or »
  const parts = key
    .split(/ (?:et|and|e|avec|with) |\s*[/&+,]\s*/)
    .filter(Boolean);
  if (parts.length > 1) {
    const fills = parts.flatMap((part) => resolveOne(part) ?? []);
    if (fills.length) return fills.slice(0, 4);
  }

  return resolveOne(key) ?? [UNKNOWN];
}

/** Teinte principale (compatibilité : une seule couleur). */
export function colorHex(name: string) {
  return colorFills(name)[0];
}

function luminance(fill: string) {
  const hex = fill.replace("#", "");
  const full =
    hex.length === 3
      ? hex
          .split("")
          .map((ch) => ch + ch)
          .join("")
      : hex;
  if (full.length !== 6 && full.length !== 8) return null;
  const r = Number.parseInt(full.slice(0, 2), 16);
  const g = Number.parseInt(full.slice(2, 4), 16);
  const b = Number.parseInt(full.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000;
}

/** Teinte claire (blanc, crème…) : contour foncé pour la voir sur fond blanc. */
export function isLightFill(fill: string) {
  const value = luminance(fill);
  return value !== null && value > 186;
}

export function isLightColor(name: string) {
  return isLightFill(colorHex(name));
}

/**
 * Contour d'une pastille selon sa teinte (et non selon le thème) : un noir
 * reste visible sur fond sombre, un blanc sur fond clair.
 */
export function swatchRing(fills: string[]) {
  const light = fills.filter(isLightFill).length;
  if (light === fills.length) return "rgba(0,0,0,0.28)";
  if (light === 0) return "rgba(255,255,255,0.55)";
  // Noir et blanc : gris moyen, visible sur les deux fonds.
  return "rgba(127,127,140,0.7)";
}
