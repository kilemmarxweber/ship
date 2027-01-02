/** Calendrier d'une période : on touche le premier jour, puis le dernier. */
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { Modal } from "@/components/ui/Modal";
import { dayFromIso, dayIso } from "@/src/day-filter";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

const WEEK = ["L", "M", "M", "J", "V", "S", "D"];

export function dayWord(iso: string) {
  return dayFromIso(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

export function RangeSheet({
  from,
  to,
  onClose,
  onPick,
}: {
  from?: string;
  to?: string;
  onClose: () => void;
  onPick: (from: string, to: string) => void;
}) {
  const fenetre = useFenetre();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [today] = useState(() => new Date());
  const [start, setStart] = useState(from);
  const [end, setEnd] = useState(to);
  const [month, setMonth] = useState(() => {
    const shown = to ? dayFromIso(to) : today;
    return new Date(shown.getFullYear(), shown.getMonth(), 1);
  });
  const year = month.getFullYear();
  const index = month.getMonth();
  const days = new Date(year, index + 1, 0).getDate();
  // Semaine qui commence le lundi.
  const lead = (month.getDay() + 6) % 7;
  const cells = [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const lastMonth = year === today.getFullYear() && index === today.getMonth();

  function tap(iso: string) {
    // Premier choix, ou nouvelle période après une période complète.
    if (!start || end) {
      setStart(iso);
      setEnd(undefined);
      return;
    }
    // Un jour avant le premier : la période est remise dans l'ordre.
    if (iso < start) {
      setEnd(start);
      setStart(iso);
    } else {
      setEnd(iso);
    }
  }

  const help = !start
    ? "Touche le premier jour."
    : !end
      ? `Du ${dayWord(start)}. Touche le dernier jour.`
      : `Du ${dayWord(start)} au ${dayWord(end)}`;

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
            const edge = iso === start || iso === end;
            const inside = Boolean(start && end && iso > start && iso < end);
            return (
              <View key={iso} style={styles.cell}>
                <Pressable
                  disabled={future}
                  onPress={() => tap(iso)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: edge || inside, disabled: future }}
                  accessibilityLabel={date.toLocaleDateString("fr-FR", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                  style={[
                    styles.day,
                    iso === dayIso(today) && { borderWidth: 1, borderColor: HAIRLINE },
                    // Gris translucide : visible sur fond clair comme sur fond sombre.
                    inside && { backgroundColor: HAIRLINE },
                    edge && { backgroundColor: c.primary },
                    future && styles.off,
                  ]}
                >
                  <Text style={[styles.dayText, { color: edge ? c.primaryForeground : c.text }]}>{day}</Text>
                </Pressable>
              </View>
            );
          })}
        </View>
        <Text style={[styles.help, { color: c.textMuted }]}>{help}</Text>
        <Pressable
          accessibilityRole="button"
          disabled={!start}
          onPress={() => start && onPick(start, end ?? start)}
          style={[styles.confirm, { backgroundColor: c.primary }, !start && styles.off]}
        >
          <Text style={[styles.confirmText, { color: c.primaryForeground }]}>Voir cette période</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, paddingTop: 14, gap: 8 },
  head: { flexDirection: "row", alignItems: "center" },
  nav: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  off: { opacity: 0.35 },
  month: { flex: 1, textAlign: "center", fontSize: 17, fontWeight: "800" },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: { width: `${100 / 7}%`, height: 44, alignItems: "center", justifyContent: "center" },
  week: { fontSize: 12, fontWeight: "700" },
  day: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  dayText: { fontSize: 15, fontWeight: "700" },
  help: { textAlign: "center", fontSize: 13 },
  confirm: { minHeight: 48, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  confirmText: { fontSize: 15, fontWeight: "800" },
});
