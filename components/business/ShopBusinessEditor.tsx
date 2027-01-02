import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BusinessFieldsForm } from "@/components/business/BusinessFieldsForm";
import { BusinessTypePicker } from "@/components/business/BusinessTypePicker";
import { CoverPicker } from "@/components/business/CoverPicker";
import { useFenetre } from "@/components/layout/Colonne";
import { DrawerActions } from "@/components/ui/Drawer";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { Modal } from "@/components/ui/Modal";
import { api, ApiError } from "@/src/api";
import {
  businessIcon,
  businessInfoErrors,
  infoForType,
  useBusinessTypes,
  type BusinessInfo,
  type ShopBusiness,
} from "@/src/business";
import { friendlyError } from "@/src/errors";
import { CATEGORY_GROUPS, categoryLabel } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

const GLYPHS = Ionicons.glyphMap as Record<string, number>;
const MAIN_CATEGORIES_MAX = 8;

/** Résumé du tiroir fermé. */
export function businessSummary(shop: ShopBusiness) {
  const parts = [shop.businessType?.label ?? "Type à préciser"];
  if (shop.mainCategories?.length) parts.push(shop.mainCategories.map(categoryLabel).join(", "));
  return parts.join(" · ");
}

/**
 * Type, informations propres au type, catégories et couverture d'une
 * boutique ouverte. Un type vérifié (pharmacie…) ne se choisit pas ici : il
 * se crée comme un nouveau Business. Vérifiées, ses réponses sont figées.
 */
