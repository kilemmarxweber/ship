import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";

import {
  maskDay,
  type AttributeDraft,
  type AttributeField,
  type DraftValue,
} from "@/src/product-attributes";

/** Couleurs de l'écran qui accueille le formulaire (vente ou « Éditer »). */
export type AttributeLook = {
  text: string;
  muted: string;
  border: string;
  fieldBg: string;
  accent: string;
  accentSoft: string;
  onAccent: string;
};

const NO_OUTLINE = Platform.select({
  web: { outlineStyle: "solid" as const, outlineWidth: 0 },
  default: {},
});

/**
 * Formulaire généré à partir des attributs de la catégorie : rien n'est écrit
 * en dur pour une catégorie, tout vient du serveur.
 */
export function AttributeFields({
  fields,
  value,
  onChange,
  look,
}: {
  fields: AttributeField[];
  value: AttributeDraft;
  onChange: (key: string, next: DraftValue | undefined) => void;
  look: AttributeLook;
}) {
  return (
    <View style={styles.list}>
      {fields.map((field) => (
        <FieldRow key={field.key} field={field} value={value[field.key]} onChange={(next) => onChange(field.key, next)} look={look} />
      ))}
    </View>
  );
}

function FieldRow({
  field,
  value,
  onChange,
  look,
}: {
  field: AttributeField;
  value: DraftValue | undefined;
  onChange: (next: DraftValue | undefined) => void;
  look: AttributeLook;
}) {
  const [focused, setFocused] = useState(false);
  const input = [
    styles.input,
    { color: look.text, backgroundColor: look.fieldBg, borderColor: focused ? look.accent : look.border },
  ];
  const focus = { onFocus: () => setFocused(true), onBlur: () => setFocused(false) };
  const text = typeof value === "string" ? value : "";

  if (field.type === "toggle") {
    return (
      <View style={styles.switchRow}>
        <View style={styles.fill}>
          <Text style={[styles.label, { color: look.text }]}>{field.label}</Text>
          {field.hint ? <Text style={[styles.hint, { color: look.muted }]}>{field.hint}</Text> : null}
        </View>
        <Switch
          value={value === true}
          onValueChange={(on) => onChange(on)}
          trackColor={{ true: look.accent }}
          accessibilityLabel={field.label}
        />
      </View>
    );
  }

  return (
    <View style={styles.block}>
      <Text style={[styles.label, { color: look.text }]}>
        {field.label}
        {field.required ? <Text style={{ color: look.accent }}> · obligatoire</Text> : null}
      </Text>
      {field.hint ? <Text style={[styles.hint, { color: look.muted }]}>{field.hint}</Text> : null}

      {field.type === "text" || field.type === "textarea" ? (
        <TextInput
          value={text}
          onChangeText={onChange}
          placeholder={field.placeholder ?? (field.type === "text" ? field.label : "")}
          placeholderTextColor={look.muted}
          maxLength={field.maxLength ?? (field.type === "text" ? 120 : 1000)}
          multiline={field.type === "textarea"}
          textAlignVertical={field.type === "textarea" ? "top" : "center"}
          accessibilityLabel={field.label}
          style={[input, field.type === "textarea" && styles.area]}
          {...focus}
        />
      ) : null}

      {field.type === "number" ? (
        <View style={styles.row}>
          <TextInput
            value={text}
            onChangeText={(next) => onChange(next.replace(/[^\d.,-]/g, "").slice(0, 14))}
            keyboardType="decimal-pad"
            placeholder={field.placeholder ?? "0"}
            placeholderTextColor={look.muted}
            accessibilityLabel={field.label}
            style={[input, styles.fill]}
            {...focus}
          />
          {field.unit ? <Text style={[styles.unit, { color: look.muted }]}>{field.unit}</Text> : null}
        </View>
      ) : null}

      {field.type === "measure" ? (
        <MeasureInput field={field} value={value} onChange={onChange} look={look} input={input} focus={focus} />
      ) : null}

      {field.type === "date" ? (
        <TextInput
          value={text}
          onChangeText={(next) => onChange(maskDay(next))}
          keyboardType="number-pad"
          placeholder="JJ/MM/AAAA"
          placeholderTextColor={look.muted}
          maxLength={10}
          accessibilityLabel={field.label}
          style={input}
          {...focus}
        />
      ) : null}

      {field.type === "choice" || field.type === "multi" ? (
        <Choices field={field} value={value} onChange={onChange} look={look} input={input} focus={focus} />
      ) : null}
    </View>
  );
}

type Shared = {
  field: AttributeField;
  value: DraftValue | undefined;
  onChange: (next: DraftValue | undefined) => void;
  look: AttributeLook;
  input: object[];
  focus: { onFocus: () => void; onBlur: () => void };
};

