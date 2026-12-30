import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useMemo, useState, type ComponentProps, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DateFilter } from "@/components/deliveries/DateFilter";
import { ExportBar } from "@/components/reports/ExportBar";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { mediaUrl } from "@/src/api";
import { isOneDay, REPORT_DAYS, reportQuery, type DayFilter } from "@/src/day-filter";
import { formatMoney } from "@/src/format";
import { loadReport } from "@/src/report-data";
import { useSession } from "@/src/session";
import { HAIRLINE } from "@/src/theme";
import { usePaged } from "@/src/use-paged";
import { useColors } from "@/src/use-colors";

/** Réponse de GET /api/admin/demand-report (serveur : src/lib/demand-report). */
type Money = { currency: string; normalCents: number; dealCents: number };
type ProductRow = {
  id: string;
  title: string;
  shopName: string;
  image: string | null;
  category: string;
  currency: string;
  status: string;
  priceCents: number;
  likes: number;
  ordered: number;
  bought: number;
  normal: { orders: number; units: number; bought: number; cents: number; unitCents: number | null };
  deal: {
    deals: number;
    units: number;
    bought: number;
    cents: number;
    unitCents: number | null;
    publicUnitCents: number | null;
    discountPct: number | null;
  };
};
type BoostRow = {
  id: string;
  productTitle: string;
  shopName: string;
  source: string;
  outcome: "reached" | "running" | "missed" | "suspended";
  goalImpressions: number;
  impressions: number;
  progressPct: number;
  reach: number;
  clicks: number;
  orders: number;
  revenueCents: number;
  budgetCents: number;
  currency: string;
  startsAt: string;
  endsAt: string;
};
type TimeState = "upcoming" | "running" | "ended";
type CampaignRow = {
  id: string;
  title: string;
  state: TimeState;
  objective: "DISCOVERY" | "ENGAGEMENT" | "CONVERSION";
  main: number;
  ctrPct: number;
  conversionPct: number;
  impressions: number;
  clicks: number;
  conversions: number;
  budgetCents: number;
  currency: string;
};
type ChallengeRow = {
  id: string;
  title: string;
  city: string | null;
  state: TimeState;
  participants: number;
  totalParticipants: number;
  productTitle: string | null;
  sponsorTitle: string | null;
  startsAt: string;
  endsAt: string;
};
type Report = {
  periodLabel: string;
  summary: {
    likes: number;
    normalOrders: number;
    normalUnits: number;
    normalBoughtUnits: number;
    deals: number;
    dealUnits: number;
    dealBoughtUnits: number;
    dealSharePct: number;
    dealDiscountPct: number | null;
    likedNotOrdered: number;
    money: Money[];
  };
  categories: { category: string; likes: number; ordered: number; dealUnits: number }[];
  products: ProductRow[];
  objectives: {
    boosts: {
      summary: { total: number; reached: number; running: number; missed: number; suspended: number };
      rows: BoostRow[];
      truncated: boolean;
    };
    campaigns: {
      summary: { total: number; running: number; impressions: number; clicks: number; conversions: number };
      rows: CampaignRow[];
      truncated: boolean;
    };
    challenges: {
      summary: { total: number; running: number; ended: number; participants: number };
      rows: ChallengeRow[];
      truncated: boolean;
    };
  };
};

type IconName = ComponentProps<typeof Ionicons>["name"];
type Sort = "likes" | "ordered" | "bought" | "shipdeal";
type Tab = "products" | "boosts" | "campaigns" | "challenges";

