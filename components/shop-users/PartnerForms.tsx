/** Formulaires de l'espace partenaire (feuilles modales). */
import { useState, type ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Modal,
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

import { Chips } from "@/components/shop-users/ui";
import type { CourierInput, PartnerDetail, PartnerInfoInput } from "@/src/shop-users";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

export function FormSheet({
  open,
  title,
  message,
  submitLabel,
  destructive,
  busy,
  canSubmit = true,
  onClose,
  onSubmit,
  children,
}: {
  open: boolean;
  title: string;
  message?: string;
  submitLabel: string;
  destructive?: boolean;
  busy?: boolean;
  canSubmit?: boolean;
  onClose: () => void;
  onSubmit: () => void;
  children?: ReactNode;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={local.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={busy ? undefined : onClose} accessibilityLabel="Fermer" />
        <View style={[local.sheet, { backgroundColor: c.card, paddingBottom: insets.bottom + 14 }]}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={local.content}>
            <Text style={[local.title, { color: c.text }]}>{title}</Text>
            {message ? <Text style={[local.message, { color: c.textMuted }]}>{message}</Text> : null}
            {children}
          </ScrollView>
          <View style={local.row}>
            <Pressable
              disabled={busy}
              onPress={onClose}
              style={[local.btn, { backgroundColor: c.background, borderColor: HAIRLINE }]}
            >
              <Text style={[local.btnText, { color: c.text }]}>Annuler</Text>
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
  zoneId: string;
};

export function CourierFormSheet({
  open,
  title,
  submitLabel,
  initial,
  zones,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  submitLabel: string;
  initial?: Partial<CourierDraft>;
  zones: { id: string; commune: string }[];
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
    zoneId: initial?.zoneId ?? "",
  }));
  const set = (key: keyof CourierDraft) => (value: string) => setDraft((prev) => ({ ...prev, [key]: value }));
  const valid =
    draft.firstName.trim().length > 0 &&
    draft.lastName.trim().length > 0 &&
    draft.phone.trim().length >= 6 &&
    draft.address.trim().length >= 3;
  return (
    <FormSheet
      open={open}
      title={title}
      message="Le numéro sert aussi à relier le compte ShipShop du livreur s’il en a un."
      submitLabel={submitLabel}
      busy={busy}
      canSubmit={valid}
      onClose={onClose}
      onSubmit={() =>
        onSubmit({
          firstName: draft.firstName.trim(),
          lastName: draft.lastName.trim(),
          postnom: draft.postnom.trim() || null,
          phone: draft.phone.trim(),
          email: draft.email.trim() || null,
          address: draft.address.trim(),
          zoneId: draft.zoneId || null,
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
      {zones.length > 0 ? (
        <View style={local.field}>
          <ZoneLabel />
          <Chips
            options={[{ key: "", label: "Aucune" }, ...zones.map((zone) => ({ key: zone.id, label: zone.commune }))]}
            value={draft.zoneId}
            onChange={set("zoneId")}
          />
        </View>
      ) : null}
    </FormSheet>
  );
}

function ZoneLabel() {
  const c = useColors();
  return <Text style={[local.label, { color: c.textMuted }]}>Zone de livraison</Text>;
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
  input: { minHeight: 46, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 15 },
  multiline: { minHeight: 70, paddingVertical: 10, textAlignVertical: "top" },
});
