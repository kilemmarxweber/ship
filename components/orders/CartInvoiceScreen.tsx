import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { QrCard } from "@/components/orders/QrCard";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { ShipButton } from "@/components/ui/ShipButton";
import { api, mediaUrl } from "@/src/api";
import { escapeHtml, isCancel, shareHtmlAsPdf } from "@/src/export-doc";
import { formatMoney } from "@/src/format";
import { safeBack } from "@/src/nav";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type Line = {
  id: string;
  title: string;
  image: string | null;
  currency: string;
  status: string;
  productCents: number;
  shippingCents: number;
  totalCents: number;
  scanned: boolean;
  received: boolean;
  shipment: boolean;
  parcel?: number | null;
  collected?: boolean;
};
type Invoice = {
  id: string;
  /** Absents avec un ancien serveur. */
  reference?: string;
  progress?: { total: number; received: number };
  createdAt: string;
  qrPayload: string;
  shops: { id: string; name: string; city: string | null; code: string; orders: Line[] }[];
};

const STEPS = [
  "Montre ce même QR à chaque boutique ou livreur",
  "Chacun ne valide que ses propres articles",
  "Tu confirmes chaque réception",
];

function lineState(line: Line) {
  if (line.received) return "Reçu";
  if (line.status === "CANCELLED" || line.status === "REFUNDED") return "Remboursé";
  if (line.scanned) return "Scanné : à confirmer";
  return line.shipment ? "Envoi vers une autre ville" : "À remettre";
}

/** « 12 $ + 5 000 FC » : les devises ne s'additionnent pas. */
function totals(lines: Line[]) {
  const sums = new Map<string, number>();
  for (const line of lines) {
    if (line.status === "CANCELLED" || line.status === "REFUNDED") continue;
    sums.set(line.currency, (sums.get(line.currency) ?? 0) + line.totalCents);
  }
  return [...sums].map(([currency, cents]) => formatMoney(cents, currency)).join(" + ") || "—";
}

/** Facture à partager : sans le QR, qui ne se montre qu'en personne. */
function invoiceHtml(invoice: Invoice) {
  const shops = invoice.shops
    .map(
      (shop) => `<h3>${escapeHtml(shop.name)}${shop.city ? ` · ${escapeHtml(shop.city)}` : ""}</h3><table>${shop.orders
        .map(
          (line) =>
            `<tr><td>${escapeHtml(line.title)}</td><td>${escapeHtml(lineState(line))}</td><td style="text-align:right">${escapeHtml(formatMoney(line.totalCents, line.currency))}</td></tr>`,
        )
        .join("")}</table>`,
    )
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body { font-family: -apple-system, Roboto, Arial, sans-serif; color: #111; margin: 24px; }
    table { width: 100%; border-collapse: collapse; } td { border-bottom: 1px solid #ddd; padding: 6px 4px; font-size: 12px; }
    h3 { margin: 18px 0 6px; font-size: 14px; }
  </style></head><body><h2>SHIPSHOP · Facture</h2>
  <div>${escapeHtml([invoice.reference, new Date(invoice.createdAt).toLocaleString("fr-FR")].filter(Boolean).join(" · "))}</div>
  ${shops}
  <h3 style="text-align:right">Total : ${escapeHtml(totals(invoice.shops.flatMap((s) => s.orders)))}</h3>
  </body></html>`;
}

export function CartInvoiceScreen({ checkoutId }: { checkoutId: string }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const token = useSession((state) => state.token);
  const [printing, setPrinting] = useState(false);
  const query = useQuery({
    queryKey: ["checkout-invoice", checkoutId, token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<{ checkout: Invoice }>(`/api/checkouts/${encodeURIComponent(checkoutId)}`),
    // Suit les scans des boutiques pendant que la facture est ouverte.
    refetchInterval: 8000,
  });
  const invoice = query.data?.checkout;
  const muted = { color: c.textMuted, fontSize: 13 };

  async function share() {
    if (!invoice) return;
    setPrinting(true);
    try {
      await shareHtmlAsPdf(invoiceHtml(invoice), `facture-${invoice.id.slice(-8)}`, "Facture");
    } catch (cause) {
      if (!isCancel(cause)) showToast("Facture impossible à créer", "error");
    } finally {
      setPrinting(false);
    }
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24 }]}
    >
      <View style={styles.head}>
        <IconBackButton onPress={() => safeBack("/orders" as Href)} />
        <Text style={[styles.title, { color: c.text }]}>Facture du panier</Text>
      </View>

      {!invoice ? (
        query.isError ? (
          <Text style={muted}>Facture introuvable.</Text>
        ) : (
          <ActivityIndicator color={c.text} />
        )
      ) : (
        <>
          {invoice.reference ? (
            <Text style={[muted, { textAlign: "center" }]}>
              {invoice.reference}
              {invoice.progress ? ` · ${invoice.progress.received}/${invoice.progress.total} article(s) reçu(s)` : ""}
            </Text>
          ) : null}
          {invoice.qrPayload ? (
            <QrCard payload={invoice.qrPayload} hint="Un seul QR pour tous les articles de ce panier." steps={STEPS} />
          ) : (
            <Text style={[muted, { textAlign: "center" }]}>Tous les articles sont remis ou annulés.</Text>
          )}

          {invoice.shops.map((shop) => (
            <View key={shop.id} style={[styles.card, { backgroundColor: c.card, borderColor: c.cardBorder }]}>
              <Text style={[styles.shop, { color: c.text }]}>
                {shop.name}
                {shop.city ? ` · ${shop.city}` : ""}
              </Text>
              {shop.code && shop.orders.some((o) => !o.received && !o.shipment) ? (
                <Text selectable style={muted}>
                  Si sa caméra ne lit pas le QR, dicte : {shop.code}
                </Text>
              ) : null}
              {shop.orders.map((line) => (
                <Pressable
                  key={line.id}
                  accessibilityRole="link"
                  onPress={() => router.push(`/orders/${line.id}` as Href)}
                  style={styles.line}
                >
                  <Image source={{ uri: mediaUrl(line.image) ?? undefined }} style={styles.thumb} contentFit="cover" />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ color: c.text, fontWeight: "700" }}>
                      {line.title}
                    </Text>
                    <Text style={muted}>
                      {line.parcel ? `Colis ${line.parcel}${line.collected ? " · chez le livreur" : ""} · ` : ""}
                      {lineState(line)}
                    </Text>
                  </View>
                  <Text style={{ color: c.text, fontWeight: "700" }}>{formatMoney(line.totalCents, line.currency)}</Text>
                </Pressable>
              ))}
            </View>
          ))}

          <View style={styles.total}>
            <Text style={muted}>Dont livraison</Text>
            <Text style={muted}>
              {totals(invoice.shops.flatMap((s) => s.orders).map((o) => ({ ...o, totalCents: o.shippingCents })))}
            </Text>
          </View>
          <View style={styles.total}>
            <Text style={[styles.shop, { color: c.text }]}>Total payé</Text>
            <Text style={[styles.shop, { color: c.text }]}>{totals(invoice.shops.flatMap((s) => s.orders))}</Text>
          </View>
          <ShipButton label="Partager la facture" variant="ghost" icon="print-outline" busy={printing} onPress={() => void share()} />
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, gap: 14, width: "100%", maxWidth: 640, alignSelf: "center" },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { fontSize: 20, fontWeight: "800" },
  card: { borderRadius: 16, borderWidth: 1, padding: 12, gap: 10 },
  shop: { fontSize: 15, fontWeight: "800" },
  line: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48 },
  thumb: { width: 44, height: 44, borderRadius: 10 },
  total: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
});
