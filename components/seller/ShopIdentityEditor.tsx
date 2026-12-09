import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { MediaStrip } from "@/components/publish/MediaStrip";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

export type ShopIdentity = {
  id: string;
  slug: string;
  name: string;
  logoUrl?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
};

type Draft = { logo: string[]; name: string; phone: string; email: string };

function draftOf(shop: ShopIdentity): Draft {
  return {
    logo: shop.logoUrl ? [shop.logoUrl] : [],
    name: shop.name,
    phone: shop.contactPhone ?? "",
    email: shop.contactEmail ?? "",
  };
}

/**
 * Nom, logo (avatar) et contacts d'une boutique. Réservé au vendeur de la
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
  const [mediaBusy, setMediaBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  const initial = draftOf(shop);
  const dirty =
    draft.name.trim() !== initial.name ||
    draft.phone.trim() !== initial.phone ||
    draft.email.trim() !== initial.email ||
    (draft.logo[0] ?? "") !== (initial.logo[0] ?? "");

  async function save() {
    const name = draft.name.trim();
    if (name.length < 2) {
      showToast("Nom de boutique trop court", "error");
      return;
    }
    const email = draft.email.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showToast("E-mail invalide", "error");
      return;
    }
    setSaving(true);
    try {
      await api(`/api/shops/${encodeURIComponent(shop.slug)}`, {
        method: "PATCH",
        body: JSON.stringify({
          name,
          logoUrl: draft.logo[0] ?? null,
          contactPhone: draft.phone.trim() || null,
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

  const input = [
    styles.input,
    { color: c.text, backgroundColor: "rgba(127,127,140,0.12)" },
  ];

  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, { color: c.textMuted }]}>
        Identité et contact
      </Text>
      <MediaStrip
        urls={draft.logo}
        onChange={(next) =>
          setDraft((prev) => ({ ...prev, logo: next.slice(0, 1) }))
        }
        max={1}
        kind="images"
        variant="avatar"
        busy={mediaBusy}
        setBusy={setMediaBusy}
      />
      <TextInput
        value={draft.name}
        onChangeText={(name) => setDraft((prev) => ({ ...prev, name }))}
        placeholder="Nom de la boutique"
        placeholderTextColor={c.textMuted}
        maxLength={80}
        style={input}
        accessibilityLabel="Nom de la boutique"
      />
      <TextInput
        value={draft.phone}
        onChangeText={(phone) => setDraft((prev) => ({ ...prev, phone }))}
        placeholder="Téléphone / WhatsApp (+243…)"
        placeholderTextColor={c.textMuted}
        keyboardType="phone-pad"
        autoComplete="tel"
        maxLength={32}
        style={input}
        accessibilityLabel="Téléphone de la boutique"
      />
      <TextInput
        value={draft.email}
        onChangeText={(email) => setDraft((prev) => ({ ...prev, email }))}
        placeholder="E-mail de contact"
        placeholderTextColor={c.textMuted}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        maxLength={160}
        style={input}
        accessibilityLabel="E-mail de la boutique"
      />
      <Pressable
        disabled={!dirty || saving || mediaBusy}
        onPress={() => void save()}
        style={[
          styles.save,
          { backgroundColor: c.primary },
          (!dirty || saving || mediaBusy) && { opacity: 0.5 },
        ]}
        accessibilityRole="button"
      >
        <Text style={[styles.saveText, { color: c.primaryForeground }]}>
          {saving ? "…" : "Enregistrer l’identité"}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  label: { fontSize: 11, fontWeight: "700", marginTop: 4 },
  input: {
    minHeight: 44,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  save: {
    minHeight: 42,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  saveText: { fontWeight: "800", fontSize: 13 },
});
