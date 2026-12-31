import { Ionicons } from "@expo/vector-icons";
import { Platform, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";

import type { AttributeLook } from "@/components/publish/AttributeFields";
import { formatMoney } from "@/src/format";
import { sanitizePriceInput } from "@/src/product-options";
import {
  VARIANT_SKU_MAX,
  variantName,
  variantTotals,
  type VariantDraftRow,
  type VariantEdits,
  type VariantEntry,
} from "@/src/variants";

const NO_OUTLINE = Platform.select({
  web: { outlineStyle: "solid" as const, outlineWidth: 0 },
  default: {},
});

/**
 * Prix, stock et référence par couleur × taille. Une ligne par combinaison ;
 * le stock de l'article est la somme, son prix affiché le plus petit.
 */
export function VariantEditor({
  enabled,
  onToggle,
  rows,
  onChange,
  currency,
  look,
}: {
  enabled: boolean;
  onToggle: (next: boolean) => void;
  rows: VariantDraftRow[];
  /** Saisie complète par clé de variante. */
  onChange: (next: VariantEdits) => void;
  currency: string;
  look: AttributeLook;
}) {
  const input = [styles.input, { color: look.text, backgroundColor: look.fieldBg, borderColor: look.border }];
  const totals = variantTotals(rows);
  const asEdits = (list: VariantDraftRow[]) =>
    Object.fromEntries(list.map((row) => [row.key, { price: row.price, stock: row.stock, sku: row.sku }]));

  function set(key: string, patch: Partial<VariantEntry>) {
    onChange(asEdits(rows.map((row) => (row.key === key ? { ...row, ...patch } : row))));
  }

  /** Recopie le prix et le stock de la première ligne sur toutes les autres. */
  function copyFirst() {
    const [first] = rows;
    if (!first) return;
    onChange(asEdits(rows.map((row) => ({ ...row, price: first.price, stock: first.stock }))));
  }

  return (
    <View style={styles.block}>
      <Pressable
        onPress={() => onToggle(!enabled)}
        style={[styles.toggle, { borderColor: enabled ? look.accent : look.border, backgroundColor: enabled ? look.accentSoft : look.fieldBg }]}
        accessibilityRole="switch"
        accessibilityState={{ checked: enabled }}
      >
        <Ionicons name="pricetags" size={18} color={look.accent} />
        <View style={styles.fill}>
          <Text style={[styles.title, { color: look.text }]}>Prix ou stock selon la variante</Text>
          <Text style={[styles.hint, { color: look.muted }]}>
            {enabled
              ? `${rows.length} variante${rows.length > 1 ? "s" : ""} · stock total ${totals.stock}`
              : "Un prix, un stock et une référence pour chaque couleur et taille"}
          </Text>
        </View>
        <Switch
          value={enabled}
          onValueChange={onToggle}
          trackColor={{ true: look.accent, false: look.border }}
          thumbColor="#fff"
          accessibilityLabel="Prix ou stock selon la variante"
        />
      </Pressable>

      {enabled ? (
        <View style={styles.block}>
          {rows.length > 1 ? (
            <Pressable onPress={copyFirst} style={styles.copy} accessibilityRole="button">
              <Ionicons name="copy-outline" size={15} color={look.accent} />
              <Text style={[styles.copyText, { color: look.accent }]}>Même prix et stock que la première ligne</Text>
            </Pressable>
          ) : null}
          {rows.map((row) => {
            const name = variantName(row);
            return (
              <View key={row.key} style={[styles.row, { borderColor: look.border }]}>
                <Text style={[styles.name, { color: look.text }]} numberOfLines={2}>
                  {name}
                </Text>
                <View style={styles.line}>
                  <View style={styles.fill}>
                    <Text style={[styles.small, { color: look.muted }]}>Prix ({currency})</Text>
                    <TextInput
                      value={row.price}
                      onChangeText={(next) => set(row.key, { price: sanitizePriceInput(next) })}
                      keyboardType="decimal-pad"
                      placeholder="Prix"
                      placeholderTextColor={look.muted}
                      accessibilityLabel={`Prix ${name}`}
                      style={input}
                    />
                  </View>
                  <View style={styles.stockBox}>
                    <Text style={[styles.small, { color: look.muted }]}>Stock</Text>
                    <TextInput
                      value={row.stock}
                      onChangeText={(next) => set(row.key, { stock: next.replace(/\D/g, "").slice(0, 6) })}
                      keyboardType="number-pad"
                      placeholder="0"
                      placeholderTextColor={look.muted}
                      accessibilityLabel={`Stock ${name}`}
                      style={[input, styles.center]}
                    />
                  </View>
                </View>
                <TextInput
                  value={row.sku}
                  onChangeText={(next) => set(row.key, { sku: next })}
                  maxLength={VARIANT_SKU_MAX}
                  autoCapitalize="characters"
                  placeholder="Référence (facultatif)"
                  placeholderTextColor={look.muted}
                  accessibilityLabel={`Référence ${name}`}
                  style={[input, styles.sku]}
                />
              </View>
            );
          })}
          {totals.minCents > 0 ? (
            <Text style={[styles.hint, { color: look.muted }]}>
              {totals.minCents === totals.maxCents
                ? `Prix affiché : ${formatMoney(totals.minCents, currency)}`
                : `Prix affiché : à partir de ${formatMoney(totals.minCents, currency)}`}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 10 },
  fill: { flex: 1, minWidth: 0 },
  toggle: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 16, padding: 12 },
  title: { alignSelf: "stretch", fontSize: 14, fontWeight: "800" },
  hint: { alignSelf: "stretch", fontSize: 12, lineHeight: 16 },
  copy: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingVertical: 4 },
  copyText: { flexShrink: 1, fontSize: 12.5, fontWeight: "700" },
  row: { gap: 8, borderWidth: 1, borderRadius: 14, padding: 10 },
  name: { alignSelf: "stretch", fontSize: 13.5, fontWeight: "800" },
  line: { flexDirection: "row", gap: 8 },
  small: { alignSelf: "stretch", fontSize: 11, fontWeight: "700", marginBottom: 4 },
  stockBox: { width: 96 },
  input: { minHeight: 42, borderRadius: 12, borderWidth: 1, paddingHorizontal: 10, fontSize: 14, fontWeight: "700", ...NO_OUTLINE },
  center: { textAlign: "center" },
  sku: { minHeight: 38, fontSize: 12.5, fontWeight: "600" },
});
