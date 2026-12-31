/**
 * Variantes d'un article : prix, stock et référence par couleur × taille.
 * Mêmes règles que le serveur (`src/lib/variants` côté site).
 */
import { priceToCents } from "@/src/product-options";
import { variantKey } from "@/src/variant";

export { variantKey };

/** Variante telle que la fiche la reçoit (prix payé, réduction comprise). */
export type ProductVariant = {
  optionColor: string | null;
  optionSize: string | null;
  variantKey: string;
  priceCents: number;
  compareAtCents: number | null;
  quantity: number;
  /** Vendeur seulement : prix saisi (avant réduction) et référence. */
  listPriceCents?: number;
  sku?: string | null;
};

export const VARIANT_STOCK_MAX = 100_000;
export const VARIANT_SKU_MAX = 40;

const part = (value: string | null | undefined) => variantKey(value, null);

export function variantName(row: { optionColor?: string | null; optionSize?: string | null }) {
  return [row.optionColor, row.optionSize].filter(Boolean).join(" · ");
}

export function findVariant(
  variants: ProductVariant[] | null | undefined,
  color: string | null | undefined,
  size: string | null | undefined,
) {
  if (!variants?.length) return null;
  const key = variantKey(color, size);
  return variants.find((row) => row.variantKey === key) ?? null;
}

const same = (a: string | null, b: string) => part(a) === part(b);

/** Une variante en stock correspond à ce choix (null = n'importe lequel). */
export function optionInStock(
  variants: ProductVariant[] | null | undefined,
  color: string | null | undefined,
  size: string | null | undefined,
) {
  if (!variants?.length) return true;
  return variants.some(
    (row) =>
      row.quantity > 0 &&
      (color == null || same(row.optionColor, color)) &&
      (size == null || same(row.optionSize, size)),
  );
}

/** Choix proposé à l'ouverture : la première variante en stock. */
export function firstVariant(variants: ProductVariant[] | null | undefined) {
  if (!variants?.length) return null;
  return variants.find((row) => row.quantity > 0) ?? variants[0];
}

/** Plus petit et plus grand prix payé (« de 10 $ à 14 $ »). */
export function variantPriceRange(variants: ProductVariant[] | null | undefined) {
  if (!variants?.length) return null;
  const prices = variants.map((row) => row.priceCents);
  return { min: Math.min(...prices), max: Math.max(...prices) };
}

// ─── Saisie (vente et « Éditer ») ──────────────────────────────────────────

export type VariantEntry = { price: string; stock: string; sku: string };
/** Saisie par clé de variante : survit aux couleurs ou tailles ajoutées. */
export type VariantEdits = Record<string, VariantEntry>;

export type VariantDraftRow = VariantEntry & {
  key: string;
  optionColor: string | null;
  optionSize: string | null;
};

/** Toutes les combinaisons couleur × taille de l'article. */
export function variantCombos(colors: string[], sizes: string[]) {
  if (!colors.length && !sizes.length) return [];
  const cs = colors.length ? colors : [null];
  const ss = sizes.length ? sizes : [null];
  return cs.flatMap((optionColor) => ss.map((optionSize) => ({ optionColor, optionSize })));
}

const centsText = (cents: number) => {
  const units = cents / 100;
  return Number.isInteger(units) ? String(units) : units.toFixed(2);
};

/** Lignes à afficher : une par combinaison, saisie gardée, sinon valeurs par défaut. */
export function variantRows(
  colors: string[],
  sizes: string[],
  edits: VariantEdits,
  fallback: { price: string; stock?: string },
): VariantDraftRow[] {
  return variantCombos(colors, sizes).map((combo) => {
    const key = variantKey(combo.optionColor, combo.optionSize);
    return {
      key,
      ...combo,
      ...(edits[key] ?? { price: fallback.price, stock: fallback.stock ?? "0", sku: "" }),
    };
  });
}

/** Saisie de départ à partir des variantes de l'article (« Éditer »). */
export function editsFromVariants(variants: ProductVariant[] | null | undefined): VariantEdits {
  const edits: VariantEdits = {};
  for (const row of variants ?? []) {
    edits[row.variantKey] = {
      price: centsText(row.listPriceCents ?? row.priceCents),
      stock: String(Math.max(0, row.quantity)),
      sku: row.sku ?? "",
    };
  }
  return edits;
}

const stockOf = (raw: string) => {
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : 0;
};

/** Ce qui empêche d'enregistrer, en clair ; null si tout va bien. */
export function variantIssue(rows: VariantDraftRow[], currency: string) {
  for (const row of rows) {
    const name = variantName(row);
    if (priceToCents(row.price) < 100) return `${name} : prix minimum 1 ${currency}`;
    const stock = Number(row.stock || "0");
    if (!Number.isInteger(stock) || stock < 0 || stock > VARIANT_STOCK_MAX) return `${name} : stock invalide`;
    if (row.sku.trim().length > VARIANT_SKU_MAX) return `${name} : référence trop longue (${VARIANT_SKU_MAX} max)`;
  }
  if (rows.length && !variantTotals(rows).stock) return "Mets du stock sur au moins une variante";
  return null;
}

export function variantTotals(rows: VariantDraftRow[]) {
  const prices = rows.map((row) => priceToCents(row.price)).filter((cents) => cents > 0);
  return {
    stock: rows.reduce((sum, row) => sum + Math.max(0, stockOf(row.stock)), 0),
    minCents: prices.length ? Math.min(...prices) : 0,
    maxCents: prices.length ? Math.max(...prices) : 0,
  };
}

/** Corps envoyé au serveur (`variants`). */
export function variantPayload(rows: VariantDraftRow[]) {
  return rows.map((row) => ({
    optionColor: row.optionColor,
    optionSize: row.optionSize,
    priceCents: priceToCents(row.price),
    quantity: Math.max(0, stockOf(row.stock)),
    sku: row.sku.trim() || null,
  }));
}
