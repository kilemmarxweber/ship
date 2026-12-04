import createQrCode from "qrcode-generator";

export type QrLevel = "L" | "M" | "Q" | "H";

export type QrMatrix = {
  /** Nombre de modules par côté (sans marge). */
  count: number;
  /** Tracé SVG des modules foncés, unité = 1 module. */
  path: string;
};

/** Octets UTF-8 sous forme de chaîne binaire (la lib lit chaque caractère comme un octet). */
function utf8Binary(value: string) {
  return encodeURIComponent(value).replace(/%([0-9A-F]{2})/gi, (_, hex: string) =>
    String.fromCharCode(parseInt(hex, 16)),
  );
}

const cache = new Map<string, QrMatrix>();

/**
 * QR généré sur l'appareil : rien n'est envoyé à un service tiers
 * (le QR de remise contient un code secret).
 */
export function qrMatrix(data: string, level: QrLevel = "M"): QrMatrix {
  const key = `${level}:${data}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const qr = createQrCode(0, level);
  qr.addData(utf8Binary(data), "Byte");
  qr.make();
  const count = qr.getModuleCount();
  let path = "";
  for (let row = 0; row < count; row += 1) {
    let col = 0;
    while (col < count) {
      if (!qr.isDark(row, col)) {
        col += 1;
        continue;
      }
      let run = 1;
      while (col + run < count && qr.isDark(row, col + run)) run += 1;
      path += `M${col} ${row}h${run}v1h-${run}z`;
      col += run;
    }
  }
  const matrix = { count, path };
  if (cache.size > 40) cache.clear();
  cache.set(key, matrix);
  return matrix;
}

/** Balise <svg> autonome, pour les PDF (HTML imprimé). */
export function qrSvgMarkup(
  data: string,
  {
    size,
    margin = 2,
    color = "#000000",
    background = "#FFFFFF",
    level = "M",
  }: { size: string; margin?: number; color?: string; background?: string; level?: QrLevel },
) {
  const { count, path } = qrMatrix(data, level);
  const total = count + margin * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${background}"/><path transform="translate(${margin} ${margin})" fill="${color}" d="${path}"/></svg>`;
}
