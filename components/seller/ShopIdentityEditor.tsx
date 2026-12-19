import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { DrawerActions } from "@/components/ui/Drawer";
import { PhoneField } from "@/components/ui/PhoneField";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { isValidContactPhone } from "@/src/phone";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

export type ShopIdentity = {
  slug: string;
  name: string;
  logoUrl?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
};

type Draft = { name: string; phone: string; email: string };

function draftOf(shop: ShopIdentity): Draft {
  return {
    name: shop.name,
    phone: shop.contactPhone ?? "",
    email: shop.contactEmail ?? "",
  };
}

/**
 * Nom et contacts d'une boutique (le logo est dans l'en-tête : `LogoPicker`,
 * enregistré dès qu'il est choisi). Réservé au vendeur de la
 * boutique ou à l'owner plateforme (le serveur vérifie l'accès).
 */
export function ShopIdentityEditor({
  shop,
  onSaved,
}: {
  shop: ShopIdentity;
  onSaved: () => void | Promise<void>;
}) {
  const c = useColors();
  const [draft, setDraft] = useState<Draft>(() => draftOf(shop));
  const [saving, setSaving] = useState(false);
  /** Formulaire envoyé : les erreurs s'affichent sous les champs. */
  const [sent, setSent] = useState(false);

  const initial = draftOf(shop);
  const dirty =
    draft.name.trim() !== initial.name ||
    draft.phone.trim() !== initial.phone ||
    draft.email.trim() !== initial.email;

  const name = draft.name.trim();
  const phone = draft.phone.trim();
  const email = draft.email.trim();
  const nameBad = name.length < 2;
  // Un ancien numéro non modifié ne bloque pas le reste du formulaire.
  const phoneBad =
    phone !== "" && phone !== initial.phone && !isValidContactPhone(phone);
  const emailBad = email !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  async function save() {
    setSent(true);
    if (nameBad || phoneBad || emailBad) return;
    setSaving(true);
    try {
      await api(`/api/shops/${encodeURIComponent(shop.slug)}`, {
        method: "PATCH",
        body: JSON.stringify({
          name,
          contactPhone: phone || null,
          contactEmail: email || null,
        }),
      });
      showToast("Boutique mise à jour", "success");
      await onSaved();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Modification impossible",
        "error",
      );
    } finally {
      setSaving(false);
    }
  }

  const input = (bad: boolean) => [
    styles.input,
    { color: c.text },
    sent && bad && styles.inputError,
  ];
  const label = (text: string, required = false) => (
    <Text style={[styles.label, { color: c.text }]}>
      {text}
      {required ? <Text style={styles.star}> *</Text> : null}
    </Text>
  );
  const error = (bad: boolean, text: string) =>
    sent && bad ? <Text style={styles.error}>{text}</Text> : null;

  return (
    <>
      <View style={styles.cell}>
        {label("Nom business", true)}
        <TextInput
          value={draft.name}
          onChangeText={(next) => setDraft((prev) => ({ ...prev, name: next }))}
          placeholder="Ex. Maison Amina"
          placeholderTextColor={c.textMuted}
          maxLength={80}
          style={input(nameBad)}
          accessibilityLabel="Nom business"
        />
        {error(nameBad, "Donne un nom d’au moins 2 lettres")}
      </View>
      <View style={styles.cell}>
        {label("Téléphone / WhatsApp")}
        <PhoneField
          value={draft.phone}
          onChange={(next) => setDraft((prev) => ({ ...prev, phone: next }))}
          palette={c}
        />
        {error(phoneBad, "Numéro incomplet")}
      </View>
      <View style={styles.cell}>
        {label("E-mail de contact")}
        <TextInput
          value={draft.email}
          onChangeText={(next) => setDraft((prev) => ({ ...prev, email: next }))}
          placeholder="Ex. contact@boutique.cd"
          placeholderTextColor={c.textMuted}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          maxLength={160}
          style={input(emailBad)}
          accessibilityLabel="E-mail de la boutique"
        />
        {error(emailBad, "E-mail invalide")}
      </View>
      <DrawerActions
        dirty={dirty}
        saving={saving}
        label="Enregistrer l’identité"
        onCancel={() => {
          setDraft(initial);
          setSent(false);
        }}
        onSave={() => void save()}
      />
    </>
  );
}

const styles = StyleSheet.create({
  cell: { gap: 6 },
  label: { fontSize: 13, fontWeight: "700" },
  star: { color: "#FF453A" },
  input: {
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 15,
    borderWidth: 1,
    borderColor: "transparent",
    backgroundColor: "rgba(127,127,140,0.12)",
  },
  inputError: { borderColor: "#FF453A" },
  error: { color: "#FF453A", fontSize: 12 },
});
