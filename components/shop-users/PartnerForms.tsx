/** Formulaires de l'espace partenaire (feuilles modales). */
import { useFenetre } from "@/components/layout/Colonne";
import { Modal } from "@/components/ui/Modal";
import { useChanged, useGuardedClose } from "@/src/nav/back";
import { MAX_WEIGHT_GRAMS, VEHICLE_LABEL } from "@/src/vehicle";
import { Ionicons } from "@expo/vector-icons";
import { useState, type ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CoverageByCity, ZonesByCity } from "@/components/shop-users/city-groups";
import { FieldPair, FormSection, VehiclePicker } from "@/components/shop-users/form-parts";
import { FormInput } from "@/components/ui/FormInput";
import { PhoneField } from "@/components/ui/PhoneField";
import { PlaceFields } from "@/components/ui/PlaceFields";
import { ShipButton } from "@/components/ui/ShipButton";
import {
  MAX_COVERAGE,
  placeDraft,
  placeInput,
  placeProblem,
  placeText,
  zonesAt,
  zonesOf,
} from "@/src/people-place";
import { isValidContactPhone } from "@/src/phone";
import {
  courierZones,
  type CourierDetail,
  type CourierInput,
  type PartnerDetail,
  type PartnerInfoInput,
  type Place,
  type ZoneRef,
} from "@/src/shop-users";
import { useColors } from "@/src/use-colors";