const TABS: { key: Tab; label: string }[] = [
  { key: "products", label: "Produits" },
  { key: "boosts", label: "Boosts" },
  { key: "campaigns", label: "Pubs" },
  { key: "challenges", label: "Challenges" },
];
const SORTS: { key: Sort; label: string; value: (p: ProductRow) => number }[] = [
  { key: "likes", label: "Plus aimés", value: (p) => p.likes },
  { key: "ordered", label: "Plus commandés", value: (p) => p.ordered },
  { key: "bought", label: "Plus achetés", value: (p) => p.bought },
  { key: "shipdeal", label: "ShopDeal", value: (p) => p.deal.units },
];
const OUTCOME: Record<BoostRow["outcome"], { label: string; tone: Tone }> = {
  reached: { label: "Objectif atteint", tone: "good" },
  running: { label: "En cours", tone: "info" },
  missed: { label: "Non atteint", tone: "bad" },
  suspended: { label: "Suspendu", tone: "warn" },
};
const STATE: Record<TimeState, { label: string; tone: Tone }> = {
  upcoming: { label: "À venir", tone: "neutral" },
  running: { label: "En cours", tone: "info" },
  ended: { label: "Terminé", tone: "neutral" },
};
const OBJECTIVE: Record<CampaignRow["objective"], { label: string; unit: string }> = {
  DISCOVERY: { label: "Découverte", unit: "impressions" },
  ENGAGEMENT: { label: "Engagement", unit: "clics" },
  CONVERSION: { label: "Conversion", unit: "conversions" },
};

type Tone = "good" | "info" | "bad" | "warn" | "neutral";
const TONE_BG: Record<Tone, string> = {
  good: "rgba(0,200,83,0.18)",
  info: "rgba(64,140,255,0.18)",
  bad: "rgba(229,72,77,0.18)",
  warn: "rgba(245,165,36,0.22)",
  neutral: "rgba(127,127,140,0.18)",
};

const count = (n: number) => new Intl.NumberFormat("fr-FR").format(n);
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

