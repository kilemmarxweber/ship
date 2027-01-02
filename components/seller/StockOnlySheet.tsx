import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { Modal } from "@/components/ui/Modal";
import { SheetReduce } from "@/components/ui/SheetReduce";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { useChanged, useGuardedClose } from "@/src/nav/back";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { VARIANT_STOCK_MAX, variantName, type ProductVariant } from "@/src/variants";

type StockProduct = {
  id: string;
  title: string;
  quantity?: number | null;
  variants?: ProductVariant[];
};

const toCount = (text: string) => Math.min(VARIANT_STOCK_MAX, Math.max(0, parseInt(text || "0", 10) || 0));

/**
 * Gestionnaire des stocks : seulement les quantités. Avec des variantes, chacune
 * est renvoyée avec son prix et sa référence inchangés (le serveur le vérifie).
 */
export function StockOnlySheet({
  product,
  onClose,
  onSaved,
}: {
  product: StockProduct | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  return (
    <Modal visible={Boolean(product)} animationType="slide" transparent onRequestClose={onClose}>
      {product ? <StockBody key={product.id} product={product} onClose={onClose} onSaved={onSaved} /> : null}
    </Modal>
  );
}

function StockBody({
  product,
  onClose,
  onSaved,
}: {
  product: StockProduct;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const fenetre = useFenetre();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const variants = product.variants ?? [];
  const [total, setTotal] = useState(String(product.quantity ?? 0));
  const [counts, setCounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(variants.map((row) => [row.variantKey, String(row.quantity)])),
  );
  const [busy, setBusy] = useState(false);
  const close = useGuardedClose(onClose, { dirty: useChanged([total, counts], product.id), busy });

  async function save() {
    setBusy(true);
    try {
      const body = variants.length
        ? {
            variants: variants.map((row) => ({
              optionColor: row.optionColor,
              optionSize: row.optionSize,
              priceCents: row.listPriceCents ?? row.priceCents,
              quantity: toCount(counts[row.variantKey] ?? "0"),
              sku: row.sku ?? null,
            })),
          }
        : { quantity: toCount(total) };
      await api(`/api/products/${product.id}`, { method: "PATCH", body: JSON.stringify(body) });
      showToast("Stock mis à jour", "success");
      await onSaved();
      onClose();
    } catch (cause) {
      showToast(friendlyError(cause, "Stock non modifié"), "error");
    } finally {
      setBusy(false);
    }
  }

  const field = (value: string, onChange: (next: string) => void, label: string) => (
    <TextInput
      value={value}
      onChangeText={(text) => onChange(text.replace(/\D/g, "").slice(0, 6))}
      keyboardType="number-pad"
      accessibilityLabel={label}
      style={[styles.input, { color: c.text, borderColor: c.fieldBorder, backgroundColor: c.fieldBg }]}
    />
  );

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.wrap}>
      <Pressable style={styles.dim} onPress={close} accessibilityLabel="Fermer" />
      <View style={[styles.sheet, { backgroundColor: c.sheet, paddingBottom: insets.bottom + 12 }, fenetre.feuille]}>
        <SheetReduce onPress={close} />
        <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
          Stock · {product.title}
        </Text>
        <Text style={[styles.muted, { color: c.textMuted }]}>
          Ton rôle permet de changer seulement les quantités.
        </Text>
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">
          {variants.length ? (
            variants.map((row) => (
              <View key={row.variantKey} style={styles.row}>
                <Text style={[styles.label, { color: c.text }]}>{variantName(row)}</Text>
                {field(
                  counts[row.variantKey] ?? "0",
                  (next) => setCounts((prev) => ({ ...prev, [row.variantKey]: next })),
                  `Stock ${variantName(row)}`,
                )}
              </View>
            ))
          ) : (
            <View style={styles.row}>
              <Text style={[styles.label, { color: c.text }]}>Quantité en stock</Text>
              {field(total, setTotal, "Quantité en stock")}
            </View>
          )}
        </ScrollView>
        <View style={styles.buttons}>
          <Pressable
            onPress={close}
            disabled={busy}
            style={[styles.button, { borderColor: c.fieldBorder, borderWidth: 1 }]}
            accessibilityRole="button"
          >
            <Text style={[styles.buttonText, { color: c.text }]}>Annuler</Text>
          </Pressable>
          <Pressable
            onPress={() => void save()}
            disabled={busy}
            style={[styles.button, { backgroundColor: c.primary }]}
            accessibilityRole="button"
            accessibilityState={{ busy }}
          >
            {busy ? (
              <ActivityIndicator color={c.primaryForeground} />
            ) : (
              <Text style={[styles.buttonText, { color: c.primaryForeground }]}>Enregistrer</Text>
            )}
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: "flex-end" },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, gap: 10, maxHeight: "85%" },
  title: { fontSize: 17, fontWeight: "800" },
  muted: { fontSize: 12, lineHeight: 17 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  label: { flex: 1, fontSize: 14, fontWeight: "600" },
  input: { width: 96, minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 15, textAlign: "right" },
  buttons: { flexDirection: "row", gap: 8, marginTop: 4 },
  button: { flex: 1, minHeight: 48, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  buttonText: { fontSize: 15, fontWeight: "800" },
});