/** Feuille de formulaire, comme « Nouvelle route » : titre et croix, une aide, les champs, un seul bouton. */
export function FormSheet({
  open,
  title,
  message,
  submitLabel,
  destructive,
  busy,
  canSubmit = true,
  dirty,
  problem,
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
  /** Saisie commencée : « Fermer », le fond et Retour demandent avant de la perdre. */
  dirty?: boolean;
  /** Ce qui manque ou bloque, au-dessus du bouton. */
  problem?: string | null;
  onClose: () => void;
  onSubmit: () => void;
  children?: ReactNode;
}) {
  const fenetre = useFenetre();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const close = useGuardedClose(onClose, { dirty, busy });
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={local.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={busy ? undefined : close} accessibilityLabel="Fermer" />
        <View style={[local.sheet, { backgroundColor: c.card, paddingBottom: insets.bottom + 16 }, fenetre.feuille]}>
          <View style={local.head}>
            <Text accessibilityRole="header" style={[local.title, { color: c.text }]}>
              {title}
            </Text>
            <Pressable
              onPress={close}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Fermer"
              style={local.cross}
            >
              <Ionicons name="close" size={22} color={c.text} />
            </Pressable>
          </View>
          {message ? <Text style={[local.message, { color: c.textMuted }]}>{message}</Text> : null}
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={local.content}>
            {children}
          </ScrollView>
          {problem ? (
            <Text accessibilityRole="alert" style={local.problem}>
              {problem}
            </Text>
          ) : null}
          {destructive ? (
            <Pressable
              disabled={busy || !canSubmit}
              onPress={onSubmit}
              accessibilityRole="button"
              style={[local.destructive, (busy || !canSubmit) && { opacity: 0.55 }]}
            >
              <Text style={local.destructiveText}>{busy ? "…" : submitLabel}</Text>
            </Pressable>
          ) : (
            <ShipButton label={submitLabel} busy={busy} disabled={!canSubmit} onPress={onSubmit} />
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ─── Livreur ────────────────────────────────────────────────────────────────

const orNull = (value: string) => value.trim() || null;
/** Un ancien numéro mal formé reste tel quel tant qu'on n'y touche pas. */
const phoneOk = (value: string, before?: string | null) => value === (before ?? "") || isValidContactPhone(value);

export function CourierFormSheet({
  open,
  title,
  submitLabel,
  initial,
  zones,
  city,
  detailed,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  submitLabel: string;
  /** Absent : nouveau livreur, un compte Kuetu Shop sera créé pour lui. */
  initial?: CourierDetail;
  zones: ZoneRef[];
  /** Ville proposée à un nouveau livreur : celle de sa société. */
  city?: Place["city"];
  /** Le serveur accepte l'adresse détaillée et plusieurs moyens de transport. */
  detailed: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (input: CourierInput) => void;
}) {
  const [draft, setDraft] = useState(() => ({
    firstName: initial ? (initial.firstName ?? initial.name.split(" ")[0] ?? "") : "",
    lastName: initial ? (initial.lastName ?? initial.name.split(" ").slice(1).join(" ")) : "",
    postnom: initial?.postnom ?? "",
    phone: initial?.phone ?? "",
    email: initial?.email ?? "",
    place: placeDraft(initial?.place, city),
    zoneIds: initial ? courierZones(initial).map((zone) => zone.id) : [],
    /** Zones choisies à la main : l'adresse n'y touche plus. */
    zonesPicked: initial ? courierZones(initial).length > 0 : false,
    vehicleTypes: initial?.vehicleTypes ?? (initial?.vehicleType ? [initial.vehicleType] : []),
    maxWeightKg: initial?.maxWeightGrams ? String(initial.maxWeightGrams / 1000).replace(".", ",") : "",
  }));
  const [problem, setProblem] = useState<string | null>(null);
  const dirty = useChanged(draft, String(open));
  const patch = (next: Partial<typeof draft>) => {
    setProblem(null);
    setDraft((prev) => ({ ...prev, ...next }));
  };
  const set = (key: "firstName" | "lastName" | "postnom" | "phone" | "email" | "maxWeightKg") => (value: string) =>
    patch({ [key]: value });
  // La réponse du GPS arrive plus tard : des zones choisies à la main entre-temps restent.
  const setPlace = (place: typeof draft.place) => {
    setProblem(null);
    setDraft((prev) => ({ ...prev, place, zoneIds: prev.zonesPicked ? prev.zoneIds : zonesAt(zones, place) }));
  };
  // Ancienne adresse en texte libre : gardée tant qu'une adresse détaillée ne la remplace pas.
  const freeAddress = initial?.place?.commune ? null : (initial?.address ?? null);
  const shownZones = zonesOf(zones, draft.place.city.id, draft.zoneIds);
  const mainZone = zones.find((zone) => zone.id === draft.zoneIds[0]);
  const mainVehicle = draft.vehicleTypes[0];

  function submit() {
    const maxWeightGrams = Math.round(Number(draft.maxWeightKg.replace(",", ".")) * 1000) || null;
    const missing = !draft.firstName.trim()
      ? "Indiquez le prénom."
      : !draft.lastName.trim()
        ? "Indiquez le nom."
        : !draft.phone
          ? "Indiquez le téléphone."
          : !phoneOk(draft.phone, initial?.phone)
            ? "Numéro de téléphone incomplet."
            : (placeProblem(draft.place, !freeAddress) ??
              (draft.maxWeightKg && (!maxWeightGrams || maxWeightGrams < 100 || maxWeightGrams > MAX_WEIGHT_GRAMS)
                ? "Charge maximale : un poids en kilos, par exemple 25."
                : shownZones.length > 0 && draft.zoneIds.length === 0
                  ? "Choisissez au moins une zone de livraison."
                  : null));
    setProblem(missing);
    if (missing) return;
    onSubmit({
      firstName: draft.firstName.trim(),
      lastName: draft.lastName.trim(),
      postnom: orNull(draft.postnom),
      phone: draft.phone,
      email: orNull(draft.email),
      zoneIds: draft.zoneIds,
      maxWeightGrams,
      ...(detailed
        ? { ...placeInput(draft.place, freeAddress), vehicleTypes: draft.vehicleTypes }
        : { address: placeText(draft.place, freeAddress) ?? "", vehicleType: mainVehicle ?? null }),
    });
  }

  return (
    <FormSheet
      open={open}
      title={title}
      message={
        initial
          ? "Le numéro est aussi l’identifiant de connexion du livreur."
          : "Un compte Kuetu Shop est créé avec ce numéro ; son mot de passe provisoire s’affiche ensuite."
      }
      submitLabel={submitLabel}
      busy={busy}
      dirty={dirty}
      problem={problem}
      onClose={onClose}
      onSubmit={submit}
    >
      <FormSection title="Identité et contact">
        <FieldPair>
          <FormInput
            label="Prénom *"
            maxLength={80}
            autoCapitalize="words"
            value={draft.firstName}
            onChangeText={set("firstName")}
          />
          <FormInput
            label="Nom *"
            maxLength={80}
            autoCapitalize="words"
            value={draft.lastName}
            onChangeText={set("lastName")}
          />
        </FieldPair>
        <FormInput
          label="Postnom"
          maxLength={80}
          autoCapitalize="words"
          value={draft.postnom}
          onChangeText={set("postnom")}
        />
        <PhoneInput label="Téléphone *" value={draft.phone} onChange={set("phone")} />
        <FormInput
          label="E-mail"
          maxLength={160}
          keyboardType="email-address"
          autoCapitalize="none"
          value={draft.email}
          onChangeText={set("email")}
        />
      </FormSection>

      <FormSection
        title="Adresse de base"
        hint="D’où part le livreur. « Ma position » relève l’endroit où vous êtes ; ailleurs, écrivez l’adresse."
      >
        <FreeAddress text={freeAddress} />
        <PlaceFields
          value={draft.place}
          pinLabel="Base du livreur"
          onChange={setPlace}
        />
      </FormSection>

      <FormSection
        title={detailed ? "Moyens de transport" : "Moyen de transport"}
        hint={
          !detailed
            ? undefined
            : mainVehicle && draft.vehicleTypes.length > 1
              ? `Moyen principal : ${VEHICLE_LABEL[mainVehicle]}, le premier choisi.`
              : "Un ou plusieurs. Le premier choisi est le principal."
        }
      >
        <VehiclePicker
          single={!detailed}
          value={draft.vehicleTypes}
          onChange={(vehicleTypes) => patch({ vehicleTypes })}
        />
        <FormInput
          label="Charge maximale (kg)"
          maxLength={8}
          keyboardType="decimal-pad"
          placeholder="Ex. 25"
          value={draft.maxWeightKg}
          onChangeText={set("maxWeightKg")}
        />
      </FormSection>

      {zones.length > 0 ? (
        <FormSection
          title="Zones de livraison"
          hint={
            mainZone
              ? `Zone principale : ${mainZone.commune}. Touchez-en d’autres pour les ajouter.`
              : "Une ou plusieurs, dans une ou plusieurs villes. La commune de l’adresse est cochée toute seule."
          }
        >
          <ZonesByCity
            zones={zones}
            homeCityId={draft.place.city.id}
            value={draft.zoneIds}
            onChange={(update) => {
              setProblem(null);
              setDraft((prev) => ({ ...prev, zoneIds: update(prev.zoneIds), zonesPicked: true }));
            }}
          />
        </FormSection>
      ) : null}
    </FormSheet>
  );
}

function PhoneInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const c = useColors();
  return (
    <View style={local.field}>
      <Text style={[local.label, { color: c.textMuted }]}>{label}</Text>
      <PhoneField value={value} onChange={onChange} accentColor={c.primary} palette={c} />
    </View>
  );
}

function FreeAddress({ text }: { text: string | null }) {
  const c = useColors();
  if (!text) return null;
  return (
    <Text style={[local.free, { color: c.text }]}>
      Adresse actuelle : {text}. Indiquez la commune pour la remplacer par une adresse détaillée.
    </Text>
  );
}

// ─── Partenaire ─────────────────────────────────────────────────────────────

/** Infos du partenaire. `legal` : champs légaux (équipe Kuetu Shop) ; sans `initial` : nouveau partenaire. */
export function PartnerInfoSheet({
  open,
  initial,
  legal,
  detailed,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  initial?: PartnerDetail;
  legal: boolean;
  /** Le serveur accepte l'adresse détaillée et les moyens de transport. */
  detailed: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (input: PartnerInfoInput & { managerPhone?: string }) => void;
}) {
  const [draft, setDraft] = useState(() => ({
    legalName: initial?.name ?? "",
    rccm: initial?.rccm ?? "",
    idnat: initial?.idnat ?? "",
    contactName: initial?.contactName ?? "",
    phone: initial?.phone ?? "",
    email: initial?.email ?? "",
    place: placeDraft(initial?.place),
    vehicleTypes: initial?.vehicleTypes ?? [],
    coverage: initial?.coverage ?? "",
    managerPhone: "",
  }));
  const [problem, setProblem] = useState<string | null>(null);
  const dirty = useChanged(draft, String(open));
  const patch = (next: Partial<typeof draft>) => {
    setProblem(null);
    setDraft((prev) => ({ ...prev, ...next }));
  };
  const set = (key: Exclude<keyof typeof draft, "place" | "vehicleTypes">) => (value: string) =>
    patch({ [key]: value });
  const freeAddress = initial?.place?.commune || initial?.place?.city ? null : (initial?.address ?? null);

  function submit() {
    const missing =
      legal && draft.legalName.trim().length < 2
        ? "Indiquez le nom légal."
        : draft.phone && !phoneOk(draft.phone, initial?.phone)
          ? "Numéro de téléphone incomplet."
          : (placeProblem(draft.place, false) ??
            (draft.coverage.length > MAX_COVERAGE
              ? "Zone de couverture trop longue : choisissez « Toute la ville » à la place des communes."
              : phoneOk(draft.managerPhone)
                ? null
                : "Numéro du compte responsable incomplet."));
    setProblem(missing);
    if (missing) return;
    onSubmit({
      ...(legal
        ? { legalName: draft.legalName.trim(), rccm: orNull(draft.rccm), idnat: orNull(draft.idnat) }
        : {}),
      contactName: orNull(draft.contactName),
      phone: orNull(draft.phone),
      email: orNull(draft.email),
      coverage: orNull(draft.coverage),
      ...(detailed
        ? { ...placeInput(draft.place, freeAddress), vehicleTypes: draft.vehicleTypes }
        : { address: placeText(draft.place, freeAddress) }),
      ...(draft.managerPhone ? { managerPhone: draft.managerPhone } : {}),
    });
  }

  return (
    <FormSheet
      open={open}
      title={initial ? "Modifier les informations" : "Nouveau partenaire"}
      message={legal ? undefined : "Le nom légal et les numéros d’enregistrement se modifient par l’équipe Kuetu Shop."}
      submitLabel={initial ? "Enregistrer" : "Créer"}
      busy={busy}
      dirty={dirty}
      problem={problem}
      onClose={onClose}
      onSubmit={submit}
    >
      {legal ? (
        <FormSection title="Société">
          <FormInput label="Nom légal *" maxLength={160} value={draft.legalName} onChangeText={set("legalName")} />
          <FieldPair>
            <FormInput
              label="RCCM"
              maxLength={80}
              autoCapitalize="none"
              value={draft.rccm}
              onChangeText={set("rccm")}
            />
            <FormInput
              label="ID national"
              maxLength={80}
              autoCapitalize="none"
              value={draft.idnat}
              onChangeText={set("idnat")}
            />
          </FieldPair>
        </FormSection>
      ) : null}

      <FormSection title="Contact">
        <FormInput
          label="Responsable"
          maxLength={120}
          autoCapitalize="words"
          value={draft.contactName}
          onChangeText={set("contactName")}
        />
        <PhoneInput label="Téléphone" value={draft.phone} onChange={set("phone")} />
        <FormInput
          label="E-mail"
          maxLength={160}
          keyboardType="email-address"
          autoCapitalize="none"
          value={draft.email}
          onChangeText={set("email")}
        />
      </FormSection>

      <FormSection
        title="Adresse"
        hint="« Ma position » relève l’endroit où vous êtes ; ailleurs, écrivez l’adresse."
      >
        <FreeAddress text={freeAddress} />
        <PlaceFields value={draft.place} pinLabel="Siège du partenaire" onChange={(place) => patch({ place })} />
      </FormSection>

      {detailed ? (
        <FormSection
          title="Moyens de transport"
          hint="Un ou plusieurs : ce que la société utilise pour livrer."
        >
          <VehiclePicker value={draft.vehicleTypes} onChange={(vehicleTypes) => patch({ vehicleTypes })} />
        </FormSection>
      ) : null}

      <FormSection
        title="Zone de couverture"
        hint="Villes et communes où la société livre, dans un ou plusieurs pays."
      >
        <CoverageByCity
          homeCityId={draft.place.city.id}
          text={draft.coverage}
          onChange={(update) => {
            setProblem(null);
            setDraft((prev) => ({ ...prev, coverage: update(prev.coverage) }));
          }}
        />
        <FormInput
          label="Récapitulatif, à compléter si besoin"
          maxLength={MAX_COVERAGE}
          multiline
          placeholder="Ex. Gombe, Limete, Kampemba (Lubumbashi)"
          value={draft.coverage}
          onChangeText={set("coverage")}
        />
      </FormSection>

      {initial ? null : (
        <FormSection
          title="Accès à l’espace partenaire"
          hint="Facultatif. Le responsable doit déjà avoir un compte Kuetu Shop avec ce numéro."
        >
          <PhoneInput
            label="Numéro du compte responsable"
            value={draft.managerPhone}
            onChange={set("managerPhone")}
          />
        </FormSection>
      )}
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
        <FormInput label="Motif (facultatif)" maxLength={240} value={reason} onChangeText={setReason} multiline />
      ) : null}
    </FormSheet>
  );
}

/** Saisie d'un numéro de compte Kuetu Shop (ajout d'un responsable). */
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
      canSubmit={isValidContactPhone(phone)}
      dirty={Boolean(phone)}
      onClose={onClose}
      onSubmit={() => onSubmit(phone)}
    >
      <PhoneInput label="Téléphone du compte" value={phone} onChange={setPhone} />
    </FormSheet>
  );
}

const local = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: {
    maxHeight: "92%",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 10,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { flex: 1, minWidth: 0, fontSize: 17, fontWeight: "900" },
  cross: { width: 44, height: 44, marginRight: -11, alignItems: "center", justifyContent: "center" },
  message: { marginTop: -6, fontSize: 12, lineHeight: 17 },
  content: { gap: 20, paddingBottom: 4 },
  problem: { color: "#E5484D", fontSize: 13, lineHeight: 18, fontWeight: "700" },
  destructive: {
    minHeight: 50,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    backgroundColor: "rgba(239,68,68,0.18)",
  },
  destructiveText: { color: "#FF453A", fontSize: 15, fontWeight: "900", textAlign: "center" },
  field: { gap: 6 },
  label: { fontSize: 12, fontWeight: "700" },
  free: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "rgba(127,127,140,0.14)",
    fontSize: 13,
    lineHeight: 18,
  },
});
