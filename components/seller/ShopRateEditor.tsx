import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { DrawerActions } from "@/components/ui/Drawer";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { DEFAULT_FX_CDF } from "@/src/product-options";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

/** Taux du jour de la boutique : francs congolais pour 1 dollar. */
export function ShopRateEditor({
  shop,
  onSaved,
}: {
  shop: { slug: string; fxCdfPerUsd?: number };
  onSaved: () => void | Promise<void>;
}) {
  const c = useColors();
  const initial = String(shop.fxCdfPerUsd ?? DEFAULT_FX_CDF);
  const [rate, setRate] = useState(initial);
  const [invalid, setInvalid] = useState(false);
  const [saving, setSaving] = useState(false);

  async function save() {
    const next = Number(rate);
    if (!rate || next < 1 || next > 100_000) {
      setInvalid(true);
      return;
    }
    setSaving(true);
    try {
      await api(`/api/shops/${encodeURIComponent(shop.slug)}`, {
        method: "PATCH",
        body: JSON.stringify({ fxCdfPerUsd: next }),
      });
      showToast("Taux du jour enregistré", "success");
      await onSaved();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Taux non enregistré",
        "error",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <View style={[styles.box, invalid && styles.boxError]}>
        <Text style={[styles.unit, { color: c.textMuted }]}>1 $US =</Text>
        <TextInput
          value={rate}
          onChangeText={(text) => {
            setRate(text.replace(/\D/g, ""));
            setInvalid(false);
          }}
          keyboardType="number-pad"
          maxLength={6}
          style={[styles.input, { color: c.text }]}
          accessibilityLabel="Taux du jour, francs congolais pour 1 dollar"
        />
        <Text style={[styles.unit, { color: c.textMuted }]}>CDF</Text>
      </View>
      {invalid ? (
        <Text style={styles.error}>Indique un taux entre 1 et 100 000</Text>
      ) : null}
      <DrawerActions
        dirty={rate !== initial}
        saving={saving}
        label="Enregistrer le taux du jour"
        onCancel={() => {
          setRate(initial);
          setInvalid(false);
        }}
        onSave={() => void save()}
      />
    </>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "transparent",
    backgroundColor: "rgba(127,127,140,0.12)",
  },
  boxError: { borderColor: "#FF453A" },
  unit: { fontSize: 14, fontWeight: "600" },
  input: { flex: 1, minWidth: 0, minHeight: 46, paddingVertical: 8, fontSize: 16, fontWeight: "700" },
  error: { color: "#FF453A", fontSize: 12 },
});
