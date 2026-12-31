import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { businessesHref, MARKET_ENTRIES } from "@/src/marketplace";
import { useColors } from "@/src/use-colors";

/** Entrées de la marketplace en tête de Découvrir : chacune ouvre l'annuaire filtré. */
export function BusinessEntriesRow() {
  const c = useColors();
  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <Text style={[styles.title, { color: c.text }]}>Les Business</Text>
        <Pressable accessibilityRole="link" hitSlop={8} onPress={() => router.push(businessesHref())}>
          <Text style={[styles.all, { color: c.primary }]}>Tout voir</Text>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {MARKET_ENTRIES.map((entry) => (
          <Pressable
            key={entry.id}
            accessibilityRole="button"
            accessibilityLabel={entry.label}
            onPress={() => router.push(businessesHref(entry.id))}
            style={[styles.tile, { backgroundColor: c.card, borderColor: c.cardBorder }]}
          >
            <View style={[styles.icon, { backgroundColor: `${entry.color}22` }]}>
              <Ionicons name={entry.icon} size={20} color={entry.color} />
            </View>
            <Text style={[styles.label, { color: c.text }]}>{entry.label}</Text>
          </Pressable>
        ))}
      </ScrollView>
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
  tile: {
    width: 104,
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
