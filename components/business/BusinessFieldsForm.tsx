import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { PhotoInput } from "@/components/ui/PhotoInput";
import type { BusinessField, BusinessInfo } from "@/src/business";
import { useColors } from "@/src/use-colors";

/**
 * Champs propres au type de Business (cuisine, licence, rayons…), dessinés
 * d'après leur définition : l'équipe en ajoute depuis l'admin sans nouvelle
 * version de l'app.
 */
export function BusinessFieldsForm({
  fields,
  value,
  onChange,
  errors,
  disabled = false,
}: {
  fields: BusinessField[];
  value: BusinessInfo;
  onChange: (next: BusinessInfo) => void;
  /** Erreurs à montrer (après un essai d'envoi). */
  errors?: Record<string, string>;
  disabled?: boolean;
}) {
  const c = useColors();
  const set = (key: string, next: BusinessInfo[string] | undefined) => {
    const copy = { ...value };
    if (next === undefined || next === "" || (Array.isArray(next) && !next.length)) delete copy[key];
    else copy[key] = next;
    onChange(copy);
  };

  return (
    <View style={styles.wrap}>
      {fields.map((field) => {
        const error = errors?.[field.key];
        const current = value[field.key];
        const label = (
          <Text style={[styles.label, { color: c.text }]}>
            {field.label}
            {field.required ? <Text style={styles.star}> *</Text> : <Text style={{ color: c.textMuted, fontWeight: "400" }}> (facultatif)</Text>}
          </Text>
        );
        const hint = field.hint ? <Text style={[styles.hint, { color: c.textMuted }]}>{field.hint}</Text> : null;
        const errorText = error ? <Text style={styles.error}>{error}</Text> : null;

        if (field.type === "toggle") {
          const on = current === true;
          return (
            <View key={field.key} style={styles.cell}>
              <Pressable
                onPress={() => set(field.key, !on)}
                disabled={disabled}
                style={styles.check}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on, disabled }}
              >
                <Ionicons name={on ? "checkbox" : "square-outline"} size={22} color={on ? c.primary : c.textMuted} />
                <Text style={[styles.checkText, { color: c.text }]}>{field.label}</Text>
              </Pressable>
              {hint}
              {errorText}
            </View>
          );
        }

        if (field.type === "choice" || field.type === "multi") {
          const picked = field.type === "multi" ? (Array.isArray(current) ? current : []) : typeof current === "string" ? [current] : [];
          return (
            <View key={field.key} style={styles.cell}>
              {label}
              {hint}
              <View style={styles.chips} accessibilityRole={field.type === "choice" ? "radiogroup" : undefined}>
                {(field.options ?? []).map((option) => {
                  const on = picked.includes(option);
                  return (
                    <Pressable
                      key={option}
                      disabled={disabled}
                      onPress={() => {
                        if (field.type === "choice") set(field.key, on ? undefined : option);
                        else set(field.key, on ? picked.filter((item) => item !== option) : [...picked, option]);
                      }}
                      style={[
                        styles.chip,
                        { borderColor: on ? c.primary : c.fieldBorder, backgroundColor: on ? c.primary : c.fieldBg },
                      ]}
                      accessibilityRole={field.type === "choice" ? "radio" : "checkbox"}
                      accessibilityState={{ checked: on, disabled }}
                    >
                      {on && field.type === "multi" ? (
                        <Ionicons name="checkmark" size={14} color={c.primaryForeground} />
                      ) : null}
                      <Text style={[styles.chipText, { color: on ? c.primaryForeground : c.text }]}>{option}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {errorText}
            </View>
          );
        }

        if (field.type === "photo") {
          const photo = typeof current === "string" && current ? [current] : [];
          return (
            <View key={field.key} style={styles.cell}>
              {label}
              {hint}
              <Text style={[styles.hint, { color: c.textMuted }]}>Vue seulement par toi et l’équipe Kwetu Shop.</Text>
              <PhotoInput photos={photo} onChange={(list) => set(field.key, list[0])} gallery />
              {errorText}
            </View>
          );
        }

        const max = field.max ?? (field.type === "textarea" ? 600 : 120);
        return (
          <View key={field.key} style={styles.cell}>
            {label}
            <TextInput
              value={typeof current === "string" ? current : ""}
              onChangeText={(text) => set(field.key, text)}
              editable={!disabled}
              placeholder={field.placeholder}
              placeholderTextColor={c.textMuted}
              maxLength={max}
              multiline={field.type === "textarea"}
              accessibilityLabel={field.label}
              style={[
                styles.input,
                field.type === "textarea" && styles.area,
                { color: c.text, backgroundColor: c.fieldBg, borderColor: error ? "#FF453A" : c.fieldBorder },
              ]}
            />
            {hint}
            {errorText}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 16 },
  cell: { gap: 6 },
  label: { fontWeight: "700", fontSize: 13 },
  star: { color: "#FF453A" },
  hint: { fontSize: 12, lineHeight: 17 },
  error: { color: "#FF453A", fontSize: 12 },
  input: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    fontSize: 15,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  area: { minHeight: 88, textAlignVertical: "top" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 38,
    borderRadius: 19,
    borderWidth: 1,
    paddingHorizontal: 14,
  },
  chipText: { fontSize: 13, fontWeight: "700", textAlign: "center" },
  check: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  checkText: { flex: 1, fontWeight: "600" },
});
