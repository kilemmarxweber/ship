import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CheckoutTracking, when, type TrackedMission, type TrackedShipment } from "@/components/orders/CheckoutTracking";
import { QrCard } from "@/components/orders/QrCard";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { ShipButton } from "@/components/ui/ShipButton";
import { api, mediaUrl } from "@/src/api";
import { escapeHtml, isCancel, shareHtmlAsPdf } from "@/src/export-doc";
import { formatMoney } from "@/src/format";
import { HomeButton } from "@/components/ui/HomeButton";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { chosenLabel } from "@/src/options";
import { OrderOptionsText } from "@/components/orders/OrderOptionsText";
import { OrderLotsText } from "@/components/orders/OrderLotsText";
import type { OrderLotLine } from "@/src/lots";

type Line = {
  id: string;
  title: string;
  /** Accompagnements, suppléments et instructions ; absents avec un ancien serveur. */
  options?: { name: string; priceCents: number }[];
  buyerNote?: string | null;
  /** Lots vendus (numéro, péremption) : traçabilité. */
  lots?: OrderLotLine[];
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
  stage?: string | null;
  etaAt?: string | null;
};
type Invoice = {
  id: string;
  /** Absents avec un ancien serveur. */
  reference?: string;
  progress?: { total: number; received: number };
  createdAt: string;
  qrPayload: string;
  shops: { id: string; name: string; city: string | null; code: string; orders: Line[] }[];
  missions?: TrackedMission[];
  shipments?: TrackedShipment[];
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
  if (line.shipment) return "Envoi vers une autre ville";
  return line.stage ?? "À remettre";
}

type Amount = { cents: number; currency: string };

/** « 12 $ + 5 000 FC » : les devises ne s'additionnent pas. */
function money(amounts: Amount[]) {
  const sums = new Map<string, number>();
  for (const { cents, currency } of amounts) sums.set(currency, (sums.get(currency) ?? 0) + cents);
  return [...sums].map(([currency, cents]) => formatMoney(cents, currency)).join(" + ") || "—";
}

/** Ce qui a été payé : articles et livraison, collecte entre boutiques, transport entre villes. */
function paid(invoice: Invoice) {
  const lines = invoice.shops
    .flatMap((shop) => shop.orders)
    .filter((line) => line.status !== "CANCELLED" && line.status !== "REFUNDED");
  const collects = (invoice.missions ?? [])
    .filter((mission) => mission.kind === "COLLECT" && !mission.refunded)
    .map((mission) => ({ cents: mission.feeCents, currency: mission.currency }));
  const transport = (invoice.shipments ?? []).flatMap((row) =>
    row.transportCents && row.currency ? [{ cents: row.transportCents, currency: row.currency }] : [],
  );
  return {
    delivery: money(lines.map((line) => ({ cents: line.shippingCents, currency: line.currency }))),
    collects: collects.length ? money(collects) : null,
    transport: transport.length ? money(transport) : null,
    total: money([...lines.map((line) => ({ cents: line.totalCents, currency: line.currency })), ...collects, ...transport]),
  };
}

/** Facture à partager : sans le QR, qui ne se montre qu'en personne. */
function invoiceHtml(invoice: Invoice) {
  const shops = invoice.shops
    .map(
      (shop) => `<h3>${escapeHtml(shop.name)}${shop.city ? ` · ${escapeHtml(shop.city)}` : ""}</h3><table>${shop.orders
        .map(
          (line) =>
            `<tr><td>${escapeHtml([line.title, chosenLabel(line.options)].filter(Boolean).join(" · "))}</td><td>${escapeHtml(lineState(line))}</td><td style="text-align:right">${escapeHtml(formatMoney(line.totalCents, line.currency))}</td></tr>`,
        )
        .join("")}</table>`,
    )
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body { font-family: -apple-system, Roboto, Arial, sans-serif; color: #111; margin: 24px; }
    table { width: 100%; border-collapse: collapse; } td { border-bottom: 1px solid #ddd; padding: 6px 4px; font-size: 12px; }
    h3 { margin: 18px 0 6px; font-size: 14px; }
  </style></head><body><h2>KWETU SHOP · Facture</h2>
  <div>${escapeHtml([invoice.reference, new Date(invoice.createdAt).toLocaleString("fr-FR")].filter(Boolean).join(" · "))}</div>
  ${shops}
  ${paid(invoice).collects ? `<div style="text-align:right">Collecte entre boutiques : ${escapeHtml(paid(invoice).collects!)}</div>` : ""}
  ${paid(invoice).transport ? `<div style="text-align:right">Transport entre villes : ${escapeHtml(paid(invoice).transport!)}</div>` : ""}
  <h3 style="text-align:right">Total : ${escapeHtml(paid(invoice).total)}</h3>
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
  const amounts = invoice ? paid(invoice) : null;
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
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <IconBackButton fallback={"/orders" as Href} />
          <HomeButton />
        </View>
        <Text style={[styles.title, { color: c.text }]}>Suivi et facture</Text>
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
          {invoice.progress?.total ? (
            <View
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: invoice.progress.total, now: invoice.progress.received }}
              style={styles.bar}
            >
              <View
                style={{
                  width: `${Math.round((invoice.progress.received / invoice.progress.total) * 100)}%`,
                  height: "100%",
                  backgroundColor: c.primary,
                }}
              />
            </View>
          ) : null}
          {invoice.qrPayload ? (
            <QrCard payload={invoice.qrPayload} hint="Un seul QR pour tous les articles de ce panier." steps={STEPS} />
          ) : (
            <Text style={[muted, { textAlign: "center" }]}>Tous les articles sont remis ou annulés.</Text>
          )}

          <CheckoutTracking missions={invoice.missions ?? []} shipments={invoice.shipments ?? []} />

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
                    <Text numberOfLines={3} style={{ color: c.text, fontWeight: "700" }}>
                      {line.title}
                    </Text>
                    <OrderOptionsText options={line.options} buyerNote={line.buyerNote} />
                    <OrderLotsText lots={line.lots} />
                    <Text style={muted}>
                      {line.parcel ? `Colis ${line.parcel}${line.collected ? " · chez le livreur" : ""} · ` : ""}
                      {lineState(line)}
                      {line.etaAt ? ` · vers ${when(line.etaAt)}` : ""}
                    </Text>
                  </View>
                  <Text style={{ color: c.text, fontWeight: "700" }}>{formatMoney(line.totalCents, line.currency)}</Text>
                </Pressable>
              ))}
            </View>
          ))}

          <View style={styles.total}>
            <Text style={muted}>Dont livraison</Text>
            <Text style={muted}>{amounts!.delivery}</Text>
          </View>
          {amounts!.collects ? (
            <View style={styles.total}>
              <Text style={muted}>Collecte entre boutiques</Text>
              <Text style={muted}>{amounts!.collects}</Text>
            </View>
          ) : null}
          {amounts!.transport ? (
            <View style={styles.total}>
              <Text style={muted}>Transport entre villes</Text>
              <Text style={muted}>{amounts!.transport}</Text>
            </View>
          ) : null}
          <View style={styles.total}>
            <Text style={[styles.shop, { color: c.text }]}>Total payé</Text>
            <Text style={[styles.shop, { color: c.text }]}>{amounts!.total}</Text>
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
  bar: { height: 8, borderRadius: 999, overflow: "hidden", backgroundColor: "rgba(127,127,140,0.2)" },
  thumb: { width: 44, height: 44, borderRadius: 10 },
  total: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
});
