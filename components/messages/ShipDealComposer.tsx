import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/src/api";
import { BRAND } from "@/src/theme";
import { showToast } from "@/src/toast";
import { friendlyError } from "@/src/errors";

type Props = {
  open: boolean;
  onClose: () => void;
  conversationId: string;
  productId: string;
  publicPriceCents: number;
  currency?: string;
  onCreated?: () => void;
};

function money(cents: number) {
  return `${(cents / 100).toFixed(2).replace(/\.00$/, "")} $`;
}

export function ShipDealComposer({
  open,
  onClose,
  conversationId,
  productId,
  publicPriceCents,
  onCreated,
}: Props) {
  const insets = useSafeAreaInsets();
  const [negotiated, setNegotiated] = useState(
    String(Math.round(publicPriceCents * 0.85) / 100),
  );
  const [quantity, setQuantity] = useState("1");
  const [shipping, setShipping] = useState("0");
  const [note, setNote] = useState("");
  const [expiresHours, setExpiresHours] = useState("48");
  const [busy, setBusy] = useState(false);

  const negotiatedCents = Math.round(Number(negotiated.replace(",", ".")) * 100);
  const qty = Math.max(1, Math.floor(Number(quantity) || 1));
  const shippingCents = Math.max(
    0,
    Math.round(Number(shipping.replace(",", ".")) * 100) || 0,
  );

  const preview = useMemo(() => {
    if (!Number.isFinite(negotiatedCents) || negotiatedCents < 0) return null;
    if (negotiatedCents > publicPriceCents) return null;
    const discountCents = (publicPriceCents - negotiatedCents) * qty;
    const discountPercent =
      publicPriceCents === 0
        ? 0
        : Number(
            (
              ((publicPriceCents - negotiatedCents) / publicPriceCents) *
              100
            ).toFixed(2),
          );
    return {
      discountCents,
      discountPercent,
      totalCents: negotiatedCents * qty + shippingCents,
    };
  }, [negotiatedCents, publicPriceCents, qty, shippingCents]);

  async function submit() {
    if (!preview) {
      showToast("Prix négocié invalide", "error");
      return;
    }
    setBusy(true);
    try {
      const hours = Math.max(1, Number(expiresHours) || 48);
      const expiresAt = new Date(Date.now() + hours * 3600_000).toISOString();
      await api("/api/shipdeals", {
        method: "POST",
        body: JSON.stringify({
          conversationId,
          productId,
          negotiatedCents,
          quantity: qty,
          shippingCents,
          note: note.trim() || null,
          expiresAt,
          send: true,
        }),
      });
      showToast("ShipDeal envoyé", "success");
      onCreated?.();
      onClose();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Création impossible",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.wrap, { paddingTop: insets.top + 8 }]}>
        <View style={styles.top}>
          <Text style={styles.title}>Faire une offre</Text>
          <Pressable onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={24} color="#fff" />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Text style={styles.label}>Prix public</Text>
          <Text style={styles.public}>{money(publicPriceCents)}</Text>

          <Text style={styles.label}>Prix négocié ($)</Text>
          <TextInput
            style={styles.input}
            keyboardType="decimal-pad"
            value={negotiated}
            onChangeText={setNegotiated}
            placeholderTextColor="#666"
          />

          <Text style={styles.label}>Quantité</Text>
          <TextInput
            style={styles.input}
            keyboardType="number-pad"
            value={quantity}
            onChangeText={setQuantity}
            placeholderTextColor="#666"
          />

          <Text style={styles.label}>Livraison ($)</Text>
          <TextInput
            style={styles.input}
            keyboardType="decimal-pad"
            value={shipping}
            onChangeText={setShipping}
            placeholderTextColor="#666"
          />

          <Text style={styles.label}>Expire dans (heures)</Text>
          <TextInput
            style={styles.input}
            keyboardType="number-pad"
            value={expiresHours}
            onChangeText={setExpiresHours}
            placeholderTextColor="#666"
          />

          <Text style={styles.label}>Message</Text>
          <TextInput
            style={[styles.input, styles.area]}
            multiline
            value={note}
            onChangeText={setNote}
            placeholder="Optionnel"
            placeholderTextColor="#666"
          />

          {preview ? (
            <View style={styles.preview}>
              <Text style={styles.previewLine}>
                Réduction · {preview.discountPercent} % (
                {money(preview.discountCents / qty)})
              </Text>
              <Text style={styles.previewTotal}>
                Total · {money(preview.totalCents)}
              </Text>
            </View>
          ) : (
            <Text style={styles.error}>
              Le prix négocié doit être ≤ au prix public.
            </Text>
          )}
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
          <Pressable
            style={[styles.submit, { opacity: busy || !preview ? 0.5 : 1 }]}
            disabled={busy || !preview}
            onPress={() => void submit()}
          >
            {busy ? (
              <ActivityIndicator color="#000" />
            ) : (
              <Text style={styles.submitText}>Générer et envoyer</Text>
            )}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: BRAND.black },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  title: { color: "#fff", fontSize: 18, fontWeight: "700" },
  body: { padding: 16, gap: 8, paddingBottom: 40 },
  label: { color: "#8E8E93", fontSize: 12, marginTop: 8 },
  public: {
    color: "#8E8E93",
    fontSize: 16,
    textDecorationLine: "line-through",
  },
  input: {
    backgroundColor: "#1C1C1E",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: "#fff",
    fontSize: 16,
  },
  area: { minHeight: 80, textAlignVertical: "top" },
  preview: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: BRAND.green,
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  previewLine: { color: BRAND.green, fontWeight: "600" },
  previewTotal: { color: "#fff", fontSize: 18, fontWeight: "800" },
  error: { color: BRAND.orange, marginTop: 8, fontSize: 13 },
  footer: { paddingHorizontal: 16 },
  submit: {
    backgroundColor: BRAND.green,
    borderRadius: 14,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
  },
  submitText: { color: "#000", fontWeight: "800", fontSize: 16 },
});
