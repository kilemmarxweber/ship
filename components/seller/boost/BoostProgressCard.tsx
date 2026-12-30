import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { mediaUrl } from "@/src/api";
import {
  fmtInt,
  shortDate,
  statusText,
  statusTone,
  type BoostCampaign,
} from "@/src/boost-api";
import { formatMoney } from "@/src/format";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

/**
 * Carte de progression d'une campagne : « 6 800 / 10 000 · 68 % », barre,
 * estimation de fin (jamais présentée comme garantie), budget restant.
 * Tous les textes sont étirés (flex: 1) ou dans des colonnes à largeur fixe.
 */
export function BoostProgressCard({
  campaign,
  onPress,
  compact = false,
}: {
  campaign: BoostCampaign;
  onPress?: () => void;
  compact?: boolean;
}) {
  const c = useColors();
  const m = campaign.measured;
  const pct = Math.min(100, Math.max(0, m.progressPct));
  const projected = Math.min(100, Math.max(pct, campaign.estimate.projectedPct));
  const tone = statusTone(campaign.status);
  const ended = campaign.status === "COMPLETED";
  const image = campaign.product?.image ? mediaUrl(campaign.product.image) : null;

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: c.card, borderColor: c.cardBorder || HAIRLINE },
        pressed && { opacity: 0.85 },
      ]}
      accessibilityRole={onPress ? "button" : undefined}
    >
      {!compact ? (
        <View style={styles.head}>
          <View style={[styles.thumb, { backgroundColor: HAIRLINE }]}>
            {image ? (
              <Image source={{ uri: image }} style={StyleSheet.absoluteFill} contentFit="cover" />
            ) : (
              <Ionicons name="rocket" size={18} color={c.textMuted} />
            )}
          </View>
          <View style={styles.headText}>
            <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
              {campaign.product?.title ?? "Article"}
            </Text>
            <Text style={[styles.sub, { color: c.textMuted }]} numberOfLines={1}>
              {campaign.zone}
            </Text>
          </View>
          {onPress ? <Ionicons name="chevron-forward" size={18} color={c.textMuted} /> : null}
        </View>
      ) : null}

      <View style={styles.statusRow}>
        <View style={[styles.dot, { backgroundColor: tone }]} />
        <Text style={[styles.status, { color: tone }]} numberOfLines={1}>
          {statusText(campaign)}
        </Text>
        <Text style={[styles.dates, { color: c.textMuted }]} numberOfLines={1}>
          {shortDate(campaign.startsAt)} → {shortDate(campaign.endedAt ?? campaign.endsAt)}
        </Text>
      </View>

      <View style={styles.goalRow}>
        <Text style={[styles.goal, { color: c.text }]} numberOfLines={1}>
          {fmtInt(m.impressions)} / {fmtInt(campaign.goal)} impressions
        </Text>
        <Text style={[styles.pct, { color: c.text }]} numberOfLines={1}>
          {Math.round(pct)} %
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: HAIRLINE }]}>
        {!ended && projected > pct ? (
          <View style={[styles.projected, { width: `${projected}%`, backgroundColor: `${tone}40` }]} />
        ) : null}
        <View style={[styles.fill, { width: `${pct}%`, backgroundColor: tone }]} />
      </View>

      {!ended ? (
        <Text style={[styles.estimate, { color: c.textMuted }]}>
          Estimation d&apos;ici la fin : ~{fmtInt(campaign.estimate.projectedImpressions)} impressions (
          {Math.round(campaign.estimate.projectedPct)} %). Estimation selon le rythme actuel, non garantie.
        </Text>
      ) : null}

      <View style={styles.stats}>
        <Stat label="Touchés" value={fmtInt(m.reach)} />
        <Stat label="Clics" value={fmtInt(m.clicks)} />
        <Stat label="J'aime" value={fmtInt(m.likes)} />
        <Stat label="Commandes" value={fmtInt(m.orders)} />
      </View>
      <View style={styles.budgetRow}>
        <Text style={[styles.budget, { color: c.textMuted }]} numberOfLines={1}>
          {ended
            ? `Budget : ${formatMoney(campaign.budgetCents, campaign.currency)}`
            : `Budget restant : ${formatMoney(campaign.budgetRemainingCents, campaign.currency)} sur ${formatMoney(campaign.budgetCents, campaign.currency)}`}
        </Text>
      </View>
    </Pressable>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const c = useColors();
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, { color: c.text }]} numberOfLines={1}>
        {value}
      </Text>
      <Text style={[styles.statLabel, { color: c.textMuted }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 8 },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  thumb: {
    width: 44,
    height: 44,
    borderRadius: 10,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  headText: { flex: 1, gap: 2 },
  title: { fontSize: 14, fontWeight: "800" },
  sub: { fontSize: 12 },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  status: { flex: 1, fontSize: 12, fontWeight: "700" },
  dates: { width: 120, fontSize: 11, textAlign: "right" },
  goalRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  goal: { flex: 1, fontSize: 15, fontWeight: "800" },
  pct: { width: 56, fontSize: 18, fontWeight: "900", textAlign: "right" },
  track: { height: 8, borderRadius: 4, overflow: "hidden" },
  projected: { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: 4 },
  fill: { height: 8, borderRadius: 4 },
  estimate: { fontSize: 11, lineHeight: 15 },
  stats: { flexDirection: "row", gap: 6 },
  stat: { flex: 1, alignItems: "center", gap: 1 },
  statValue: { alignSelf: "stretch", textAlign: "center", fontSize: 15, fontWeight: "800" },
  statLabel: { alignSelf: "stretch", textAlign: "center", fontSize: 10 },
  budgetRow: { flexDirection: "row" },
  budget: { flex: 1, fontSize: 11 },
});
