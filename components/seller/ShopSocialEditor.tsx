import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { DrawerActions } from "@/components/ui/Drawer";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import {
  shopSocialPayload,
  socialError,
  SOCIALS,
  type ShopSocialLinks,
  type SocialKind,
} from "@/src/shop-social";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type Draft = Record<SocialKind, string>;

function draftOf(shop: ShopSocialLinks): Draft {
  return {
    tiktok: shop.tiktokUrl?.trim() ?? "",
    instagram: shop.instagramUrl?.trim() ?? "",
    facebook: shop.facebookUrl?.trim() ?? "",
    x: shop.xUrl?.trim() ?? "",
  };
}

/** Résumé du tiroir fermé : les réseaux déjà remplis. */
export function socialSummary(shop: ShopSocialLinks) {
  const filled = SOCIALS.filter((item) => shop[item.field]?.trim());
  return filled.length
    ? filled.map((item) => item.label).join(", ")
    : "Aucun lien ajouté";
}

export function ShopSocialEditor({
  shop,
  onSaved,
}: {
  shop: ShopSocialLinks & { slug: string };
  onSaved: () => void | Promise<void>;
}) {
  const c = useColors();
  const initial = draftOf(shop);
  const [draft, setDraft] = useState<Draft>(initial);
  const [errors, setErrors] = useState<Partial<Draft>>({});
  const [saving, setSaving] = useState(false);
  const dirty = SOCIALS.some(({ kind }) => draft[kind].trim() !== initial[kind]);

  async function save() {
    const found: Partial<Draft> = {};
    for (const { kind } of SOCIALS) {
      const error = socialError(kind, draft[kind]);
      if (error) found[kind] = error;
    }
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    try {
      const payload = shopSocialPayload(draft);
      const { shop: saved } = await api<{ shop?: ShopSocialLinks }>(
        `/api/shops/${encodeURIComponent(shop.slug)}`,
        { method: "PATCH", body: JSON.stringify(payload) },
      );
      // Le serveur ignore sans erreur un lien qu'il ne reconnaît pas.
      const refused = SOCIALS.filter(
        ({ field }) => saved && payload[field] && !saved[field],
      );
      if (refused.length) {
        setErrors(
          Object.fromEntries(
            refused.map(({ kind }) => [kind, "Lien non reconnu : essaie avec @compte"]),
          ),
        );
        return;
      }
      showToast("Réseaux sociaux enregistrés", "success");
      await onSaved();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Réseaux non enregistrés",
        "error",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {SOCIALS.map(({ kind, label, icon, example }) => (
        <View key={kind} style={styles.cell}>
          <View style={[styles.box, errors[kind] ? styles.boxError : null]}>
            <Ionicons name={icon} size={18} color={c.text} />
            <TextInput
              value={draft[kind]}
              onChangeText={(text) => {
                setDraft((prev) => ({ ...prev, [kind]: text }));
                setErrors((prev) => ({ ...prev, [kind]: undefined }));
              }}
              placeholder={`${label} : ${example}`}
              placeholderTextColor={c.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={200}
              style={[styles.input, { color: c.text }]}
              accessibilityLabel={label}
            />
          </View>
          {errors[kind] ? <Text style={styles.error}>{errors[kind]}</Text> : null}
        </View>
      ))}
      <DrawerActions
        dirty={dirty}
        saving={saving}
        label="Enregistrer les réseaux sociaux"
        onCancel={() => {
          setDraft(initial);
          setErrors({});
        }}
        onSave={() => void save()}
      />
    </>
  );
}

const styles = StyleSheet.create({
  cell: { gap: 4 },
  box: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 48,
    borderRadius: 12,
    paddingLeft: 12,
    borderWidth: 1,
    borderColor: "transparent",
    backgroundColor: "rgba(127,127,140,0.12)",
  },
  boxError: { borderColor: "#FF453A" },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 46,
    paddingRight: 12,
    paddingVertical: 8,
    fontSize: 15,
  },
  error: { color: "#FF453A", fontSize: 12 },
});
