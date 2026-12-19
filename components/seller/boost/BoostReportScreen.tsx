import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { type Href } from "expo-router";
import { useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BoostProgressCard } from "@/components/seller/boost/BoostProgressCard";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { api } from "@/src/api";
import {
  fmtCost,
  fmtDuration,
  fmtInt,
  fmtPct,
  shortDate,
  statusText,
  type BoostDetail,
  type BoostReport,
} from "@/src/boost-api";
import { escapeHtml, isCancel, shareHtmlAsPdf } from "@/src/export-doc";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

/** Rapport de campagne ShipBoost (provisoire en cours, figé à la fin) + PDF. */
export function BoostReportScreen({ id }: { id: string }) {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const [exporting, setExporting] = useState(false);
  const q = useQuery({
    queryKey: ["boost-campaign", id],
    queryFn: () => api<BoostDetail>(`/api/boost/campaigns/${encodeURIComponent(id)}`),
    staleTime: 30_000,
  });
  const detail = q.data;
  const r = detail?.report ?? null;

  async function exportPdf() {
    if (!detail || !r) return;
    setExporting(true);
    try {
      await shareHtmlAsPdf(reportHtml(r), `shipboost-${r.identification.productTitle}`, "Rapport ShipBoost");
    } catch (error) {
      if (!isCancel(error)) showToast(friendlyError(error), "error");
    } finally {
      setExporting(false);
    }
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{
        paddingTop: insets.top + 12,
        paddingBottom: insets.bottom + 32,
        paddingHorizontal: 16,
        gap: 12,
      }}
    >
      <IconBackButton color={c.text} fallback={"/seller/boost" as Href} />
      <Text style={[styles.title, { color: c.text }]}>Rapport ShipBoost</Text>
      {q.isLoading ? <ActivityIndicator color={c.primary} /> : null}
      {q.error ? (
        <Text style={[styles.lead, { color: c.textMuted }]}>{friendlyError(q.error)}</Text>
      ) : null}
      {detail ? <BoostProgressCard campaign={detail.campaign} /> : null}
      {r ? (
        <>
          <View style={[styles.banner, { backgroundColor: r.provisional ? "#FF980022" : "#00C85322" }]}>
            <Ionicons
              name={r.provisional ? "time" : "checkmark-done"}
              size={16}
              color={r.provisional ? "#FF9800" : "#00C853"}
            />
            <Text style={[styles.bannerText, { color: c.text }]}>
              {r.provisional
                ? "Rapport provisoire : la campagne est en cours, les chiffres évoluent."
                : `Rapport final · ${statusText(detail!.campaign)}`}
            </Text>
          </View>

          <Section title="Campagne">
            <Line label="Article" value={r.identification.productTitle} />
            <Line label="Boutique" value={r.identification.shopName} />
            <Line label="Zone ciblée" value={`${r.identification.zone}${r.identification.geoStrict ? " (stricte)" : ""}`} />
            <Line
              label="Période"
              value={`${shortDate(r.identification.startsAt)} → ${shortDate(r.identification.endedAt ?? r.identification.endsAt)}`}
            />
            <Line
              label="Budget consommé"
              value={`${formatMoney(r.identification.budgetConsumedCents, r.identification.currency)} / ${formatMoney(r.identification.budgetCents, r.identification.currency)}`}
            />
            <Line label="Objectif initial" value={`${fmtInt(r.identification.goalImpressions)} impressions`} />
          </Section>

          <Section title="Diffusion">
            <Line label="Impressions visibles" value={fmtInt(r.delivery.impressions)} />
            <Line label="Clients touchés" value={fmtInt(r.delivery.reach)} />
            <Line label="Fréquence moyenne" value={String(r.delivery.avgFrequency).replace(".", ",")} />
            <Line label="Apparitions dans le fil" value={fmtInt(r.delivery.opportunities)} />
            {r.delivery.avgScrollsBetween != null ? (
              <Line label="Contenus entre 2 apparitions" value={String(r.delivery.avgScrollsBetween).replace(".", ",")} />
            ) : null}
            <Line label="Temps visible" value={`${fmtInt(r.delivery.visibleSeconds / 60)} min`} />
            <Line label="Vues de la fiche" value={fmtInt(r.delivery.productViews)} />
            <Line label="Temps moyen sur la fiche" value={fmtDuration(r.delivery.avgSheetSeconds)} />
            {r.delivery.zones.length ? (
              <View style={styles.zones}>
                <Text style={[styles.sub, { color: c.textMuted }]}>Répartition géographique</Text>
                {r.delivery.zones.slice(0, 8).map((z) => (
                  <Line key={z.label} label={z.label} value={fmtInt(z.impressions)} />
                ))}
              </View>
            ) : null}
          </Section>

          <Section title="Engagement">
            <Line label="Clics" value={`${fmtInt(r.engagement.clicks)} (${fmtPct(r.engagement.ctr)})`} />
            <Line label="J'aime" value={fmtInt(r.engagement.likes)} />
            <Line
              label="Favoris"
              value={r.engagement.favorites == null ? "—" : fmtInt(r.engagement.favorites)}
            />
            <Line label="Partages" value={fmtInt(r.engagement.shares)} />
            <Line label="Commentaires" value={fmtInt(r.engagement.comments)} />
            <Line label="Visites de la boutique" value={fmtInt(r.engagement.shopVisits)} />
          </Section>

          <Section title="Ventes">
            <Line label="Ajouts au panier" value={fmtInt(r.commerce.addToCarts)} />
            <Line label="Commandes payées" value={fmtInt(r.commerce.orders)} />
            <Line label="Achats confirmés (reçus)" value={fmtInt(r.commerce.confirmedPurchases)} />
            <Line label="Annulées / remboursées" value={fmtInt(r.commerce.cancelledOrders)} />
            <Line label="Paniers sans commande" value={fmtInt(r.commerce.abandonedCarts)} />
            <Line label="Ventes attribuées" value={formatMoney(r.commerce.attributedRevenueCents, r.identification.currency)} />
            <Line label="dont confirmées" value={formatMoney(r.commerce.confirmedRevenueCents, r.identification.currency)} />
            <Line label="Panier moyen" value={formatMoney(r.commerce.averageOrderCents, r.identification.currency)} />
            <Line label="Taux de conversion" value={fmtPct(r.commerce.conversionRate, 2)} />
            <Line label="Après clic / après vue" value={`${r.commerce.afterClick} / ${r.commerce.afterView}`} />
          </Section>

          <Section title="Analyse">
            <Line
              label="Objectif"
              value={`${r.analysis.goalReached ? "atteint" : "non atteint"} · ${String(r.analysis.completionPct).replace(".", ",")} %`}
            />
            <Line label="Coût par impression" value={fmtCost(r.analysis.costPerImpressionCents, r.identification.currency)} />
            <Line label="Coût par client touché" value={fmtCost(r.analysis.costPerReachCents, r.identification.currency)} />
            <Line label="Coût par clic" value={fmtCost(r.analysis.costPerClickCents, r.identification.currency)} />
            <Line label="Coût par achat" value={fmtCost(r.analysis.costPerPurchaseCents, r.identification.currency)} />
            <Text style={[styles.sub, { color: c.textMuted }]}>Conseils pour la prochaine campagne</Text>
            {r.analysis.recommendations.map((tip) => (
              <View key={tip} style={styles.tip}>
                <Ionicons name="bulb" size={14} color="#FFB020" />
                <Text style={[styles.tipText, { color: c.text }]}>{tip}</Text>
              </View>
            ))}
          </Section>

          <Pressable
            onPress={() => void exportPdf()}
            disabled={exporting}
            style={[styles.primary, { backgroundColor: c.primary }, exporting && { opacity: 0.6 }]}
            accessibilityRole="button"
          >
            {exporting ? (
              <ActivityIndicator color={c.primaryForeground} />
            ) : (
              <Text style={[styles.primaryText, { color: c.primaryForeground }]}>
                Exporter en PDF
              </Text>
            )}
          </Pressable>
        </>
      ) : null}
    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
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
      <Text style={[styles.lineLabel, { color: c.textMuted }]} numberOfLines={2}>
        {label}
      </Text>
      <Text style={[styles.lineValue, { color: c.text }]} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

/** Gabarit A4 du rapport (PDF). */
function reportHtml(r: BoostReport) {
  const cur = r.identification.currency;
  const row = (label: string, value: string) =>
    `<tr><td>${escapeHtml(label)}</td><td class="v">${escapeHtml(value)}</td></tr>`;
  const section = (title: string, rows: string[]) =>
    `<h2>${escapeHtml(title)}</h2><table>${rows.join("")}</table>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<style>
body{font-family:-apple-system,Roboto,Arial,sans-serif;color:#111;margin:28px;font-size:12px}
h1{font-size:20px;margin:0 0 4px}h2{font-size:14px;margin:18px 0 6px;color:#FF6600}
.muted{color:#666}table{width:100%;border-collapse:collapse}
td{padding:5px 0;border-bottom:1px solid #eee}td.v{text-align:right;font-weight:700}
.bar{height:10px;background:#eee;border-radius:5px;overflow:hidden;margin:8px 0}
.fill{height:10px;background:#00C853}li{margin:4px 0}
</style></head><body>
<h1>Rapport ShipBoost — ${escapeHtml(r.identification.productTitle)}</h1>
<div class="muted">${escapeHtml(r.identification.shopName)} · ${escapeHtml(r.identification.zone)} ·
${escapeHtml(shortDate(r.identification.startsAt))} → ${escapeHtml(shortDate(r.identification.endedAt ?? r.identification.endsAt))}
${r.provisional ? " · <b>provisoire</b>" : ""}</div>
<p><b>${fmtInt(r.delivery.impressions)} / ${fmtInt(r.identification.goalImpressions)} impressions visibles
(${String(r.analysis.completionPct).replace(".", ",")} %)</b></p>
<div class="bar"><div class="fill" style="width:${Math.min(100, r.analysis.completionPct)}%"></div></div>
${section("Campagne", [
  row("Budget consommé", `${formatMoney(r.identification.budgetConsumedCents, cur)} / ${formatMoney(r.identification.budgetCents, cur)}`),
  row("Objectif initial", `${fmtInt(r.identification.goalImpressions)} impressions`),
])}
${section("Diffusion", [
  row("Impressions visibles", fmtInt(r.delivery.impressions)),
  row("Clients touchés", fmtInt(r.delivery.reach)),
  row("Fréquence moyenne", String(r.delivery.avgFrequency)),
  row("Apparitions dans le fil", fmtInt(r.delivery.opportunities)),
  row("Vues de la fiche", fmtInt(r.delivery.productViews)),
  row("Temps moyen sur la fiche", fmtDuration(r.delivery.avgSheetSeconds)),
  ...r.delivery.zones.slice(0, 10).map((z) => row(`Zone · ${z.label}`, fmtInt(z.impressions))),
])}
${section("Engagement", [
  row("Clics", `${fmtInt(r.engagement.clicks)} (${fmtPct(r.engagement.ctr)})`),
  row("J'aime", fmtInt(r.engagement.likes)),
  row("Favoris", r.engagement.favorites == null ? "—" : fmtInt(r.engagement.favorites)),
  row("Partages", fmtInt(r.engagement.shares)),
  row("Commentaires", fmtInt(r.engagement.comments)),
  row("Visites de la boutique", fmtInt(r.engagement.shopVisits)),
])}
${section("Ventes", [
  row("Ajouts au panier", fmtInt(r.commerce.addToCarts)),
  row("Commandes payées", fmtInt(r.commerce.orders)),
  row("Achats confirmés", fmtInt(r.commerce.confirmedPurchases)),
  row("Ventes attribuées", formatMoney(r.commerce.attributedRevenueCents, cur)),
  row("Taux de conversion", fmtPct(r.commerce.conversionRate, 2)),
])}
${section("Analyse", [
  row("Objectif", r.analysis.goalReached ? "atteint" : "non atteint"),
  row("Coût par impression", fmtCost(r.analysis.costPerImpressionCents, cur)),
  row("Coût par client touché", fmtCost(r.analysis.costPerReachCents, cur)),
  row("Coût par clic", fmtCost(r.analysis.costPerClickCents, cur)),
  row("Coût par achat", fmtCost(r.analysis.costPerPurchaseCents, cur)),
])}
<h2>Conseils</h2><ul>${r.analysis.recommendations.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul>
<p class="muted">Impressions : carte affichée au moins 1 seconde, à 50 % ou plus. Ventes attribuées : commande
passée par un client qui a vu (24 h) ou cliqué (7 jours) le boost. Généré le ${escapeHtml(new Date(r.generatedAt).toLocaleString("fr-FR"))}.</p>
</body></html>`;
}

const styles = StyleSheet.create({
  title: { fontSize: 26, fontWeight: "800" },
  lead: { fontSize: 13 },
  banner: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 12, padding: 10 },
  bannerText: { flex: 1, fontSize: 12, fontWeight: "600" },
  card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 6 },
  section: { fontSize: 15, fontWeight: "800", marginBottom: 2 },
  sub: { fontSize: 12, fontWeight: "700", marginTop: 6 },
  zones: { gap: 4 },
  line: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  lineLabel: { flex: 1, fontSize: 13 },
  lineValue: { flex: 1, fontSize: 13, fontWeight: "700", textAlign: "right" },
  tip: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  tipText: { flex: 1, fontSize: 13, lineHeight: 18 },
  primary: { borderRadius: 12, minHeight: 48, alignItems: "center", justifyContent: "center" },
  primaryText: { alignSelf: "stretch", textAlign: "center", fontWeight: "800", fontSize: 15 },
});
