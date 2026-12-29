import { escapeHtml, imageDataUri, A4 } from "@/src/export-doc";
import { formatMoney } from "@/src/format";
import type { OrderDetail } from "@/src/orders";
import { coverOf } from "@/src/media";
import { variantLabel } from "@/src/variant";
import { BRAND } from "@/src/theme";

export type ReceiptData = {
  ref: string;
  shopName: string;
  productTitle: string;
  productImage: string | null;
  mode: "DELIVERY" | "PICKUP";
  productCents: number;
  shippingCents: number;
  totalCents: number;
  confirmedAt: string | null;
  courierName: string | null;
  /** Commune seulement : le reçu peut être partagé. */
  place: string | null;
};

export function orderRef(orderId: string) {
  return orderId.slice(-6).toUpperCase();
}

export function receiptFromOrder(order: OrderDetail): ReceiptData {
  const shipping = order.shippingCents ?? 0;
  const total =
    order.totalCents || order.amountCents || (order.productCents ?? 0) + shipping;
  const product = order.productCents ?? Math.max(0, total - shipping);
  return {
    ref: orderRef(order.id),
    shopName: order.shop.name,
    productTitle: [order.product.title, variantLabel(order)].filter(Boolean).join(" · "),
    productImage: coverOf(order.product.images),
    mode: order.fulfillmentType === "PICKUP" ? "PICKUP" : "DELIVERY",
    productCents: product,
    shippingCents: shipping,
    totalCents: total,
    confirmedAt:
      order.pickupReceipt?.redeemedAt ?? order.escrowReleasedAt ?? null,
    courierName: order.courier?.name?.trim() || null,
    place: order.deliveryCommune?.trim() || null,
  };
}

export function receiptDate(value: string | null) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function receiptRows(data: ReceiptData) {
  const rows: { label: string; value: string }[] = [
    {
      label: "Mode",
      value: data.mode === "PICKUP" ? "Retrait en boutique" : "Livraison à domicile",
    },
  ];
  if (data.mode === "DELIVERY" && data.courierName) {
    rows.push({ label: "Livreur", value: data.courierName });
  }
  if (data.mode === "DELIVERY" && data.place) {
    rows.push({ label: "Commune", value: data.place });
  }
  rows.push({ label: "Reçu le", value: receiptDate(data.confirmedAt) });
  return rows;
}

export function receiptAmounts(data: ReceiptData) {
  const lines = [{ label: "Article", value: formatMoney(data.productCents) }];
  if (data.mode === "DELIVERY") {
    lines.push({ label: "Livraison", value: formatMoney(data.shippingCents) });
  }
  return { lines, total: formatMoney(data.totalCents) };
}

export function receiptTitle(data: ReceiptData) {
  return data.mode === "PICKUP" ? "Reçu de retrait" : "Reçu de livraison";
}

/** Reçu A4 vectoriel pour expo-print. */
export async function receiptHtml(data: ReceiptData, imageUrl: string | null) {
  const image = await imageDataUri(imageUrl);
  const rows = receiptRows(data)
    .map(
      (row) =>
        `<tr><td class="l">${escapeHtml(row.label)}</td><td class="v">${escapeHtml(row.value)}</td></tr>`,
    )
    .join("");
  const amounts = receiptAmounts(data);
  const lines = amounts.lines
    .map(
      (line) =>
        `<tr><td class="l">${escapeHtml(line.label)}</td><td class="v">${escapeHtml(line.value)}</td></tr>`,
    )
    .join("");
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=${A4.width}, initial-scale=1"/>
<style>
@page { size: A4; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
html, body { width: ${A4.width}px; min-height: ${A4.height}px; }
body { font-family: -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; background: #EEF5F1; -webkit-print-color-adjust: exact; print-color-adjust: exact; padding: 48px 56px; color: #0B2A1E; }
.card { background: #fff; border-radius: 22px; overflow: hidden; }
.head { background: linear-gradient(135deg, ${BRAND.green}, ${BRAND.greenDeep}); color: #fff; padding: 26px 28px; display: flex; align-items: center; gap: 16px; }
.check { width: 54px; height: 54px; border-radius: 50%; background: #fff; display: flex; align-items: center; justify-content: center; flex: none; }
.brand { font-size: 13px; font-weight: 800; letter-spacing: 2px; opacity: .9; }
.title { font-size: 26px; font-weight: 900; margin-top: 2px; }
.ref { font-size: 13px; opacity: .9; margin-top: 4px; }
.body { padding: 24px 28px 28px; }
.product { display: flex; gap: 14px; align-items: center; padding-bottom: 18px; border-bottom: 1px dashed #CFE3D8; }
.product img { width: 64px; height: 64px; border-radius: 12px; object-fit: cover; }
.product .t { font-size: 16px; font-weight: 800; }
.product .s { font-size: 13px; color: #4A5A52; margin-top: 3px; }
table { width: 100%; border-collapse: collapse; margin-top: 14px; }
td { padding: 7px 0; font-size: 13px; vertical-align: top; }
td.l { color: #5B6B63; width: 38%; }
td.v { text-align: right; font-weight: 700; }
.sep { border-top: 1px dashed #CFE3D8; margin-top: 12px; }
.total { display: flex; justify-content: space-between; align-items: baseline; margin-top: 14px; }
.total .l { font-size: 15px; font-weight: 800; }
.total .v { font-size: 24px; font-weight: 900; color: ${BRAND.greenDeep}; }
.stamp { margin-top: 22px; border: 2px solid ${BRAND.green}; color: ${BRAND.greenDeep}; border-radius: 14px; padding: 12px 14px; font-size: 13px; font-weight: 800; text-align: center; }
.foot { text-align: center; color: #5B6B63; font-size: 11px; margin-top: 18px; line-height: 1.5; }
</style></head><body><div class="card">
<div class="head"><div class="check"><svg viewBox="0 0 24 24" width="32" height="32"><path fill="${BRAND.green}" d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg></div>
<div><div class="brand">KWETU SHOP</div><div class="title">${escapeHtml(receiptTitle(data))}</div><div class="ref">Commande #${escapeHtml(data.ref)}</div></div></div>
<div class="body">
<div class="product">${image ? `<img src="${image}"/>` : ""}<div><div class="t">${escapeHtml(data.productTitle)}</div><div class="s">${escapeHtml(data.shopName)}</div></div></div>
<table>${rows}</table>
<div class="sep"></div>
<table>${lines}</table>
<div class="total"><span class="l">Total payé</span><span class="v">${escapeHtml(amounts.total)}</span></div>
<div class="stamp">✓ Colis reçu et confirmé par le client · Paiement versé à la boutique</div>
<div class="foot">Paiement protégé par Kwetu Shop : l’argent reste bloqué jusqu’à la confirmation du client.<br/>Document généré depuis l’application Kwetu Shop.</div>
</div></div></body></html>`;
}
