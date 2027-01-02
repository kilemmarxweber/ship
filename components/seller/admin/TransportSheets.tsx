import { Ionicons } from "@expo/vector-icons";
import { useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { LabeledInput } from "@/components/shipments/parts";
import { CityPicker } from "@/components/ui/CityPicker";
import { Modal } from "@/components/ui/Modal";
import { PhoneField } from "@/components/ui/PhoneField";
import { PlaceFields } from "@/components/ui/PlaceFields";
import { ShipButton } from "@/components/ui/ShipButton";
import { NO_CITY, useCities, type CityChoice } from "@/src/cities";
import { formatMoney } from "@/src/format";
import { useChanged, useGuardedClose } from "@/src/nav/back";
import { parsePosition, type PlaceDraft } from "@/src/people-place";
import { isValidContactPhone } from "@/src/phone";
import { MODE_LABEL, TRANSPORT_MODES, type TransportMode } from "@/src/shipments";
import { HAIRLINE } from "@/src/theme";
import {
  amountText,
  APP_CURRENCIES,
  digits,
  parseAmount,
  sanitizeAmount,
  type Company,
  type DestinationPartner,
  type ModeDefault,
  type Provider,
  type Rate,
  type TransportRoute,
} from "@/src/transport-admin";
import { useColors } from "@/src/use-colors";

/** Enregistre ; renvoie la raison d'un refus, sinon null (la fenêtre se ferme). */
export type Save = (method: "POST" | "PATCH", body: object, done: string) => Promise<string | null>;

type SheetProps = { onClose: () => void; save: Save };

const MODE_CHOICES = TRANSPORT_MODES.map((value) => ({ value, label: MODE_LABEL[value] }));
const number = (text: string) => (text ? Number(text) : null);

/* --------------------------------- Pièces -------------------------------- */

function FormSheet({
  title,
  hint,
  error,
  busy,
  dirty,
  action,
  onClose,
  onSubmit,
  children,
}: {
  title: string;
  hint?: string;
  error: string | null;
  busy: boolean;
  /** Saisie commencée : fermer demande avant de la perdre. */
  dirty: boolean;
  action: string;
  onClose: () => void;
  onSubmit: () => void;
  children: ReactNode;
}) {
  const fenetre = useFenetre();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const close = useGuardedClose(onClose, { dirty, busy });
  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable style={[styles.backdrop, fenetre.fond]} onPress={close} accessibilityLabel="Fermer" />
        <View style={[styles.sheet, { backgroundColor: c.card, paddingBottom: insets.bottom + 16 }, fenetre.feuille]}>
          <View style={styles.head}>
            <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>
              {title}
            </Text>
            <Pressable onPress={close} hitSlop={10} accessibilityRole="button" accessibilityLabel="Fermer">
              <Ionicons name="close" size={22} color={c.text} />
            </Pressable>
          </View>
          {hint ? <Text style={[styles.hint, { color: c.textMuted }]}>{hint}</Text> : null}
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 4 }}>
            {children}
          </ScrollView>
          {error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          ) : null}
          <ShipButton label={action} busy={busy} onPress={onSubmit} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function useSubmit({ onClose, save }: SheetProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(method: "POST" | "PATCH", body: object, done: string) {
    setBusy(true);
    setError(null);
    const refused = await save(method, body, done);
    setBusy(false);
    if (refused) setError(refused);
    else onClose();
  }
  return { busy, error, setError, submit };
}

