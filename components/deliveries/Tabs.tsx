import { Pressable, StyleSheet, Text, View } from "react-native";

import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

/** Onglets d'un espace de travail. Le libellé passe à la ligne, jamais coupé. */
export function Tabs<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
}) {
  const c = useColors();
  return (
    <View style={[styles.row, { backgroundColor: c.card, borderColor: HAIRLINE }]} accessibilityRole="tablist">
      {options.map((option) => {
        const on = option.key === value;
        return (
          <Pressable
            key={option.key}
            onPress={() => onChange(option.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.tab, on && { backgroundColor: c.primary }]}
          >
            <Text style={[styles.label, { color: on ? c.primaryForeground : c.textMuted }]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", borderRadius: 14, borderWidth: 1, padding: 3, gap: 2 },
  tab: {
    flexGrow: 1,
    flexShrink: 1,
    minHeight: 42,
    borderRadius: 11,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  label: { fontSize: 13, fontWeight: "800", textAlign: "center" },
});
