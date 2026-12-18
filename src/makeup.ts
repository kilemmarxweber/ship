/**
 * Moteur B — maquillage appliqué (plan §2).
 *
 * Pas d'IA générative : on peint la teinte EXACTE du produit sur les zones
 * du visage (lèvres, paupières, joues, teint) pré-calculées pour chaque
 * modèle de la bibliothèque (`scripts/models-sync.mjs` + MediaPipe).
 */
import type { MakeupStyleId } from "@/src/product-filters";
import type { BeautyItem } from "@/src/model-library";

export type Shade = { id: string; label: string; hex: string };

/** Teintes proposées quand le produit n'en indique pas. */
export const SHADE_PRESETS: Shade[] = [
  { id: "rouge", label: "Rouge", hex: "#B3122E" },
  { id: "bordeaux", label: "Bordeaux", hex: "#6D0F24" },
  { id: "rose", label: "Rose", hex: "#D45D87" },
  { id: "nude", label: "Nude", hex: "#B9826B" },
  { id: "corail", label: "Corail", hex: "#E8684A" },
  { id: "prune", label: "Prune", hex: "#5E1F3D" },
  { id: "chocolat", label: "Chocolat", hex: "#4A2618" },
  { id: "dore", label: "Doré", hex: "#C8A04A" },
];

const SHADE_WORDS: [RegExp, Shade][] = [
  [/\b(bordeaux|burgundy|vinho|lie de vin)\b/, { id: "bordeaux", label: "Bordeaux", hex: "#6D0F24" }],
  [/\b(fuchsia|magenta)\b/, { id: "fuchsia", label: "Fuchsia", hex: "#C2185B" }],
  [/\b(corail|coral)\b/, { id: "corail", label: "Corail", hex: "#E8684A" }],
  [/\b(prune|plum|ameixa|aubergine)\b/, { id: "prune", label: "Prune", hex: "#5E1F3D" }],
  [/\b(nude|beige|naturel|natural)\b/, { id: "nude", label: "Nude", hex: "#B9826B" }],
  [/\b(peche|peach|pessego)\b/, { id: "peche", label: "Pêche", hex: "#F2A07B" }],
  [/\b(caramel)\b/, { id: "caramel", label: "Caramel", hex: "#A5672E" }],
  [/\b(chocolat|chocolate|marron|brun|brown)\b/, { id: "chocolat", label: "Chocolat", hex: "#4A2618" }],
  [/\b(bronze)\b/, { id: "bronze", label: "Bronze", hex: "#8C5A2B" }],
  [/\b(dore|doree|gold|golden|dourado)\b/, { id: "dore", label: "Doré", hex: "#C8A04A" }],
  [/\b(argent|silver|prata)\b/, { id: "argent", label: "Argent", hex: "#B8B8C0" }],
  [/\b(violet|purple|roxo|lilas|mauve)\b/, { id: "violet", label: "Violet", hex: "#6A3D9A" }],
  [/\b(bleu|blue|azul)\b/, { id: "bleu", label: "Bleu", hex: "#1F4E9C" }],
  [/\b(vert|green|verde)\b/, { id: "vert", label: "Vert", hex: "#2E7D4F" }],
  [/\b(noir|black|preto)\b/, { id: "noir", label: "Noir", hex: "#1A1A1A" }],
  [/\b(orange|laranja)\b/, { id: "orange", label: "Orange", hex: "#E25B2A" }],
  [/\b(rose|pink|rosa)\b/, { id: "rose", label: "Rose", hex: "#D45D87" }],
  [/\b(rouge|red|vermelho|carmin|cerise)\b/, { id: "rouge", label: "Rouge", hex: "#B3122E" }],
];

/** Teinte lue dans le titre / la description (« rouge à lèvres bordeaux »). */
export function shadeFromText(text: string | null | undefined): Shade | null {
  const t = (text ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    // « rouge à lèvres » ne dit rien de la couleur
    .replace(/rouge a levres/g, "levres");
  for (const [re, shade] of SHADE_WORDS) {
    if (re.test(t)) return shade;
  }
  return null;
}

/** Hex `#RRGGBB` → teinte proche (pour un échantillon lu sur la photo). */
export function shadeFromHex(hex: string): Shade {
  return { id: `px-${hex.slice(1).toLowerCase()}`, label: "Produit", hex: hex.toUpperCase() };
}

/**
 * Web uniquement : couleur dominante saturée au centre de la photo produit
 * (là où se trouve en général le bâton / la poudre). Natif → null.
 */
export function sampleProductShade(uri: string): Promise<string | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = document.createElement("img");
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const size = 32;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(8, 8, 16, 16);
        let best: [number, number, number] | null = null;
        let bestSat = 0.18; // ignore gris / blanc / packaging neutre
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!;
          const max = Math.max(r, g, b), min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          if (sat > bestSat && max > 40) {
            bestSat = sat;
            best = [r, g, b];
          }
        }
        if (!best) return resolve(null);
        resolve(
          `#${best.map((v) => v.toString(16).padStart(2, "0")).join("")}`,
        );
      } catch {
        resolve(null); // image cross-origin non lisible
      }
    };
    img.onerror = () => resolve(null);
    img.src = uri;
  });
}

export type MakeupZone = "lips" | "lids" | "cheeks" | "face";

export type MakeupLayer = {
  zone: MakeupZone;
  hex: string;
  opacity: number;
  /** Brillance (gloss / glow) ajoutée par-dessus. */
  gloss?: boolean;
};

/** Zone principale peinte par le produit. */
export function zoneForItem(item: BeautyItem | null): MakeupZone | null {
  switch (item) {
    case "levres":
      return "lips";
    case "yeux":
      return "lids";
    case "joues":
      return "cheeks";
    case "teint":
      return "face";
    default:
      return null; // ongles, soin, parfum, cheveux → mise en scène (phase P4)
  }
}

const BASE_OPACITY: Record<MakeupZone, number> = {
  lips: 0.55,
  lids: 0.45,
  cheeks: 0.32,
  face: 0.16,
};

/** Accents ajoutés par le style choisi (en plus du produit). */
const STYLE_ACCENTS: Record<MakeupStyleId, MakeupLayer[]> = {
  natural: [],
  glam: [{ zone: "cheeks", hex: "#C9556E", opacity: 0.22 }],
  smokey: [{ zone: "lids", hex: "#2B2024", opacity: 0.42 }],
  dewy: [{ zone: "cheeks", hex: "#F2A07B", opacity: 0.2, gloss: true }],
};

const STYLE_INTENSITY: Record<MakeupStyleId, number> = {
  natural: 0.7,
  glam: 1.15,
  smokey: 1,
  dewy: 0.85,
};

/**
 * Couches à dessiner : produit (teinte exacte) + accents du style.
 * Le produit est toujours au-dessus des accents sur sa propre zone.
 */
export function makeupLayers(
  item: BeautyItem | null,
  shade: Shade,
  style: MakeupStyleId,
): MakeupLayer[] {
  const zone = zoneForItem(item);
  const accents = STYLE_ACCENTS[style].filter((a) => a.zone !== zone);
  if (!zone) return accents;
  const opacity = Math.min(0.85, BASE_OPACITY[zone] * STYLE_INTENSITY[style]);
  return [
    ...accents,
    { zone, hex: shade.hex, opacity, gloss: style === "dewy" && zone === "lips" },
  ];
}
