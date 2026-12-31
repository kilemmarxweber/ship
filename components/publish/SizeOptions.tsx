import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import type { AttributeLook } from "@/components/publish/AttributeFields";
import { addSize, dimensionText, type SizeConfig } from "@/src/product-attributes";
import { showToast } from "@/src/toast";

const NO_OUTLINE = Platform.select({
  web: { outlineStyle: "solid" as const, outlineWidth: 0 },
  default: {},
});

const DIMENSION_UNITS = ["cm", "m"];

/**
 * Tailles, pointures ou dimensions de la catégorie. Les propositions se
 * cochent ; le vendeur peut ajouter les siennes (jamais de liste fermée pour
 * les dimensions : « 100 × 210 cm » est accepté comme « 160 × 200 cm »).
 */
export function SizeOptions({
  config,
  value,
  onChange,
  look,
}: {
  config: SizeConfig;
  value: string[];
  onChange: (next: string[]) => void;
  look: AttributeLook;
}) {
  const [own, setOwn] = useState("");
  const [sides, setSides] = useState(["", "", ""]);
  const [unit, setUnit] = useState(DIMENSION_UNITS[0]);
  const extra = value.filter((item) => !config.presets.includes(item));
  const input = [styles.input, { color: look.text, backgroundColor: look.fieldBg, borderColor: look.border }];
  const dimension = dimensionText(sides, unit);

  function toggle(item: string) {
    onChange(value.includes(item) ? value.filter((done) => done !== item) : addSize(value, item).list);
  }

  function add(raw: string) {
    const { list, error } = addSize(value, raw);
    if (error) {
      showToast(error, "error");
      return false;
    }
    onChange(list);
    return true;
  }

  return (
    <View style={styles.block}>
      <Text style={[styles.label, { color: look.muted }]}>{config.label}</Text>
      <View style={styles.chips}>
        {[...config.presets, ...extra].map((item) => {
          const on = value.includes(item);
          return (
            <Pressable
              key={item}
              onPress={() => toggle(item)}
              style={[styles.chip, { borderColor: on ? look.accent : look.border, backgroundColor: on ? look.accentSoft : look.fieldBg }]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
            >
              <Text style={[styles.chipText, { color: on ? look.text : look.muted }, on && styles.chipOn]}>{item}</Text>
            </Pressable>
          );
        })}
      </View>

      {config.custom && config.dimension ? (
        <View style={styles.block}>
          <Text style={[styles.hint, { color: look.muted }]}>Autre dimension : largeur × longueur, hauteur si utile.</Text>
          <View style={styles.row}>
            {["Largeur", "Longueur", "Hauteur"].map((name, index) => (
              <TextInput
                key={name}
                value={sides[index]}
                onChangeText={(next) =>
                  setSides((prev) => prev.map((side, i) => (i === index ? next.replace(/[^\d.,]/g, "").slice(0, 5) : side)))
                }
                keyboardType="decimal-pad"
                placeholder={index === 2 ? `${name} ?` : name}
                placeholderTextColor={look.muted}
                accessibilityLabel={name}
                style={[input, styles.fill, styles.side]}
              />
            ))}
          </View>
          <View style={styles.row}>
            {DIMENSION_UNITS.map((item) => {
              const on = unit === item;
              return (
                <Pressable
                  key={item}
                  onPress={() => setUnit(item)}
                  style={[styles.unitChip, { borderColor: on ? look.accent : look.border, backgroundColor: on ? look.accent : look.fieldBg }]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                >
                  <Text style={[styles.chipText, { color: on ? look.onAccent : look.text }]}>{item}</Text>
                </Pressable>
              );
            })}
            <Pressable
              onPress={() => {
                if (dimension && add(dimension)) setSides(["", "", ""]);
              }}
              disabled={!dimension}
              style={[styles.addWide, { backgroundColor: look.accent }, !dimension && styles.off]}
              accessibilityRole="button"
            >
              <Ionicons name="add" size={18} color={look.onAccent} />
              <Text style={[styles.addText, { color: look.onAccent }]} numberOfLines={1}>
                {dimension ? `Ajouter ${dimension}` : "Ajouter"}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {config.custom && !config.dimension ? (
        <View style={styles.row}>
          <TextInput
            value={own}
            onChangeText={setOwn}
            placeholder={`Ajouter : ${config.one.toLowerCase()}`}
            placeholderTextColor={look.muted}
            maxLength={20}
            returnKeyType="done"
            onSubmitEditing={() => {
              if (add(own)) setOwn("");
            }}
            accessibilityLabel={`Ajouter ${config.one.toLowerCase()}`}
            style={[input, styles.fill]}
          />
          <Pressable
            onPress={() => {
              if (add(own)) setOwn("");
            }}
            disabled={!own.trim()}
            style={[styles.add, { backgroundColor: look.accent }, !own.trim() && styles.off]}
            accessibilityRole="button"
            accessibilityLabel="Ajouter"
          >
            <Ionicons name="add" size={20} color={look.onAccent} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 8 },
  fill: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  label: { alignSelf: "stretch", fontSize: 12, fontWeight: "700" },
  hint: { alignSelf: "stretch", fontSize: 12, lineHeight: 16 },
  input: { minHeight: 44, borderRadius: 14, borderWidth: 1, paddingHorizontal: 12, fontSize: 14, fontWeight: "600", ...NO_OUTLINE },
  side: { textAlign: "center", paddingHorizontal: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 36, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, justifyContent: "center" },
  chipText: { fontSize: 12.5, fontWeight: "700", textAlign: "center" },
  chipOn: { fontWeight: "800" },
  unitChip: { minWidth: 44, height: 40, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  add: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  addWide: { flex: 1, minWidth: 0, height: 40, borderRadius: 12, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingHorizontal: 10 },
  addText: { flexShrink: 1, fontSize: 13, fontWeight: "800", textAlign: "center" },
  off: { opacity: 0.45 },
});
