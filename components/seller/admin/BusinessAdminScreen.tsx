import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { AssignTypeSheet } from "@/components/seller/admin/AssignTypeSheet";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { Modal } from "@/components/ui/Modal";
import { PhotoRow } from "@/components/ui/PhotoInput";
import { api, mediaUrl } from "@/src/api";
import {
  businessIcon,
  infoText,
  SECTOR_LABEL,
  SECTOR_ORDER,
  SECTOR_SHORT,
  type BusinessField,
  type BusinessInfo,
  type BusinessSectorId,
  type BusinessType,
} from "@/src/business";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import { useSession } from "@/src/session";
import { CATEGORY_GROUPS, categoryLabel } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

const GLYPHS = Ionicons.glyphMap as Record<string, number>;

type Tab = "PENDING" | "REJECTED" | "APPROVED" | "TYPES";
const TABS: { id: Tab; label: string }[] = [
  { id: "PENDING", label: "À vérifier" },
  { id: "REJECTED", label: "Refusés" },
  { id: "APPROVED", label: "Validés" },
  { id: "TYPES", label: "Types" },
];

type Dossier = {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  description: string | null;
  createdAt: string;
  isActive: boolean;
  suspendedAt: string | null;
  verificationNote: string | null;
  verificationSubmittedAt: string | null;
  verificationReviewedAt: string | null;
  businessInfo: BusinessInfo;
  commune: string | null;
  address: string | null;
  city: { name: string } | null;
  businessType: BusinessType | null;
  owner: { id: string; name: string; phone: string | null; kycStatus: string } | null;
};

type AdminType = BusinessType & { shopCount: number; productCount?: number };

/** Désactiver masque des boutiques : toujours demander avant. */
const confirmOff = (type: AdminType) =>
  askConfirm({
    title: `Désactiver « ${type.label} » ?`,
    message: `${type.shopCount} Business et ${type.productCount ?? 0} article(s) en vente ne seront plus visibles ni achetables. Les commandes en cours continuent. Tout revient à la réactivation.`,
    confirmLabel: "Désactiver",
    destructive: true,
  });

const KYC_LABEL: Record<string, string> = {
  APPROVED: "Identité vérifiée",
  PENDING: "Identité en revue",
  REJECTED: "Identité refusée",
  NONE: "Identité non envoyée",
};

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "");

/**
 * Admin « Types de Business » : dossiers à vérifier (pharmacie…) et liste des
 * types proposés par « Devenir Business », modifiables sans nouvelle version.
 */
