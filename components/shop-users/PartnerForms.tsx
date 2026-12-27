/** Formulaires de l'espace partenaire (feuilles modales). */
import { Modal } from "@/components/ui/Modal";
import { useChanged, useGuardedClose } from "@/src/nav/back";
import { VEHICLE_LABEL, VEHICLE_TYPES, type VehicleType } from "@/src/vehicle";
import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState, type ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { CourierInput, PartnerDetail, PartnerInfoInput, ZoneRef } from "@/src/shop-users";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

export function FormSheet({
  open,
  title,
  message,
  submitLabel,
  cancelLabel = "Annuler",
  destructive,
  busy,
  canSubmit = true,
  dirty,
  onClose,
  onSubmit,
  children,
}: {
  open: boolean;
  title: string;
  message?: string;
  submitLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  canSubmit?: boolean;
  /** Saisie commencée : « Fermer », le fond et Retour demandent avant de la perdre. */
  dirty?: boolean;
  onClose: () => void;
  onSubmit: () => void;
  children?: ReactNode;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const close = useGuardedClose(onClose, { dirty, busy });
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={local.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={busy ? undefined : close} accessibilityLabel="Fermer" />
        <View style={[local.sheet, { backgroundColor: c.card, paddingBottom: insets.bottom + 14 }]}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={local.content}>
            <Text style={[local.title, { color: c.text }]}>{title}</Text>
            {message ? <Text style={[local.message, { color: c.textMuted }]}>{message}</Text> : null}
            {children}
          </ScrollView>
          <View style={local.row}>
            <Pressable
              disabled={busy}
              onPress={close}
              style={[local.btn, { backgroundColor: c.background, borderColor: HAIRLINE }]}
            >
              <Text style={[local.btnText, { color: c.text }]}>{cancelLabel}</Text>
            </Pressable>
            <Pressable
              disabled={busy || !canSubmit}
              onPress={onSubmit}
              style={[
                local.btn,
                {
                  backgroundColor: destructive ? "rgba(239,68,68,0.18)" : c.primary,
                  opacity: busy || !canSubmit ? 0.55 : 1,
                },
              ]}
            >
              <Text style={[local.btnText, { color: destructive ? "#FF453A" : c.primaryForeground }]}>
                {busy ? "…" : submitLabel}
              </Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  multiline,
  autoCapitalize = "sentences",
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  multiline?: boolean;
  autoCapitalize?: "none" | "sentences" | "words";
}) {
  const c = useColors();
  return (
    <View style={local.field}>
      <Text style={[local.label, { color: c.textMuted }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={c.textMuted}
        keyboardType={keyboardType}
        multiline={multiline}
        autoCapitalize={autoCapitalize}
        style={[
          local.input,
          multiline && local.multiline,
          { color: c.text, borderColor: HAIRLINE, backgroundColor: c.background },
        ]}
      />
    </View>
  );
}

// ─── Livreur ────────────────────────────────────────────────────────────────

type CourierDraft = {
  firstName: string;
  lastName: string;
  postnom: string;
  phone: string;
  email: string;
  address: string;
  zoneIds: string[];
  vehicleType: VehicleType | null;
  maxWeightKg: string;
};

type TextKey = Exclude<keyof CourierDraft, "zoneIds" | "vehicleType">;

export function CourierFormSheet({
  open,
  title,
  submitLabel,
  initial,
  zones,
  creating,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  submitLabel: string;
  initial?: Partial<CourierDraft>;
  zones: ZoneRef[];
  /** Ajout : un compte ShipShop sera créé pour le livreur. */
  creating?: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (input: CourierInput) => void;
}) {
  const [draft, setDraft] = useState<CourierDraft>(() => ({
    firstName: initial?.firstName ?? "",
    lastName: initial?.lastName ?? "",
    postnom: initial?.postnom ?? "",
    phone: initial?.phone ?? "",
    email: initial?.email ?? "",
    address: initial?.address ?? "",
    zoneIds: initial?.zoneIds ?? [],
    vehicleType: initial?.vehicleType ?? null,
    maxWeightKg: initial?.maxWeightKg ?? "",
  }));
  const c = useColors();
  const dirty = useChanged(draft, String(open));
  const maxWeightGrams = Math.round(Number(draft.maxWeightKg.replace(",", ".")) * 1000) || null;
  const weightOk = !draft.maxWeightKg || (maxWeightGrams !== null && maxWeightGrams >= 100 && maxWeightGrams <= 40_000_000);
  const set = (key: TextKey) => (value: string) => setDraft((prev) => ({ ...prev, [key]: value }));
  // Une zone au moins, dès que des zones existent.
  const zonesOk = zones.length === 0 || draft.zoneIds.length > 0;
  const valid =
    draft.firstName.trim().length > 0 &&
    draft.lastName.trim().length > 0 &&
    draft.phone.trim().length >= 6 &&
    draft.address.trim().length >= 3 &&
    zonesOk &&
    weightOk;
  return (
    <FormSheet
      open={open}
      title={title}
      message={
        creating
          ? "Un compte ShipShop est créé pour ce livreur, avec un mot de passe provisoire que vous lui transmettrez. S’il a déjà un compte avec ce numéro, il est simplement relié."
          : "Le numéro est aussi l’identifiant de connexion du livreur."
      }
      submitLabel={submitLabel}
      busy={busy}
      canSubmit={valid}
      dirty={dirty}
      onClose={onClose}
      onSubmit={() =>
        onSubmit({
          firstName: draft.firstName.trim(),
          lastName: draft.lastName.trim(),
          postnom: draft.postnom.trim() || null,
          phone: draft.phone.trim(),
          email: draft.email.trim() || null,
          address: draft.address.trim(),
          zoneIds: draft.zoneIds,
          vehicleType: draft.vehicleType,
          maxWeightGrams,
        })
      }
    >
      <Field label="Prénom *" value={draft.firstName} onChangeText={set("firstName")} autoCapitalize="words" />
      <Field label="Nom *" value={draft.lastName} onChangeText={set("lastName")} autoCapitalize="words" />
      <Field label="Postnom" value={draft.postnom} onChangeText={set("postnom")} autoCapitalize="words" />
      <Field
        label="Téléphone *"
        value={draft.phone}
        onChangeText={set("phone")}
        placeholder="+243 …"
        keyboardType="phone-pad"
      />
      <Field
        label="E-mail"
        value={draft.email}
        onChangeText={set("email")}
        keyboardType="email-address"
        autoCapitalize="none"
      />
      <Field label="Adresse *" value={draft.address} onChangeText={set("address")} placeholder="Quartier, avenue" />
      <Text style={{ color: c.textMuted, fontSize: 13 }}>Véhicule</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {VEHICLE_TYPES.map((type) => {
          const on = draft.vehicleType === type;
          return (
            <Pressable
              key={type}
              onPress={() => setDraft((prev) => ({ ...prev, vehicleType: on ? null : type }))}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={{
                borderRadius: 999,
                paddingHorizontal: 12,
                paddingVertical: 8,
                backgroundColor: on ? c.primary : "rgba(127,127,140,0.14)",
              }}
            >
              <Text style={{ color: on ? c.primaryForeground : c.textMuted, fontSize: 13, fontWeight: "700" }}>
                {VEHICLE_LABEL[type]}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Field
        label="Charge maximale (kg)"
        value={draft.maxWeightKg}
        onChangeText={set("maxWeightKg")}
        keyboardType="decimal-pad"
      />
      {zones.length > 0 ? (
        <ZonePicker
          zones={zones}
          value={draft.zoneIds}
          onChange={(zoneIds) => setDraft((prev) => ({ ...prev, zoneIds }))}
        />
      ) : null}
    </FormSheet>
  );
}

/**
 * Zones du livreur : une ou plusieurs. La première choisie est sa zone
 * principale (point de départ des propositions de course).
 */
export function ZonePicker({
  zones,
  value,
  onChange,
}: {
  zones: ZoneRef[];
  value: string[];
  onChange: (zoneIds: string[]) => void;
}) {
  const c = useColors();
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? zones.filter((zone) => zone.commune.toLowerCase().includes(q)) : zones;
  }, [query, zones]);
  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter((zoneId) => zoneId !== id) : [...value, id]);
  const primary = zones.find((zone) => zone.id === value[0]);
  return (
    <View style={local.field}>
      <Text style={[local.label, { color: c.textMuted }]}>
        Zones de livraison * ({value.length === 0 ? "aucune" : value.length})
      </Text>
      <Text style={[local.hint, { color: c.textMuted }]}>
        {primary
          ? `Zone principale : ${primary.commune}. Touchez d’autres zones pour les ajouter.`
          : "Choisissez une ou plusieurs zones. La première sera sa zone principale."}
      </Text>
      {zones.length > 12 ? (
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Rechercher une commune"
          placeholderTextColor={c.textMuted}
          autoCapitalize="none"
          style={[local.input, { color: c.text, borderColor: HAIRLINE, backgroundColor: c.background }]}
        />
      ) : null}
      <View style={local.zoneWrap}>
        {shown.map((zone) => {
          const index = value.indexOf(zone.id);
          const on = index >= 0;
          return (
            <Pressable
              key={zone.id}
              onPress={() => toggle(zone.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={index === 0 ? `${zone.commune}, zone principale` : zone.commune}
              style={[
                local.zoneChip,
                on ? { backgroundColor: c.primary } : { backgroundColor: "rgba(127,127,140,0.14)" },
              ]}
            >
              {on ? (
                <Ionicons name={index === 0 ? "star" : "checkmark"} size={13} color={c.primaryForeground} />
              ) : null}
              <Text style={[local.zoneText, { color: on ? c.primaryForeground : c.textMuted }]}>{zone.commune}</Text>
            </Pressable>
          );
        })}
        {shown.length === 0 ? (
          <Text style={[local.hint, { color: c.textMuted }]}>Aucune commune ne correspond.</Text>
        ) : null}
      </View>
    </View>
  );
}

// ─── Partenaire ─────────────────────────────────────────────────────────────

type PartnerDraft = {
  legalName: string;
  rccm: string;
  idnat: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
  coverage: string;
  managerPhone: string;
};

/** Infos du partenaire. `legal` : champs légaux (équipe ShipShop) ; `create` : nouveau partenaire. */
export function PartnerInfoSheet({
  open,
  initial,
  legal,
  create,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  initial?: PartnerDetail | null;
  legal: boolean;
  create?: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (input: PartnerInfoInput & { managerPhone?: string }) => void;
}) {
  const [draft, setDraft] = useState<PartnerDraft>(() => ({
    legalName: initial?.name ?? "",
    rccm: initial?.rccm ?? "",
    idnat: initial?.idnat ?? "",
    contactName: initial?.contactName ?? "",
    phone: initial?.phone ?? "",
    email: initial?.email ?? "",
    address: initial?.address ?? "",
    coverage: initial?.coverage ?? "",
    managerPhone: "",
  }));
  const set = (key: keyof PartnerDraft) => (value: string) => setDraft((prev) => ({ ...prev, [key]: value }));
  const orNull = (value: string) => value.trim() || null;
  const dirty = useChanged(draft, String(open));
  return (
    <FormSheet
      open={open}
      title={create ? "Nouveau partenaire" : "Modifier les informations"}
      message={
        legal ? undefined : "Le nom légal et les numéros d’enregistrement se modifient par l’équipe ShipShop."
      }
      submitLabel={create ? "Créer" : "Enregistrer"}
      busy={busy}
      canSubmit={!legal || draft.legalName.trim().length >= 2}
      dirty={dirty}
      onClose={onClose}
      onSubmit={() =>
        onSubmit({
          ...(legal
            ? { legalName: draft.legalName.trim(), rccm: orNull(draft.rccm), idnat: orNull(draft.idnat) }
            : {}),
          contactName: orNull(draft.contactName),
          phone: orNull(draft.phone),
          email: orNull(draft.email),
          address: orNull(draft.address),
          coverage: orNull(draft.coverage),
          ...(create && draft.managerPhone.trim() ? { managerPhone: draft.managerPhone.trim() } : {}),
        })
      }
    >
      {legal ? (
        <>
          <Field label="Nom légal *" value={draft.legalName} onChangeText={set("legalName")} />
          <Field label="RCCM" value={draft.rccm} onChangeText={set("rccm")} autoCapitalize="none" />
          <Field label="ID national" value={draft.idnat} onChangeText={set("idnat")} autoCapitalize="none" />
        </>
      ) : null}
      <Field label="Responsable" value={draft.contactName} onChangeText={set("contactName")} autoCapitalize="words" />
      <Field label="Téléphone" value={draft.phone} onChangeText={set("phone")} keyboardType="phone-pad" />
      <Field
        label="E-mail"
        value={draft.email}
        onChangeText={set("email")}
        keyboardType="email-address"
        autoCapitalize="none"
      />
      <Field label="Adresse" value={draft.address} onChangeText={set("address")} />
      <Field
        label="Zone de couverture"
        value={draft.coverage}
        onChangeText={set("coverage")}
        placeholder="Ex. Gombe, Limete, Ngaliema"
        multiline
      />
      {create ? (
        <Field
          label="Numéro du compte responsable (facultatif)"
          value={draft.managerPhone}
          onChangeText={set("managerPhone")}
          placeholder="+243 …"
          keyboardType="phone-pad"
        />
      ) : null}
    </FormSheet>
  );
}

/** Confirmation avec motif facultatif (suspendre, terminer). */
export function ReasonSheet({
  open,
  title,
  message,
  submitLabel,
  destructive,
  busy,
  askReason,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  message: string;
  submitLabel: string;
  destructive?: boolean;
  busy: boolean;
  askReason?: boolean;
  onClose: () => void;
  onSubmit: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  return (
    <FormSheet
      open={open}
      title={title}
      message={message}
      submitLabel={submitLabel}
      destructive={destructive}
      busy={busy}
      onClose={onClose}
      dirty={Boolean(reason.trim())}
      onSubmit={() => onSubmit(reason)}
    >
      {askReason ? (
        <Field label="Motif (facultatif)" value={reason} onChangeText={setReason} multiline />
      ) : null}
    </FormSheet>
  );
}

/** Saisie d'un numéro de compte ShipShop (ajout d'un responsable). */
export function PhoneSheet({
  open,
  title,
  message,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  message: string;
  busy: boolean;
  onClose: () => void;
  onSubmit: (phone: string) => void;
}) {
  const [phone, setPhone] = useState("");
  return (
    <FormSheet
      open={open}
      title={title}
      message={message}
      submitLabel="Ajouter"
      busy={busy}
      canSubmit={phone.trim().length >= 6}
      dirty={Boolean(phone.trim())}
      onClose={onClose}
      onSubmit={() => onSubmit(phone.trim())}
    >
      <Field label="Téléphone du compte" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
    </FormSheet>
  );
}

const local = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, maxHeight: "88%", paddingTop: 18 },
  content: { paddingHorizontal: 18, gap: 12, paddingBottom: 12 },
  title: { fontSize: 18, fontWeight: "800", letterSpacing: -0.2 },
  message: { fontSize: 13, lineHeight: 19, fontWeight: "500" },
  row: { flexDirection: "row", gap: 10, paddingHorizontal: 18, paddingTop: 6 },
  btn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "transparent",
    paddingHorizontal: 10,
  },
  btnText: { fontSize: 14, fontWeight: "800", textAlign: "center" },
  field: { gap: 6 },
  label: { fontSize: 12, fontWeight: "700" },
  hint: { fontSize: 12, lineHeight: 17, fontWeight: "500" },
  zoneWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  zoneChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
  },
  zoneText: { fontSize: 13, fontWeight: "700" },
  input: { minHeight: 46, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 15 },
  multiline: { minHeight: 70, paddingVertical: 10, textAlignVertical: "top" },
});
