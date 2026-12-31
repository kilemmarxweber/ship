import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { SearchField } from "@/components/ui/SearchField";
import {
  businessIcon,
  matchesType,
  SECTOR_ORDER,
  SECTOR_SHORT,
  type BusinessSectorId,
  type BusinessType,
} from "@/src/business";
import { useColors } from "@/src/use-colors";

const GLYPHS = Ionicons.glyphMap as Record<string, number>;

function pairs<T>(list: T[]) {
  const rows: T[][] = [];
  for (let i = 0; i < list.length; i += 2) rows.push(list.slice(i, i + 2));
  return rows;
}

/**
 * Étape 1 de « Devenir Business » : cartes des types, recherche instantanée,
 * filtres par secteur, populaires et types déjà utilisés par le compte.
 */
export function BusinessTypePicker({
  types,
  loading,
  value,
  recentIds = [],
  emptyText,
  onPick,
}: {
  types: BusinessType[];
  loading?: boolean;
  value: string | null;
  /** Types des Business déjà ouverts par ce compte. */
  recentIds?: string[];
  /** Remplace le message « aucun type » (écran d'équipe). */
  emptyText?: string;
  onPick: (type: BusinessType) => void;
}) {
  const c = useColors();
  const [query, setQuery] = useState("");
  const [sector, setSector] = useState<BusinessSectorId | "ALL">("ALL");

  const searching = query.trim().length > 0;
  const shown = useMemo(
    () => types.filter((type) => (sector === "ALL" || type.sector === sector) && matchesType(type, query)),
    [types, sector, query],
  );
  const recent = useMemo(
    () => recentIds.map((id) => types.find((type) => type.id === id)).filter((type): type is BusinessType => Boolean(type)),
    [types, recentIds],
  );
  const popular = useMemo(() => types.filter((type) => type.popular), [types]);
  const highlights = !searching && sector === "ALL";

  const card = (type: BusinessType) => {
    const on = type.id === value;
    return (
      <Pressable
        key={type.id}
        onPress={() => onPick(type)}
        style={({ pressed }) => [
          styles.card,
          { backgroundColor: c.card, borderColor: on ? c.primary : c.cardBorder },
          on && styles.cardOn,
          pressed && { opacity: 0.8 },
        ]}
        accessibilityRole="radio"
        accessibilityState={{ checked: on }}
        accessibilityLabel={`${type.label}${type.description ? `, ${type.description}` : ""}`}
      >
        <View style={styles.cardTop}>
          <View style={[styles.icon, { backgroundColor: on ? c.primary : "rgba(255,90,31,0.14)" }]}>
            <Ionicons name={businessIcon(type.icon, GLYPHS)} size={20} color={on ? c.primaryForeground : c.primary} />
          </View>
          {on ? <Ionicons name="checkmark-circle" size={20} color={c.primary} /> : null}
        </View>
        <Text style={[styles.cardTitle, { color: c.text }]} numberOfLines={2}>
          {type.label}
        </Text>
        {type.description ? (
          <Text style={[styles.cardText, { color: c.textMuted }]} numberOfLines={2}>
            {type.description}
          </Text>
        ) : null}
        {type.requiresVerification ? (
          <View style={styles.badge}>
            <Ionicons name="shield-checkmark-outline" size={12} color="#0A84FF" />
            <Text style={styles.badgeText}>Vérifié avant ouverture</Text>
          </View>
        ) : null}
      </Pressable>
    );
  };

  const grid = (list: BusinessType[]) => (
    <View style={styles.grid}>
      {pairs(list).map((row) => (
        <View key={row.map((type) => type.id).join("-")} style={styles.row}>
          {row.map(card)}
          {row.length === 1 ? <View style={styles.spacer} /> : null}
        </View>
      ))}
    </View>
  );

  return (
    <View style={styles.wrap}>
      <SearchField
        value={query}
        onChangeText={setQuery}
        placeholder="Restaurant, pharmacie, vêtements…"
        clearable
      />
      <View style={styles.filters}>
        {(["ALL", ...SECTOR_ORDER] as const).map((id) => {
          const on = sector === id;
          return (
            <Pressable
              key={id}
              onPress={() => setSector(id)}
              style={[
                styles.filter,
                { backgroundColor: on ? c.primary : c.fieldBg, borderColor: on ? c.primary : c.fieldBorder },
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.filterText, { color: on ? c.primaryForeground : c.text }]}>
                {id === "ALL" ? "Tous" : SECTOR_SHORT[id]}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={c.primary} />
        </View>
      ) : null}

      {highlights && recent.length ? (
        <>
          <Text style={[styles.heading, { color: c.text }]}>Déjà utilisés</Text>
          {grid(recent)}
        </>
      ) : null}
      {highlights && popular.length ? (
        <>
          <Text style={[styles.heading, { color: c.text }]}>Populaires</Text>
          {grid(popular)}
        </>
      ) : null}

      {highlights ? (
        SECTOR_ORDER.map((id) => {
          const list = types.filter((type) => type.sector === id && !type.popular);
          if (!list.length) return null;
          return (
            <View key={id} style={styles.section}>
              <Text style={[styles.heading, { color: c.text }]}>{SECTOR_SHORT[id]}</Text>
              {grid(list)}
            </View>
          );
        })
      ) : shown.length ? (
        grid(shown)
      ) : !loading ? (
        <View style={[styles.empty, { backgroundColor: c.card, borderColor: c.cardBorder }]}>
          <Ionicons name="search-outline" size={22} color={c.textMuted} />
          <Text style={[styles.emptyText, { color: c.textMuted }]}>
            {emptyText ?? "Aucun type ne correspond. Choisis « Autre activité commerciale » : l’équipe pourra créer le tien."}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  filter: { minHeight: 36, borderRadius: 18, borderWidth: 1, paddingHorizontal: 14, justifyContent: "center" },
  filterText: { fontSize: 13, fontWeight: "700", textAlign: "center" },
  heading: { fontSize: 15, fontWeight: "800", marginTop: 6 },
  section: { gap: 12 },
  grid: { gap: 10 },
  row: { flexDirection: "row", gap: 10 },
  spacer: { flex: 1 },
  card: { flex: 1, minWidth: 0, borderRadius: 16, borderWidth: 1, padding: 12, gap: 6 },
  cardOn: { borderWidth: 2, padding: 11 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  cardTitle: { alignSelf: "stretch", fontSize: 14, fontWeight: "800", lineHeight: 18 },
  cardText: { alignSelf: "stretch", fontSize: 12, lineHeight: 16 },
  badge: { flexDirection: "row", alignItems: "center", gap: 4 },
  badgeText: { flex: 1, color: "#0A84FF", fontSize: 11, fontWeight: "700" },
  center: { paddingVertical: 24, alignItems: "center" },
  empty: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 16, borderWidth: 1, padding: 14 },
  emptyText: { flex: 1, fontSize: 13, lineHeight: 18 },
});
