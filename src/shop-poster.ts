import { escapeHtml, imageDataUri, A4 } from "@/src/export-doc";
import { qrSvgMarkup } from "@/src/qr";
import { trustWords, type ShopKind } from "@/src/shop-words";
import { BRAND } from "@/src/theme";

export const POSTER_LOGO = require("@/assets/images/kuetu-shop-logo.png") as number;

export type ShopPosterData = {
  name: string;
  url: string;
  logoUrl?: string | null;
  /** N'afficher « vérifiée » que si la boutique l'est réellement. */
  verified: boolean;
  /** Type de Business : « pharmacie vérifiée », « restaurant vérifié »… */
  kind?: ShopKind | null;
  description?: string | null;
  /** Ex. « Zando · Rangée 4 ». */
  location?: string | null;
  slogan?: string | null;
};

/** Largeur de référence du gabarit ; tout le reste est proportionnel. */
export const POSTER_BASE_WIDTH = 360;
export const POSTER_RATIO = A4.height / A4.width;

export const POSTER_COLORS = {
  orange: BRAND.orange,
  green: BRAND.green,
  greenDeep: BRAND.greenDeep,
  body: "#050505",
} as const;

export const POSTER_SLOGAN = "« La créativité devient une opportunité. »";
export const POSTER_STEPS = [
  { n: "1", label: "Ouvre la caméra", color: POSTER_COLORS.orange },
  { n: "2", label: "Vise le code", color: POSTER_COLORS.green },
  { n: "3", label: "Commande sur Kuetu Shop", color: POSTER_COLORS.orange },
] as const;

export function posterBadge(data: ShopPosterData) {
  const words = trustWords(data.kind);
  return data.verified ? words.verifiedBy : words.onKuetu;
}

export function posterPitch(data: ShopPosterData) {
  const text = data.description?.replace(/\s+/g, " ").trim();
  if (!text) return trustWords(data.kind).pitch;
  return text.length > 96 ? `${text.slice(0, 93).trimEnd()}…` : text;
}

