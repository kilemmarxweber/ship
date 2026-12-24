/** Identifie la ligne du panier ; même règle que le serveur. "" = sans variante. */
export function variantKey(color?: string | null, size?: string | null) {
  const part = (value?: string | null) =>
    (value ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase("fr");
  const c = part(color);
  const s = part(size);
  return c || s ? `${c}|${s}` : "";
}

/** Libellé d'une variante choisie (« Noir · XL »), ou null. Comme sur le web. */
export function variantLabel(row: {
  optionColor?: string | null;
  optionSize?: string | null;
}) {
  return [row.optionColor, row.optionSize].filter(Boolean).join(" · ") || null;
}
