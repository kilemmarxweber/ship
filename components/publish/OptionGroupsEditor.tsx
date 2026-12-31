import { Ionicons } from "@expo/vector-icons";
import { Platform, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";

import type { AttributeLook } from "@/components/publish/AttributeFields";
import { sanitizePriceInput } from "@/src/product-options";
import {
  OPTION_GROUPS_MAX,
  OPTION_NAME_MAX,
  OPTIONS_PER_GROUP_MAX,
  newGroupDraft,
  newOptionDraft,
  type OptionDraft,
  type OptionGroupDraft,
} from "@/src/options";

const NO_OUTLINE = Platform.select({
  web: { outlineStyle: "solid" as const, outlineWidth: 0 },
  default: {},
});

/** Idées de groupes pour démarrer vite (restaurant, boissons…). */
const SUGGESTIONS = ["Accompagnement", "Sauce", "Cuisson", "Suppléments", "Boisson"];

/**
 * Groupes d'options d'un article : accompagnements, sauces, cuisson,
 * suppléments payants… Chaque option peut être incluse (0) ou payante, et
 * marquée épuisée sans être supprimée.
 */
export function OptionGroupsEditor({
  value,
  onChange,
  currency,
  look,
}: {
  value: OptionGroupDraft[];
  onChange: (next: OptionGroupDraft[]) => void;
  currency: string;
  look: AttributeLook;
}) {
  const input = [styles.input, { color: look.text, backgroundColor: look.fieldBg, borderColor: look.border }];
  const used = new Set(value.map((group) => group.name.trim().toLowerCase()));

  const setGroup = (key: string, patch: Partial<OptionGroupDraft>) =>
    onChange(value.map((group) => (group.key === key ? { ...group, ...patch } : group)));
  const setOption = (group: OptionGroupDraft, key: string, patch: Partial<OptionDraft>) =>
    setGroup(group.key, { options: group.options.map((option) => (option.key === key ? { ...option, ...patch } : option)) });
  const removeOption = (group: OptionGroupDraft, key: string) => {
    const options = group.options.filter((option) => option.key !== key);
    setGroup(group.key, { options, maxSelect: Math.max(1, Math.min(group.maxSelect, options.length)) });
  };
  const addGroup = (name = "") => {
    if (value.length >= OPTION_GROUPS_MAX) return;
    onChange([...value, newGroupDraft(name)]);
  };

  return (
    <View style={styles.block}>
      <View style={[styles.head, { borderColor: value.length ? look.accent : look.border, backgroundColor: value.length ? look.accentSoft : look.fieldBg }]}>
        <Ionicons name="restaurant-outline" size={18} color={look.accent} />
        <View style={styles.fill}>
          <Text style={[styles.title, { color: look.text }]}>Options et suppléments</Text>
          <Text style={[styles.hint, { color: look.muted }]}>
            {value.length
              ? `${value.length} groupe${value.length > 1 ? "s" : ""} · le client choisit avant d’acheter`
              : "Accompagnement, sauce, cuisson, suppléments payants…"}
          </Text>
        </View>
      </View>

      {value.map((group, index) => {
        const named = group.options.filter((option) => option.name.trim()).length;
        const maxChoices = Math.max(1, named || group.options.length);
        return (
          <View key={group.key} style={[styles.group, { borderColor: look.border }]}>
            <View style={styles.line}>
              <TextInput
                value={group.name}
                onChangeText={(name) => setGroup(group.key, { name })}
                maxLength={OPTION_NAME_MAX}
                placeholder={`Groupe ${index + 1} (ex. : Accompagnement)`}
                placeholderTextColor={look.muted}
                accessibilityLabel={`Nom du groupe ${index + 1}`}
                style={[input, styles.fill, styles.bold]}
              />
              <Pressable
                onPress={() => onChange(value.filter((row) => row.key !== group.key))}
                hitSlop={8}
                style={styles.icon}
                accessibilityRole="button"
                accessibilityLabel={`Supprimer le groupe ${group.name || index + 1}`}
              >
                <Ionicons name="trash-outline" size={18} color="#ff6b6b" />
              </Pressable>
            </View>

            <View style={styles.line}>
              <Text style={[styles.label, { color: look.text }]}>Choix obligatoire</Text>
              <Switch
                value={group.required}
                onValueChange={(required) => setGroup(group.key, { required })}
                trackColor={{ true: look.accent, false: look.border }}
                thumbColor="#fff"
                accessibilityLabel={`Choix obligatoire pour ${group.name || `le groupe ${index + 1}`}`}
              />
            </View>
            <View style={styles.line}>
              <Text style={[styles.label, { color: look.text }]}>Choix possibles</Text>
              <View style={styles.stepper}>
                <Pressable
                  onPress={() => setGroup(group.key, { maxSelect: Math.max(1, group.maxSelect - 1) })}
                  disabled={group.maxSelect <= 1}
                  style={[styles.step, { borderColor: look.border }, group.maxSelect <= 1 && styles.dim]}
                  accessibilityRole="button"
                  accessibilityLabel="Un choix de moins"
                >
                  <Ionicons name="remove" size={16} color={look.text} />
                </Pressable>
                <Text style={[styles.count, { color: look.text }]}>{group.maxSelect}</Text>
                <Pressable
                  onPress={() => setGroup(group.key, { maxSelect: Math.min(maxChoices, group.maxSelect + 1) })}
                  disabled={group.maxSelect >= maxChoices}
                  style={[styles.step, { borderColor: look.border }, group.maxSelect >= maxChoices && styles.dim]}
                  accessibilityRole="button"
                  accessibilityLabel="Un choix de plus"
                >
                  <Ionicons name="add" size={16} color={look.text} />
                </Pressable>
              </View>
            </View>

            {group.options.map((option, position) => (
              <View key={option.key} style={styles.line}>
                <TextInput
                  value={option.name}
                  onChangeText={(name) => setOption(group, option.key, { name })}
                  maxLength={OPTION_NAME_MAX}
                  placeholder={`Option ${position + 1}`}
                  placeholderTextColor={look.muted}
                  accessibilityLabel={`Nom de l'option ${position + 1}`}
                  style={[input, styles.fill, !option.isAvailable && styles.struck]}
                />
                <TextInput
                  value={option.price}
                  onChangeText={(price) => setOption(group, option.key, { price: sanitizePriceInput(price) })}
                  keyboardType="decimal-pad"
                  placeholder={`+ ${currency}`}
                  placeholderTextColor={look.muted}
                  accessibilityLabel={`Supplément pour ${option.name || `l'option ${position + 1}`}, vide si inclus`}
                  style={[input, styles.price]}
                />
                <Pressable
                  onPress={() => setOption(group, option.key, { isAvailable: !option.isAvailable })}
                  hitSlop={6}
                  style={styles.icon}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: option.isAvailable }}
                  accessibilityLabel={`${option.name || `Option ${position + 1}`} disponible`}
                >
                  <Ionicons
                    name={option.isAvailable ? "eye-outline" : "eye-off-outline"}
                    size={18}
                    color={option.isAvailable ? look.accent : look.muted}
                  />
                </Pressable>
                <Pressable
                  onPress={() => removeOption(group, option.key)}
                  disabled={group.options.length <= 1}
                  hitSlop={6}
                  style={[styles.icon, group.options.length <= 1 && styles.dim]}
                  accessibilityRole="button"
                  accessibilityLabel={`Retirer ${option.name || `l'option ${position + 1}`}`}
                >
                  <Ionicons name="close" size={18} color={look.muted} />
                </Pressable>
              </View>
            ))}
            {group.options.length < OPTIONS_PER_GROUP_MAX ? (
              <Pressable
                onPress={() => setGroup(group.key, { options: [...group.options, newOptionDraft()] })}
                style={styles.add}
                accessibilityRole="button"
              >
                <Ionicons name="add-circle-outline" size={16} color={look.accent} />
                <Text style={[styles.addText, { color: look.accent }]}>Ajouter une option</Text>
              </Pressable>
            ) : null}
            <Text style={[styles.hint, { color: look.muted }]}>
              Prix vide : option incluse. L’œil barré : épuisée aujourd’hui, sans la supprimer.
            </Text>
          </View>
        );
      })}

      {value.length < OPTION_GROUPS_MAX ? (
        <View style={styles.suggestions}>
          {SUGGESTIONS.filter((name) => !used.has(name.toLowerCase())).map((name) => (
            <Pressable
              key={name}
              onPress={() => addGroup(name)}
              style={[styles.chip, { borderColor: look.border, backgroundColor: look.fieldBg }]}
              accessibilityRole="button"
              accessibilityLabel={`Ajouter le groupe ${name}`}
            >
              <Ionicons name="add" size={14} color={look.accent} />
              <Text style={[styles.chipText, { color: look.text }]}>{name}</Text>
            </Pressable>
          ))}
          <Pressable
            onPress={() => addGroup()}
            style={[styles.chip, { borderColor: look.accent, backgroundColor: look.accentSoft }]}
            accessibilityRole="button"
          >
            <Ionicons name="add" size={14} color={look.accent} />
            <Text style={[styles.chipText, { color: look.accent }]}>Autre groupe</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 10 },
  fill: { flex: 1, minWidth: 0 },
  head: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 16, padding: 12 },
  title: { alignSelf: "stretch", fontSize: 14, fontWeight: "800" },
  hint: { alignSelf: "stretch", fontSize: 12, lineHeight: 16 },
  group: { gap: 8, borderWidth: 1, borderRadius: 14, padding: 10 },
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  label: { flex: 1, fontSize: 13, fontWeight: "600" },
  bold: { fontWeight: "800" },
  input: { minHeight: 42, borderRadius: 12, borderWidth: 1, paddingHorizontal: 10, fontSize: 14, fontWeight: "600", ...NO_OUTLINE },
  price: { width: 92, textAlign: "right" },
  icon: { width: 30, height: 30, alignItems: "center", justifyContent: "center" },
  stepper: { flexDirection: "row", alignItems: "center", gap: 8 },
  step: { width: 32, height: 32, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  count: { minWidth: 22, fontSize: 15, fontWeight: "800", textAlign: "center" },
  add: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingVertical: 4 },
  addText: { fontSize: 12.5, fontWeight: "700" },
  suggestions: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  chipText: { fontSize: 12.5, fontWeight: "700" },
  dim: { opacity: 0.35 },
  struck: { textDecorationLine: "line-through" },
});
