import { coverOf } from "@/src/media";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useMemo, useState, type ReactNode } from "react";
import {
    ActivityIndicator,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DateFilter } from "@/components/deliveries/DateFilter";
import { ExportBar } from "@/components/reports/ExportBar";
import { ShopPicker } from "@/components/profile/ShopPicker";
import { StackedBars, STATUS_HUES } from "@/components/reports/StackedBars";
import { PagedMore } from "@/components/ui/PagedMore";
import { mediaUrl } from "@/src/api";
import { isByMonth, isOneDay, REPORT_DAYS, reportQuery, type DayFilter } from "@/src/day-filter";
import { formatMoney } from "@/src/format";
import { statusLabel } from "@/src/orders";
import { loadReport } from "@/src/report-data";
import { useSession } from "@/src/session";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";
import { usePaged } from "@/src/use-paged";
import { statusWord } from "@/src/status-words";
import { groupAmounts, REVENUE_GROUPS, REVENUE_SOURCE_LABELS } from "@/src/platform-fees";

type Tab = "overview" | "products" | "attention";

type ReportProduct = {
  id: string;
  title: string;
  shopName: string;
  soldQty: number;
  stockQty: number;
  soldCents: number;
  unsoldCents: number;
  image: string | null;
};

type VendorRow = {
  shopId: string;
  shopName: string;
  ownerName: string | null;
  soldCents: number;
  gainCents: number;
  orders: number;
  balanceCents: number;
};

type AttentionOrder = {
  id: string;
  status: string;
  totalCents: number;
  productCents: number;
  product: { title: string; images: string[] };
  shop: { id: string; name: string };
  buyer: { name: string };
};

type Report = {
  role: "owner" | "vendor";
  periodLabel: string;
  shops: { id: string; name: string; slug: string }[];
  summary: {
    soldCents: number;
    gmvCents?: number;
    aovCents?: number;
    takeRateBps?: number;
    vendorGainCents: number;
    platformFeeCents: number;
    cancelledCents: number;
    inProgressCents: number;
    soldCount: number;
    refundedCount: number;
    cancelledCount: number;
  };
  series: {
    date: string;
    label: string;
    revenueCents: number;
    orders: number;
    pendingCents?: number;
    lostCents?: number;
  }[];
  weekdayHeat: { day: string; revenueCents: number; orders: number }[];
  hourHeat: {
    hour: number;
    label: string;
    revenueCents: number;
    orders: number;
  }[];
  insights: {
    peakWeekday: string | null;
    peakWeekdayCents: number;
    peakHour: string | null;
    peakHourCents: number;
    sellThrough: number;
    inventoryValueCents: number;
  };
  funnel?: {
    feed: number;
    product: number;
    purchase: number;
    feedToCardBps: number;
    cardToBuyBps: number;
  };
  wantedIntent?: { category: string; count: number; avgBudgetCents: number }[];
  shopsPro?: boolean;
  products: ReportProduct[];
  vendors: VendorRow[];
  attention: {
    cancelled: AttentionOrder[];
    refunded: AttentionOrder[];
    failed: AttentionOrder[];
    openIssues: {
      id: string;
      orderId: string;
      type: string;
      status: string;
      description: string;
      conversationId: string | null;
      order: {
        totalCents: number;
        product: { title: string };
        shop: { name: string };
        buyer: { name: string };
      };
    }[];
  };
};

type PlatformFees = {
  summary: {
    saleUsdCents: number;
    shippingUsdCents: number;
    withdrawalUsdCents: number;
    depositUsdCents?: number;
    transferExternalUsdCents?: number;
    ticketUsdCents?: number;
    adsUsdCents?: number;
    totalUsdCents: number;
    saleCount: number;
    shippingCount: number;
  };
  totals?: {
    netUsdCents: number;
    cinetPayCostUsdCents: number;
    partnerShareUsdCents: number;
  };
  bySource?: { source: string; shipshopNetUsdCents: number; count: number }[];
  series?: { key: string; label: string; netBySource?: Partial<Record<string, number>> }[];
  fees: {
    id: string;
    kind: string;
    amountUsdCents: number;
    createdAt: string;
    shopName: string | null;
    courierName: string | null;
  }[];
};

const EMPTY_PRODUCTS: ReportProduct[] = [];
const EMPTY_VENDORS: VendorRow[] = [];
const EMPTY_FEES: PlatformFees["fees"] = [];
const EMPTY_ORDERS: AttentionOrder[] = [];
const EMPTY_ISSUES: Report["attention"]["openIssues"] = [];