export function BusinessAdminScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((state) => state.token);
  const [tab, setTab] = useState<Tab>("PENDING");

  return (
    <View style={[styles.flex, { backgroundColor: c.background }]}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32, paddingHorizontal: 16, gap: 12 }}
        keyboardShouldPersistTaps="handled"
      >
        <IconBackButton color={c.text} />
        <Text style={[styles.title, { color: c.text }]}>Types de Business</Text>
        <Text style={[styles.lead, { color: c.textMuted }]}>
          Les établissements vérifiés (pharmacie…) restent fermés tant que leur dossier n’est pas validé ici.
        </Text>
        <View style={styles.tabs}>
          {TABS.map((item) => {
            const on = tab === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => setTab(item.id)}
                style={[styles.tab, { backgroundColor: on ? c.primary : c.card, borderColor: on ? c.primary : c.cardBorder }]}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
              >
                <Text style={[styles.tabText, { color: on ? c.primaryForeground : c.text }]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>
        {!token ? null : tab === "TYPES" ? <TypesPane /> : <DossiersPane status={tab} />}
      </ScrollView>
    </View>
  );
}

function DossiersPane({ status }: { status: Exclude<Tab, "TYPES"> }) {
  const c = useColors();
  const queryClient = useQueryClient();
  const token = useSession((state) => state.token);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ["admin-business-verifications", status, token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<{ shops?: Dossier[] }>(`/api/admin/business-verifications?status=${status}`),
  });

  async function decide(shop: Dossier, action: "APPROVE" | "REJECT") {
    const note = notes[shop.id]?.trim() ?? "";
    if (action === "REJECT" && !note) {
      showToast("Écris le motif du refus : le vendeur le verra", "error");
      return;
    }
    const sure = await askConfirm(
      action === "APPROVE"
        ? { title: `Valider « ${shop.name} » ?`, message: "Le Business ouvre : ses articles deviennent visibles et achetables.", confirmLabel: "Valider" }
        : { title: `Refuser « ${shop.name} » ?`, message: "Le Business reste fermé ; le vendeur reçoit le motif.", confirmLabel: "Refuser", destructive: true },
    );
    if (!sure) return;
    setBusyId(shop.id);
    try {
      await api(`/api/admin/business-verifications/${shop.id}`, {
        method: "POST",
        body: JSON.stringify({ action, note: action === "REJECT" ? note : undefined }),
      });
      showToast(action === "APPROVE" ? "Business validé" : "Business refusé", "success");
      await queryClient.invalidateQueries({ queryKey: ["admin-business-verifications"] });
    } catch (cause) {
      showToast(friendlyError(cause, "Décision impossible"), "error");
    } finally {
      setBusyId(null);
    }
  }

  if (list.isLoading) return <ActivityIndicator color={c.primary} />;
  if (list.isError) {
    return <Text style={[styles.empty, { color: c.textMuted }]}>{friendlyError(list.error, "Liste indisponible")}</Text>;
  }
  const shops = list.data?.shops ?? [];
  if (!shops.length) {
    return (
      <Text style={[styles.empty, { color: c.textMuted }]}>
        {status === "PENDING" ? "Aucun dossier à vérifier." : status === "REJECTED" ? "Aucun dossier refusé." : "Aucun Business validé."}
      </Text>
    );
  }

  return (
    <View style={styles.list}>
      {shops.map((shop) => {
        const fields: BusinessField[] = shop.businessType?.fields ?? [];
        const photos = fields.filter((field) => field.type === "photo" && typeof shop.businessInfo[field.key] === "string");
        const busy = busyId === shop.id;
        return (
          <View key={shop.id} style={[styles.card, { backgroundColor: c.card, borderColor: c.cardBorder }]}>
            <View style={styles.cardHead}>
              {shop.logoUrl ? (
                <Image source={{ uri: mediaUrl(shop.logoUrl) ?? undefined }} style={styles.logo} contentFit="cover" />
              ) : (
                <View style={[styles.logo, styles.logoEmpty, { backgroundColor: "rgba(255,90,31,0.14)" }]}>
                  <Ionicons name={businessIcon(shop.businessType?.icon, GLYPHS)} size={20} color={c.primary} />
                </View>
              )}
              <View style={styles.headText}>
                <Text style={[styles.cardTitle, { color: c.text }]}>{shop.name}</Text>
                <Text style={[styles.small, { color: c.textMuted }]}>
                  {[shop.businessType?.label, [shop.commune, shop.city?.name].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}
                </Text>
              </View>
            </View>
            <Text style={[styles.small, { color: c.textMuted }]}>
              {[
                shop.owner ? `${shop.owner.name}${shop.owner.phone ? ` · ${shop.owner.phone}` : ""}` : "Sans propriétaire",
                shop.owner ? KYC_LABEL[shop.owner.kycStatus] ?? shop.owner.kycStatus : "",
                status === "PENDING" ? `Envoyé le ${day(shop.verificationSubmittedAt ?? shop.createdAt)}` : `Revu le ${day(shop.verificationReviewedAt)}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            {shop.suspendedAt ? (
              <Text style={[styles.small, { color: "#f5a524" }]}>Suspendu pour une autre raison : il restera fermé même validé.</Text>
            ) : null}

            <View style={styles.rows}>
              {fields
                .filter((field) => field.type !== "photo")
                .map((field) => (
                  <View key={field.key} style={styles.infoRow}>
                    <Text style={[styles.infoLabel, { color: c.textMuted }]}>{field.label}</Text>
                    <Text style={[styles.infoValue, { color: c.text }]}>{infoText(field, shop.businessInfo[field.key]) || "—"}</Text>
                  </View>
                ))}
            </View>
            {photos.length ? (
              <View style={styles.rows}>
                {photos.map((field) => (
                  <View key={field.key} style={styles.photoBlock}>
                    <Text style={[styles.infoLabel, { color: c.textMuted }]}>{field.label}</Text>
                    <PhotoRow photos={[shop.businessInfo[field.key] as string]} />
                  </View>
                ))}
              </View>
            ) : null}
            {status === "REJECTED" && shop.verificationNote ? (
              <Text style={[styles.small, { color: "#FF453A" }]}>Motif : {shop.verificationNote}</Text>
            ) : null}

            <TextInput
              value={notes[shop.id] ?? ""}
              onChangeText={(text) => setNotes((current) => ({ ...current, [shop.id]: text }))}
              placeholder={status === "APPROVED" ? "Motif du retrait (licence expirée…)" : "Motif en cas de refus"}
              placeholderTextColor={c.textMuted}
              maxLength={500}
              multiline
              style={[styles.input, styles.area, { color: c.text, backgroundColor: c.fieldBg, borderColor: c.fieldBorder }]}
            />
            <View style={styles.actions}>
              {status !== "PENDING" && status !== "REJECTED" ? null : (
                <Pressable
                  onPress={() => void decide(shop, "APPROVE")}
                  disabled={busy}
                  style={[styles.action, { backgroundColor: "#30D158" }, busy && styles.off]}
                  accessibilityRole="button"
                >
                  <Text style={[styles.actionText, { color: "#04281c" }]}>Valider</Text>
                </Pressable>
              )}
              {status === "REJECTED" ? null : (
                <Pressable
                  onPress={() => void decide(shop, "REJECT")}
                  disabled={busy}
                  style={[styles.action, { backgroundColor: "rgba(255,69,58,0.16)" }, busy && styles.off]}
                  accessibilityRole="button"
                >
                  <Text style={[styles.actionText, { color: "#FF453A" }]}>
                    {status === "APPROVED" ? "Retirer la validation" : "Refuser"}
                  </Text>
                </Pressable>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

type TypeDraft = {
  id?: string;
  label: string;
  sector: BusinessSectorId;
  description: string;
  icon: string;
  keywords: string;
  popular: boolean;
  isActive: boolean;
  requiresVerification: boolean;
  defaultCategories: string[];
  fields: string;
  copyFieldsFrom: string | null;
};

const draftOf = (type: AdminType | null): TypeDraft => ({
  id: type?.id,
  label: type?.label ?? "",
  sector: type?.sector ?? "COMMERCE",
  description: type?.description ?? "",
  icon: type?.icon ?? "storefront-outline",
  keywords: type?.keywords.join(", ") ?? "",
  popular: type?.popular ?? false,
  isActive: type?.isActive ?? true,
  requiresVerification: type?.requiresVerification ?? false,
  defaultCategories: type?.defaultCategories ?? [],
  fields: JSON.stringify(type?.fields ?? [], null, 2),
  copyFieldsFrom: null,
});

function TypesPane() {
  const fenetre = useFenetre();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const token = useSession((state) => state.token);
  const [editing, setEditing] = useState<TypeDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);
  const list = useQuery({
    queryKey: ["admin-business-types", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<{ types?: AdminType[]; untypedShops?: number }>("/api/admin/business-types"),
  });
  const types = useMemo(() => list.data?.types ?? [], [list.data]);

  /** La liste des types change aussi « Devenir Business » et ce que les acheteurs voient. */
  const reload = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin-business-types"] }),
      queryClient.invalidateQueries({ queryKey: ["business-types"] }),
      queryClient.invalidateQueries({ queryKey: ["feed"] }),
    ]);

  async function toggleActive(type: AdminType) {
    if (type.isActive && !(await confirmOff(type))) return;
    setTogglingId(type.id);
    try {
      await api(`/api/admin/business-types/${type.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !type.isActive }),
      });
      showToast(type.isActive ? "Type désactivé" : "Type réactivé", "success");
      await reload();
    } catch (cause) {
      showToast(friendlyError(cause, "Modification impossible"), "error");
    } finally {
      setTogglingId(null);
    }
  }

  async function save() {
    if (!editing) return;
    let fields: unknown;
    try {
      fields = JSON.parse(editing.fields || "[]");
    } catch {
      showToast("Champs : JSON invalide", "error");
      return;
    }
    const payload = {
      label: editing.label.trim(),
      sector: editing.sector,
      description: editing.description.trim() || null,
      icon: editing.icon.trim(),
      keywords: editing.keywords.split(",").map((word) => word.trim()).filter(Boolean),
      popular: editing.popular,
      isActive: editing.isActive,
      requiresVerification: editing.requiresVerification,
      defaultCategories: editing.defaultCategories,
      ...(editing.id ? { fields } : editing.copyFieldsFrom ? { copyFieldsFrom: editing.copyFieldsFrom } : { fields }),
    };
    const before = types.find((type) => type.id === editing.id);
    if (before?.isActive && !editing.isActive && !(await confirmOff(before))) return;
    setSaving(true);
    try {
      await api(editing.id ? `/api/admin/business-types/${editing.id}` : "/api/admin/business-types", {
        method: editing.id ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      showToast(editing.id ? "Type mis à jour" : "Type créé", "success");
      setEditing(null);
      await reload();
    } catch (cause) {
      showToast(friendlyError(cause, "Type impossible à enregistrer"), "error");
    } finally {
      setSaving(false);
    }
  }

  if (list.isLoading) return <ActivityIndicator color={c.primary} />;
  if (list.isError) {
    return <Text style={[styles.empty, { color: c.textMuted }]}>{friendlyError(list.error, "Liste indisponible")}</Text>;
  }

  const toggle = (key: "popular" | "isActive" | "requiresVerification", label: string, hint?: string) =>
    editing ? (
      <View style={styles.switchRow}>
        <View style={styles.headText}>
          <Text style={[styles.label, { color: c.text }]}>{label}</Text>
          {hint ? <Text style={[styles.small, { color: c.textMuted }]}>{hint}</Text> : null}
        </View>
        <Switch value={editing[key]} onValueChange={(value) => setEditing({ ...editing, [key]: value })} />
      </View>
    ) : null;

  return (
    <View style={styles.list}>
      <Pressable
        onPress={() => setEditing(draftOf(null))}
        style={[styles.newType, { backgroundColor: c.primary }]}
        accessibilityRole="button"
      >
        <Ionicons name="add" size={18} color={c.primaryForeground} />
        <Text style={[styles.newTypeText, { color: c.primaryForeground }]}>Nouveau type</Text>
      </Pressable>
      <Text style={[styles.small, { color: c.textMuted }]}>
        Un type désactivé n’est plus proposé aux vendeurs ; ses Business et leurs articles disparaissent pour les acheteurs.
        Les commandes en cours continuent.
      </Text>
      {list.data?.untypedShops ? (
        <Text style={[styles.small, { color: "#f5a524" }]}>
          {list.data.untypedShops} Business sans type (créés avant les types) : aucun interrupteur ne les masque.
        </Text>
      ) : null}
      <Pressable
        onPress={() => setAssigning(true)}
        style={[styles.newType, styles.assign, { borderColor: c.primary }]}
        accessibilityRole="button"
      >
        <Ionicons name="pricetags-outline" size={18} color={c.primary} />
        <Text style={[styles.newTypeText, { color: c.primary }]}>Attribuer un type aux Business</Text>
      </Pressable>
      {assigning ? <AssignTypeSheet types={types} onClose={() => setAssigning(false)} /> : null}
      {SECTOR_ORDER.map((sector) => {
        const rows = types.filter((type) => type.sector === sector);
        if (!rows.length) return null;
        return (
          <View key={sector} style={styles.list}>
            <Text style={[styles.sector, { color: c.text }]}>{SECTOR_LABEL[sector]}</Text>
            {rows.map((type) => (
              // L'interrupteur est à côté du bouton, pas dedans : un appui n'ouvre pas la fiche.
              <View key={type.id} style={[styles.typeRow, { backgroundColor: c.card, borderColor: c.cardBorder }]}>
                <Pressable
                  onPress={() => setEditing(draftOf(type))}
                  style={[styles.typeOpen, !type.isActive && styles.off]}
                  accessibilityRole="button"
                  accessibilityLabel={`Modifier ${type.label}`}
                >
                  <Ionicons name={businessIcon(type.icon, GLYPHS)} size={20} color={c.primary} />
                  <View style={styles.headText}>
                    <Text style={[styles.label, { color: c.text }]}>{type.label}</Text>
                    <Text style={[styles.small, { color: c.textMuted }]}>
                      {[
                        `${type.shopCount} Business`,
                        `${type.fields.length} champ${type.fields.length > 1 ? "s" : ""}`,
                        type.requiresVerification ? "Vérifié" : "",
                        type.popular ? "Populaire" : "",
                        type.isActive ? "" : "Désactivé",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
                </Pressable>
                <Switch
                  value={type.isActive}
                  onValueChange={() => void toggleActive(type)}
                  disabled={togglingId === type.id}
                  accessibilityLabel={`Type ${type.label} activé`}
                />
              </View>
            ))}
          </View>
        );
      })}

      <Modal visible={editing !== null} animationType="slide" onRequestClose={() => setEditing(null)}>
        {editing ? (
          <View style={[styles.flex, { backgroundColor: c.background }]}>
            <ScrollView
              contentContainerStyle={[{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32, paddingHorizontal: 16, gap: 12 }, fenetre.marge(16)]}
              keyboardShouldPersistTaps="handled"
            >
              <IconBackButton color={c.text} onPress={() => setEditing(null)} />
              <Text style={[styles.title, { color: c.text }]}>{editing.id ? editing.label || "Type" : "Nouveau type"}</Text>
              {editing.id ? <Text style={[styles.small, { color: c.textMuted }]}>Identifiant : {editing.id}</Text> : null}

              <Text style={[styles.label, { color: c.text }]}>Nom</Text>
              <TextInput
                value={editing.label}
                onChangeText={(label) => setEditing({ ...editing, label })}
                placeholder="Ex. Maquis"
                placeholderTextColor={c.textMuted}
                maxLength={60}
                style={[styles.input, { color: c.text, backgroundColor: c.fieldBg, borderColor: c.fieldBorder }]}
              />
              <Text style={[styles.label, { color: c.text }]}>Secteur</Text>
              <View style={styles.chips}>
                {SECTOR_ORDER.map((sector) => {
                  const on = editing.sector === sector;
                  return (
                    <Pressable
                      key={sector}
                      onPress={() => setEditing({ ...editing, sector })}
                      style={[styles.chip, { backgroundColor: on ? c.primary : c.fieldBg, borderColor: on ? c.primary : c.fieldBorder }]}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                    >
                      <Text style={[styles.chipText, { color: on ? c.primaryForeground : c.text }]}>{SECTOR_SHORT[sector]}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={[styles.label, { color: c.text }]}>Description</Text>
              <TextInput
                value={editing.description}
                onChangeText={(description) => setEditing({ ...editing, description })}
                placeholder="Une ligne sous le nom"
                placeholderTextColor={c.textMuted}
                maxLength={160}
                style={[styles.input, { color: c.text, backgroundColor: c.fieldBg, borderColor: c.fieldBorder }]}
              />
              <Text style={[styles.label, { color: c.text }]}>Icône (nom Ionicons)</Text>
              <View style={styles.iconRow}>
                <Ionicons name={businessIcon(editing.icon, GLYPHS)} size={24} color={c.primary} />
                <TextInput
                  value={editing.icon}
                  onChangeText={(icon) => setEditing({ ...editing, icon: icon.trim().toLowerCase() })}
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="restaurant-outline"
                  placeholderTextColor={c.textMuted}
                  style={[styles.input, styles.iconInput, { color: c.text, backgroundColor: c.fieldBg, borderColor: c.fieldBorder }]}
                />
              </View>
              {editing.icon && !(editing.icon in GLYPHS) ? (
                <Text style={[styles.small, { color: "#FF453A" }]}>Icône inconnue : l’app montrera un Business.</Text>
              ) : null}
              <Text style={[styles.label, { color: c.text }]}>Mots de recherche (séparés par des virgules)</Text>
              <TextInput
                value={editing.keywords}
                onChangeText={(keywords) => setEditing({ ...editing, keywords })}
                placeholder="maquis, grillades, terrasse"
                placeholderTextColor={c.textMuted}
                style={[styles.input, { color: c.text, backgroundColor: c.fieldBg, borderColor: c.fieldBorder }]}
              />
              {toggle("isActive", "Type activé", "Désactivé : ses Business et leurs articles sont masqués. Les commandes en cours continuent.")}
              {toggle("popular", "Populaire", "Montré en tête de « Devenir Business ».")}
              {toggle("requiresVerification", "Vérification obligatoire", "Le Business reste fermé jusqu’à validation ici. Vaut pour les prochaines créations.")}

              <Text style={[styles.label, { color: c.text }]}>Catégories d’articles proposées</Text>
              <View style={styles.chips}>
                {CATEGORY_GROUPS.flatMap((group) => group.items).map((id) => {
                  const on = editing.defaultCategories.includes(id);
                  return (
                    <Pressable
                      key={id}
                      onPress={() =>
                        setEditing({
                          ...editing,
                          defaultCategories: on
                            ? editing.defaultCategories.filter((item) => item !== id)
                            : [...editing.defaultCategories, id].slice(0, 8),
                        })
                      }
                      style={[styles.chip, { backgroundColor: on ? c.primary : c.fieldBg, borderColor: on ? c.primary : c.fieldBorder }]}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                    >
                      <Text style={[styles.chipText, { color: on ? c.primaryForeground : c.text }]}>{categoryLabel(id)}</Text>
                    </Pressable>
                  );
                })}
              </View>

              {!editing.id ? (
                <>
                  <Text style={[styles.label, { color: c.text }]}>Reprendre les champs d’un type</Text>
                  <View style={styles.chips}>
                    {types
                      .filter((type) => type.fields.length)
                      .map((type) => {
                        const on = editing.copyFieldsFrom === type.id;
                        return (
                          <Pressable
                            key={type.id}
                            onPress={() => setEditing({ ...editing, copyFieldsFrom: on ? null : type.id })}
                            style={[styles.chip, { backgroundColor: on ? c.primary : c.fieldBg, borderColor: on ? c.primary : c.fieldBorder }]}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: on }}
                          >
                            <Text style={[styles.chipText, { color: on ? c.primaryForeground : c.text }]}>{type.label}</Text>
                          </Pressable>
                        );
                      })}
                  </View>
                </>
              ) : null}
              {editing.id || !editing.copyFieldsFrom ? (
                <>
                  <Text style={[styles.label, { color: c.text }]}>Champs (JSON)</Text>
                  <Text style={[styles.small, { color: c.textMuted }]}>
                    Types : text, textarea, choice, multi, toggle, photo. Chaque champ : key, label, type, et au besoin required, options, hint, private.
                  </Text>
                  <TextInput
                    value={editing.fields}
                    onChangeText={(fields) => setEditing({ ...editing, fields })}
                    multiline
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={[styles.input, styles.code, { color: c.text, backgroundColor: c.fieldBg, borderColor: c.fieldBorder }]}
                  />
                </>
              ) : null}

              <Pressable
                onPress={() => void save()}
                disabled={saving || editing.label.trim().length < 2}
                style={[styles.save, { backgroundColor: c.primary }, (saving || editing.label.trim().length < 2) && styles.off]}
                accessibilityRole="button"
              >
                {saving ? <ActivityIndicator color={c.primaryForeground} /> : null}
                <Text style={[styles.newTypeText, { color: c.primaryForeground }]}>Enregistrer</Text>
              </Pressable>
            </ScrollView>
          </View>
        ) : null}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  title: { fontSize: 26, fontWeight: "800" },
  lead: { fontSize: 13, lineHeight: 19 },
  tabs: { flexDirection: "row", gap: 6 },
  tab: { flex: 1, minHeight: 40, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  tabText: { alignSelf: "stretch", textAlign: "center", fontSize: 12, fontWeight: "800" },
  empty: { textAlign: "center", paddingVertical: 24 },
  list: { gap: 10 },
  card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  logo: { width: 44, height: 44, borderRadius: 12 },
  logoEmpty: { alignItems: "center", justifyContent: "center" },
  headText: { flex: 1, minWidth: 0, gap: 2 },
  cardTitle: { fontSize: 16, fontWeight: "800" },
  small: { fontSize: 12, lineHeight: 17 },
  rows: { gap: 6 },
  infoRow: { flexDirection: "row", gap: 12 },
  infoLabel: { width: 130, fontSize: 12 },
  infoValue: { flex: 1, fontSize: 13, fontWeight: "700" },
  photoBlock: { gap: 6 },
  input: { minHeight: 46, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  area: { minHeight: 64, textAlignVertical: "top" },
  code: { minHeight: 220, textAlignVertical: "top", fontSize: 12, fontFamily: "monospace" },
  actions: { flexDirection: "row", gap: 8 },
  action: { flex: 1, minHeight: 46, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  actionText: { alignSelf: "stretch", textAlign: "center", fontWeight: "800" },
  off: { opacity: 0.55 },
  newType: { flexDirection: "row", gap: 8, minHeight: 48, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  newTypeText: { fontWeight: "800", textAlign: "center" },
  assign: { borderWidth: 1 },
  sector: { fontSize: 15, fontWeight: "800", marginTop: 6 },
  typeRow: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 14, borderWidth: 1, padding: 12 },
  typeOpen: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12 },
  label: { fontSize: 13, fontWeight: "800" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 36, borderRadius: 18, borderWidth: 1, paddingHorizontal: 12, justifyContent: "center" },
  chipText: { fontSize: 13, fontWeight: "700", textAlign: "center" },
  iconRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconInput: { flex: 1 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  save: { flexDirection: "row", gap: 8, minHeight: 50, borderRadius: 14, alignItems: "center", justifyContent: "center", marginTop: 8 },
});