/** Rapport de la demande — propriétaire de la plateforme uniquement. */
export function DemandReportScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const [filter, setFilter] = useState<DayFilter>({ key: "30d" });
  const query = reportQuery(filter);
  const [tab, setTab] = useState<Tab>("products");
  const [sort, setSort] = useState<Sort>("ordered");

  const q = useQuery({
    queryKey: ["demand-report", token ?? "guest", query],
    enabled: Boolean(token),
    queryFn: () => loadReport<Report>("/api/admin/demand-report", query),
    retry: false,
  });

  const report = q.data;
  const sorted = useMemo(() => {
    const value = SORTS.find((s) => s.key === sort)!.value;
    return (report?.products ?? [])
      .filter((p) => value(p) > 0)
      .sort((a, b) => value(b) - value(a) || b.ordered - a.ordered);
  }, [report?.products, sort]);
  const products = usePaged(sorted, `${query}-${sort}-${sorted.length}`, 10);

  return (
    <ScrollView
      style={[styles.wrap, { backgroundColor: c.background }]}
      contentContainerStyle={{
        paddingTop: insets.top + 12,
        paddingBottom: insets.bottom + 32,
        paddingHorizontal: 16,
        gap: 12,
      }}
      refreshControl={
        token ? (
          <RefreshControl
            refreshing={q.isRefetching}
            onRefresh={() => void q.refetch()}
            tintColor={c.primary}
          />
        ) : undefined
      }
    >
      <IconBackButton color={c.text} />
      <View>
        <Text style={[styles.title, { color: c.text }]}>Rapport de la demande</Text>
        <Text style={[styles.lead, { color: c.textMuted }]}>
          Ce que les clients aiment, commandent et achètent, et les objectifs des boosts, pubs
          et challenges.
        </Text>
      </View>

      <DateFilter wrap keys={REPORT_DAYS} value={filter} onChange={setFilter} />
      {token && report ? <ExportBar report="demand" query={query} /> : null}
      <Chips items={TABS} value={tab} onChange={setTab} />

      {!token ? (
        <Pressable style={[styles.primary, { backgroundColor: c.primary }]} onPress={openAuth}>
          <Text style={[styles.primaryText, { color: c.primaryForeground }]}>Se connecter</Text>
        </Pressable>
      ) : q.isLoading ? (
        <ActivityIndicator color={c.primary} style={{ marginTop: 24 }} />
      ) : q.isError || !report ? (
        <Text style={[styles.empty, { color: c.textMuted }]}>
          {q.error?.message ?? "Rapport indisponible."}
        </Text>
      ) : tab === "products" ? (
        <>
          <View style={styles.kpiGrid}>
            <Kpi icon="heart" label="J’aime" value={count(report.summary.likes)} />
            <Kpi
              icon="cart"
              label="Commandés · prix normal"
              value={count(report.summary.normalUnits)}
              hint={`${count(report.summary.normalOrders)} commandes`}
            />
            <Kpi
              icon="pricetags"
              label="Commandés · ShopDeal"
              value={count(report.summary.dealUnits)}
              hint={`${report.summary.dealSharePct} % des unités${
                report.summary.dealDiscountPct != null
                  ? ` · remise moy. ${report.summary.dealDiscountPct} %`
                  : ""
              }`}
            />
            <Kpi
              icon="bag-check"
              label="Achetés (reçus)"
              value={count(report.summary.normalBoughtUnits + report.summary.dealBoughtUnits)}
              hint={`normal ${count(report.summary.normalBoughtUnits)} · ShopDeal ${count(
                report.summary.dealBoughtUnits,
              )}`}
            />
          </View>

          {report.summary.money.length > 0 ? (
            <Card title="Montants des articles">
              {report.summary.money.map((m) => (
                <Line
                  key={m.currency}
                  label={`Prix normal ${formatMoney(m.normalCents, m.currency)}`}
                  value={`ShopDeal ${formatMoney(m.dealCents, m.currency)}`}
                />
              ))}
            </Card>
          ) : null}

          {report.summary.likedNotOrdered > 0 ? (
            <View style={[styles.notice, { backgroundColor: TONE_BG.warn }]}>
              <Ionicons name="bulb" size={16} color={c.text} />
              <Text style={{ color: c.text, flex: 1, fontSize: 12 }}>
                {count(report.summary.likedNotOrdered)} produit
                {report.summary.likedNotOrdered > 1 ? "s" : ""} aimé
                {report.summary.likedNotOrdered > 1 ? "s" : ""} sur la période sans aucune
                commande : demande à creuser (prix, stock, ShopDeal).
              </Text>
            </View>
          ) : null}

          {report.categories.length > 0 ? (
            <Card title="Besoins par catégorie">
              {report.categories.map((cat) => (
                <Line
                  key={cat.category}
                  label={cat.category}
                  value={`${count(cat.ordered)} commandés · ${count(cat.likes)} ♥`}
                />
              ))}
            </Card>
          ) : null}

          <Chips items={SORTS} value={sort} onChange={setSort} />
          {sorted.length === 0 ? (
            <Text style={[styles.empty, { color: c.textMuted }]}>
              Aucun produit {isOneDay(filter) ? "le" : "sur"} {report.periodLabel.toLowerCase()} pour
              ce classement.
            </Text>
          ) : (
            products.visible.map((p, index) => (
              <ProductCard key={p.id} product={p} rank={index + 1} />
            ))
          )}
          {products.hasMore ? <MoreButton onPress={products.more} left={products.remaining} /> : null}
        </>
      ) : tab === "boosts" ? (
        <BoostsTab data={report.objectives.boosts} />
      ) : tab === "campaigns" ? (
        <CampaignsTab data={report.objectives.campaigns} />
      ) : (
        <ChallengesTab data={report.objectives.challenges} />
      )}
    </ScrollView>
  );
}

