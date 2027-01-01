import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { businessesHref, MARKET_ENTRIES } from "@/src/marketplace";
import { useColors } from "@/src/use-colors";
import { useEcran } from "@/src/useEcran";

/** Entrées de la marketplace en tête de Découvrir : chacune ouvre l'annuaire filtré. */
export function BusinessEntriesRow() {
  const c = useColors();
  // Tablette et Fold ouvert : les six se partagent la largeur, comme sur le site.
  const { large } = useEcran();
  const tiles = MARKET_ENTRIES.map((entry) => (
    <Pressable
      key={entry.id}
      accessibilityRole="button"
      accessibilityLabel={entry.label}
      onPress={() => router.push(businessesHref(entry.id))}
      style={[
        styles.tile,
        large ? styles.tileFill : styles.tileScroll,
        { backgroundColor: c.card, borderColor: c.cardBorder },
      ]}
    >
      <View style={[styles.icon, { backgroundColor: `${entry.color}22` }]}>
        <Ionicons name={entry.icon} size={20} color={entry.color} />
      </View>
      <Text style={[styles.label, { color: c.text }]}>{entry.label}</Text>
    </Pressable>
  ));
  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <Text style={[styles.title, { color: c.text }]}>Les Business</Text>
        <Pressable accessibilityRole="link" hitSlop={8} onPress={() => router.push(businessesHref())}>
          <Text style={[styles.all, { color: c.primary }]}>Tout voir</Text>
        </Pressable>
      </View>
      {large ? (
        <View style={[styles.row, styles.rowFill]}>{tiles}</View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {tiles}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 18 },
  head: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  title: { fontSize: 17, fontWeight: "800" },
  all: { fontSize: 13, fontWeight: "800" },
  row: { paddingHorizontal: 16, gap: 8 },
  rowFill: { flexDirection: "row" },
  tileScroll: { width: 104 },
  // Moins de marge : « Supermarchés » tient sur une ligne même à 600 de large.
  tileFill: { flex: 1, minWidth: 0, paddingHorizontal: 2 },
  tile: {
    alignItems: "center",
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 18,
    borderWidth: 1,
  },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  label: { alignSelf: "stretch", textAlign: "center", fontSize: 12, fontWeight: "700" },
});
