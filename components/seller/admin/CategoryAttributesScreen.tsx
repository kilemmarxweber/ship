import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { AttributeFields, type AttributeLook } from "@/components/publish/AttributeFields";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { Modal } from "@/components/ui/Modal";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { initialDraft, type AttributeDraft, type AttributeField, type CategorySchema } from "@/src/product-attributes";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type AdminCategory = {
  category: string;
  label: string;
  schema: CategorySchema;
  products: number;
  withAttributes: number;
};

type Draft = {
  category: string;
  label: string;
  version: number;
  colors: boolean;
  sizesOn: boolean;
  sizeLabel: string;
  sizeOne: string;
  presets: string;
  custom: boolean;
  dimension: boolean;
  fields: string;
};

function draftOf(item: AdminCategory): Draft {
  const { schema } = item;
  return {
    category: item.category,
    label: item.label,
    version: schema.version,
    colors: schema.colors,
    sizesOn: Boolean(schema.sizes),
    sizeLabel: schema.sizes?.label ?? "Tailles",
    sizeOne: schema.sizes?.one ?? "Taille",
    presets: (schema.sizes?.presets ?? []).join(", "),
    custom: schema.sizes?.custom ?? true,
    dimension: Boolean(schema.sizes?.dimension),
    fields: JSON.stringify(schema.fields, null, 2),
  };
}

function parseFields(text: string): AttributeField[] | null {
  try {
    const value: unknown = JSON.parse(text || "[]");
    return Array.isArray(value) ? (value as AttributeField[]) : null;
  } catch {
    return null;
  }
}

/**
 * Admin « Attributs des articles » : ce que le formulaire de vente demande
 * selon la catégorie. Chaque enregistrement crée une version ; les articles
 * déjà remplis gardent la leur.
 */