function MeasureInput({ field, value, onChange, look, input, focus }: Shared) {
  const units = field.units ?? [];
  const current =
    value && typeof value === "object" && !Array.isArray(value) ? value : { amount: "", unit: units[0] ?? "" };
  return (
    <View style={styles.row}>
      <TextInput
        value={current.amount}
        onChangeText={(amount) => onChange({ ...current, amount: amount.replace(/[^\d.,]/g, "").slice(0, 12) })}
        keyboardType="decimal-pad"
        placeholder={field.placeholder ?? "0"}
        placeholderTextColor={look.muted}
        accessibilityLabel={field.label}
        style={[input, styles.fill]}
        {...focus}
      />
      {units.map((unit) => {
        const on = current.unit === unit;
        return (
          <Pressable
            key={unit}
            onPress={() => onChange({ ...current, unit })}
            style={[styles.unitChip, { borderColor: on ? look.accent : look.border, backgroundColor: on ? look.accent : look.fieldBg }]}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`${field.label} en ${unit}`}
          >
            <Text style={[styles.chipText, { color: on ? look.onAccent : look.text }]}>{unit}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function Choices({ field, value, onChange, look, input, focus }: Shared) {
  const multi = field.type === "multi";
  const picked = multi ? (Array.isArray(value) ? value : []) : typeof value === "string" && value ? [value] : [];
  const options = field.options ?? [];
  // Valeurs écrites à la main, montrées comme des choix cochés.
  const extra = picked.filter((item) => !options.some((option) => fold(option) === fold(item)));
  const [writing, setWriting] = useState(false);
  const [own, setOwn] = useState("");

  function toggle(item: string) {
    const on = picked.some((done) => fold(done) === fold(item));
    if (multi) {
      const next = on ? picked.filter((done) => fold(done) !== fold(item)) : [...picked, item];
      onChange(next.slice(0, field.maxItems ?? 12));
    } else {
      onChange(on ? undefined : item);
    }
  }

  function addOwn() {
    const item = own.trim().replace(/\s+/g, " ").slice(0, 60);
    setOwn("");
    setWriting(false);
    if (!item) return;
    if (multi) {
      if (!picked.some((done) => fold(done) === fold(item))) onChange([...picked, item].slice(0, field.maxItems ?? 12));
    } else {
      onChange(item);
    }
  }

  return (
    <View style={styles.block}>
      <View style={styles.chips}>
        {[...options, ...extra].map((item) => {
          const on = picked.some((done) => fold(done) === fold(item));
          return (
            <Pressable
              key={item}
              onPress={() => toggle(item)}
              style={[styles.chip, { borderColor: on ? look.accent : look.border, backgroundColor: on ? look.accentSoft : look.fieldBg }]}
              accessibilityRole={multi ? "checkbox" : "radio"}
              accessibilityState={{ checked: on }}
            >
              <Text style={[styles.chipText, { color: on ? look.text : look.muted }, on && styles.chipOn]}>{item}</Text>
            </Pressable>
          );
        })}
        {field.custom && !writing ? (
          <Pressable
            onPress={() => setWriting(true)}
            style={[styles.chip, styles.dashed, { borderColor: look.accent }]}
            accessibilityRole="button"
            accessibilityLabel={`${field.label} : autre valeur`}
          >
            <Ionicons name="add" size={14} color={look.accent} />
            <Text style={[styles.chipText, { color: look.text }]}>Autre</Text>
          </Pressable>
        ) : null}
      </View>
      {writing ? (
        <View style={styles.row}>
          <TextInput
            value={own}
            onChangeText={setOwn}
            autoFocus
            placeholder={field.placeholder ?? `Ton ${field.label.toLowerCase()}`}
            placeholderTextColor={look.muted}
            maxLength={60}
            returnKeyType="done"
            onSubmitEditing={addOwn}
            accessibilityLabel={`${field.label} : autre valeur`}
            style={[input, styles.fill]}
            {...focus}
          />
          <Pressable
            onPress={addOwn}
            style={[styles.add, { backgroundColor: look.accent }]}
            accessibilityRole="button"
            accessibilityLabel="Ajouter"
          >
            <Ionicons name="checkmark" size={20} color={look.onAccent} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 14 },
  block: { gap: 8 },
  fill: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  label: { alignSelf: "stretch", fontSize: 13, fontWeight: "800" },
  hint: { alignSelf: "stretch", fontSize: 12, lineHeight: 16 },
  input: {
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: "600",
    ...NO_OUTLINE,
  },
  area: { minHeight: 84 },
  unit: { fontSize: 13, fontWeight: "800" },
  unitChip: { minWidth: 44, height: 40, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
  dashed: { borderStyle: "dashed" },
  chipText: { fontSize: 12.5, fontWeight: "700", textAlign: "center" },
  chipOn: { fontWeight: "800" },
  add: { width: 46, height: 46, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