export function Chips<T extends string>({
  label,
  options,
  selected,
  onPick,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  selected: readonly T[];
  onPick: (value: T) => void;
}) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={[styles.label, { color: c.textMuted }]}>{label}</Text>
      <View style={styles.chips}>
        {options.map((option) => {
          const on = selected.includes(option.value);
          return (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              aria-pressed={on}
              onPress={() => onPick(option.value)}
              style={[styles.chip, { borderColor: on ? c.primary : HAIRLINE }, on && { backgroundColor: `${c.primary}1F` }]}
            >
              <Text numberOfLines={1} style={{ color: on ? c.primary : c.textMuted, fontSize: 14, fontWeight: "800" }}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Check({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="checkbox"
      aria-checked={value}
      onPress={() => onChange(!value)}
      style={styles.check}
    >
      <Ionicons name={value ? "checkbox" : "square-outline"} size={22} color={value ? c.primary : c.textMuted} />
      <Text style={{ color: c.text, fontSize: 14, flex: 1 }}>{label}</Text>
    </Pressable>
  );
}

function Note({ children }: { children: ReactNode }) {
  const c = useColors();
  return (
    <View style={[styles.note, { borderColor: HAIRLINE }]}>
      <Text style={{ color: c.text, fontSize: 13, lineHeight: 19 }}>{children}</Text>
    </View>
  );
}

/* --------------------------------- Route --------------------------------- */

/** Nouvelle route, ou une ville vers toutes les autres villes de son pays. */
export function RouteSheet({ defaults, ...sheet }: SheetProps & { defaults: ModeDefault[] }) {
  const c = useColors();
  const { busy, error, setError, submit } = useSubmit(sheet);
  const { data } = useCities();
  const [from, setFrom] = useState<CityChoice>(NO_CITY);
  const [to, setTo] = useState<CityChoice>(NO_CITY);
  const [toAll, setToAll] = useState(false);
  const [kind, setKind] = useState<"INTERCITY" | "REGIONAL">("INTERCITY");
  const [bothWays, setBothWays] = useState(true);
  const [modes, setModes] = useState<TransportMode[]>([]);
  const [prices, setPrices] = useState<Partial<Record<TransportMode, string>>>({});
  const country = (id: string | null) => data?.cities.find((city) => city.id === id)?.countryIso;
  const countryName = data?.countries.find((c) => c.iso2 === country(from.id))?.name ?? "son pays";
  const international = Boolean(!toAll && from.id && to.id && country(from.id) !== country(to.id));
  const general = (mode: TransportMode) => defaults.find((d) => d.mode === mode);
  // Entre deux pays, pas de tarif général : sur devis tant que l'équipe ne fixe pas un prix.
  const price = (mode: TransportMode) => prices[mode] ?? (international ? "" : amountText(general(mode)?.pricePerKgCents));

  function onSubmit() {
    if (!from.id || (!toAll && !to.id)) {
      setError(toAll ? "Choisissez la ville de départ." : "Choisissez les deux villes.");
      return;
    }
    void submit(
      "POST",
      {
        type: "route",
        fromCityId: from.id,
        toCityId: toAll ? null : to.id,
        toAll,
        kind: toAll ? "INTERCITY" : kind,
        bothWays,
        rates: modes.map((mode) => ({
          mode,
          pricePerKgCents: parseAmount(price(mode)),
          currency: general(mode)?.currency ?? "USD",
        })),
      },
      toAll ? `Routes ajoutées vers les villes de ${countryName}` : "Route ajoutée",
    );
  }

  const dirty = useChanged([from.id, to.id, toAll, kind, bothWays, modes, prices], "");
  return (
    <FormSheet
      title="Nouvelle route"
      hint="Le transporteur, les délais et le minimum se règlent ensuite sur chaque moyen."
      error={error}
      busy={busy}
      dirty={dirty}
      action="Créer"
      onClose={sheet.onClose}
      onSubmit={onSubmit}
    >
      <View style={{ gap: 6 }}>
        <Text style={[styles.label, { color: c.textMuted }]}>Ville de départ</Text>
        <CityPicker palette={c} value={from} onChange={setFrom} />
      </View>
      <Check label={`Vers toutes les autres villes de ${countryName}`} value={toAll} onChange={setToAll} />
      {toAll ? (
        <Note>
          Une route interurbaine est créée vers chaque ville qui n’en a pas encore, avec les moyens et les prix
          ci-dessous. Les routes déjà réglées ne changent pas. Retirez ensuite un moyen là où il n’existe pas (par
          exemple l’avion vers une ville sans aéroport).
        </Note>
      ) : (
        <>
          <View style={{ gap: 6 }}>
            <Text style={[styles.label, { color: c.textMuted }]}>Ville d’arrivée</Text>
            <CityPicker palette={c} value={to} onChange={setTo} />
          </View>
          {international ? (
            <Note>Internationale : les deux villes sont dans des pays différents.</Note>
          ) : (
            <Chips
              label="Type de route"
              options={[
                { value: "INTERCITY", label: "Interurbaine" },
                { value: "REGIONAL", label: "Régionale" },
              ]}
              selected={[kind]}
              onPick={setKind}
            />
          )}
        </>
      )}
      <Chips
        label="Moyens disponibles"
        options={MODE_CHOICES}
        selected={modes}
        onPick={(mode) => setModes((now) => (now.includes(mode) ? now.filter((m) => m !== mode) : [...now, mode]))}
      />
      {TRANSPORT_MODES.filter((mode) => modes.includes(mode)).map((mode) => (
        <LabeledInput
          key={mode}
          label={`${MODE_LABEL[mode]}, par kilo (${general(mode)?.currency ?? "USD"})`}
          hint="Vide : sur devis"
          placeholder="Sur devis"
          keyboardType="decimal-pad"
          value={price(mode)}
          onChangeText={(text) => setPrices((now) => ({ ...now, [mode]: sanitizeAmount(text) }))}
        />
      ))}
      <Check
        label={toAll ? "Créer aussi les routes du retour, aux mêmes prix" : "Créer aussi la route du retour, aux mêmes prix"}
        value={bothWays}
        onChange={setBothWays}
      />
    </FormSheet>
  );
}

/* --------------------------------- Tarif --------------------------------- */

/** Un moyen de transport sur une route : prix, délais, validité, douane si international. */
export function RateSheet({
  route,
  rate,
  providers,
  defaults,
  ...sheet
}: SheetProps & { route: TransportRoute; rate: Rate | null; providers: Provider[]; defaults: ModeDefault[] }) {
  const { busy, error, submit } = useSubmit(sheet);
  const international = route.kind === "INTERNATIONAL";
  const c = useColors();
  const general = (mode: TransportMode) => defaults.find((d) => d.mode === mode);
  const suggested = (mode: TransportMode) => (international ? "" : amountText(general(mode)?.pricePerKgCents));
  const [form, setForm] = useState(() => {
    const mode = rate?.mode ?? TRANSPORT_MODES.find((m) => !route.rates.some((r) => r.mode === m)) ?? "BUS";
    return {
      /** Tarif existant : un seul moyen. Nouveau : un ou plusieurs. */
      modes: [mode] as TransportMode[],
      providerId: rate?.providerId ?? "",
      prices: (rate ? { [mode]: amountText(rate.pricePerKgCents) } : {}) as Partial<Record<TransportMode, string>>,
      currency: rate?.currency ?? general(mode)?.currency ?? "USD",
      min: amountText(rate?.minCents || null),
      minDays: rate?.minDays?.toString() ?? "",
      maxDays: rate?.maxDays?.toString() ?? "",
      validFrom: rate?.validFrom ?? "",
      validTo: rate?.validTo ?? "",
      divisor: rate?.volumetricDivisor?.toString() ?? "",
      customs: rate?.customsCents != null ? amountText(rate.customsCents) || "0" : "",
    };
  });
  const set = (patch: Partial<typeof form>) => setForm((now) => ({ ...now, ...patch }));
  const usable = providers.filter(
    (p) => form.modes.every((mode) => p.modes.includes(mode)) && (p.isActive || p.id === rate?.providerId),
  );
  const priceOf = (mode: TransportMode) => form.prices[mode] ?? suggested(mode);

  function pickMode(mode: TransportMode) {
    const modes = rate ? [mode] : TRANSPORT_MODES.filter((m) => (m === mode) !== form.modes.includes(m));
    if (modes.length === 0) return;
    const keeps = providers.some((p) => p.id === form.providerId && modes.every((m) => p.modes.includes(m)));
    set({
      modes,
      providerId: keeps ? form.providerId : "",
      // Tarif existant : son prix suit le changement de moyen. Nouveau : la devise suit le premier moyen.
      ...(rate
        ? { prices: { [mode]: priceOf(form.modes[0]!) } }
        : modes[0] !== form.modes[0]
          ? { currency: general(modes[0]!)?.currency ?? "USD" }
          : {}),
    });
  }

  function onSubmit() {
    const terms = {
      providerId: form.providerId || null,
      currency: form.currency,
      minCents: parseAmount(form.min) ?? 0,
      minDays: number(form.minDays),
      maxDays: number(form.maxDays),
      validFrom: form.validFrom.trim() || null,
      validTo: form.validTo.trim() || null,
      volumetricDivisor: number(form.divisor),
      customsCents: international ? parseAmount(form.customs) : null,
    };
    const values = form.modes.map((mode) => ({ ...terms, mode, pricePerKgCents: parseAmount(priceOf(mode)) }));
    void (rate
      ? submit("PATCH", { type: "rate", id: rate.id, rate: values[0] }, "Tarif modifié")
      : values.length === 1
        ? submit("POST", { type: "rate", routeId: route.id, rate: values[0] }, "Moyen de transport ajouté")
        : submit("POST", { type: "rates", routeId: route.id, rates: values }, "Moyens de transport ajoutés"));
  }

  const dirty = useChanged(form, "");
  return (
    <FormSheet
      title={rate ? "Modifier le tarif" : "Ajouter un moyen de transport"}
      hint={`${route.fromCity.name} → ${route.toCity.name}`}
      error={error}
      busy={busy}
      dirty={dirty}
      action="Enregistrer"
      onClose={sheet.onClose}
      onSubmit={onSubmit}
    >
      <Chips
        label={rate ? "Moyen" : "Moyens (un ou plusieurs)"}
        options={MODE_CHOICES}
        selected={form.modes}
        onPick={pickMode}
      />
      <Chips
        label="Transporteur (facultatif)"
        options={[{ value: "", label: "Non précisé" }, ...usable.map((p) => ({ value: p.id, label: p.name }))]}
        selected={[form.providerId]}
        onPick={(providerId) => set({ providerId })}
      />
      {form.modes.map((mode) => (
        <LabeledInput
          key={mode}
          label={form.modes.length > 1 ? `${MODE_LABEL[mode]}, par kilo` : "Prix au kilo"}
          hint="Vide : sur devis"
          placeholder="Sur devis"
          keyboardType="decimal-pad"
          value={priceOf(mode)}
          onChangeText={(text) => set({ prices: { ...form.prices, [mode]: sanitizeAmount(text) } })}
        />
      ))}
      {form.modes.length > 1 ? (
        <Text style={[styles.hint, { color: c.textMuted }]}>
          Les réglages ci-dessous valent pour chaque moyen choisi ; chacun se modifie ensuite séparément.
        </Text>
      ) : null}
      <Chips
        label="Devise"
        options={APP_CURRENCIES.map((value) => ({ value, label: value }))}
        selected={[form.currency as (typeof APP_CURRENCIES)[number]]}
        onPick={(currency) => set({ currency })}
      />
      <LabeledInput
        label="Minimum facturé"
        hint="Même pour un petit colis"
        placeholder="Aucun"
        keyboardType="decimal-pad"
        value={form.min}
        onChangeText={(text) => set({ min: sanitizeAmount(text) })}
      />
      <LabeledInput
        label="Diviseur volumétrique"
        hint="Vide : poids réel seul. Avion : souvent 6000"
        placeholder="Aucun"
        keyboardType="number-pad"
        maxLength={5}
        value={form.divisor}
        onChangeText={(text) => set({ divisor: digits(text) })}
      />
      <View style={styles.pair}>
        <View style={{ flex: 1 }}>
          <LabeledInput
            label="Délai min. (jours)"
            keyboardType="number-pad"
            maxLength={3}
            value={form.minDays}
            onChangeText={(text) => set({ minDays: digits(text) })}
          />
        </View>
        <View style={{ flex: 1 }}>
          <LabeledInput
            label="Délai max. (jours)"
            keyboardType="number-pad"
            maxLength={3}
            value={form.maxDays}
            onChangeText={(text) => set({ maxDays: digits(text) })}
          />
        </View>
      </View>
      <View style={styles.pair}>
        <View style={{ flex: 1 }}>
          <LabeledInput
            label="Valable du"
            placeholder="AAAA-MM-JJ"
            maxLength={10}
            value={form.validFrom}
            onChangeText={(validFrom) => set({ validFrom })}
          />
        </View>
        <View style={{ flex: 1 }}>
          <LabeledInput
            label="Jusqu’au (inclus)"
            placeholder="AAAA-MM-JJ"
            maxLength={10}
            value={form.validTo}
            onChangeText={(validTo) => set({ validTo })}
          />
        </View>
      </View>
      {international ? (
        <LabeledInput
          label={`Douane et formalités, par envoi (${form.currency})`}
          hint="Vide : le Business indique le montant à la pesée. 0 : pas de douane"
          placeholder="À indiquer par le Business"
          keyboardType="decimal-pad"
          value={form.customs}
          onChangeText={(text) => set({ customs: sanitizeAmount(text) })}
        />
      ) : null}
    </FormSheet>
  );
}

/* ------------------------------ Transporteur ------------------------------ */

export function ProviderSheet({ provider, ...sheet }: SheetProps & { provider: Provider | null }) {
  const { busy, error, submit } = useSubmit(sheet);
  const [form, setForm] = useState({
    name: provider?.name ?? "",
    modes: provider?.modes ?? ([] as TransportMode[]),
    phone: provider?.phone ?? "",
    note: provider?.note ?? "",
  });
  const set = (patch: Partial<typeof form>) => setForm((now) => ({ ...now, ...patch }));
  const c = useColors();
  const [problem, setProblem] = useState<string | null>(null);

  function onSubmit() {
    const newPhone = form.phone && form.phone !== (provider?.phone ?? "");
    const refused = newPhone && !isValidContactPhone(form.phone) ? "Numéro de téléphone incomplet." : null;
    setProblem(refused);
    if (refused) return;
    const values = { ...form, phone: form.phone.trim() || null, note: form.note.trim() || null };
    void (provider
      ? submit("PATCH", { type: "provider", id: provider.id, ...values }, "Transporteur modifié")
      : submit("POST", { type: "provider", ...values }, "Transporteur ajouté"));
  }

  const dirty = useChanged(form, "");
  return (
    <FormSheet
      title={provider ? "Modifier le transporteur" : "Nouveau transporteur"}
      hint="Compagnie de bus, agence de fret ou compagnie aérienne qui porte les colis."
      error={problem ?? error}
      busy={busy}
      dirty={dirty}
      action="Enregistrer"
      onClose={sheet.onClose}
      onSubmit={onSubmit}
    >
      <LabeledInput label="Nom" maxLength={80} value={form.name} onChangeText={(name) => set({ name })} />
      <Chips
        label="Moyens proposés"
        options={MODE_CHOICES}
        selected={form.modes}
        onPick={(mode) => set({ modes: form.modes.includes(mode) ? form.modes.filter((m) => m !== mode) : [...form.modes, mode] })}
      />
      <View style={{ gap: 6 }}>
        <Text style={[styles.label, { color: c.textMuted }]}>Téléphone (facultatif)</Text>
        <PhoneField value={form.phone} onChange={(phone) => set({ phone })} palette={c} />
      </View>
      <LabeledInput label="Note interne (facultatif)" maxLength={300} value={form.note} onChangeText={(note) => set({ note })} />
    </FormSheet>
  );
}

/* ------------------------------- Partenaire ------------------------------- */

/** Société de livraison qui reçoit, dans une ville, les colis venus d'ailleurs. */
export function PartnerSheet({
  partner,
  companies,
  ...sheet
}: SheetProps & { partner: DestinationPartner | null; companies: Company[] }) {
  const c = useColors();
  const { busy, error, setError, submit } = useSubmit(sheet);
  const [companyId, setCompanyId] = useState(partner?.companyId ?? "");
  const [depot, setDepot] = useState<PlaceDraft>(() => ({
    city: partner ? { id: partner.city.id, name: partner.city.name } : NO_CITY,
    commune: partner?.commune ?? "",
    quartier: partner?.quartier ?? "",
    avenue: partner?.avenue ?? "",
    parcelle: partner?.parcelle ?? "",
    position: partner?.lat != null ? `${partner.lat}, ${partner.lng}` : "",
  }));
  const [phone, setPhone] = useState(partner?.phone ?? "");
  const company = companies.find((row) => row.id === companyId);

  function pickCompany(id: string) {
    setCompanyId(id);
    if (!phone) setPhone(companies.find((row) => row.id === id)?.phone ?? "");
  }

  function onSubmit() {
    const at = parsePosition(depot.position);
    const detail = {
      commune: depot.commune.trim(),
      quartier: depot.quartier.trim(),
      avenue: depot.avenue.trim(),
      parcelle: depot.parcelle.trim(),
    };
    const detailed = Object.values(detail).some(Boolean);
    // Ancien point de retrait en texte libre : on peut le garder tel quel.
    const needsCommune = !partner || Boolean(partner.commune) || detailed;
    const newPhone = phone && phone !== (partner?.phone ?? "");
    const refused = !companyId
      ? "Choisissez la société."
      : !depot.city.id
        ? "Choisissez la ville."
        : needsCommune && !detail.commune
          ? "Indiquez la commune."
          : newPhone && !isValidContactPhone(phone)
            ? "Numéro de téléphone incomplet."
            : !at
              ? "Position non reconnue : écrivez la latitude puis la longitude, par exemple -11.66, 27.48."
              : null;
    if (refused || !at) {
      setError(refused);
      return;
    }
    // `address` : lue telle quelle par un serveur pas encore à jour.
    const address = detailed
      ? [detail.avenue, detail.parcelle, detail.quartier, detail.commune, depot.city.name].filter(Boolean).join(", ")
      : (partner?.address ?? "");
    const values = { ...detail, address, phone: phone || null, ...at };
    void (partner
      ? submit("PATCH", { type: "partner", id: partner.id, ...values }, "Partenaire modifié")
      : submit("POST", { type: "partner", companyId, cityId: depot.city.id, ...values }, "Partenaire ajouté"));
  }

  const dirty = useChanged([companyId, depot, phone], "");
  return (
    <FormSheet
      title={partner ? `${partner.name} à ${partner.city.name}` : "Partenaire à l’arrivée"}
      hint="Société de livraison qui reçoit les colis venus d’autres villes."
      error={error}
      busy={busy}
      dirty={dirty}
      action="Enregistrer"
      onClose={sheet.onClose}
      onSubmit={onSubmit}
    >
      {partner ? null : companies.length ? (
        <Chips
          label="Société"
          options={companies.map((row) => ({ value: row.id, label: row.name }))}
          selected={[companyId]}
          onPick={pickCompany}
        />
      ) : (
        <Note>Aucune société de livraison active : créez-la d’abord parmi les partenaires.</Note>
      )}
      {!partner && company?.address ? <Note>Adresse de la société : {company.address}</Note> : null}
      {partner && !partner.commune ? (
        <Note>Adresse actuelle : {partner.address}. Indiquez la commune pour la remplacer par une adresse détaillée.</Note>
      ) : null}
      <Text style={[styles.label, { color: c.text }]}>Point de retrait : le client y vient, les livreurs en partent.</Text>
      <PlaceFields
        value={depot}
        onChange={setDepot}
        cityLabel="Ville d’arrivée"
        cityLocked={Boolean(partner)}
        pinLabel="Point de retrait"
        coordinates
      />
      <View style={{ gap: 6 }}>
        <Text style={[styles.label, { color: c.textMuted }]}>Téléphone du point de retrait (vide : celui de la société)</Text>
        <PhoneField value={phone} onChange={setPhone} palette={c} />
      </View>
    </FormSheet>
  );
}

/* ------------------------------ Tarif général ------------------------------ */

/** Valeur proposée quand on ajoute ce moyen à une route ; ne change aucune route existante. */
export function DefaultPrice({ value, busy, save }: { value: ModeDefault; busy: boolean; save: Save }) {
  const c = useColors();
  const [price, setPrice] = useState(amountText(value.pricePerKgCents));
  const [currency, setCurrency] = useState(value.currency);
  const [error, setError] = useState<string | null>(null);
  const changed = parseAmount(price) !== value.pricePerKgCents || currency !== value.currency;
  return (
    <View style={[styles.defaultBox, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
      <LabeledInput
        label={`${MODE_LABEL[value.mode]}, par kilo`}
        hint={value.pricePerKgCents == null ? "Vide : sur devis" : `Actuel : ${formatMoney(value.pricePerKgCents, value.currency)} / kg`}
        placeholder="Sur devis"
        keyboardType="decimal-pad"
        value={price}
        onChangeText={(text) => setPrice(sanitizeAmount(text))}
      />
      <Chips
        label="Devise"
        options={APP_CURRENCIES.map((code) => ({ value: code, label: code }))}
        selected={[currency as (typeof APP_CURRENCIES)[number]]}
        onPick={setCurrency}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <ShipButton
        label="Enregistrer"
        variant="ghost"
        busy={busy}
        disabled={!changed}
        onPress={() =>
          void save(
            "PATCH",
            { type: "default", mode: value.mode, pricePerKgCents: parseAmount(price), currency },
            "Tarif général modifié",
          ).then(setError)
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: {
    maxHeight: "90%",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 10,
  },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  title: { fontSize: 17, fontWeight: "900", flex: 1 },
  hint: { fontSize: 12, lineHeight: 17 },
  error: { color: "#E5484D", fontSize: 13, lineHeight: 18 },
  label: { fontSize: 12, fontWeight: "700" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, justifyContent: "center", maxWidth: "100%" },
  check: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  note: { borderWidth: 1, borderRadius: 12, padding: 10 },
  pair: { flexDirection: "row", gap: 10 },
  defaultBox: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 10 },
});
