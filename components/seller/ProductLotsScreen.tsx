import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FormInput } from "@/components/ui/FormInput";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import {
  addLot,
  dateLabel,
  daysLeft,
  fetchLots,
  LOT_NOTE_MAX,
  LOT_NUMBER_MAX,
  lotState,
  parseExpiryInput,
  setLotTracking,
  updateLot,
  variantName,
  type LotsView,
  type LotState,
} from "@/src/lots";
import { useSession } from "@/src/session";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

const BADGE: Record<LotState, { label: string; color: string }> = {
  ok: { label: "En vente", color: "#22A06B" },
  soon: { label: "Bientôt périmé", color: "#f5a524" },
  expired: { label: "Périmé, retiré", color: "#FF453A" },
  empty: { label: "Épuisé", color: "#8E8E99" },
};

/**
 * Lots d'un article (pharmacie, parapharmacie) : numéro, date de péremption,
 * quantités. La vente prend d'abord le lot qui expire le premier ; un lot
 * périmé sort tout seul de la vente. Même écran que le site.
 */
export function ProductLotsScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((state) => state.token);
  const queryClient = useQueryClient();
  const { productId = "" } = useLocalSearchParams<{ productId?: string }>();
  const queryKey = ["product-lots", productId];
  const lotsQ = useQuery({
    queryKey,
    enabled: Boolean(token && productId),
    queryFn: () => fetchLots(productId),
  });
  const view = lotsQ.data;

  const [busy, setBusy] = useState<string | null>(null);
  const [lotNumber, setLotNumber] = useState("");
  const [expiry, setExpiry] = useState("");
  const [quantity, setQuantity] = useState("");
  const [variantKey, setVariantKey] = useState("");
  const [untracked, setUntracked] = useState(false);
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState<{ id: string; quantity: string; note: string } | null>(null);

  const hasVariants = Boolean(view?.stock.some((slot) => slot.variantKey));
  const slot = view?.stock.find((row) => row.variantKey === (hasVariants ? variantKey : ""));
  const parsedExpiry = parseExpiryInput(expiry);
  const canAdd =
    busy == null &&
    lotNumber.trim().length > 0 &&
    Number(quantity) >= 1 &&
    parsedExpiry !== undefined &&
    (!hasVariants || Boolean(variantKey));

  function done(next: LotsView, message: string) {
    queryClient.setQueryData(queryKey, next);
    // Stock et péremption changent aussi sur la liste et la fiche.
    void queryClient.invalidateQueries({ queryKey: ["product", productId] });
    void queryClient.invalidateQueries({ queryKey: ["seller-products"] });
    showToast(message, "success");
  }

  async function toggle() {
    if (!view) return;
    const on = !view.product.lotTracking;
    if (!on) {
      const sure = await askConfirm({
        title: "Couper le suivi par lot ?",
        message:
          "Le stock se réglera de nouveau à la main et les ventes ne seront plus rattachées à un lot. Les lots restent enregistrés.",
        confirmLabel: "Couper",
        destructive: true,
      });
      if (!sure) return;
    }
    setBusy("toggle");
    try {
      done(await setLotTracking(productId, on), on ? "Suivi par lot activé" : "Suivi par lot coupé");
    } catch (cause) {
      showToast(friendlyError(cause, "Suivi par lot non modifié"), "error");
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (!view || !canAdd) return;
    const variant = view.stock.find((row) => row.variantKey === variantKey);
    setBusy("add");
    try {
      const next = await addLot(productId, {
        lotNumber: lotNumber.trim(),
        expiresOn: parsedExpiry ?? null,
        quantity: Math.floor(Number(quantity)),
        optionColor: hasVariants ? (variant?.optionColor ?? null) : null,
        optionSize: hasVariants ? (variant?.optionSize ?? null) : null,
        source: untracked ? "UNTRACKED" : "RECEIPT",
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      done(next, "Lot enregistré");
      setLotNumber("");
      setExpiry("");
      setQuantity("");
      setNote("");
    } catch (cause) {
      showToast(friendlyError(cause, "Lot non enregistré"), "error");
    } finally {
      setBusy(null);
    }
  }

  async function saveQuantity() {
    if (!editing) return;
    const next = Number(editing.quantity);
    if (!Number.isInteger(next) || next < 0) {
      showToast("Quantité : un nombre entier positif", "error");
      return;
    }
    setBusy(editing.id);
    try {
      done(
        await updateLot(productId, editing.id, { quantity: next, ...(editing.note.trim() ? { note: editing.note.trim() } : {}) }),
        "Quantité corrigée",
      );
      setEditing(null);
    } catch (cause) {
      showToast(friendlyError(cause, "Lot non modifié"), "error");
    } finally {
      setBusy(null);
    }
  }

  const tracking = Boolean(view?.product.lotTracking);

  return (
    <View style={[styles.wrap, { backgroundColor: c.background }]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingTop: insets.top + 12,
            paddingBottom: insets.bottom + 32,
            paddingHorizontal: 16,
            gap: 12,
          }}
          keyboardShouldPersistTaps="handled"
        >
          <IconBackButton color={c.text} />
          <View>
            <Text style={[styles.title, { color: c.text }]}>Lots et péremption</Text>
            {view ? <Text style={[styles.lead, { color: c.textMuted }]}>{view.product.title}</Text> : null}
          </View>

          {lotsQ.isLoading ? (
            <ActivityIndicator color={c.primary} />
          ) : lotsQ.isError || !view ? (
            <Text style={[styles.empty, { color: c.textMuted }]}>
              {lotsQ.error ? friendlyError(lotsQ.error, "Lots indisponibles") : "Article introuvable"}
            </Text>
          ) : (
            <>
              <View style={[styles.card, styles.pad, { backgroundColor: c.card, borderColor: HAIRLINE, gap: 10 }]}>
                <View style={styles.row0}>
                  <Ionicons name="calendar-outline" size={18} color={c.primary} />
                  <View style={styles.texts}>
                    <Text style={[styles.name, { color: c.text }]}>
                      {tracking ? "Suivi par lot activé" : "Suivi par lot coupé"}
                    </Text>
                    <Text style={[styles.sub, { color: c.textMuted }]}>
                      {tracking
                        ? "Chaque vente prend le lot qui expire le premier. Un lot périmé sort tout seul de la vente. Le stock se règle ici, par lot."
                        : "Active-le pour noter le numéro de lot et la date de péremption de chaque arrivée."}
                    </Text>
                  </View>
                </View>
                <Pressable
                  onPress={() => void toggle()}
                  disabled={busy != null}
                  style={[
                    styles.primary,
                    tracking
                      ? { borderWidth: 1, borderColor: c.fieldBorder, backgroundColor: "transparent" }
                      : { backgroundColor: c.primary },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ busy: busy === "toggle" }}
                >
                  {busy === "toggle" ? (
                    <ActivityIndicator color={tracking ? c.text : c.primaryForeground} />
                  ) : (
                    <Text style={[styles.primaryText, { color: tracking ? c.text : c.primaryForeground }]}>
                      {tracking ? "Couper le suivi par lot" : "Activer le suivi par lot"}
                    </Text>
                  )}
                </Pressable>
              </View>

              <View style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
                <Text style={[styles.section, styles.cardHead, { color: c.text }]}>Stock en vente</Text>
                {view.stock.map((row) => (
                  <View key={row.variantKey || "article"} style={styles.stockRow}>
                    <Text style={[styles.sub, styles.grow, { color: c.text }]}>{variantName(row) || "Article"}</Text>
                    <Text style={[styles.name, { color: c.text }]}>{row.quantity}</Text>
                    {tracking && row.untracked ? (
                      <Text style={[styles.tiny, { color: c.textMuted }]}>dont {row.untracked} sans lot</Text>
                    ) : null}
                  </View>
                ))}
                <View style={{ height: 6 }} />
              </View>

              {view.lots.length ? (
                <View style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
                  <Text style={[styles.section, styles.cardHead, { color: c.text }]}>Lots, dans l’ordre de vente</Text>
                  {view.lots.map((lot, index) => {
                    const state = lotState(lot, view.today);
                    const left = daysLeft(lot.expiresOn, view.today);
                    const open = editing?.id === lot.id;
                    return (
                      <View
                        key={lot.id}
                        style={[styles.lot, index > 0 && styles.split, { borderTopColor: HAIRLINE }]}
                      >
                        <View style={styles.lotHead}>
                          <Text style={[styles.name, { color: c.text }]}>Lot {lot.lotNumber}</Text>
                          {variantName(lot) ? (
                            <Text style={[styles.tiny, { color: c.textMuted }]}>{variantName(lot)}</Text>
                          ) : null}
                          <View style={[styles.badge, { backgroundColor: `${BADGE[state].color}26` }]}>
                            <Text style={[styles.badgeText, { color: BADGE[state].color }]}>{BADGE[state].label}</Text>
                          </View>
                        </View>
                        <Text style={[styles.sub, { color: c.textMuted }]}>
                          {lot.expiresOn
                            ? `Péremption : ${dateLabel(lot.expiresOn)}${state === "soon" && left !== null ? ` (dans ${left} j)` : ""}`
                            : "Sans date de péremption"}
                        </Text>
                        <Text style={[styles.sub, { color: c.text }]}>
                          {lot.quantity} en stock sur {lot.initialQuantity} · {lot.soldQuantity} vendu(s)
                          {lot.expiredQuantity ? ` · ${lot.expiredQuantity} périmé(s)` : ""}
                        </Text>
                        {lot.note ? <Text style={[styles.tiny, { color: c.textMuted }]}>{lot.note}</Text> : null}
                        {tracking && !lot.expired ? (
                          open ? (
                            <View style={{ gap: 8, marginTop: 4 }}>
                              <FormInput
                                label="Nouvelle quantité en stock"
                                value={editing.quantity}
                                onChangeText={(value) => setEditing({ ...editing, quantity: value.replace(/\D+/g, "") })}
                                keyboardType="number-pad"
                              />
                              <FormInput
                                label="Raison (inventaire, casse, rappel…)"
                                value={editing.note}
                                maxLength={LOT_NOTE_MAX}
                                onChangeText={(value) => setEditing({ ...editing, note: value })}
                              />
                              <View style={styles.buttons}>
                                <Pressable
                                  onPress={() => void saveQuantity()}
                                  disabled={busy != null}
                                  style={[styles.small, { backgroundColor: c.primary, borderColor: c.primary }]}
                                  accessibilityRole="button"
                                >
                                  {busy === lot.id ? (
                                    <ActivityIndicator color={c.primaryForeground} />
                                  ) : (
                                    <Text style={[styles.smallText, { color: c.primaryForeground }]}>Enregistrer</Text>
                                  )}
                                </Pressable>
                                <Pressable
                                  onPress={() => setEditing(null)}
                                  style={[styles.small, { borderColor: c.fieldBorder }]}
                                  accessibilityRole="button"
                                >
                                  <Text style={[styles.smallText, { color: c.text }]}>Annuler</Text>
                                </Pressable>
                              </View>
                            </View>
                          ) : (
                            <Pressable
                              onPress={() => setEditing({ id: lot.id, quantity: String(lot.quantity), note: "" })}
                              accessibilityRole="button"
                              style={{ alignSelf: "flex-start", paddingVertical: 4 }}
                            >
                              <Text style={[styles.smallText, { color: c.primary }]}>Corriger la quantité</Text>
                            </Pressable>
                          )
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              ) : null}

              {tracking ? (
                <View style={[styles.card, styles.pad, { backgroundColor: c.card, borderColor: HAIRLINE, gap: 10 }]}>
                  <View style={styles.row0}>
                    <Ionicons name="add-circle-outline" size={18} color={c.primary} />
                    <Text style={[styles.section, styles.grow, { color: c.text }]}>Ajouter un lot</Text>
                  </View>
                  {hasVariants ? (
                    <View style={{ gap: 6 }}>
                      <Text style={[styles.label, { color: c.textMuted }]}>Variante</Text>
                      <View style={styles.chips}>
                        {view.stock.map((row) => {
                          const on = row.variantKey === variantKey;
                          return (
                            <Pressable
                              key={row.variantKey}
                              onPress={() => setVariantKey(row.variantKey)}
                              style={[styles.chip, { backgroundColor: on ? c.primary : "rgba(127,127,140,0.14)" }]}
                              accessibilityRole="radio"
                              accessibilityState={{ checked: on }}
                            >
                              <Text style={[styles.chipText, { color: on ? c.primaryForeground : c.text }]}>
                                {variantName(row)}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  ) : null}
                  <FormInput
                    label="Numéro de lot (sur l’emballage)"
                    value={lotNumber}
                    onChangeText={setLotNumber}
                    placeholder="Ex. L2403A"
                    autoCapitalize="characters"
                    autoCorrect={false}
                    maxLength={LOT_NUMBER_MAX}
                  />
                  <FormInput
                    label="Péremption"
                    value={expiry}
                    onChangeText={setExpiry}
                    placeholder="MM/AAAA ou JJ/MM/AAAA"
                    keyboardType="numbers-and-punctuation"
                    hint={
                      parsedExpiry === undefined
                        ? "Date à écrire ainsi : 03/2027 ou 31/03/2027"
                        : parsedExpiry
                          ? `Vendu jusqu’au ${dateLabel(parsedExpiry)} inclus`
                          : "Laisse vide si le produit ne se périme pas"
                    }
                  />
                  <FormInput
                    label="Quantité"
                    value={quantity}
                    onChangeText={(value) => setQuantity(value.replace(/\D+/g, ""))}
                    keyboardType="number-pad"
                  />
                  {(
                    [
                      [false, "Nouvelle arrivée", "Le stock en vente augmente de cette quantité."],
                      [
                        true,
                        "Déjà en stock",
                        `Range des unités déjà en vente dans ce lot, sans changer le stock${slot ? ` (${slot.untracked} sans lot)` : ""}.`,
                      ],
                    ] as const
                  ).map(([value, title, hint]) => {
                    const on = untracked === value;
                    return (
                      <Pressable
                        key={title}
                        onPress={() => setUntracked(value)}
                        style={[styles.choice, { borderColor: on ? c.primary : c.fieldBorder }]}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                      >
                        <Ionicons
                          name={on ? "radio-button-on" : "radio-button-off"}
                          size={20}
                          color={on ? c.primary : c.textMuted}
                        />
                        <View style={styles.texts}>
                          <Text style={[styles.name, { color: c.text }]}>{title}</Text>
                          <Text style={[styles.sub, { color: c.textMuted }]}>{hint}</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                  {!untracked ? (
                    <FormInput
                      label="Note (facultatif)"
                      value={note}
                      onChangeText={setNote}
                      placeholder="Ex. livraison du grossiste"
                      maxLength={LOT_NOTE_MAX}
                    />
                  ) : null}
                  <Pressable
                    onPress={() => void save()}
                    disabled={!canAdd}
                    style={[styles.primary, { backgroundColor: c.primary, opacity: canAdd ? 1 : 0.5 }]}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !canAdd, busy: busy === "add" }}
                  >
                    {busy === "add" ? (
                      <ActivityIndicator color={c.primaryForeground} />
                    ) : (
                      <Text style={[styles.primaryText, { color: c.primaryForeground }]}>Enregistrer le lot</Text>
                    )}
                  </Pressable>
                </View>
              ) : null}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  title: { fontSize: 24, fontWeight: "800" },
  lead: { fontSize: 13, marginTop: 2 },
  empty: { textAlign: "center", paddingVertical: 24 },
  card: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  cardHead: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4 },
  pad: { padding: 14 },
  row0: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  stockRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 6 },
  grow: { flex: 1, minWidth: 0 },
  lot: { paddingHorizontal: 14, paddingVertical: 12, gap: 3 },
  lotHead: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { fontSize: 11, fontWeight: "700" },
  split: { borderTopWidth: 1 },
  texts: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 14, fontWeight: "700" },
  sub: { fontSize: 12, lineHeight: 17 },
  tiny: { fontSize: 11 },
  section: { fontSize: 16, fontWeight: "800" },
  label: { fontSize: 12, fontWeight: "700" },
  buttons: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  small: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  smallText: { fontSize: 12, fontWeight: "700" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderRadius: 999, paddingHorizontal: 14, minHeight: 34, justifyContent: "center" },
  chipText: { fontSize: 12, fontWeight: "700" },
  choice: { flexDirection: "row", alignItems: "flex-start", gap: 10, borderWidth: 1, borderRadius: 12, padding: 10 },
  primary: { minHeight: 48, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  primaryText: { fontSize: 15, fontWeight: "800" },
});
