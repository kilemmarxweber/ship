import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import {
  kgText,
  measuresError,
  parseKg,
  sanitizeCm,
  sanitizeKg,
  type ProductMeasures,
} from "@/src/product-measures";
import { useColors } from "@/src/use-colors";

const SIDES = [
  ["lengthCm", "Longueur"],
  ["widthCm", "Largeur"],
  ["heightCm", "Hauteur"],
] as const;

/** Poids (kg) et dimensions (cm) d'un article. `onChange` ne donne que le champ modifié. */
export function ProductMeasuresFields({
  value,
  onChange,
}: {
  value: ProductMeasures;
  onChange: (changed: ProductMeasures) => void;
}) {
  const c = useColors();
  const [text, setText] = useState(() => ({
    weightGrams: value.weightGrams == null ? "" : kgText(value.weightGrams),
    lengthCm: String(value.lengthCm ?? ""),
    widthCm: String(value.widthCm ?? ""),
    heightCm: String(value.heightCm ?? ""),
  }));
  // Pas d'erreur « dimensions incomplètes » pendant qu'on les remplit.
  const [focused, setFocused] = useState<string | null>(null);
  const error = focused ? null : measuresError(value);

  function edit(key: keyof typeof text, raw: string) {
    const clean = key === "weightGrams" ? sanitizeKg(raw) : sanitizeCm(raw);
    setText((prev) => ({ ...prev, [key]: clean }));
    onChange({ [key]: key === "weightGrams" ? parseKg(clean) : clean ? Number(clean) : null });
  }

  const field = (key: keyof typeof text, label: string, placeholder?: string) => (
    <View key={key} style={styles.cell}>
      <Text style={[styles.label, { color: c.textMuted }]} numberOfLines={1}>
        {label}
      </Text>
      <TextInput
        value={text[key]}
        onChangeText={(raw) => edit(key, raw)}
        onFocus={() => setFocused(key)}
        // Passage d'un champ à l'autre : le nouveau focus reste.
        onBlur={() => setFocused((current) => (current === key ? null : current))}
        keyboardType={key === "weightGrams" ? "decimal-pad" : "number-pad"}
        placeholder={placeholder}
        placeholderTextColor={c.textMuted}
        style={[styles.input, { color: c.text }]}
        accessibilityLabel={label}
      />
    </View>
  );

  return (
    <View style={{ gap: 10 }}>
      <View style={{ gap: 2 }}>
        <Text style={[styles.title, { color: c.text }]}>
          Poids et dimensions
          <Text style={{ color: c.textMuted, fontWeight: "400" }}> (facultatif)</Text>
        </Text>
        <Text style={[styles.hint, { color: c.textMuted }]}>
          Pour un seul article, emballage compris. Sert à estimer le transport vers une autre ville.
        </Text>
      </View>
      <View style={styles.row}>{field("weightGrams", "Poids (kg)", "Ex. 1,5")}</View>
      <View style={styles.row}>{SIDES.map(([key, label]) => field(key, `${label} (cm)`))}</View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 14, fontWeight: "800" },
  hint: { fontSize: 12, lineHeight: 17 },
  row: { flexDirection: "row", gap: 8 },
  cell: { flex: 1, minWidth: 0, gap: 6 },
  label: { fontSize: 12, fontWeight: "700" },
  input: {
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 15,
    backgroundColor: "rgba(127,127,140,0.12)",
  },
  error: { color: "#FF453A", fontSize: 12 },
});
