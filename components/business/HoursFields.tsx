import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { WEEKDAY_LABEL, WEEKDAY_UI, type WeekdayJs } from "@/src/shop-hours";
import { useColors } from "@/src/use-colors";

export type HoursDraft = {
  /** « later » : rien n'est envoyé, les horaires se règlent plus tard. */
  mode: "later" | "always" | "scheduled";
  start: string;
  end: string;
  days: WeekdayJs[];
};

export const DEFAULT_HOURS: HoursDraft = { mode: "later", start: "08:00", end: "18:00", days: [1, 2, 3, 4, 5, 6] };

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Message si les horaires fixes sont incomplets, sinon null. */
export function hoursError(hours: HoursDraft) {
  if (hours.mode !== "scheduled") return null;
  if (!TIME.test(hours.start) || !TIME.test(hours.end)) return "Écris les heures au format 08:00";
  if (!hours.days.length) return "Choisis au moins un jour d’ouverture";
  return null;
}

/** Champs attendus par la création d'un Business (rien si « plus tard »). */
export function hoursPayload(hours: HoursDraft) {
  if (hours.mode === "later") return {};
  if (hours.mode === "always") return { alwaysOpen: true };
  return { alwaysOpen: false, hoursStart: hours.start, hoursEnd: hours.end, workDays: hours.days };
}

export function hoursText(hours: HoursDraft) {
  if (hours.mode === "later") return "À régler plus tard";
  if (hours.mode === "always") return "Toujours disponible";
  const days = WEEKDAY_UI.filter((day) => hours.days.includes(day)).map((day) => WEEKDAY_LABEL[day]);
  return `${days.join(", ")} · ${hours.start} – ${hours.end}`;
}

const MODES: { id: HoursDraft["mode"]; label: string; hint: string }[] = [
  { id: "scheduled", label: "Horaires fixes", hint: "Jours et heures d’ouverture" },
  { id: "always", label: "Toujours disponible", hint: "Commandes à toute heure" },
  { id: "later", label: "Plus tard", hint: "Réglable dans le profil" },
];

export function HoursFields({
  value,
  onChange,
  showErrors = false,
}: {
  value: HoursDraft;
  onChange: (next: HoursDraft) => void;
  showErrors?: boolean;
}) {
  const c = useColors();
  const error = showErrors ? hoursError(value) : null;
  const time = (key: "start" | "end", label: string) => (
    <View style={styles.timeCell}>
      <Text style={[styles.timeLabel, { color: c.textMuted }]}>{label}</Text>
      <TextInput
        value={value[key]}
        onChangeText={(text) => onChange({ ...value, [key]: text.replace(/[^\d:]/g, "").slice(0, 5) })}
        placeholder="08:00"
        placeholderTextColor={c.textMuted}
        keyboardType="numbers-and-punctuation"
        maxLength={5}
        accessibilityLabel={label}
        style={[styles.time, { color: c.text, backgroundColor: c.fieldBg, borderColor: c.fieldBorder }]}
      />
    </View>
  );

  return (
    <View style={styles.wrap}>
      {MODES.map((mode) => {
        const on = value.mode === mode.id;
        return (
          <Pressable
            key={mode.id}
            onPress={() => onChange({ ...value, mode: mode.id })}
            style={[styles.mode, { borderColor: on ? c.primary : c.fieldBorder, backgroundColor: c.fieldBg }]}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
          >
            <View style={[styles.radio, { borderColor: on ? c.primary : c.textMuted }]}>
              {on ? <View style={[styles.radioDot, { backgroundColor: c.primary }]} /> : null}
            </View>
            <View style={styles.modeBody}>
              <Text style={[styles.modeTitle, { color: c.text }]}>{mode.label}</Text>
              <Text style={[styles.modeHint, { color: c.textMuted }]}>{mode.hint}</Text>
            </View>
          </Pressable>
        );
      })}

      {value.mode === "scheduled" ? (
        <>
          <View style={styles.timeRow}>
            {time("start", "Ouverture")}
            {time("end", "Fermeture")}
          </View>
          <View style={styles.days}>
            {WEEKDAY_UI.map((day) => {
              const on = value.days.includes(day);
              return (
                <Pressable
                  key={day}
                  onPress={() =>
                    onChange({
                      ...value,
                      days: on ? value.days.filter((item) => item !== day) : [...value.days, day].sort((a, b) => a - b),
                    })
                  }
                  style={[styles.day, { backgroundColor: on ? c.primary : c.fieldBg, borderColor: on ? c.primary : c.fieldBorder }]}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={WEEKDAY_LABEL[day]}
                >
                  <Text style={[styles.dayText, { color: on ? c.primaryForeground : c.text }]}>{WEEKDAY_LABEL[day]}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  mode: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 14, padding: 12 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  modeBody: { flex: 1, minWidth: 0, gap: 2 },
  modeTitle: { fontWeight: "800", fontSize: 14 },
  modeHint: { fontSize: 12 },
  timeRow: { flexDirection: "row", gap: 10, marginTop: 4 },
  timeCell: { flex: 1, gap: 6 },
  timeLabel: { fontSize: 12, fontWeight: "700" },
  time: { height: 48, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 16, fontWeight: "700" },
  days: { flexDirection: "row", gap: 6 },
  day: { flex: 1, minHeight: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  dayText: { alignSelf: "stretch", textAlign: "center", fontWeight: "800", fontSize: 12 },
  error: { color: "#FF453A", fontSize: 12 },
});
