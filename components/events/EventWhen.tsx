import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";

import { eventDay, startsTime } from "@/src/event-live";
import { useColors } from "@/src/use-colors";

/** Date de début et heure de lancement d'un événement, bien en vue avant l'achat. */
export function EventWhen({ startsAt, live }: { startsAt: string; live?: boolean }) {
  const c = useColors();
  const cell = (icon: "calendar-outline" | "time-outline", label: string, value: string, grow: number) => (
    <View style={[styles.cell, { flexGrow: grow }]}>
      <View style={styles.labelRow}>
        <Ionicons name={icon} size={14} color={c.textMuted} />
        <Text style={[styles.label, { color: c.textMuted }]}>{label}</Text>
      </View>
      <Text style={[styles.value, { color: c.text }]}>{value}</Text>
    </View>
  );
  return (
    <View style={[styles.box, { backgroundColor: c.card, borderColor: live ? "rgba(220,38,38,0.55)" : c.cardBorder }]}>
      <View style={styles.row}>
        {cell("calendar-outline", "Date de début", eventDay(startsAt), 2)}
        {cell("time-outline", "Heure de lancement", startsTime(startsAt), 1)}
      </View>
      {live ? <Text style={styles.live}>● Diffusé en direct à partir de cette heure</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8, padding: 12, borderRadius: 14, borderWidth: 1 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  cell: { gap: 2, minWidth: 110 },
  labelRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  label: { flexShrink: 1, fontSize: 11, fontWeight: "700", textTransform: "uppercase" },
  value: { fontSize: 16, fontWeight: "800" },
  live: { color: "#dc2626", fontSize: 13, fontWeight: "800" },
});