export function ShopBusinessEditor({
  shop,
  onSaved,
}: {
  shop: ShopBusiness & { slug: string };
  onSaved: () => void | Promise<void>;
}) {
  const fenetre = useFenetre();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const typesQ = useBusinessTypes();
  const types = useMemo(() => typesQ.data ?? [], [typesQ.data]);
  const initialType = shop.businessType?.id ?? null;
  const initialInfo = shop.businessInfo ?? {};
  const initialCategories = shop.mainCategories ?? [];
  const initialCover = shop.coverUrl ?? null;
  const [typeId, setTypeId] = useState<string | null>(initialType);
  const [info, setInfo] = useState<BusinessInfo>(initialInfo);
  const [categories, setCategories] = useState<string[]>(initialCategories);
  const [cover, setCover] = useState<string | null>(initialCover);
  const [picking, setPicking] = useState(false);
  const [tried, setTried] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [mediaBusy, setMediaBusy] = useState(false);

  const type = types.find((item) => item.id === typeId) ?? null;
  // Type vérifié et validé : ses réponses ne changent plus sans l'équipe.
  const locked = Boolean(shop.businessType?.requiresVerification) && typeId === initialType;
  const fields = type?.fields ?? shop.businessType?.fields ?? [];
  const shownInfo = infoForType(fields, info);
  const errors = locked ? {} : { ...businessInfoErrors(fields, shownInfo), ...serverErrors };
  const typeChanged = typeId !== initialType;
  const infoChanged = JSON.stringify(shownInfo) !== JSON.stringify(infoForType(fields, initialInfo));
  const dirty =
    typeChanged ||
    (!locked && infoChanged) ||
    cover !== initialCover ||
    JSON.stringify(categories) !== JSON.stringify(initialCategories);

  function reset() {
    setTypeId(initialType);
    setInfo(initialInfo);
    setCategories(initialCategories);
    setCover(initialCover);
    setTried(false);
    setServerErrors({});
  }

  async function save() {
    setTried(true);
    if (Object.keys(errors).length) {
      showToast("Complète les champs obligatoires", "error");
      return;
    }
    setSaving(true);
    try {
      await api(`/api/shops/${encodeURIComponent(shop.slug)}`, {
        method: "PATCH",
        body: JSON.stringify({
          ...(typeChanged && typeId ? { businessTypeId: typeId } : {}),
          ...(!locked && (typeChanged || infoChanged) ? { businessInfo: shownInfo } : {}),
          mainCategories: categories,
          coverUrl: cover,
        }),
      });
      showToast("Business mis à jour", "success");
      await onSaved();
    } catch (cause) {
      const body = cause instanceof ApiError ? cause.body : {};
      if (body.fieldErrors && typeof body.fieldErrors === "object") setServerErrors(body.fieldErrors as Record<string, string>);
      showToast(friendlyError(cause, "Mise à jour impossible"), "error");
    } finally {
      setSaving(false);
    }
  }

  const toggleCategory = (id: string) => {
    const on = categories.includes(id);
    if (!on && categories.length >= MAIN_CATEGORIES_MAX) {
      showToast(`${MAIN_CATEGORIES_MAX} catégories au plus`, "error");
      return;
    }
    setCategories(on ? categories.filter((item) => item !== id) : [...categories, id]);
  };

  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, { color: c.text }]}>Type d’établissement</Text>
      <Pressable
        onPress={() => setPicking(true)}
        disabled={locked || saving}
        style={[styles.type, { backgroundColor: c.fieldBg, borderColor: c.fieldBorder }]}
        accessibilityRole="button"
        accessibilityLabel={`Type d’établissement : ${type?.label ?? "à préciser"}`}
      >
        <Ionicons name={businessIcon(type?.icon ?? shop.businessType?.icon, GLYPHS)} size={20} color={c.primary} />
        <Text style={[styles.typeText, { color: c.text }]} numberOfLines={1}>
          {type?.label ?? shop.businessType?.label ?? "À préciser"}
        </Text>
        {locked ? null : <Text style={[styles.change, { color: c.primary }]}>Changer</Text>}
      </Pressable>
      {locked ? (
        <View style={styles.lockRow}>
          <Ionicons name="shield-checkmark" size={14} color="#0A84FF" />
          <Text style={[styles.hint, { color: c.textMuted }]}>
            Vérifié par Kuetu Shop : contacte l’équipe pour changer ces informations.
          </Text>
        </View>
      ) : null}

      {fields.length ? (
        <BusinessFieldsForm
          fields={fields}
          value={shownInfo}
          onChange={(next) => {
            setServerErrors({});
            const kept = { ...info };
            for (const field of fields) delete kept[field.key];
            setInfo({ ...kept, ...next });
          }}
          errors={tried ? errors : serverErrors}
          disabled={locked || saving}
        />
      ) : null}

      <Text style={[styles.label, { color: c.text }]}>Catégories d’articles</Text>
      {CATEGORY_GROUPS.map((group) => (
        <View key={group.title} style={styles.chips}>
          {group.items.map((id) => {
            const on = categories.includes(id);
            return (
              <Pressable
                key={id}
                onPress={() => toggleCategory(id)}
                disabled={saving}
                style={[
                  styles.chip,
                  { borderColor: on ? c.primary : c.fieldBorder, backgroundColor: on ? c.primary : c.fieldBg },
                ]}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
              >
                <Text style={[styles.chipText, { color: on ? c.primaryForeground : c.text }]}>{categoryLabel(id)}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}

      <Text style={[styles.label, { color: c.text }]}>Image de couverture</Text>
      <CoverPicker url={cover} onChange={setCover} onBusy={setMediaBusy} disabled={saving} />

      <DrawerActions
        dirty={dirty}
        saving={saving}
        blocked={mediaBusy}
        label="Enregistrer"
        onCancel={reset}
        onSave={() => void save()}
      />

      <Modal visible={picking} animationType="slide" onRequestClose={() => setPicking(false)}>
        <View style={[styles.sheet, { backgroundColor: c.background, paddingTop: insets.top + 12 }, fenetre.marge(16)]}>
          <View style={styles.sheetHead}>
            <IconBackButton color={c.text} onPress={() => setPicking(false)} />
            <Text style={[styles.sheetTitle, { color: c.text }]}>Type d’établissement</Text>
          </View>
          <Text style={[styles.hint, { color: c.textMuted }]}>
            Pharmacie et autres établissements vérifiés : crée un nouveau Business, il sera contrôlé avant d’ouvrir.
          </Text>
          <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
            <BusinessTypePicker
              types={types.filter((item) => !item.requiresVerification || item.id === initialType)}
              loading={typesQ.isLoading}
              value={typeId}
              onPick={(picked) => {
                setTypeId(picked.id);
                setServerErrors({});
                setPicking(false);
              }}
            />
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  label: { fontWeight: "800", fontSize: 13 },
  hint: { flex: 1, fontSize: 12, lineHeight: 17 },
  type: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 50, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12 },
  typeText: { flex: 1, fontSize: 15, fontWeight: "700" },
  change: { fontSize: 13, fontWeight: "800" },
  lockRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 36, borderRadius: 18, borderWidth: 1, paddingHorizontal: 12, justifyContent: "center" },
  chipText: { fontSize: 13, fontWeight: "700", textAlign: "center" },
  sheet: { flex: 1, paddingHorizontal: 16, gap: 10 },
  sheetHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  sheetTitle: { flex: 1, fontSize: 20, fontWeight: "800" },
});
