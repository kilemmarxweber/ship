import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { FormInput } from "@/components/ui/FormInput";
import { formatMoney } from "@/src/format";
import {
  BUYER_NOTE_MAX,
  groupHint,
  sortedGroups,
  toggleOption,
  type ProductOptionGroup,
} from "@/src/options";
import { useColors } from "@/src/use-colors";

/**
 * Accompagnements et suppléments d'un article (restaurant…) et instructions
 * pour la boutique. Le prix de chaque option s'ajoute au prix affiché.
 */
export function ProductOptionsPicker({
  groups,
  value,
  onChange,
  note,
  onNoteChange,
  currency,
}: {
  groups: readonly ProductOptionGroup[];
  value: readonly string[];
  onChange: (ids: string[]) => void;
  note: string;
  onNoteChange: (note: string) => void;
  currency?: string;
}) {
  const c = useColors();
  if (!groups.length) return null;
  const chosen = new Set(value);
  return (
    <View style={styles.wrap}>
      {sortedGroups(groups).map((group) => {
        const count = group.options.filter((option) => chosen.has(option.id)).length;
        const single = group.maxSelect === 1;
        const missing = group.required && count < Math.max(1, group.minSelect);
        return (
          <View key={group.id} style={styles.group} accessibilityRole={single ? "radiogroup" : undefined}>
            <View style={styles.head}>
              <Text style={[styles.title, { color: c.text }]}>{group.name}</Text>
              <Text style={[styles.hint, { color: missing ? "#F5A524" : c.textMuted }, missing && styles.bold]}>
                {groupHint(group)}
              </Text>
            </View>
            {group.options.map((option) => {
              const on = chosen.has(option.id);
              const full = !single && !on && count >= group.maxSelect;
              const disabled = !option.isAvailable || full;
              const price = !option.isAvailable
                ? "Épuisé"
                : option.priceCents > 0
                  ? `+ ${formatMoney(option.priceCents, currency)}`
                  : "Inclus";
              return (
                <Pressable
                  key={option.id}
                  onPress={() => onChange(toggleOption(value, group, option.id))}
                  disabled={disabled}
                  accessibilityRole={single ? "radio" : "checkbox"}
                  accessibilityLabel={`${option.name}, ${price}`}
                  accessibilityState={{ checked: on, disabled }}
                  style={[
                    styles.row,
                    { borderColor: on ? c.emerald : c.fieldBorder, backgroundColor: c.fieldBg },
                    disabled && styles.dim,
                  ]}
                >
                  <Ionicons
                    name={
                      single
                        ? on
                          ? "radio-button-on"
                          : "radio-button-off"
                        : on
                          ? "checkbox"
                          : "square-outline"
                    }
                    size={20}
                    color={on ? c.emerald : c.textMuted}
                  />
                  <Text
                    style={[styles.name, { color: c.text }, !option.isAvailable && styles.struck]}
                    numberOfLines={2}
                  >
                    {option.name}
                  </Text>
                  <Text style={[styles.price, { color: c.textMuted }]}>{price}</Text>
                </Pressable>
              );
            })}
          </View>
        );
      })}
      <FormInput
        label="Instructions pour la boutique (facultatif)"
        value={note}
        onChangeText={onNoteChange}
        placeholder="Ex. : sans oignons, bien cuit"
        maxLength={BUYER_NOTE_MAX}
        multiline
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14, alignSelf: "stretch" },
  group: { gap: 6 },
  head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 10 },
  title: { flex: 1, fontSize: 14, fontWeight: "700" },
  hint: { fontSize: 11, textAlign: "right" },
  bold: { fontWeight: "700" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderCurve: "continuous",
    borderWidth: 1,
  },
  name: { flex: 1, fontSize: 14 },
  price: { fontSize: 12, fontWeight: "600", textAlign: "right" },
  dim: { opacity: 0.45 },
  struck: { textDecorationLine: "line-through" },
});