function ProductCard({ product: p, rank }: { product: ProductRow; rank: number }) {
  const c = useColors();
  const cover = mediaUrl(p.image);
  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
      <View style={styles.productHead}>
        <Text style={[styles.rank, { color: c.textMuted }]}>{rank}</Text>
        {cover ? (
          <Image source={{ uri: cover }} style={styles.thumb} contentFit="cover" />
        ) : (
          <View style={[styles.thumb, { backgroundColor: HAIRLINE }]} />
        )}
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.text, fontWeight: "700" }} numberOfLines={2}>
            {p.title}
          </Text>
          <Text style={{ color: c.textMuted, fontSize: 11 }} numberOfLines={1}>
            {p.shopName} · {p.category} · catalogue {formatMoney(p.priceCents, p.currency)}
          </Text>
        </View>
      </View>
      <View style={styles.stats}>
        <Stat icon="heart" value={p.likes} label="j’aime" />
        <Stat icon="cart" value={p.ordered} label="commandés" />
        <Stat icon="bag-check" value={p.bought} label="reçus" />
      </View>
      {p.normal.units > 0 ? (
        <Line
          label={`Prix normal · ${count(p.normal.units)} u.`}
          value={
            p.normal.unitCents != null
              ? `${formatMoney(p.normal.unitCents, p.currency)} / u.`
              : "—"
          }
        />
      ) : null}
      {p.deal.units > 0 ? (
        <Line
          label={`ShopDeal · ${count(p.deal.units)} u.${
            p.deal.discountPct != null ? ` · −${p.deal.discountPct} %` : ""
          }`}
          value={
            p.deal.unitCents != null ? `${formatMoney(p.deal.unitCents, p.currency)} / u.` : "—"
          }
        />
      ) : null}
      {p.likes > 0 && p.ordered === 0 ? <Badge label="Aimé, jamais commandé" tone="warn" /> : null}
    </View>
  );
}

function BoostsTab({ data }: { data: Report["objectives"]["boosts"] }) {
  const c = useColors();
  const rows = usePaged(data.rows, `boosts-${data.rows.length}`, 10);
  return (
    <>
      <View style={styles.kpiGrid}>
        <Kpi icon="trophy" label="Objectif atteint" value={count(data.summary.reached)} />
        <Kpi icon="time" label="En cours" value={count(data.summary.running)} />
        <Kpi icon="close-circle" label="Non atteints" value={count(data.summary.missed)} />
        <Kpi icon="pause-circle" label="Suspendus" value={count(data.summary.suspended)} />
      </View>
      <Text style={[styles.note, { color: c.textMuted }]}>
        Objectif = impressions visibles prévues pour la campagne (estimation, jamais garantie).
      </Text>
      {data.rows.length === 0 ? <Empty label="Aucun boost sur la période." /> : null}
      {rows.visible.map((b) => (
        <View key={b.id} style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
          <View style={styles.rowHead}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.text, fontWeight: "700" }} numberOfLines={1}>
                {b.productTitle}
              </Text>
              <Text style={{ color: c.textMuted, fontSize: 11 }}>
                {b.shopName} · {day(b.startsAt)} → {day(b.endsAt)}
                {b.source === "SHIPREWARDS" ? " · offert" : ""}
              </Text>
            </View>
            <Badge {...OUTCOME[b.outcome]} />
          </View>
          <Progress pct={b.progressPct} tone={OUTCOME[b.outcome].tone} />
          <Line
            label={`${count(b.impressions)} / ${count(b.goalImpressions)} impressions`}
            value={`${b.progressPct} %`}
          />
          <Text style={{ color: c.textMuted, fontSize: 11 }}>
            {count(b.reach)} personnes · {count(b.clicks)} clics · {count(b.orders)} commandes ·{" "}
            {formatMoney(b.revenueCents, b.currency)} de ventes · budget{" "}
            {formatMoney(b.budgetCents, b.currency)}
          </Text>
        </View>
      ))}
      {rows.hasMore ? <MoreButton onPress={rows.more} left={rows.remaining} /> : null}
      {data.truncated ? <Text style={[styles.note, { color: c.textMuted }]}>Liste limitée aux 300 plus récents.</Text> : null}
    </>
  );
}

