/** Filtre par date : raccourcis, et un calendrier pour un jour précis. */
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Chips } from "@/components/shop-users/ui";
import { Modal } from "@/components/ui/Modal";
import { dayFromIso, dayIso, type DayFilter, type DayKey } from "@/src/day-filter";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

const WEEK = ["L", "M", "M", "J", "V", "S", "D"];

export function DateFilter({
  value,
  onChange,
}: {
  value: DayFilter;
  onChange: (next: DayFilter) => void;
}) {
  const [open, setOpen] = useState(false);
  const picked =
    value.key === "day" && value.day
      ? dayFromIso(value.day).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })
      : "Autre date";
  const options: { key: DayKey; label: string }[] = [
    { key: "all", label: "Tout" },
    { key: "today", label: "Aujourd’hui" },
    { key: "yesterday", label: "Hier" },
    { key: "7d", label: "7 jours" },
    { key: "30d", label: "30 jours" },
    { key: "day", label: picked },
  ];
  return (
    <>
      <Chips
        options={options}
        value={value.key}
        onChange={(key) => (key === "day" ? setOpen(true) : onChange({ key }))}
      />
      {open ? (
        <DayPicker
          value={value.key === "day" ? value.day : undefined}
          onClose={() => setOpen(false)}
          onPick={(day) => {
            setOpen(false);
            onChange({ key: "day", day });
          }}
        />
      ) : null}
    </>
  );
}

function DayPicker({
  value,
  onClose,
  onPick,
}: {
  value?: string;
  onClose: () => void;
  onPick: (day: string) => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [today] = useState(() => new Date());
  const [month, setMonth] = useState(() => {
    const start = value ? dayFromIso(value) : today;
    return new Date(start.getFullYear(), start.getMonth(), 1);
  });
  const year = month.getFullYear();
  const index = month.getMonth();
  const days = new Date(year, index + 1, 0).getDate();
  // Semaine qui commence le lundi.
  const lead = (month.getDay() + 6) % 7;
  const cells = [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const lastMonth = year === today.getFullYear() && index === today.getMonth();

  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Fermer le calendrier" />
      <View style={[styles.sheet, { backgroundColor: c.sheet, paddingBottom: insets.bottom + 20 }]}>
        <View style={styles.head}>
          <Pressable
            style={styles.nav}
            onPress={() => setMonth(new Date(year, index - 1, 1))}
            accessibilityRole="button"
            accessibilityLabel="Mois précédent"
          >
            <Ionicons name="chevron-back" size={20} color={c.text} />
          </Pressable>
          <Text style={[styles.month, { color: c.text }]}>
            {month.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}
          </Text>
          <Pressable
            style={[styles.nav, lastMonth && styles.off]}
            disabled={lastMonth}
            onPress={() => setMonth(new Date(year, index + 1, 1))}
            accessibilityRole="button"
            accessibilityLabel="Mois suivant"
          >
            <Ionicons name="chevron-forward" size={20} color={c.text} />
          </Pressable>
        </View>
        <View style={styles.grid}>
          {WEEK.map((label, i) => (
            <View key={`w${i}`} style={styles.cell}>
              <Text style={[styles.week, { color: c.textMuted }]}>{label}</Text>
            </View>
          ))}
          {cells.map((day, i) => {
            if (day === null) return <View key={`e${i}`} style={styles.cell} />;
            const date = new Date(year, index, day);
            const iso = dayIso(date);
            const future = date > today;
            const on = iso === value;
            const isToday = iso === dayIso(today);
            return (
              <View key={iso} style={styles.cell}>
                <Pressable
                  disabled={future}
                  onPress={() => onPick(iso)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on, disabled: future }}
                  accessibilityLabel={date.toLocaleDateString("fr-FR", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                  style={[
                    styles.day,
                    isToday && { borderWidth: 1, borderColor: HAIRLINE },
                    on && { backgroundColor: c.primary },
                    future && styles.off,
                  ]}
                >
                  <Text style={[styles.dayText, { color: on ? c.primaryForeground : c.text }]}>{day}</Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, paddingTop: 14, gap: 8 },
  head: { flexDirection: "row", alignItems: "center" },
  nav: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  off: { opacity: 0.3 },
  month: { flex: 1, textAlign: "center", fontSize: 17, fontWeight: "800" },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: { width: `${100 / 7}%`, height: 44, alignItems: "center", justifyContent: "center" },
  week: { fontSize: 12, fontWeight: "700" },
  day: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  dayText: { fontSize: 15, fontWeight: "700" },
});
