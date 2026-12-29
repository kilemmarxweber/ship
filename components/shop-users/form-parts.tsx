/** Parties communes aux formulaires « livreur » et « partenaire », dans le style de « Nouvelle route ». */
import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";
import { VEHICLE_LABEL, VEHICLE_TYPES, type VehicleType } from "@/src/vehicle";

/** Groupe de champs, avec son titre et ce qu'on y met. */
export function FormSection({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>
          {title}
        </Text>
        {hint ? <Text style={[styles.hint, { color: c.textMuted }]}>{hint}</Text> : null}
      </View>
      {children}
    </View>
  );
}

/** Deux champs courts côte à côte ; l'un sous l'autre si l'écran est étroit. */
export function FieldPair({ children }: { children: [ReactNode, ReactNode] }) {
  return (
    <View style={styles.pair}>
      <View style={styles.half}>{children[0]}</View>
      <View style={styles.half}>{children[1]}</View>
    </View>
  );
}

/** Un ou plusieurs moyens ; le premier choisi est le principal. */
export function VehiclePicker({
  value,
  onChange,
  single,
}: {
  value: VehicleType[];
  onChange: (next: VehicleType[]) => void;
  /** Ancien serveur : il n'en garde qu'un. */
  single?: boolean;
}) {
  return (
    <ToggleChips
      label="Moyens de transport"
      single={single}
      options={VEHICLE_TYPES.map((type) => ({ id: type, text: VEHICLE_LABEL[type], on: value.includes(type) }))}
      onToggle={(type) =>
        onChange(value.includes(type) ? value.filter((other) => other !== type) : single ? [type] : [...value, type])
      }
    />
  );
}

/** Pastilles à cocher ; `main` : le choix principal, avec une étoile. */
export function ToggleChips<T extends string>({
  label,
  options,
  onToggle,
  single,
}: {
  label: string;
  options: { id: T; text: string; on: boolean; main?: boolean }[];
  onToggle: (id: T) => void;
  /** Un seul choix à la fois. */
  single?: boolean;
}) {
  const c = useColors();
  return (
    <View style={styles.chips} accessibilityLabel={label}>
      {options.map(({ id, text, on, main }) => (
        <Pressable
          key={id}
          onPress={() => onToggle(id)}
          accessibilityRole={single ? "radio" : "checkbox"}
          aria-checked={on}
          accessibilityLabel={main ? `${text}, zone principale` : text}
          style={[styles.chip, { borderColor: on ? c.primary : HAIRLINE }, on && { backgroundColor: `${c.primary}1F` }]}
        >
          {main ? <Ionicons name="star" size={14} color={c.primary} /> : null}
          <Text style={[styles.chipText, { color: on ? c.primary : c.textMuted }]}>{text}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  head: { gap: 2 },
  title: { fontSize: 15, lineHeight: 20, fontWeight: "900" },
  hint: { fontSize: 12, lineHeight: 17 },
  pair: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  half: { flexGrow: 1, flexBasis: 120, minWidth: 0 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: 44,
    maxWidth: "100%",
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  chipText: { flexShrink: 1, fontSize: 14, fontWeight: "800" },
});