function SalesChart({ series }: { series: Report["series"] }) {
  return (
    <StackedBars
      empty="Pas encore de ventes sur la période"
      format={(value) => formatMoney(value, "USD")}
      series={[
        { label: "Remises", color: STATUS_HUES.done },
        { label: "En cours", color: STATUS_HUES.pending },
        { label: "Annulées ou remboursées", color: STATUS_HUES.lost },
      ]}
      data={series.map((row) => ({
        key: row.date,
        label: row.label,
        values: [row.revenueCents, row.pendingCents ?? 0, row.lostCents ?? 0],
        note: row.orders > 0 ? `${row.orders} cmd remise${row.orders > 1 ? "s" : ""}` : undefined,
      }))}
    />
  );
}

export function SellerReportsScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const [filter, setFilter] = useState<DayFilter>({ key: "30d" });
  const period = reportQuery(filter);
  const oneDay = isOneDay(filter);
  const [shopId, setShopId] = useState("");
  const [tab, setTab] = useState<Tab>("overview");

  const reportQ = useQuery({
    queryKey: ["seller-reports", token ?? "guest", period, shopId],
    enabled: Boolean(token),
    queryFn: () => {
      const shop = shopId ? `&shopId=${encodeURIComponent(shopId)}` : "";
      return loadReport<Report>("/api/reports", `${period}${shop}`);
    },
  });
  const report = reportQ.data;
  const isOwner = report?.role === "owner";

  const platformQ = useQuery({
    queryKey: ["platform-fees", token ?? "guest", period],
    enabled: Boolean(token && isOwner),
    queryFn: () =>
      loadReport<PlatformFees>("/api/reports/platform-fees", period),
  });

  const weekdayMax = Math.max(
    1,
    ...(report?.weekdayHeat.map((d) => d.revenueCents) ?? [1]),
  );
  // Les 24 heures dans l'ordre (0 h → 23 h), même celles sans achat :
  // deux lignes de 12 (matin, puis après-midi et soir).
  const hourRows = useMemo(() => {
    const hours = report?.hourHeat ?? [];
    const max = Math.max(1, ...hours.map((h) => h.orders));
    const all = Array.from({ length: 24 }, (_, hour) => {
      const orders = hours.find((h) => h.hour === hour)?.orders ?? 0;
      return { hour, orders, intensity: orders / max };
    });
    return [all.slice(0, 12), all.slice(12)];
  }, [report]);
  const hasHourSales = hourRows.some((row) => row.some((h) => h.orders > 0));

  const products = report?.products ?? EMPTY_PRODUCTS;
  const vendors = report?.vendors ?? EMPTY_VENDORS;
  const fees = platformQ.data?.fees ?? EMPTY_FEES;
  const pagedProducts = usePaged(
    products,
    `${shopId}-${period}-${products.length}`,
  );
  const pagedVendors = usePaged(
    vendors,
    `${shopId}-${period}-v-${vendors.length}`,
  );
  const pagedFees = usePaged(fees, `${period}-f-${fees.length}`, 20);
  const cancelled = report?.attention.cancelled ?? EMPTY_ORDERS;
  const refunded = report?.attention.refunded ?? EMPTY_ORDERS;
  const failed = report?.attention.failed ?? EMPTY_ORDERS;
  const issues = report?.attention.openIssues ?? EMPTY_ISSUES;
  const pagedCancelled = usePaged(cancelled, `c-${period}-${cancelled.length}`);
  const pagedRefunded = usePaged(refunded, `r-${period}-${refunded.length}`);
  const pagedFailed = usePaged(failed, `f-${period}-${failed.length}`);
  const pagedIssues = usePaged(issues, `i-${period}-${issues.length}`);
  const attentionCount =
    cancelled.length + refunded.length + issues.length + failed.length;

  return (
    <ScrollView
      style={[styles.wrap, { backgroundColor: c.background }]}
      contentContainerStyle={{
        paddingTop: insets.top + 12,
        paddingBottom: insets.bottom + 32,
        paddingHorizontal: 16,
        gap: 12,
      }}
    >
      <IconBackButton color={c.text} />

      <View>
        <Text style={[styles.title, { color: c.text }]}>
          {isOwner ? "Pilot plateforme" : "Mon rapport vendeur"}
        </Text>
        <Text style={[styles.lead, { color: c.textMuted }]}>
          {isOwner
            ? "Tous les vendeurs · CA, gains, soldes et dossiers à traiter"
            : "Vos boutiques · ventes, stock et pics d'achats"}
        </Text>
      </View>

      {!token ? (
        <Pressable
          style={[styles.primary, { backgroundColor: c.primary }]}
          onPress={openAuth}
        >
          <Text style={[styles.primaryText, { color: c.primaryForeground }]}>
            Se connecter
          </Text>
        </Pressable>
      ) : (
        <>
          <DateFilter wrap keys={REPORT_DAYS} value={filter} onChange={setFilter} />
          {oneDay ? (
            <Text style={[styles.meta, { color: c.textMuted }]}>
              Commandes passées ce jour-là, dans leur état actuel. Le stock et les soldes sont
              ceux de maintenant.
            </Text>
          ) : null}
          <ShopPicker
            shops={report?.shops ?? []}
            value={shopId}
            allLabel={isOwner ? "Toutes boutiques" : "Toutes mes boutiques"}
            onChange={setShopId}
          />
          {report ? (
            <ExportBar
              report="seller"
              query={shopId ? `${period}&shopId=${encodeURIComponent(shopId)}` : period}
            />
          ) : null}

          {reportQ.isLoading || !report ? (
            <View style={{ paddingVertical: 32 }}>
              {reportQ.isLoading ? (
                <ActivityIndicator color={c.primary} />
              ) : (
                <Text style={{ color: c.textMuted, textAlign: "center" }}>
                  {reportQ.error?.message ?? "Aucune donnée"}
                </Text>
              )}
            </View>
          ) : (
            <>
              <View style={styles.kpiGrid}>
                <Kpi
                  icon="trending-up"
                  iconColor={c.primary}
                  label="CA remis"
                  value={formatMoney(report.summary.soldCents)}
                  hint={`${report.summary.soldCount} cmd`}
                />
                <Kpi
                  icon="bar-chart"
                  iconColor={c.emerald}
                  label={isOwner ? "Frais plateforme" : "Gain vendeur"}
                  value={formatMoney(
                    isOwner
                      ? report.summary.platformFeeCents
                      : report.summary.vendorGainCents,
                  )}
                  hint={
                    isOwner
                      ? `Take rate ${((report.summary.takeRateBps ?? 0) / 100).toFixed(1)} %`
                      : "CA − commission Kwetu Shop"
                  }
                />
                <Kpi
                  icon="cube-outline"
                  iconColor="#FBBF24"
                  label={isOwner ? "Stock non vendu" : "Budget stock"}
                  value={formatMoney(report.insights.inventoryValueCents)}
                  hint={
                    isOwner
                      ? `${report.insights.sellThrough}% écoulé`
                      : `${products.reduce((a, p) => a + p.stockQty, 0)} art. · qté × prix`
                  }
                />
                <Kpi
                  icon="wallet-outline"
                  iconColor={c.primary}
                  label="En cours / annulations"
                  value={formatMoney(
                    report.summary.inProgressCents +
                      report.summary.cancelledCents,
                  )}
                  hint={`${report.summary.cancelledCount} annul. · ${report.summary.refundedCount} remb.`}
                />
              </View>

              {isOwner && platformQ.data ? (
                <View
                  style={[
                    styles.card,
                    { backgroundColor: c.card, borderColor: HAIRLINE },
                  ]}
                >
                  <Text style={[styles.section, { color: c.text }]}>
                    Gains Kwetu Shop (ledger)
                  </Text>
                  <Pressable
                    onPress={() => router.push("/shops/admin/revenue")}
                    style={{ marginBottom: 4 }}
                  >
                    <Text
                      style={{
                        color: c.primary,
                        fontWeight: "700",
                        fontSize: 12,
                      }}
                    >
                      Rapport complet des revenus →
                    </Text>
                  </Pressable>
                  <Text style={[styles.meta, { color: c.textMuted }]}>
                    Net Kwetu Shop sur la période ({report.periodLabel})
                  </Text>
                  <Text style={[styles.netTotal, { color: c.emerald }]}>
                    {formatMoney(
                      platformQ.data.totals?.netUsdCents ??
                        platformQ.data.summary.totalUsdCents,
                      "USD",
                    )}
                  </Text>
                  <StackedBars
                    empty="Aucun gain sur la période"
                    format={(value) => formatMoney(value, "USD")}
                    series={REVENUE_GROUPS.map((group) => ({ label: group.label }))}
                    data={(platformQ.data.series ?? []).map((point) => ({
                      key: point.key,
                      label: point.label,
                      values: groupAmounts(point.netBySource ?? {}),
                    }))}
                  />
                  <View style={{ marginTop: 8 }}>
                    {(platformQ.data.bySource ?? [])
                      .filter((row) => row.shipshopNetUsdCents > 0)
                      .sort((a, b) => b.shipshopNetUsdCents - a.shipshopNetUsdCents)
                      .map((row) => (
                        <View key={row.source} style={[styles.sourceLine, { borderTopColor: HAIRLINE }]}>
                          <Text style={[styles.sourceName, { color: c.text }]}>
                            {REVENUE_SOURCE_LABELS[row.source] ?? row.source} × {row.count}
                          </Text>
                          <Text style={[styles.strong, { color: c.text }]}>
                            {formatMoney(row.shipshopNetUsdCents, "USD")}
                          </Text>
                        </View>
                      ))}
                  </View>
                  <View style={{ gap: 6, marginTop: 8 }}>
                    {pagedFees.visible.map((fee) => (
                      <Text
                        key={fee.id}
                        style={{ color: c.textMuted, fontSize: 11 }}
                      >
                        {statusWord("fee", fee.kind)} · {formatMoney(fee.amountUsdCents, "USD")} ·{" "}
                        {fee.shopName ?? fee.courierName ?? new Date(fee.createdAt).toLocaleDateString("fr-FR")}
                      </Text>
                    ))}
                    <PagedMore
                      hasMore={pagedFees.hasMore}
                      remaining={pagedFees.remaining}
                      onMore={pagedFees.more}
                    />
                  </View>
                </View>
              ) : null}

              <View
                style={[
                  styles.card,
                  { backgroundColor: c.card, borderColor: HAIRLINE },
                ]}
              >
                <Text style={[styles.section, { color: c.text }]}>
                  Funnel contenu → achat
                </Text>
                <Text style={[styles.meta, { color: c.textMuted }]}>
                  GMV{" "}
                  {formatMoney(
                    report.summary.gmvCents ?? report.summary.soldCents,
                  )}
                  {" · "}
                  panier moyen {formatMoney(report.summary.aovCents ?? 0)}
                  {" · "}
                  take rate{" "}
                  {((report.summary.takeRateBps ?? 0) / 100).toFixed(1)} %
                </Text>
                <View style={styles.funnel}>
                  <Text style={{ color: c.text, fontSize: 12 }}>
                    Vues feed{"\n"}
                    <Text style={styles.strong}>
                      {report.funnel?.feed ?? 0}
                    </Text>
                  </Text>
                  <Text style={{ color: c.text, fontSize: 12 }}>
                    Fiches{"\n"}
                    <Text style={styles.strong}>
                      {report.funnel?.product ?? 0}
                    </Text>
                    <Text style={{ color: c.textMuted }}>
                      {" "}
                      ({((report.funnel?.feedToCardBps ?? 0) / 100).toFixed(
                        1,
                      )}{" "}
                      %)
                    </Text>
                  </Text>
                  <Text style={{ color: c.text, fontSize: 12 }}>
                    Achats{"\n"}
                    <Text style={styles.strong}>
                      {report.funnel?.purchase ?? 0}
                    </Text>
                    <Text style={{ color: c.textMuted }}>
                      {" "}
                      ({((report.funnel?.cardToBuyBps ?? 0) / 100).toFixed(
                        1,
                      )}{" "}
                      %)
                    </Text>
                  </Text>
                </View>
                {(report.wantedIntent?.length ?? 0) > 0 ? (
                  report.wantedIntent!.slice(0, 6).map((row) => (
                    <Text
                      key={row.category}
                      style={{ color: c.textMuted, fontSize: 11 }}
                    >
                      Besoin {row.category} · {row.count} · budget moy.{" "}
                      {formatMoney(row.avgBudgetCents)}
                    </Text>
                  ))
                ) : (
                  <Text style={{ color: c.textMuted, fontSize: 11 }}>
                    ShopNeeds reste gratuit — l’intention d’achat alimente le
                    reco.
                  </Text>
                )}
              </View>

              {(oneDay
                ? report.insights.peakHourCents > 0
                : report.insights.peakWeekday || report.insights.peakHour) ? (
                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: `${c.primary}18`,
                      borderColor: `${c.primary}40`,
                    },
                  ]}
                >
                  <Text style={[styles.section, { color: c.primary }]}>
                    Pics d’achats en ligne
                  </Text>
                  <Text
                    style={{ color: c.textMuted, fontSize: 12, marginTop: 4 }}
                  >
                    {oneDay ? null : (
                      <>
                        Meilleur jour :{" "}
                        <Text style={{ color: c.text, fontWeight: "700" }}>
                          {report.insights.peakWeekday ?? "—"}
                        </Text>{" "}
                        ({formatMoney(report.insights.peakWeekdayCents)}) ·{" "}
                      </>
                    )}
                    Heure forte :{" "}
                    <Text style={{ color: c.text, fontWeight: "700" }}>
                      {report.insights.peakHour ?? "—"}
                    </Text>{" "}
                    ({formatMoney(report.insights.peakHourCents)})
                  </Text>
                </View>
              ) : null}

              <View
                style={[
                  styles.tabBar,
                  { backgroundColor: c.card, borderColor: HAIRLINE },
                ]}
              >
                {(
                  [
                    ["overview", "Vue"],
                    ["products", "Produits"],
                    ["attention", "À traiter"],
                  ] as const
                ).map(([key, label]) => {
                  const on = tab === key;
                  return (
                    <Pressable
                      key={key}
                      onPress={() => setTab(key)}
                      style={[
                        styles.tabBtn,
                        on && { backgroundColor: "rgba(127,127,140,0.16)" },
                      ]}
                    >
                      <Text
                        style={{
                          color: on ? c.text : c.textMuted,
                          fontWeight: "800",
                          fontSize: 12,
                        }}
                      >
                        {label}
                      </Text>
                      {key === "attention" && attentionCount > 0 ? (
                        <View
                          style={[styles.dot, { backgroundColor: "#FBBF24" }]}
                        />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>

              {tab === "overview" ? (
                <View style={{ gap: 12 }}>
                  <View
                    style={[
                      styles.card,
                      { backgroundColor: c.card, borderColor: HAIRLINE },
                    ]}
                  >
                    <Text style={[styles.section, { color: c.text }]}>
                      Situation des ventes
                    </Text>
                    <Text style={[styles.meta, { color: c.textMuted }]}>
                      {report.periodLabel} · {oneDay ? "par heure" : isByMonth(filter) ? "par mois" : "par jour"} · en dollars
                    </Text>
                    <SalesChart series={report.series} />
                  </View>
                  {/* Un seul jour : le graphique ci-dessus est déjà heure par heure. */}
                  {oneDay ? null : (
                    <View
                      style={[
                        styles.card,
                        { backgroundColor: c.card, borderColor: HAIRLINE },
                      ]}
                    >
                      <Text style={[styles.section, { color: c.text }]}>
                        Par jour de la semaine
                      </Text>
                      <View style={{ gap: 10, marginTop: 10 }}>
                        {report.weekdayHeat.map((d) => {
                          const pct = Math.round(
                            (d.revenueCents / weekdayMax) * 100,
                          );
                          return (
                            <View key={d.day} style={{ gap: 4 }}>
                              <View style={styles.barHead}>
                                <Text
                                  style={{
                                    color: c.text,
                                    fontWeight: "700",
                                    fontSize: 11,
                                  }}
                                >
                                  {d.day} · {d.orders} cmd
                                </Text>
                                <Text
                                  style={{ color: c.textMuted, fontSize: 11 }}
                                >
                                  {formatMoney(d.revenueCents)}
                                </Text>
                              </View>
                              <View
                                style={[
                                  styles.barTrack,
                                  { backgroundColor: "rgba(127,127,140,0.16)" },
                                ]}
                              >
                                <View
                                  style={{
                                    width: `${pct}%`,
                                    height: 8,
                                    borderRadius: 99,
                                    backgroundColor: c.primary,
                                  }}
                                />
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    </View>
                  )}
                  {!oneDay && hasHourSales ? (
                    <View
                      style={[
                        styles.card,
                        { backgroundColor: c.card, borderColor: HAIRLINE },
                      ]}
                    >
                      <Text style={[styles.section, { color: c.text }]}>
                        Heures d’achat
                      </Text>
                      <Text style={[styles.hoursHint, { color: c.textMuted }]}>
                        Ventes terminées par heure, de 0 h à 23 h (heure de ton
                        téléphone). Plus c’est foncé, plus il y a d’achats.
                      </Text>
                      {hourRows.map((row) => (
                        <View key={row[0]!.hour} style={styles.hours}>
                          {row.map((h) => (
                            <View
                              key={h.hour}
                              style={styles.hourCell}
                              accessible
                              accessibilityLabel={`${h.hour} h : ${h.orders} achat${h.orders > 1 ? "s" : ""}`}
                            >
                              <View
                                style={[
                                  styles.hourBox,
                                  { backgroundColor: HAIRLINE },
                                ]}
                              >
                                {h.orders > 0 ? (
                                  <View
                                    style={[
                                      StyleSheet.absoluteFill,
                                      {
                                        backgroundColor: c.primary,
                                        opacity: 0.2 + h.intensity * 0.8,
                                      },
                                    ]}
                                  />
                                ) : null}
                                {h.orders > 0 ? (
                                  <Text
                                    style={[
                                      styles.hourCount,
                                      {
                                        color:
                                          h.intensity > 0.5
                                            ? c.primaryForeground
                                            : c.text,
                                      },
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {h.orders}
                                  </Text>
                                ) : null}
                              </View>
                              <Text
                                style={[styles.hourLabel, { color: c.textMuted }]}
                                numberOfLines={1}
                              >
                                {h.hour}h
                              </Text>
                            </View>
                          ))}
                        </View>
                      ))}
                    </View>
                  ) : null}
                  {vendors.length > 0 ? (
                    <View
                      style={[
                        styles.card,
                        { backgroundColor: c.card, borderColor: HAIRLINE },
                      ]}
                    >
                      <Text style={[styles.section, { color: c.text }]}>
                        {isOwner
                          ? "Vendeurs — gain, bénéfice & solde"
                          : "Mes boutiques"}
                      </Text>
                      <View style={{ gap: 8, marginTop: 10 }}>
                        {pagedVendors.visible.map((v) => (
                          <Pressable
                            key={v.shopId}
                            onPress={() => setShopId(v.shopId)}
                            style={[
                              styles.vendor,
                              {
                                borderColor: HAIRLINE,
                                backgroundColor: c.background,
                              },
                            ]}
                          >
                            <View style={{ flex: 1 }}>
                              <Text
                                style={{ color: c.text, fontWeight: "700" }}
                                numberOfLines={1}
                              >
                                {v.shopName}
                              </Text>
                              <Text
                                style={{ color: c.textMuted, fontSize: 11 }}
                              >
                                {v.ownerName ? `${v.ownerName} · ` : ""}
                                {v.orders} ventes · Gain{" "}
                                {formatMoney(v.gainCents)}
                              </Text>
                            </View>
                            <View>
                              <Text
                                style={{
                                  color: c.emerald,
                                  fontWeight: "800",
                                  textAlign: "right",
                                }}
                              >
                                {formatMoney(v.balanceCents)}
                              </Text>
                              <Text
                                style={{
                                  color: c.textMuted,
                                  fontSize: 10,
                                  textAlign: "right",
                                }}
                              >
                                solde
                              </Text>
                            </View>
                          </Pressable>
                        ))}
                        <PagedMore
                          hasMore={pagedVendors.hasMore}
                          remaining={pagedVendors.remaining}
                          onMore={pagedVendors.more}
                        />
                      </View>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {tab === "products" ? (
                <View style={{ gap: 8 }}>
                  <Text style={{ color: c.textMuted, fontSize: 11 }}>
                    {isOwner
                      ? "Top produits plateforme — vendu vs stock (qté × prix)"
                      : "Vos produits uniquement — vendu vs budget stock (qté × prix)"}
                  </Text>
                  {products.length === 0 ? (
                    <Text
                      style={{
                        color: c.textMuted,
                        textAlign: "center",
                        paddingVertical: 24,
                      }}
                    >
                      Aucun produit
                    </Text>
                  ) : (
                    <>
                      {pagedProducts.visible.map((p) => {
                        const total = Math.max(1, p.soldCents + p.unsoldCents);
                        const soldPct = Math.round((p.soldCents / total) * 100);
                        const cover = mediaUrl(p.image);
                        return (
                          <View
                            key={p.id}
                            style={[
                              styles.card,
                              {
                                backgroundColor: c.card,
                                borderColor: HAIRLINE,
                              },
                            ]}
                          >
                            <View style={{ flexDirection: "row", gap: 10 }}>
                              {cover ? (
                                <Image
                                  source={{ uri: cover }}
                                  style={styles.thumb}
                                  contentFit="cover"
                                />
                              ) : (
                                <View
                                  style={[
                                    styles.thumb,
                                    {
                                      backgroundColor: "rgba(127,127,140,0.2)",
                                    },
                                  ]}
                                />
                              )}
                              <View style={{ flex: 1, gap: 4 }}>
                                <Text
                                  style={{ color: c.text, fontWeight: "700" }}
                                  numberOfLines={1}
                                >
                                  {p.title}
                                </Text>
                                <Text
                                  style={{ color: c.textMuted, fontSize: 11 }}
                                >
                                  {p.shopName} · {p.soldQty} vendus ·{" "}
                                  {p.stockQty} en stock
                                </Text>
                                <View
                                  style={[
                                    styles.barTrack,
                                    {
                                      backgroundColor: "rgba(127,127,140,0.16)",
                                    },
                                  ]}
                                >
                                  <View
                                    style={{
                                      width: `${soldPct}%`,
                                      height: 8,
                                      backgroundColor: c.emerald,
                                    }}
                                  />
                                  <View
                                    style={{
                                      width: `${100 - soldPct}%`,
                                      height: 8,
                                      backgroundColor: "#FBBF24",
                                    }}
                                  />
                                </View>
                                <View style={styles.barHead}>
                                  <Text
                                    style={{ color: c.emerald, fontSize: 10 }}
                                  >
                                    Vendu {formatMoney(p.soldCents)}
                                  </Text>
                                  <Text
                                    style={{ color: "#FBBF24", fontSize: 10 }}
                                  >
                                    Non vendu {formatMoney(p.unsoldCents)}
                                  </Text>
                                </View>
                              </View>
                            </View>
                          </View>
                        );
                      })}
                      <PagedMore
                        hasMore={pagedProducts.hasMore}
                        remaining={pagedProducts.remaining}
                        onMore={pagedProducts.more}
                      />
                    </>
                  )}
                </View>
              ) : null}

              {tab === "attention" ? (
                <View style={{ gap: 12 }}>
                  <AttentionBlock
                    title="Signalements urgents ouverts"
                    empty="Aucun signalement ouvert"
                    count={issues.length}
                    warn
                  >
                    {pagedIssues.visible.map((i) => (
                      <View
                        key={i.id}
                        style={[
                          styles.issue,
                          { backgroundColor: "rgba(251,191,36,0.12)" },
                        ]}
                      >
                        <Text
                          style={{
                            color: "#FBBF24",
                            fontWeight: "800",
                            fontSize: 12,
                          }}
                        >
                          {statusWord("issue", i.type)} · {i.order.shop.name}
                        </Text>
                        <Text
                          style={{ color: c.textMuted, fontSize: 11 }}
                          numberOfLines={1}
                        >
                          {i.order.product.title} — {i.order.buyer.name}
                        </Text>
                        <View
                          style={{
                            flexDirection: "row",
                            gap: 12,
                            marginTop: 6,
                          }}
                        >
                          <Pressable
                            onPress={() =>
                              router.push(`/orders/${i.orderId}` as Href)
                            }
                          >
                            <Text
                              style={{
                                color: c.primary,
                                fontWeight: "700",
                                fontSize: 12,
                              }}
                            >
                              Commande →
                            </Text>
                          </Pressable>
                          {i.conversationId ? (
                            <Pressable
                              onPress={() =>
                                router.push(
                                  `/messages/${i.conversationId}` as Href,
                                )
                              }
                            >
                              <Text
                                style={{
                                  color: "#FBBF24",
                                  fontWeight: "700",
                                  fontSize: 12,
                                }}
                              >
                                Messages →
                              </Text>
                            </Pressable>
                          ) : null}
                        </View>
                      </View>
                    ))}
                    <PagedMore
                      hasMore={pagedIssues.hasMore}
                      remaining={pagedIssues.remaining}
                      onMore={pagedIssues.more}
                    />
                  </AttentionBlock>
                  <AttentionList
                    title="Annulations (toujours visibles)"
                    empty="Aucune annulation sur la période"
                    rows={pagedCancelled.visible}
                    hasMore={pagedCancelled.hasMore}
                    remaining={pagedCancelled.remaining}
                    onMore={pagedCancelled.more}
                    count={cancelled.length}
                  />
                  <AttentionList
                    title="Remboursements"
                    empty="Aucun remboursement sur la période"
                    rows={pagedRefunded.visible}
                    hasMore={pagedRefunded.hasMore}
                    remaining={pagedRefunded.remaining}
                    onMore={pagedRefunded.more}
                    count={refunded.length}
                  />
                  <AttentionList
                    title="Livraisons échouées"
                    empty="Aucun échec"
                    rows={pagedFailed.visible}
                    hasMore={pagedFailed.hasMore}
                    remaining={pagedFailed.remaining}
                    onMore={pagedFailed.more}
                    count={failed.length}
                  />
                </View>
              ) : null}
            </>
          )}
        </>
      )}
    </ScrollView>
  );
}

function Kpi({
  icon,
  iconColor,
  label,
  value,
  hint,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  label: string;
  value: string;
  hint: string;
}) {
  const c = useColors();
  return (
    <View
      style={[styles.kpi, { backgroundColor: c.card, borderColor: HAIRLINE }]}
    >
      <Ionicons name={icon} size={16} color={iconColor} />
      <Text style={[styles.kpiValue, { color: c.text }]}>{value}</Text>
      <Text style={[styles.kpiLabel, { color: c.textMuted }]}>{label}</Text>
      <Text style={{ color: c.textMuted, fontSize: 10 }}>{hint}</Text>
    </View>
  );
}

function AttentionBlock({
  title,
  empty,
  count,
  warn,
  children,
}: {
  title: string;
  empty: string;
  count: number;
  warn?: boolean;
  children: ReactNode;
}) {
  const c = useColors();
  return (
    <View
      style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {warn ? (
          <Ionicons name="warning-outline" size={14} color="#FBBF24" />
        ) : null}
        <Text style={[styles.section, { color: c.text, flex: 1 }]}>
          {title}
        </Text>
        {count > 0 ? (
          <Text style={{ color: c.textMuted, fontSize: 11 }}>{count}</Text>
        ) : null}
      </View>
      {count === 0 ? (
        <Text style={{ color: c.textMuted, fontSize: 11, marginTop: 8 }}>
          {empty}
        </Text>
      ) : (
        <View style={{ gap: 8, marginTop: 10 }}>{children}</View>
      )}
    </View>
  );
}

function AttentionList({
  title,
  empty,
  rows,
  count,
  hasMore,
  remaining,
  onMore,
}: {
  title: string;
  empty: string;
  rows: AttentionOrder[];
  count: number;
  hasMore: boolean;
  remaining: number;
  onMore: () => void;
}) {
  const c = useColors();
  return (
    <AttentionBlock title={title} empty={empty} count={count}>
      {rows.map((order) => {
        const cover = coverOf(order.product.images);
        return (
          <Pressable
            key={order.id}
            onPress={() => router.push(`/orders/${order.id}` as Href)}
            style={[styles.vendor, { borderColor: HAIRLINE }]}
          >
            {cover ? (
              <Image
                source={{ uri: cover }}
                style={styles.tiny}
                contentFit="cover"
              />
            ) : (
              <View
                style={[
                  styles.tiny,
                  { backgroundColor: "rgba(127,127,140,0.2)" },
                ]}
              />
            )}
            <View style={{ flex: 1 }}>
              <Text
                style={{ color: c.text, fontWeight: "700", fontSize: 12 }}
                numberOfLines={1}
              >
                {order.product.title}
              </Text>
              <Text
                style={{ color: c.textMuted, fontSize: 10 }}
                numberOfLines={1}
              >
                {order.shop.name} · {order.buyer.name} ·{" "}
                {statusLabel(order.status)}
              </Text>
            </View>
            <Text style={{ color: c.text, fontWeight: "800", fontSize: 11 }}>
              {formatMoney(order.totalCents || order.productCents)}
            </Text>
          </Pressable>
        );
      })}
      <PagedMore hasMore={hasMore} remaining={remaining} onMore={onMore} />
    </AttentionBlock>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingRight: 16,
  },
  backText: {
    fontWeight: "700",
    includeFontPadding: false,
    paddingRight: 12,
    flexShrink: 0,
  },
  title: { fontSize: 26, fontWeight: "800" },
  lead: { fontSize: 12, marginTop: 4, lineHeight: 18 },
  kpiGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  kpi: {
    width: "48%",
    flexGrow: 1,
    flexBasis: "46%",
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  kpiValue: { fontSize: 16, fontWeight: "800" },
  kpiLabel: { fontSize: 10, fontWeight: "700", textTransform: "uppercase" },
  card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 6 },
  section: { fontSize: 13, fontWeight: "800" },
  meta: { fontSize: 11 },
  strong: { fontWeight: "800" },
  netTotal: { fontSize: 24, fontWeight: "800", includeFontPadding: false, paddingRight: 4 },
  sourceLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
    paddingVertical: 6,
    borderTopWidth: 1,
  },
  sourceName: { flex: 1, fontSize: 12 },
  funnel: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  tabBar: {
    flexDirection: "row",
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
  },
  tabBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: {
    position: "absolute",
    top: 8,
    right: 18,
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  barHead: { flexDirection: "row", justifyContent: "space-between" },
  barTrack: {
    height: 8,
    borderRadius: 99,
    overflow: "hidden",
    flexDirection: "row",
  },
  hoursHint: { fontSize: 11, lineHeight: 15, marginTop: 2 },
  hours: { flexDirection: "row", gap: 3, marginTop: 8 },
  hourCell: { flex: 1, minWidth: 0, gap: 3 },
  hourBox: {
    height: 26,
    borderRadius: 5,
    overflow: "hidden",
    justifyContent: "center",
  },
  hourCount: {
    alignSelf: "stretch",
    textAlign: "center",
    fontSize: 9,
    fontWeight: "800",
  },
  hourLabel: { alignSelf: "stretch", textAlign: "center", fontSize: 9 },
  vendor: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
  },
  thumb: { width: 44, height: 44, borderRadius: 12 },
  tiny: { width: 36, height: 36, borderRadius: 8 },
  issue: { borderRadius: 12, padding: 10, gap: 2 },
  primary: { borderRadius: 16, paddingVertical: 14, alignItems: "center" },
  primaryText: { fontWeight: "800" },
});
