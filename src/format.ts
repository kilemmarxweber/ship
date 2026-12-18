/**
 * Compteur court façon réseaux sociaux : 950 · 1,2k · 10k · 1,5M · 2,3Md.
 * Une décimale sous 100 (1,2k), aucune au-delà (125k), jamais de « ,0 ».
 */
export function compactCount(value: number) {
  const n = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
  if (n < 1000) return String(n);
  const units = [
    { v: 1e9, s: "Md" },
    { v: 1e6, s: "M" },
    { v: 1e3, s: "k" },
  ];
  for (let i = 0; i < units.length; i += 1) {
    const { v, s } = units[i];
    if (n < v) continue;
    const x = n / v;
    const digits = x < 100 ? 1 : 0;
    const factor = 10 ** digits;
    const rounded = Math.floor(x * factor) / factor; // 999 999 → 999k, pas 1000k
    if (rounded >= 1000 && i > 0) {
      return compactCount(units[i - 1].v * Math.floor(rounded / 1000));
    }
    return `${rounded.toFixed(digits).replace(/\.0$/, "").replace(".", ",")}${s}`;
  }
  return String(n);
}

export function formatMoney(cents: number, currency = "USD") {
  const amount = (Number.isFinite(cents) ? cents : 0) / 100;
  const formatted = new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
  if (currency === "CDF") return `${formatted} CDF`;
  if (currency === "KW") return `${formatted} KW`;
  return `${formatted} $US`;
}

/** Montant compact (« 12 $ », « 12.50 FC ») pour les cartes Ship Deal. */
export function formatMoneyShort(cents: number, currency = "USD") {
  const value = (cents / 100).toFixed(2).replace(/\.00$/, "");
  if (currency === "CDF") return `${value} FC`;
  if (currency === "KW") return `${value} KW`;
  return `${value} $`;
}