export function posterShortUrl(url: string) {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

export function posterLocation(data: ShopPosterData) {
  return data.location?.replace(/\s+/g, " ").trim() || posterShortUrl(data.url);
}

/**
 * Affiche A4 en HTML (même gabarit que l'aperçu). Sur mobile le PDF est la
 * capture de l'aperçu ; ce gabarit ne sert que de repli sur le web.
 */
export async function shopPosterHtml(data: ShopPosterData, logoUrl: string | null) {
  const k = A4.width / POSTER_BASE_WIDTH;
  const s = (n: number) => `${(n * k).toFixed(2)}px`;
  const [brand, logo] = await Promise.all([
    imageDataUri(POSTER_LOGO),
    imageDataUri(logoUrl),
  ]);
  const qr = qrSvgMarkup(data.url, { size: s(124), level: "H", margin: 1 });
  const check = `<svg viewBox="0 0 24 24" width="${s(11)}" height="${s(11)}"><path fill="#fff" d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>`;
  const pin = `<svg viewBox="0 0 24 24" width="${s(14)}" height="${s(14)}"><path fill="#fff" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>`;
  const steps = POSTER_STEPS.map((step, index) => {
    const prev = index > 0 ? `<i class="line l" style="background:${step.color}"></i>` : "";
    const next = POSTER_STEPS[index + 1];
    const after = next ? `<i class="line r" style="background:${next.color}"></i>` : "";
    return `<div class="step">${prev}${after}<span class="num" style="background:${step.color}">${step.n}</span><span class="lbl">${escapeHtml(step.label)}</span></div>`;
  }).join("");

  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=${A4.width}, initial-scale=1"/>
<style>
@page { size: A4; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
html, body { width: ${A4.width}px; height: ${A4.height}px; }
body { font-family: -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.poster { width: ${A4.width}px; height: ${A4.height}px; display: flex; flex-direction: column; background: ${POSTER_COLORS.body}; overflow: hidden; }
.head { background: ${POSTER_COLORS.orange}; padding: ${s(16)} ${s(18)}; display: flex; align-items: center; gap: ${s(12)}; }
.head .txt { flex: 1; min-width: 0; }
.badge { display: flex; align-items: center; gap: ${s(5)}; color: #fff; font-size: ${s(9.5)}; font-weight: 800; letter-spacing: ${s(1)}; opacity: .95; }
.name { color: #fff; font-size: ${s(28)}; font-weight: 900; line-height: 1.05; margin-top: ${s(4)}; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.logo { width: ${s(48)}; height: ${s(48)}; border-radius: 50%; border: ${s(3)} solid #fff; object-fit: cover; background: #fff; flex: none; }
.body { flex: 1; min-height: 0; padding: ${s(14)} ${s(18)}; display: flex; flex-direction: column; }
.intro { display: flex; gap: ${s(10)}; align-items: flex-start; }
.intro .txt { flex: 1; }
.title { color: #fff; font-size: ${s(26)}; font-weight: 900; }
.pitch { color: rgba(255,255,255,.82); font-size: ${s(12)}; line-height: 1.4; margin-top: ${s(6)}; }
.brand { width: ${s(64)}; height: ${s(64)}; object-fit: contain; flex: none; }
.qrwrap { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.qrbox { position: relative; background: #fff; border: ${s(4)} solid ${POSTER_COLORS.orange}; border-radius: ${s(20)}; padding: ${s(10)}; }
.qrbox svg { display: block; }
.dot { position: absolute; left: 50%; top: 50%; width: ${s(36)}; height: ${s(36)}; margin: -${s(18)} 0 0 -${s(18)}; border-radius: 50%; background: ${POSTER_COLORS.green}; border: ${s(3)} solid #fff; color: #fff; font-weight: 900; font-size: ${s(18)}; line-height: 1; text-align: center; display: flex; align-items: center; justify-content: center; }
.url { color: rgba(255,255,255,.6); font-size: ${s(10)}; margin-top: ${s(8)}; }
.steps { display: flex; margin-top: ${s(12)}; }
.step { position: relative; flex: 1; display: flex; flex-direction: column; align-items: center; }
.line { position: absolute; top: ${s(14.5)}; height: ${s(3)}; width: 50%; opacity: .8; }
.line.l { left: 0; } .line.r { right: 0; }
.num { position: relative; width: ${s(32)}; height: ${s(32)}; border-radius: 50%; border: ${s(3)} solid ${POSTER_COLORS.body}; display: flex; align-items: center; justify-content: center; font-size: ${s(15)}; line-height: 1; font-weight: 900; color: #fff; }
.lbl { color: #fff; font-size: ${s(10.5)}; line-height: ${s(13)}; font-weight: 800; text-align: center; margin-top: ${s(5)}; }
.foot { background: ${POSTER_COLORS.green}; padding: ${s(12)} ${s(18)} ${s(14)}; }
.loc { display: flex; align-items: center; gap: ${s(5)}; color: #fff; font-size: ${s(14)}; font-weight: 900; }
.slogan { color: #fff; font-size: ${s(12.5)}; font-weight: 800; font-style: italic; margin-top: ${s(8)}; }
</style></head><body><div class="poster">
<div class="head"><div class="txt">
<div class="badge">${data.verified ? check : ""}${escapeHtml(posterBadge(data))}</div>
<div class="name">${escapeHtml(data.name)}</div></div>
${logo ? `<img class="logo" src="${logo}"/>` : ""}</div>
<div class="body">
<div class="intro"><div class="txt"><div class="title">Scanne-moi !</div><div class="pitch">${escapeHtml(posterPitch(data))}</div></div>
${brand ? `<img class="brand" src="${brand}" alt="Kuetu Shop"/>` : ""}</div>
<div class="qrwrap"><div class="qrbox">${qr}<div class="dot">K</div></div>
<div class="url">${escapeHtml(posterShortUrl(data.url))}</div></div>
<div class="steps">${steps}</div>
</div>
<div class="foot"><div class="loc">${pin}${escapeHtml(posterLocation(data))}</div>
<div class="slogan">${escapeHtml(data.slogan?.trim() || POSTER_SLOGAN)}</div></div>
</div></body></html>`;
}