export function CategoryAttributesScreen() {
  const fenetre = useFenetre();
  const insets = useSafeAreaInsets();
  const c = useColors();
  const queryClient = useQueryClient();
  const token = useSession((state) => state.token);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [preview, setPreview] = useState<AttributeDraft>({});
  const [saving, setSaving] = useState(false);
  const list = useQuery({
    queryKey: ["admin-category-attributes", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<{ categories?: AdminCategory[] }>("/api/admin/category-attributes"),
  });
  const categories = list.data?.categories ?? [];
  const previewFields = useMemo(() => (editing ? parseFields(editing.fields) : null), [editing]);
  const look: AttributeLook = {
    text: c.text,
    muted: c.textMuted,
    border: c.fieldBorder,
    fieldBg: c.fieldBg,
    accent: c.primary,
    accentSoft: `${c.primary}22`,
    onAccent: c.primaryForeground,
  };

  function open(item: AdminCategory) {
    setEditing(draftOf(item));
    setPreview(initialDraft(item.schema.fields));
  }

  async function save() {
    if (!editing) return;
    const fields = parseFields(editing.fields);
    if (!fields) {
      showToast("Champs : JSON invalide (une liste [ … ] est attendue)", "error");
      return;
    }
    const payload = {
      fields,
      colors: editing.colors,
      sizes: editing.sizesOn
        ? {
            label: editing.sizeLabel.trim(),
            one: editing.sizeOne.trim(),
            presets: editing.presets
              .split(",")
              .map((item) => item.trim())
              .filter(Boolean),
            custom: editing.custom,
            ...(editing.dimension ? { dimension: true } : {}),
          }
        : null,
    };
    setSaving(true);
    try {
      const result = await api<{ changed?: boolean; schema?: CategorySchema }>(
        `/api/admin/category-attributes/${encodeURIComponent(editing.category)}`,
        { method: "PUT", body: JSON.stringify(payload) },
      );
      showToast(
        result.changed ? `Version ${result.schema?.version ?? ""} enregistrée` : "Rien n’a changé",
        "success",
      );
      setEditing(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-category-attributes"] }),
        queryClient.invalidateQueries({ queryKey: ["category-attributes"] }),
      ]);
    } catch (cause) {
      showToast(friendlyError(cause, "Attributs impossibles à enregistrer"), "error");
    } finally {
      setSaving(false);
    }
  }

  const toggle = (key: "colors" | "sizesOn" | "custom" | "dimension", label: string, hint?: string) =>
    editing ? (
      <View style={styles.switchRow}>
        <View style={styles.fill}>
          <Text style={[styles.label, { color: c.text }]}>{label}</Text>
          {hint ? <Text style={[styles.small, { color: c.textMuted }]}>{hint}</Text> : null}
        </View>
        <Switch value={editing[key]} onValueChange={(value) => setEditing({ ...editing, [key]: value })} />
      </View>
    ) : null;

  const input = [styles.input, { color: c.text, backgroundColor: c.fieldBg, borderColor: c.fieldBorder }];

  return (
    <View style={[styles.fill, { backgroundColor: c.background }]}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32, paddingHorizontal: 16, gap: 12 }}
        keyboardShouldPersistTaps="handled"
      >
        <IconBackButton color={c.text} />
        <Text style={[styles.title, { color: c.text }]}>Attributs des articles</Text>
        <Text style={[styles.lead, { color: c.textMuted }]}>
          Ce que le formulaire de vente demande selon la catégorie. Une modification vaut pour les prochains articles ;
          ceux déjà remplis gardent leurs libellés.
        </Text>
        {list.isLoading ? <ActivityIndicator color={c.primary} /> : null}
        {list.isError ? (
          <Text style={[styles.empty, { color: c.textMuted }]}>{friendlyError(list.error, "Liste indisponible")}</Text>
        ) : null}
        {categories.map((item) => (
          <Pressable
            key={item.category}
            onPress={() => open(item)}
            style={[styles.row, { backgroundColor: c.card, borderColor: c.cardBorder }]}
            accessibilityRole="button"
            accessibilityLabel={`Modifier ${item.label}`}
          >
            <View style={styles.fill}>
              <Text style={[styles.label, { color: c.text }]}>{item.label}</Text>
              <Text style={[styles.small, { color: c.textMuted }]}>
                {[
                  item.schema.version ? `Version ${item.schema.version}` : "Aucune version",
                  `${item.schema.fields.length} champ${item.schema.fields.length > 1 ? "s" : ""}`,
                  item.schema.sizes ? item.schema.sizes.label : "Sans tailles",
                  item.schema.colors ? "Couleurs" : "Sans couleurs",
                ].join(" · ")}
              </Text>
              <Text style={[styles.small, { color: c.textMuted }]}>
                {item.products} article{item.products > 1 ? "s" : ""} · {item.withAttributes} avec ce système
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
          </Pressable>
        ))}
      </ScrollView>

      <Modal visible={editing !== null} animationType="slide" onRequestClose={() => setEditing(null)}>
        {editing ? (
          <View style={[styles.fill, { backgroundColor: c.background }]}>
            <ScrollView
              contentContainerStyle={[{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32, paddingHorizontal: 16, gap: 12 }, fenetre.marge(16)]}
              keyboardShouldPersistTaps="handled"
            >
              <IconBackButton color={c.text} onPress={() => setEditing(null)} />
              <Text style={[styles.title, { color: c.text }]}>{editing.label}</Text>
              <Text style={[styles.small, { color: c.textMuted }]}>
                {editing.version ? `Version en cours : ${editing.version}` : "Pas encore de version"}
              </Text>

              {toggle("colors", "Proposer les couleurs")}
              {toggle("sizesOn", "Proposer des tailles", "Tailles, pointures ou dimensions que l’acheteur choisit.")}
              {editing.sizesOn ? (
                <View style={styles.group}>
                  <Text style={[styles.label, { color: c.text }]}>Titre côté vendeur (pluriel)</Text>
                  <TextInput
                    value={editing.sizeLabel}
                    onChangeText={(sizeLabel) => setEditing({ ...editing, sizeLabel })}
                    maxLength={30}
                    placeholder="Pointures"
                    placeholderTextColor={c.textMuted}
                    style={input}
                  />
                  <Text style={[styles.label, { color: c.text }]}>Titre côté acheteur (singulier)</Text>
                  <TextInput
                    value={editing.sizeOne}
                    onChangeText={(sizeOne) => setEditing({ ...editing, sizeOne })}
                    maxLength={30}
                    placeholder="Pointure"
                    placeholderTextColor={c.textMuted}
                    style={input}
                  />
                  <Text style={[styles.label, { color: c.text }]}>Propositions (séparées par des virgules)</Text>
                  <TextInput
                    value={editing.presets}
                    onChangeText={(presets) => setEditing({ ...editing, presets })}
                    multiline
                    placeholder="36, 37, 38"
                    placeholderTextColor={c.textMuted}
                    style={[input, styles.area]}
                  />
                  {toggle("custom", "Le vendeur peut ajouter les siennes")}
                  {toggle("dimension", "Aide « largeur × longueur »", "Pour les lits, matelas, meubles…")}
                </View>
              ) : null}

              <Text style={[styles.label, { color: c.text }]}>Champs (JSON)</Text>
              <Text style={[styles.small, { color: c.textMuted }]}>
                Types : text, textarea, number, measure, choice, multi, toggle, date. Chaque champ : key, label, type ; au
                besoin required, options, custom (valeur libre), unit, units (measure), min, max, maxLength, maxItems,
                hint, placeholder, default.
              </Text>
              <TextInput
                value={editing.fields}
                onChangeText={(fields) => setEditing({ ...editing, fields })}
                multiline
                autoCapitalize="none"
                autoCorrect={false}
                style={[input, styles.code]}
              />

              <Text style={[styles.label, { color: c.text }]}>Aperçu du formulaire</Text>
              {previewFields ? (
                previewFields.length ? (
                  <View style={[styles.preview, { borderColor: c.cardBorder, backgroundColor: c.card }]}>
                    <AttributeFields
                      fields={previewFields.filter((field) => field && typeof field.key === "string")}
                      value={preview}
                      onChange={(key, next) =>
                        setPreview((prev) => {
                          const copy = { ...prev };
                          if (next === undefined) delete copy[key];
                          else copy[key] = next;
                          return copy;
                        })
                      }
                      look={look}
                    />
                  </View>
                ) : (
                  <Text style={[styles.small, { color: c.textMuted }]}>Aucun champ : seules la catégorie et la description sont demandées.</Text>
                )
              ) : (
                <Text style={[styles.small, { color: "#FF453A" }]}>JSON invalide : l’aperçu reviendra une fois corrigé.</Text>
              )}

              <Pressable
                onPress={() => void save()}
                disabled={saving}
                style={[styles.save, { backgroundColor: c.primary }, saving && styles.off]}
                accessibilityRole="button"
              >
                {saving ? <ActivityIndicator color={c.primaryForeground} /> : null}
                <Text style={[styles.saveText, { color: c.primaryForeground }]}>Enregistrer une nouvelle version</Text>
              </Pressable>
            </ScrollView>
          </View>
        ) : null}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  title: { fontSize: 26, fontWeight: "800" },
  lead: { fontSize: 13, lineHeight: 19 },
  empty: { textAlign: "center", paddingVertical: 24 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 14, borderWidth: 1, padding: 12 },
  label: { fontSize: 13, fontWeight: "800" },
  small: { fontSize: 12, lineHeight: 17 },
  group: { gap: 10 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  input: { minHeight: 46, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  area: { minHeight: 64, textAlignVertical: "top" },
  code: { minHeight: 260, textAlignVertical: "top", fontSize: 12, fontFamily: "monospace" },
  preview: { borderRadius: 16, borderWidth: 1, padding: 14 },
  save: { flexDirection: "row", gap: 8, minHeight: 50, borderRadius: 14, alignItems: "center", justifyContent: "center", marginTop: 8 },
  saveText: { fontWeight: "800", textAlign: "center" },
  off: { opacity: 0.55 },
});
