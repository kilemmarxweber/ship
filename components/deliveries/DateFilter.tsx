/** Filtre par date : raccourcis, un calendrier pour un jour et un pour une période. */
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { dayWord, RangeSheet } from "@/components/reports/RangeSheet";
import { Chips } from "@/components/shop-users/ui";
import { Modal } from "@/components/ui/Modal";
import { dayFromIso, dayIso, type DayFilter, type DayKey } from "@/src/day-filter";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

const WEEK = ["L", "M", "M", "J", "V", "S", "D"];
const LABELS: Record<Exclude<DayKey, "day" | "range">, string> = {
  all: "Tout",
  today: "Aujourd’hui",
  yesterday: "Hier",
  "7d": "7 jours",
  "30d": "30 jours",
  "90d": "90 jours",
};
const DEFAULT_KEYS: readonly DayKey[] = ["all", "today", "yesterday", "7d", "30d", "day"];

/** « 1 déc. – 15 déc. » ; avec les années si ce n'est pas celle en cours. */
function rangeLabel(from: string, to: string) {
  const year = String(new Date().getFullYear());
  const word = (iso: string) =>
    from.startsWith(year) && to.startsWith(year)
      ? dayFromIso(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })
      : dayWord(iso);
  return from === to ? word(from) : `${word(from)} – ${word(to)}`;
}

export function DateFilter({
  value,
  onChange,
  keys = DEFAULT_KEYS,
  wrap,
}: {
  value: DayFilter;
  onChange: (next: DayFilter) => void;
  keys?: readonly DayKey[];
  wrap?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [rangeOpen, setRangeOpen] = useState(false);
  const range =
    value.key === "range" && value.from && value.to ? rangeLabel(value.from, value.to) : "Période";
  const picked =
    value.key === "day" && value.day
      ? dayFromIso(value.day).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })
      : "Autre date";
  const options = keys.map((key) => ({
    key,
    label: key === "day" ? picked : key === "range" ? range : LABELS[key],
  }));
  return (
    <>
      <Chips
        wrap={wrap}
        options={options}
        value={value.key}
        onChange={(key) => {
          if (key === "day") setOpen(true);
          else if (key === "range") setRangeOpen(true);
          else onChange({ key });
        }}
      />
      {rangeOpen ? (
        <RangeSheet
          from={value.key === "range" ? value.from : undefined}
          to={value.key === "range" ? value.to : undefined}
          onClose={() => setRangeOpen(false)}
          onPick={(from, to) => {
            setRangeOpen(false);
            onChange({ key: "range", from, to });
          }}
        />
      ) : null}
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
  const fenetre = useFenetre();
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
      <Pressable style={[styles.backdrop, fenetre.fond]} onPress={onClose} accessibilityLabel="Fermer le calendrier" />
      <View style={[styles.sheet, { backgroundColor: c.sheet, paddingBottom: insets.bottom + 20 }, fenetre.feuille]}>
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
