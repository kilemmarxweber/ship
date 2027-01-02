import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { useMemo, useState } from "react";
import {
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
import { ShipButton } from "@/components/ui/ShipButton";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { formatMoneyShort } from "@/src/format";
import { useChanged, useGuardedClose } from "@/src/nav/back";
import {
  etaInputIso,
  formatEtaInput,
  type OfferOptions,
  type ShipDealMode,
} from "@/src/shipdeal";
import { BRAND, HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type Props = {
  open: boolean;
  onClose: () => void;
  conversationId: string;
  productId: string;
  publicPriceCents: number;
  currency?: string;
  /** Variantes du produit et accès précommande (réponse de la conversation). */
  offerOptions?: OfferOptions | null;
  onCreated?: () => void;
};

const EXPIRY_CHOICES = [
  { hours: 24, label: "24 h" },
  { hours: 48, label: "48 h" },
  { hours: 72, label: "3 jours" },
  { hours: 168, label: "7 jours" },
] as const;

/** Texte de consigne ShipDeal, selon le type d'offre. */
const RULES: Record<ShipDealMode, string[]> = {
  IN_STOCK: [
    "Le prix négocié ne dépasse jamais le prix public.",
    "Offre personnelle : seul ce client peut la payer, dans Kuetu Shop.",
    "Payée, elle devient une commande normale : argent bloqué jusqu'à la remise, QR de remise, commission.",
  ],
  PREORDER: [
    "Réservé aux Business vérifiés : vendez un produit pas encore en stock.",
    "Le client paie maintenant : le prix net (commission déduite) arrive tout de suite sur votre portefeuille pour préparer la commande.",
    "Annulation ou produit introuvable : le client est remboursé en entier et ce montant est repris sur votre portefeuille. Gardez-le disponible.",
    "La date est une estimation, pas une garantie : prévenez le client en cas de retard.",
    "Pas de livraison à l'avance : les frais sont calculés quand le colis est prêt et payés à part.",
    "Suivez approvisionnement, réception et colis prêts dans Business > Précommandes.",
  ],
};

function parseCents(text: string) {
  const value = Number(text.replace(",", ".").trim());
  return Number.isFinite(value) ? Math.round(value * 100) : NaN;
}

export function ShipDealComposer({
  open,
  onClose,
  conversationId,
  productId,
  publicPriceCents,
  currency = "USD",
  offerOptions,
  onCreated,
}: Props) {
  const fenetre = useFenetre();
  const insets = useSafeAreaInsets();
  const c = useColors();
  const colors = offerOptions?.colors ?? [];
  const sizes = offerOptions?.sizes ?? [];
  const access = offerOptions?.preorder;
  const canPreorder = Boolean(access?.canPreorder);
  const outOfStock = offerOptions != null && offerOptions.stock < 1;

  // Produit épuisé et boutique autorisée : la précommande est proposée
  // d'office ; le choix du vendeur l'emporte ensuite.
  const [modeChoice, setMode] = useState<ShipDealMode | null>(null);
  const mode: ShipDealMode =
    modeChoice ?? (outOfStock && canPreorder ? "PREORDER" : "IN_STOCK");
  const [negotiated, setNegotiated] = useState(
    String(Math.round(publicPriceCents * 0.85) / 100),
  );
  const [quantity, setQuantity] = useState("1");
  const [shipping, setShipping] = useState("0");
  const [color, setColor] = useState<string | null>(null);
  const [size, setSize] = useState<string | null>(null);
  const [eta, setEta] = useState("");
  const [note, setNote] = useState("");
  const [expiresHours, setExpiresHours] = useState(48);
  const [busy, setBusy] = useState(false);
  // Erreur affichée dans le formulaire : un toast resterait caché sous la fenêtre.
  const [error, setError] = useState<string | null>(null);

  const close = useGuardedClose(onClose, {
    dirty: useChanged([negotiated, quantity, shipping, color, size, eta, note], String(open)),
    busy,
  });

  const preorder = mode === "PREORDER";
  const negotiatedCents = parseCents(negotiated);
  const qty = Math.max(1, Math.floor(Number(quantity) || 1));
  const shippingCents = preorder ? 0 : Math.max(0, parseCents(shipping) || 0);
  const etaIso = preorder ? etaInputIso(eta) : null;
  const etaComplete = eta.length === 10;

  const preview = useMemo(() => {
    if (!Number.isFinite(negotiatedCents) || negotiatedCents < 0) return null;
    if (negotiatedCents > publicPriceCents) return null;
    const discountPercent =
      publicPriceCents === 0
        ? 0
        : Number(
            (((publicPriceCents - negotiatedCents) / publicPriceCents) * 100).toFixed(1),
          );
    return {
      unitDiscountCents: publicPriceCents - negotiatedCents,
      discountPercent,
      productCents: negotiatedCents * qty,
      totalCents: negotiatedCents * qty + shippingCents,
    };
  }, [negotiatedCents, publicPriceCents, qty, shippingCents]);

  const missing: string | null = !preview
    ? "Le prix négocié doit être inférieur ou égal au prix public."
    : preorder && colors.length > 0 && !color
      ? "Choisis la couleur commandée."
      : preorder && sizes.length > 0 && !size
        ? "Choisis la taille commandée."
        : preorder && !etaIso
          ? etaComplete
            ? "Date invalide : choisis un jour après aujourd'hui, dans les 12 mois."
            : "Indique la date de disponibilité estimée."
          : !preorder && outOfStock
            ? "Stock à 0 : mets à jour le stock du produit ou envoie une précommande."
            : null;

  async function submit() {
    if (missing || !preview) {
      setError(missing ?? "Offre incomplète");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const expiresAt = new Date(Date.now() + expiresHours * 3600_000).toISOString();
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
          ...(preorder
            ? {
                mode: "PREORDER",
                optionColor: color,
                optionSize: size,
                estimatedReadyAt: etaIso,
              }
            : {}),
        }),
      });
      showToast(preorder ? "Précommande envoyée" : "ShopDeal envoyé", "success");
      onCreated?.();
      onClose();
    } catch (cause) {
      setError(friendlyError(cause, "Création impossible"));
    } finally {
      setBusy(false);
    }
  }

  const field = [
    styles.input,
    { backgroundColor: c.card, color: c.text, borderColor: HAIRLINE },
  ];

  return (
    <Modal visible={open} animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView
        style={[styles.wrap, { backgroundColor: c.background, paddingTop: insets.top + 8 }, fenetre.marge(0)]}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.top}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: c.text }]}>Faire une offre</Text>
            <Text style={[styles.subtitle, { color: c.textMuted }]}>
              Prix public {formatMoneyShort(publicPriceCents, currency)}
            </Text>
          </View>
          <Pressable
            onPress={close}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Fermer"
            style={[styles.close, { backgroundColor: c.card }]}
          >
            <Ionicons name="close" size={20} color={c.text} />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={[styles.label, { color: c.textMuted }]}>Type d’offre</Text>
          <View style={[styles.segment, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
            {(
              [
                ["IN_STOCK", "En stock", "cube-outline"],
                ["PREORDER", "Précommande", "time-outline"],
              ] as const
            ).map(([key, label, icon]) => {
              const on = mode === key;
              const locked = key === "PREORDER" && !canPreorder;
              return (
                <Pressable
                  key={key}
                  onPress={() => {
                    if (locked) {
                      setError(
                        access?.message ??
                          "La précommande est réservée aux Business vérifiés",
                      );
                      return;
                    }
                    setError(null);
                    setMode(key);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on, disabled: locked }}
                  style={[
                    styles.segmentItem,
                    on && { backgroundColor: preorder ? BRAND.orange : BRAND.green },
                  ]}
                >
                  <Ionicons
                    name={locked ? "lock-closed" : icon}
                    size={15}
                    color={on ? "#000" : c.textMuted}
                  />
                  <Text
                    style={[
                      styles.segmentText,
                      { color: on ? "#000" : locked ? c.textMuted : c.text },
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {!canPreorder && access ? (
            <View style={[styles.notice, { borderColor: HAIRLINE, backgroundColor: c.card }]}>
              <Ionicons name="shield-checkmark-outline" size={16} color={c.textMuted} />
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={[styles.noticeText, { color: c.textMuted }]}>
                  {access.message ?? "La précommande est réservée aux Business vérifiés."}
                </Text>
                {access.block === "SHOP_NOT_VERIFIED" ? (
                  <Pressable
                    onPress={() => {
                      onClose();
                      router.push("/kyc" as Href);
                    }}
                    accessibilityRole="link"
                  >
                    <Text style={styles.link}>Faire vérifier mon Business</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}

          <View style={styles.row2}>
            <View style={{ flex: 1.4 }}>
              <Text style={[styles.label, { color: c.textMuted }]}>Prix négocié (unité)</Text>
              <TextInput
                style={field}
                keyboardType="decimal-pad"
                value={negotiated}
                onChangeText={setNegotiated}
                placeholderTextColor={c.textMuted}
                accessibilityLabel="Prix négocié par unité"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.label, { color: c.textMuted }]}>Quantité</Text>
              <TextInput
                style={field}
                keyboardType="number-pad"
                value={quantity}
                onChangeText={(text) => setQuantity(text.replace(/\D/g, "").slice(0, 4))}
                placeholderTextColor={c.textMuted}
                accessibilityLabel="Quantité"
              />
            </View>
          </View>

          {preorder ? (
            <>
              {colors.length > 0 ? (
                <OptionChips
                  label="Couleur"
                  options={colors}
                  value={color}
                  onChange={setColor}
                />
              ) : null}
              {sizes.length > 0 ? (
                <OptionChips label="Taille" options={sizes} value={size} onChange={setSize} />
              ) : null}
              <Text style={[styles.label, { color: c.textMuted }]}>
                Disponibilité estimée (JJ/MM/AAAA)
              </Text>
              <TextInput
                style={field}
                keyboardType="number-pad"
                value={eta}
                onChangeText={(text) => setEta(formatEtaInput(text))}
                placeholder="JJ/MM/AAAA"
                placeholderTextColor={c.textMuted}
                maxLength={10}
                accessibilityLabel="Date de disponibilité estimée"
              />
              <Text style={[styles.help, { color: c.textMuted }]}>
                Affichée au client comme une estimation, jamais comme une garantie.
              </Text>
            </>
          ) : (
            <>
              <Text style={[styles.label, { color: c.textMuted }]}>Livraison (facultatif)</Text>
              <TextInput
                style={field}
                keyboardType="decimal-pad"
                value={shipping}
                onChangeText={setShipping}
                placeholderTextColor={c.textMuted}
                accessibilityLabel="Frais de livraison"
              />
            </>
          )}

          <Text style={[styles.label, { color: c.textMuted }]}>Offre valable</Text>
          <View style={styles.chips}>
            {EXPIRY_CHOICES.map((choice) => {
              const on = expiresHours === choice.hours;
              return (
                <Pressable
                  key={choice.hours}
                  onPress={() => setExpiresHours(choice.hours)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={[
                    styles.chip,
                    { borderColor: on ? BRAND.green : HAIRLINE, backgroundColor: c.card },
                  ]}
                >
                  <Text style={[styles.chipText, { color: on ? BRAND.green : c.text }]}>
                    {choice.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.label, { color: c.textMuted }]}>Message au client</Text>
          <TextInput
            style={[...field, styles.area]}
            multiline
            value={note}
            onChangeText={setNote}
            placeholder="Facultatif"
            placeholderTextColor={c.textMuted}
            maxLength={1000}
          />

          {preview ? (
            <View
              style={[
                styles.preview,
                { borderColor: preorder ? BRAND.orange : BRAND.green, backgroundColor: c.card },
              ]}
            >
              <PreviewLine
                label="Réduction"
                value={`–${formatMoneyShort(preview.unitDiscountCents, currency)} / unité (${preview.discountPercent} %)`}
                accent
              />
              {preorder ? (
                <>
                  <PreviewLine
                    label="Payé maintenant"
                    value={formatMoneyShort(preview.productCents, currency)}
                    strong
                  />
                  <PreviewLine label="Livraison" value="calculée quand le colis est prêt" />
                </>
              ) : (
                <PreviewLine
                  label="Total client"
                  value={formatMoneyShort(preview.totalCents, currency)}
                  strong
                />
              )}
            </View>
          ) : null}

          <View style={[styles.rules, { borderColor: HAIRLINE }]}>
            <Text style={[styles.rulesTitle, { color: c.text }]}>
              {preorder ? "Consignes · précommande ShopDeal" : "Consignes · ShopDeal"}
            </Text>
            {RULES[mode].map((rule) => (
              <View key={rule} style={styles.ruleRow}>
                <Text style={[styles.ruleDot, { color: preorder ? BRAND.orange : BRAND.green }]}>
                  •
                </Text>
                <Text style={[styles.ruleText, { color: c.textMuted }]}>{rule}</Text>
              </View>
            ))}
          </View>
        </ScrollView>

        <View
          style={[
            styles.footer,
            { paddingBottom: insets.bottom + 12, borderTopColor: HAIRLINE },
          ]}
        >
          {error ? (
            <Text style={[styles.missing, styles.error]} accessibilityRole="alert">
              {error}
            </Text>
          ) : missing ? (
            <Text style={[styles.missing, { color: c.textMuted }]}>{missing}</Text>
          ) : null}
          <ShipButton
            label={preorder ? "Envoyer la précommande" : "Envoyer l’offre"}
            variant={preorder ? "orange" : "green"}
            icon="paper-plane"
            busy={busy}
            disabled={Boolean(missing)}
            onPress={() => void submit()}
          />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function OptionChips({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: string | null;
  onChange: (value: string) => void;
}) {
  const c = useColors();
  return (
    <>
      <Text style={[styles.label, { color: c.textMuted }]}>{label}</Text>
      <View style={styles.chips}>
        {options.map((option) => {
          const on = value === option;
          return (
            <Pressable
              key={option}
              onPress={() => onChange(option)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={[
                styles.chip,
                { borderColor: on ? BRAND.orange : HAIRLINE, backgroundColor: c.card },
              ]}
            >
              <Text style={[styles.chipText, { color: on ? BRAND.orange : c.text }]}>
                {option}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

function PreviewLine({
  label,
  value,
  accent,
  strong,
}: {
  label: string;
  value: string;
  accent?: boolean;
  strong?: boolean;
}) {
  const c = useColors();
  return (
    <View style={styles.previewRow}>
      <Text style={[styles.previewLabel, { color: c.textMuted }]}>{label}</Text>
      <Text
        style={[
          strong ? styles.previewStrong : styles.previewValue,
          { color: accent ? c.emerald : c.text },
        ]}
        numberOfLines={2}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  top: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    marginBottom: 4,
  },
  title: { fontSize: 20, fontWeight: "800" },
  subtitle: { fontSize: 13, marginTop: 2 },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  body: { padding: 16, gap: 6, paddingBottom: 32 },
  label: { fontSize: 12, fontWeight: "600", marginTop: 10 },
  help: { fontSize: 12, marginTop: 2 },
  segment: {
    flexDirection: "row",
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 40,
    borderRadius: 10,
  },
  segmentText: { fontWeight: "800", fontSize: 14 },
  notice: {
    flexDirection: "row",
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    marginTop: 6,
  },
  noticeText: { fontSize: 12, lineHeight: 17 },
  link: { color: BRAND.orange, fontWeight: "800", fontSize: 13 },
  row2: { flexDirection: "row", gap: 10 },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  area: { minHeight: 76, textAlignVertical: "top" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    minHeight: 36,
    justifyContent: "center",
  },
  chipText: { fontWeight: "700", fontSize: 13 },
  preview: {
    marginTop: 14,
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 12,
    gap: 6,
  },
  previewRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  previewLabel: { fontSize: 13 },
  previewValue: { fontSize: 13, fontWeight: "700", flexShrink: 1, textAlign: "right" },
  previewStrong: { fontSize: 20, fontWeight: "800" },
  rules: {
    marginTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    gap: 6,
  },
  rulesTitle: { fontSize: 13, fontWeight: "800", marginBottom: 2 },
  ruleRow: { flexDirection: "row", gap: 6 },
  ruleDot: { fontSize: 13, fontWeight: "900", lineHeight: 18 },
  ruleText: { flex: 1, fontSize: 12.5, lineHeight: 18 },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  missing: { fontSize: 12, textAlign: "center" },
  error: { color: "#FF4D4F", fontWeight: "700" },
});