function CampaignsTab({ data }: { data: Report["objectives"]["campaigns"] }) {
  const c = useColors();
  const rows = usePaged(data.rows, `campaigns-${data.rows.length}`, 10);
  return (
    <>
      <View style={styles.kpiGrid}>
        <Kpi icon="megaphone" label="Campagnes" value={count(data.summary.total)} hint={`${count(data.summary.running)} en cours`} />
        <Kpi icon="eye" label="Impressions" value={count(data.summary.impressions)} />
        <Kpi icon="hand-left" label="Clics" value={count(data.summary.clicks)} />
        <Kpi icon="checkmark-done" label="Conversions" value={count(data.summary.conversions)} />
      </View>
      <Text style={[styles.note, { color: c.textMuted }]}>
        Les pubs n’ont pas d’objectif chiffré à la création : chaque campagne montre le résultat de
        la mesure liée à son objectif.
      </Text>
      {data.rows.length === 0 ? <Empty label="Aucune pub sur la période." /> : null}
      {rows.visible.map((row) => (
        <View key={row.id} style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
          <View style={styles.rowHead}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.text, fontWeight: "700" }} numberOfLines={1}>
                {row.title}
              </Text>
              <Text style={{ color: c.textMuted, fontSize: 11 }}>
                Objectif {OBJECTIVE[row.objective].label.toLowerCase()} · budget{" "}
                {formatMoney(row.budgetCents, row.currency)}
              </Text>
            </View>
            <Badge {...STATE[row.state]} />
          </View>
          <Line
            label={`Résultat : ${count(row.main)} ${OBJECTIVE[row.objective].unit}`}
            value={`CTR ${row.ctrPct} %`}
          />
          <Text style={{ color: c.textMuted, fontSize: 11 }}>
            {count(row.impressions)} impressions · {count(row.clicks)} clics ·{" "}
            {count(row.conversions)} conversions ({row.conversionPct} % des clics)
          </Text>
        </View>
      ))}
      {rows.hasMore ? <MoreButton onPress={rows.more} left={rows.remaining} /> : null}
      {data.truncated ? <Text style={[styles.note, { color: c.textMuted }]}>Liste limitée aux 300 plus récentes.</Text> : null}
    </>
  );
}

function ChallengesTab({ data }: { data: Report["objectives"]["challenges"] }) {
  const c = useColors();
  const rows = usePaged(data.rows, `challenges-${data.rows.length}`, 10);
  return (
    <>
      <View style={styles.kpiGrid}>
        <Kpi icon="flag" label="Challenges" value={count(data.summary.total)} />
        <Kpi icon="time" label="En cours" value={count(data.summary.running)} />
        <Kpi icon="checkmark-circle" label="Terminés" value={count(data.summary.ended)} />
        <Kpi icon="people" label="Challengeurs" value={count(data.summary.participants)} hint="sur la période" />
      </View>
      <Text style={[styles.note, { color: c.textMuted }]}>
        Les challenges n’ont pas d’objectif chiffré : le résultat est le nombre de challengeurs.
      </Text>
      {data.rows.length === 0 ? <Empty label="Aucun challenge sur la période." /> : null}
      {rows.visible.map((row) => (
        <View key={row.id} style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
          <View style={styles.rowHead}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.text, fontWeight: "700" }} numberOfLines={1}>
                {row.title}
              </Text>
              <Text style={{ color: c.textMuted, fontSize: 11 }} numberOfLines={1}>
                {day(row.startsAt)} → {day(row.endsAt)}
                {row.city ? ` · ${row.city}` : ""}
                {row.sponsorTitle ? ` · ${row.sponsorTitle}` : ""}
              </Text>
            </View>
            <Badge {...STATE[row.state]} />
          </View>
          <Line
            label={`${count(row.participants)} challengeurs sur la période`}
            value={`${count(row.totalParticipants)} au total`}
          />
          {row.productTitle ? (
            <Text style={{ color: c.textMuted, fontSize: 11 }} numberOfLines={1}>
              Produit : {row.productTitle}
            </Text>
          ) : null}
        </View>
      ))}
      {rows.hasMore ? <MoreButton onPress={rows.more} left={rows.remaining} /> : null}
      {data.truncated ? <Text style={[styles.note, { color: c.textMuted }]}>Liste limitée aux 300 plus récents.</Text> : null}
    </>
  );
}

