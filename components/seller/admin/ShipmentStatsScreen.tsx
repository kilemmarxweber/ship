import { IconBackButton } from "@/components/ui/IconBackButton";
import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { HAIRLINE } from "@/src/theme";
import { STATS_PERIODS, useShipmentStats, type Count, type ShipmentStats } from "@/src/transport-admin";
import { useColors } from "@/src/use-colors";

const number = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const percent = (rate: number | null) => (rate == null ? "—" : `${Math.round(rate * 100)} %`);
const dayText = (value: number | null) => (value == null ? "—" : `${number.format(value)} j`);
const when = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Équipe Kwetu Shop : statistiques des expéditions entre villes et pays. */
export function ShipmentStatsScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const [days, setDays] = useState<number>(30);
  const q = useShipmentStats(days);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32, paddingHorizontal: 16, gap: 14 }}
    >
      <IconBackButton color={c.text} />
      <View>
        <Text style={[styles.title, { color: c.text }]}>Expéditions</Text>
        <Text style={[styles.lead, { color: c.textMuted }]}>Envois vers d’autres villes et d’autres pays</Text>
      </View>

      <View accessibilityRole="radiogroup" accessibilityLabel="Période" style={[styles.tabs, { borderColor: HAIRLINE }]}>
        {STATS_PERIODS.map((period) => {
          const on = days === period.days;
          return (
            <Pressable
              key={period.days}
              accessibilityRole="radio"
              aria-checked={on}
              onPress={() => setDays(period.days)}
              style={[styles.tab, on && { backgroundColor: `${c.text}1A` }]}
            >
              <Text style={{ color: on ? c.text : c.textMuted, fontSize: 12, fontWeight: "800" }}>{period.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable
        accessibilityRole="link"
        onPress={() => router.push("/shops/shipments" as Href)}
        style={styles.link}
      >
        <Text style={{ color: c.primary, fontSize: 13, fontWeight: "800" }}>Voir toutes les expéditions</Text>
      </Pressable>

      {q.isError ? (
        <Text style={{ color: c.text, fontSize: 14 }}>{friendlyError(q.error, "Statistiques indisponibles pour le moment")}</Text>
      ) : !q.data || q.data.days !== days ? (
        <ActivityIndicator color={c.primary} style={{ marginTop: 24 }} />
      ) : (
        <Body stats={q.data} />
      )}
    </ScrollView>
  );
}

function Body({ stats }: { stats: ShipmentStats }) {
  const c = useColors();
  return (
    <>
      <Text style={[styles.small, { color: c.textMuted }]}>
        {`Envois créés ces ${stats.days} derniers jours. Montants payés et non rendus, dans la devise du tarif.`}
      </Text>

      <View style={styles.tiles}>
        <Tile label="Colis envoyés" value={number.format(stats.shipments)} note={`${stats.inTransit} en route`} />
        <Tile label="Poids transporté" value={`${number.format(stats.kilograms)} kg`} note="Poids confirmés et payés" />
        <Tile
          label="Livraison réussie"
          value={percent(stats.success.rate)}
          note={`${stats.success.received} sur ${stats.success.closed} envois partis et terminés`}
        />
        <Tile
          label="Envois avec incident"
          value={percent(stats.incidents.rate)}
          note={`${stats.incidents.shipments} sur ${stats.incidents.shipped} partis`}
        />
      </View>

      <Section title="Chiffre d’affaires cargo">
        {stats.money.length ? (
          stats.money.map((sums) => (
            <Card key={sums.currency}>
              <Text style={[styles.small, { color: c.textMuted }]}>{`Encaissé en ${sums.currency}`}</Text>
              <Text style={[styles.big, { color: c.text }]}>
                {formatMoney(sums.transport + sums.customs + sums.fees + sums.finalDelivery, sums.currency)}
              </Text>
              <Line label="Transport" value={formatMoney(sums.transport, sums.currency)} />
              <Line label="Douane et formalités" value={formatMoney(sums.customs, sums.currency)} />
              <Line label="Autres frais" value={formatMoney(sums.fees, sums.currency)} />
              <Line label="Livraison finale" value={formatMoney(sums.finalDelivery, sums.currency)} />
            </Card>
          ))
        ) : (
          <Empty>Aucun transport payé sur la période.</Empty>
        )}
      </Section>

      <Ranked title="Colis par pays" rows={stats.byCountry} />
      <Ranked title="Colis par province" rows={stats.byProvince} />
      <Ranked title="Colis par ville d’arrivée" rows={stats.byCity} />

      <Section title="Délais par route">
        {stats.routes.length ? (
          stats.routes.map((route) => (
            <Card key={`${route.from}>${route.to}`}>
              <Text style={[styles.rowTitle, { color: c.text }]}>{`${route.from} → ${route.to}`}</Text>
              <Line label="Envois" value={String(route.shipments)} />
              <Line label="Transport (moyenne)" value={dayText(route.transitDays)} />
              <Line label="Commande → réception" value={dayText(route.totalDays)} />
            </Card>
          ))
        ) : (
          <Empty>Aucun envoi sur la période.</Empty>
        )}
      </Section>

      <Section title="Partenaires de destination">
        {stats.partners.length ? (
          stats.partners.map((partner) => (
            <Card key={partner.name}>
              <Text style={[styles.rowTitle, { color: c.text }]}>{partner.name}</Text>
              <Line label="Attendus" value={String(partner.expected)} />
              <Line label="Reçus" value={String(partner.received)} />
              <Line label="Remis" value={String(partner.delivered)} />
              <Line label="Échecs de livraison" value={String(partner.failures)} />
              <Line label="Délai chez lui" value={dayText(partner.holdDays)} />
            </Card>
          ))
        ) : (
          <Empty>Aucun colis confié à un partenaire sur la période.</Empty>
        )}
      </Section>

      <Section
        title="Trajets demandés sans route"
        hint="Des clients ont cherché un prix pour ces trajets : ouvrez la route dans Transport pour les servir."
      >
        {stats.uncovered.length ? (
          stats.uncovered.map((row) => (
            <Card key={`${row.from}>${row.to}`}>
              <Text style={[styles.rowTitle, { color: c.text }]}>{`${row.from} → ${row.to}`}</Text>
              <Line label="Recherches" value={String(row.requests)} />
              <Line label="Dernière" value={when(row.lastAt)} />
            </Card>
          ))
        ) : (
          <Empty>Aucun trajet demandé sans route.</Empty>
        )}
      </Section>

      <Section title="Incidents récents">
        {stats.recentIncidents.length ? (
          stats.recentIncidents.map((incident, index) => (
            <Pressable
              key={`${incident.shipmentId}-${index}`}
              accessibilityRole="button"
              accessibilityHint="Ouvre l’expédition"
              onPress={() => router.push(`/shops/shipments?id=${incident.shipmentId}` as Href)}
              style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}
            >
              <View style={styles.line}>
                <Text style={[styles.rowTitle, { color: c.text, flex: 1 }]}>{incident.label}</Text>
                <Text style={[styles.small, { color: c.textMuted }]}>{when(incident.at)}</Text>
              </View>
              <Text style={[styles.small, { color: c.textMuted }]}>
                {incident.route}
                {incident.by ? ` · par ${incident.by}` : ""}
              </Text>
              {incident.note ? <Text style={{ color: c.text, fontSize: 14 }}>{`« ${incident.note} »`}</Text> : null}
              <View style={styles.open}>
                <Text style={{ color: c.primary, fontSize: 13, fontWeight: "800" }}>Ouvrir l’expédition</Text>
                <Ionicons name="chevron-forward" size={16} color={c.primary} />
              </View>
            </Pressable>
          ))
        ) : (
          <Empty>Aucun incident sur la période.</Empty>
        )}
      </Section>
    </>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  const c = useColors();
  return (
    <View style={[styles.tile, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
      <Text style={[styles.small, { color: c.textMuted }]}>{label}</Text>
      <Text style={[styles.big, { color: c.text }]}>{value}</Text>
      <Text style={[styles.small, { color: c.textMuted }]}>{note}</Text>
    </View>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: 8 }}>
      <View>
        <Text accessibilityRole="header" style={[styles.section, { color: c.text }]}>
          {title}
        </Text>
        {hint ? <Text style={[styles.small, { color: c.textMuted }]}>{hint}</Text> : null}
      </View>
      {children}
    </View>
  );
}

function Card({ children }: { children: ReactNode }) {
  const c = useColors();
  return <View style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}>{children}</View>;
}

function Line({ label, value }: { label: string; value: string }) {
  const c = useColors();
  return (
    <View style={styles.line}>
      <Text style={{ color: c.textMuted, fontSize: 14, flex: 1 }}>{label}</Text>
      <Text style={{ color: c.text, fontSize: 14, fontVariant: ["tabular-nums"] }}>{value}</Text>
    </View>
  );
}

function Empty({ children }: { children: ReactNode }) {
  const c = useColors();
  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
      <Text style={{ color: c.textMuted, fontSize: 14 }}>{children}</Text>
    </View>
  );
}

const SHOWN = 8;

/** Liste classée : un nom, le nombre et une barre par ligne, d'une seule teinte. */
function Ranked({ title, rows }: { title: string; rows: Count[] }) {
  const c = useColors();
  const top = rows.slice(0, SHOWN);
  const rest = rows.slice(SHOWN).reduce((sum, row) => sum + row.count, 0);
  const max = Math.max(1, ...top.map((row) => row.count));
  return (
    <Section title={title}>
      {top.length ? (
        <Card>
          {top.map((row) => (
            <View key={row.name} style={{ gap: 4 }} accessible accessibilityLabel={`${row.name} : ${row.count} colis`}>
              <View style={styles.line}>
                <Text numberOfLines={1} style={{ color: c.text, fontSize: 14, flex: 1 }}>
                  {row.name}
                </Text>
                <Text style={{ color: c.text, fontSize: 14, fontVariant: ["tabular-nums"] }}>{row.count}</Text>
              </View>
              <View style={[styles.track, { backgroundColor: `${c.primary}26` }]}>
                <View style={[styles.track, { backgroundColor: c.primary, width: `${(row.count / max) * 100}%` }]} />
              </View>
            </View>
          ))}
          {rest > 0 ? (
            <Text style={[styles.small, { color: c.textMuted }]}>
              {`Et ${rest} colis vers ${rows.length - SHOWN} autre${rows.length - SHOWN > 1 ? "s" : ""}`}
            </Text>
          ) : null}
        </Card>
      ) : (
        <Empty>Aucun colis.</Empty>
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 24, fontWeight: "800" },
  lead: { fontSize: 13, marginTop: 2 },
  tabs: { flexDirection: "row", borderWidth: 1, borderRadius: 14, padding: 4, gap: 4, alignSelf: "flex-start" },
  tab: { minHeight: 40, paddingHorizontal: 12, borderRadius: 10, justifyContent: "center" },
  link: { minHeight: 40, justifyContent: "center", alignSelf: "flex-start" },
  small: { fontSize: 12, lineHeight: 17 },
  big: { fontSize: 24, fontWeight: "700" },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { flexGrow: 1, flexBasis: "45%", minWidth: 150, borderWidth: 1, borderRadius: 14, padding: 12, gap: 2 },
  section: { fontSize: 16, fontWeight: "800" },
  card: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 },
  rowTitle: { fontSize: 14, fontWeight: "800" },
  line: { flexDirection: "row", alignItems: "baseline", gap: 12 },
  track: { height: 8, borderRadius: 4 },
  open: { flexDirection: "row", alignItems: "center", gap: 2, minHeight: 32 },
});