function Chips<K extends string>({
  items,
  value,
  onChange,
}: {
  items: { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
}) {
  const c = useColors();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {items.map((item) => {
        const on = item.key === value;
        return (
          <Pressable
            key={item.key}
            onPress={() => onChange(item.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.chip, { backgroundColor: on ? c.primary : c.card, borderColor: HAIRLINE }]}
          >
            <Text style={{ color: on ? c.primaryForeground : c.text, fontWeight: "700", fontSize: 13 }}>
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function Kpi({ icon, label, value, hint }: { icon: IconName; label: string; value: string; hint?: string }) {
  const c = useColors();
  return (
    <View style={[styles.kpi, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
      <View style={styles.kpiTop}>
        <Ionicons name={icon} size={14} color={c.textMuted} />
        <Text style={[styles.kpiLabel, { color: c.textMuted }]} numberOfLines={1}>
          {label}
        </Text>
      </View>
      <Text style={[styles.kpiValue, { color: c.text }]}>{value}</Text>
      {hint ? <Text style={[styles.kpiHint, { color: c.textMuted }]}>{hint}</Text> : null}
    </View>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
      <Text style={[styles.section, { color: c.text }]}>{title}</Text>
      {children}
    </View>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  const c = useColors();
  return (
    <View style={styles.line}>
      <Text style={{ color: c.text, flex: 1, fontSize: 13 }}>{label}</Text>
      <Text style={{ color: c.text, fontWeight: "700", fontSize: 13 }}>{value}</Text>
    </View>
  );
}

function Stat({ icon, value, label }: { icon: IconName; value: number; label: string }) {
  const c = useColors();
  return (
    <View style={styles.stat}>
      <Ionicons name={icon} size={13} color={c.textMuted} />
      <Text style={{ color: c.text, fontWeight: "800", fontSize: 13 }}>{count(value)}</Text>
      <Text style={{ color: c.textMuted, fontSize: 11 }}>{label}</Text>
    </View>
  );
}

function Badge({ label, tone }: { label: string; tone: Tone }) {
  const c = useColors();
  return (
    <View style={[styles.badge, { backgroundColor: TONE_BG[tone] }]}>
      <Text style={{ color: c.text, fontSize: 11, fontWeight: "700" }}>{label}</Text>
    </View>
  );
}

function Progress({ pct, tone }: { pct: number; tone: Tone }) {
  const c = useColors();
  const fill = tone === "good" ? c.emerald : tone === "bad" ? "#E5484D" : c.primary;
  return (
    <View style={[styles.track, { backgroundColor: HAIRLINE }]}>
      <View style={[styles.fill, { width: `${Math.max(2, pct)}%`, backgroundColor: fill }]} />
    </View>
  );
}

function MoreButton({ onPress, left }: { onPress: () => void; left: number }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} style={[styles.more, { borderColor: HAIRLINE }]}>
      <Text style={{ color: c.primary, fontWeight: "700" }}>Voir plus ({count(left)})</Text>
    </Pressable>
  );
}

function Empty({ label }: { label: string }) {
  const c = useColors();
  return <Text style={[styles.empty, { color: c.textMuted }]}>{label}</Text>;
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  title: { fontSize: 24, fontWeight: "800" },
  lead: { fontSize: 12, marginTop: 4 },
  chips: { gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 12, borderWidth: 1 },
  kpiGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  kpi: { width: "48%", flexGrow: 1, borderRadius: 16, borderWidth: 1, padding: 12, gap: 4 },
  kpiTop: { flexDirection: "row", alignItems: "center", gap: 6 },
  kpiLabel: { fontSize: 11, fontWeight: "600", flexShrink: 1 },
  kpiValue: { fontSize: 20, fontWeight: "800" },
  kpiHint: { fontSize: 10 },
  card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 8 },
  section: { fontSize: 15, fontWeight: "800" },
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  notice: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 12, padding: 10 },
  productHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  rank: { width: 18, fontWeight: "800", fontSize: 13, textAlign: "center" },
  thumb: { width: 48, height: 48, borderRadius: 10 },
  stats: { flexDirection: "row", gap: 14, flexWrap: "wrap" },
  stat: { flexDirection: "row", alignItems: "center", gap: 4 },
  rowHead: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  badge: { alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  track: { height: 6, borderRadius: 3, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3 },
  note: { fontSize: 11 },
  more: { borderWidth: 1, borderRadius: 12, paddingVertical: 12, alignItems: "center" },
  empty: { textAlign: "center", padding: 24 },
  primary: { borderRadius: 16, paddingVertical: 14, alignItems: "center" },
  primaryText: { fontWeight: "800" },
});
