import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { LabeledInput, Notice, Radio } from "@/components/shipments/parts";
import { ShipButton } from "@/components/ui/ShipButton";
import { askConfirm } from "@/src/confirm";
import { formatMoney } from "@/src/format";
import { formatEstimate, formatWeight, kgText, parseKg, sanitizeCm, sanitizeKg } from "@/src/product-measures";
import {
  billableGrams,
  cargoCents,
  delayText,
  MODE_ICON,
  MODE_LABEL,
  totalGrams,
  type Parcel,
  type ShipmentDetail,
  type TripOption,
} from "@/src/shipments";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

const MAX_PARCELS = 20;

type ParcelText = { key: number; kg: string; lengthCm: string; widthCm: string; heightCm: string };
const SIDES = [
  ["lengthCm", "Longueur"],
  ["widthCm", "Largeur"],
  ["heightCm", "Hauteur"],
] as const;

const emptyParcel = (key: number): ParcelText => ({ key, kg: "", lengthCm: "", widthCm: "", heightCm: "" });
const parcelText = (parcel: Parcel, key: number): ParcelText => ({
  key,
  kg: kgText(parcel.weightGrams),
  lengthCm: String(parcel.lengthCm ?? ""),
  widthCm: String(parcel.widthCm ?? ""),
  heightCm: String(parcel.heightCm ?? ""),
});
const toParcel = (text: ParcelText): Parcel => ({
  weightGrams: parseKg(text.kg) ?? 0,
  lengthCm: Number(text.lengthCm) || null,
  widthCm: Number(text.widthCm) || null,
  heightCm: Number(text.heightCm) || null,
});

/** Montant : chiffres, une virgule, deux décimales. */
function sanitizeAmount(raw: string) {
  const [whole = "", ...rest] = raw.replace(/\./g, ",").replace(/[^\d,]/g, "").split(",");
  return rest.length ? `${whole},${rest.join("").slice(0, 2)}` : whole;
}
const amountCents = (text: string) => Math.round((Number.parseFloat(text.replace(",", ".")) || 0) * 100) || null;
/** Vide : null ; « 0 » reste 0 (pas de douane). */
const centsOrZero = (text: string) => (text.trim() ? (amountCents(text) ?? 0) : null);
const amountText = (cents: number) => (cents / 100).toFixed(2).replace(".", ",").replace(/,00$/, "");

/**
 * Pesée et prix du transport. Le total affiché est recalculé par le serveur à
 * partir du tarif enregistré ; le client doit ensuite l'accepter.
 */
export function WeighForm({
  shipment,
  busy,
  onSubmit,
}: {
  shipment: ShipmentDetail;
  busy: boolean;
  onSubmit: (body: object) => void;
}) {
  const c = useColors();
  const { options, quote, preferredMode, paidCents } = shipment;
  const [rateId, setRateId] = useState(
    () => (options.find((option) => option.mode === (quote?.mode ?? preferredMode)) ?? options[0])?.rateId ?? "",
  );
  const [parcels, setParcels] = useState<ParcelText[]>(() =>
    quote ? quote.parcels.map(parcelText) : [emptyParcel(0)],
  );
  const [amount, setAmount] = useState("");
  const abroad = shipment.kind === "INTERNATIONAL";
  const [customs, setCustoms] = useState(() => (quote && abroad ? amountText(quote.customsCents) : ""));
  const [fees, setFees] = useState(() => (quote?.feesCents ? amountText(quote.feesCents) : ""));
  const [feesLabel, setFeesLabel] = useState(() => quote?.feesLabel ?? "");
  const [note, setNote] = useState("");
  const option = options.find((o) => o.rateId === rateId) ?? options[0];

  if (!option) {
    return (
      <Notice tone="warning">
        {`Aucun tarif n’est actif de ${shipment.from} à ${shipment.to}. Demande à l’équipe Kuetu Shop d’en ajouter un.`}
      </Notice>
    );
  }

  const byVolume = option.volumetricDivisor != null;
  const values = parcels.map(toParcel);
  const weighed = values.every((p) => p.weightGrams > 0);
  const measured = !byVolume || values.every((p) => p.lengthCm && p.widthCm && p.heightCm);
  const manualCents = option.pricePerKgCents == null ? amountCents(amount) : null;
  const cargo = option.pricePerKgCents == null ? manualCents : cargoCents(values, option);
  // Douane fixée par l'équipe sur ce tarif, sinon indiquée ici (0 s'il n'y en a pas).
  const customsCents = abroad ? (option.customsCents ?? centsOrZero(customs)) : 0;
  const feesCents = abroad ? (amountCents(fees) ?? 0) : 0;
  const feesNamed = feesCents === 0 || feesLabel.trim().length > 0;
  const total = cargo != null && customsCents != null ? cargo + customsCents + feesCents : null;
  const ready = weighed && measured && Boolean(cargo) && customsCents != null && feesNamed;
  const billed = billableGrams(values, option.volumetricDivisor);
  const due = (total ?? 0) - paidCents;
  const estimate = formatEstimate(shipment.estimatedWeight);
  const money = (cents: number) => formatMoney(cents, option.currency);
  const muted = { color: c.textMuted, fontSize: 12, lineHeight: 17 };
  const heading = { color: c.text, fontSize: 13, fontWeight: "800" as const };

  const edit = (key: number, change: Partial<ParcelText>) =>
    setParcels((list) => list.map((parcel) => (parcel.key === key ? { ...parcel, ...change } : parcel)));

  return (
    <View style={{ gap: 14 }}>
      <View accessibilityRole="radiogroup" accessibilityLabel="Moyen de transport" style={{ gap: 8 }}>
        <Text style={heading}>Transport</Text>
        {options.map((o) => (
          <RateOption
            key={o.rateId}
            option={o}
            wanted={o.mode === preferredMode}
            selected={o.rateId === option.rateId}
            onPick={() => setRateId(o.rateId)}
          />
        ))}
      </View>

      <View style={{ gap: 10 }}>
        <Text style={heading}>Colis emballé et pesé</Text>
        {estimate ? <Text style={muted}>Estimation d’après les fiches : {estimate}. Pèse le vrai colis.</Text> : null}
        {parcels.map((parcel, index) => (
          <View key={parcel.key} style={styles.parcel}>
            <View style={styles.parcelTop}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <LabeledInput
                  label={parcels.length > 1 ? `Colis ${index + 1} : poids (kg)` : "Poids (kg)"}
                  placeholder="Ex. 12,5"
                  keyboardType="decimal-pad"
                  value={parcel.kg}
                  onChangeText={(text) => edit(parcel.key, { kg: sanitizeKg(text) })}
                />
              </View>
              {parcels.length > 1 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Retirer le colis ${index + 1}`}
                  onPress={() =>
                    void askConfirm({ title: `Retirer le colis ${index + 1} ?`, confirmLabel: "Retirer" }).then(
                      (sure) => {
                        if (sure) setParcels((list) => list.filter((p) => p.key !== parcel.key));
                      },
                    )
                  }
                  style={styles.trash}
                >
                  <Ionicons name="trash-outline" size={18} color={c.textMuted} />
                </Pressable>
              ) : null}
            </View>
            {byVolume ? (
              <View style={styles.sides}>
                {SIDES.map(([side, label]) => (
                  <View key={side} style={{ flex: 1, minWidth: 0 }}>
                    <LabeledInput
                      label={`${label} (cm)`}
                      keyboardType="number-pad"
                      value={parcel[side]}
                      onChangeText={(text) => edit(parcel.key, { [side]: sanitizeCm(text) })}
                    />
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        ))}
        {parcels.length < MAX_PARCELS ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setParcels((list) => [...list, emptyParcel(Math.max(...list.map((p) => p.key)) + 1)])}
            style={styles.add}
          >
            <Ionicons name="add" size={18} color={c.primary} />
            <Text style={{ color: c.primary, fontSize: 14, fontWeight: "800" }}>Ajouter un colis</Text>
          </Pressable>
        ) : null}
      </View>

      {option.pricePerKgCents == null ? (
        <LabeledInput
          label={`Montant demandé par le transporteur (${option.currency})`}
          hint={option.minCents > 0 ? `Minimum : ${money(option.minCents)}` : undefined}
          placeholder="Ex. 25"
          keyboardType="decimal-pad"
          value={amount}
          onChangeText={(text) => setAmount(sanitizeAmount(text))}
        />
      ) : null}

      {abroad ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Envoi vers un autre pays</Text>
          {option.customsCents != null ? (
            <Text style={{ color: c.text, fontSize: 14 }}>
              {`Douane et formalités : ${money(option.customsCents)}, fixées par Kuetu Shop pour ce tarif.`}
            </Text>
          ) : (
            <LabeledInput
              label={`Douane et formalités (${option.currency})`}
              hint="0 s’il n’y en a pas"
              placeholder="Ex. 15"
              keyboardType="decimal-pad"
              value={customs}
              onChangeText={(text) => setCustoms(sanitizeAmount(text))}
            />
          )}
          <LabeledInput
            label={`Autres frais (${option.currency}, facultatif)`}
            placeholder="0"
            keyboardType="decimal-pad"
            value={fees}
            onChangeText={(text) => setFees(sanitizeAmount(text))}
          />
          <LabeledInput
            label="Nom de ces frais"
            placeholder="Ex. emballage renforcé"
            value={feesLabel}
            onChangeText={setFeesLabel}
            maxLength={80}
          />
        </View>
      ) : null}

      <LabeledInput label="Message au client (facultatif)" value={note} onChangeText={setNote} maxLength={300} />

      <View style={styles.total} accessibilityLiveRegion="polite">
        {ready ? (
          <>
            {abroad ? (
              <>
                <Line label="Transport" value={money(cargo ?? 0)} />
                <Line label="Douane et formalités" value={money(customsCents ?? 0)} />
                {feesCents > 0 ? <Line label={feesLabel.trim()} value={money(feesCents)} /> : null}
              </>
            ) : null}
            <View style={styles.totalRow}>
              <Text style={[styles.totalText, { color: c.text }]}>{abroad ? "Total" : "Prix du transport"}</Text>
              <Text style={[styles.totalText, { color: c.text }]}>{money(total ?? 0)}</Text>
            </View>
            <Text style={muted}>
              {formatWeight(totalGrams(values))}
              {billed > totalGrams(values) ? ` · ${formatWeight(billed)} facturés (volume)` : ""}
              {option.pricePerKgCents != null && cargo === option.minCents ? " · minimum du transporteur" : ""}
            </Text>
            {paidCents > 0 ? (
              <Text style={[muted, { color: c.text }]}>
                {due > 0
                  ? `Déjà payé : ${money(paidCents)}. Le client paiera ${money(due)} en plus.`
                  : `Le client a déjà payé ${money(paidCents)} : rien à demander de plus.`}
              </Text>
            ) : null}
          </>
        ) : (
          <Text style={muted}>
            {!weighed
              ? "Indique le poids pour voir le prix."
              : !measured
                ? "Ce transporteur tient compte du volume : indique les trois dimensions."
                : !cargo
                  ? "Indique le montant demandé par le transporteur."
                  : customsCents == null
                    ? "Indique la douane et les formalités (0 s’il n’y en a pas)."
                    : "Donne un nom aux autres frais : le client doit savoir ce qu’il paie."}
          </Text>
        )}
      </View>

      <ShipButton
        label={paidCents > 0 ? "Demander le complément" : "Envoyer le prix au client"}
        busy={busy}
        disabled={!ready || due <= 0}
        onPress={() =>
          onSubmit({
            action: "quote",
            rateId: option.rateId,
            parcels: byVolume ? values : values.map(({ weightGrams }) => ({ weightGrams })),
            manualCents,
            ...(abroad
              ? {
                  customsCents: option.customsCents == null ? customsCents : null,
                  feesCents,
                  feesLabel: feesCents > 0 ? feesLabel.trim() : null,
                }
              : {}),
            note,
          })
        }
      />
    </View>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  const c = useColors();
  return (
    <View style={styles.totalRow}>
      <Text style={{ flex: 1, minWidth: 0, color: c.text, fontSize: 14 }}>{label}</Text>
      <Text style={{ color: c.text, fontSize: 14 }}>{value}</Text>
    </View>
  );
}

function RateOption({
  option,
  wanted,
  selected,
  onPick,
}: {
  option: TripOption;
  wanted: boolean;
  selected: boolean;
  onPick: () => void;
}) {
  const c = useColors();
  const name = [MODE_LABEL[option.mode], option.provider].filter(Boolean).join(" · ");
  const price =
    option.pricePerKgCents == null ? "Sur devis" : `${formatMoney(option.pricePerKgCents, option.currency)} / kg`;
  const delay = delayText(option.minDays, option.maxDays);
  return (
    <Pressable
      onPress={onPick}
      accessibilityRole="radio"
      aria-checked={selected}
      accessibilityLabel={[name, price, delay, wanted ? "choisi par le client" : null].filter(Boolean).join(", ")}
      style={[
        styles.option,
        { borderColor: selected ? c.primary : HAIRLINE },
        selected && { backgroundColor: `${c.primary}14` },
      ]}
    >
      <Ionicons name={MODE_ICON[option.mode]} size={20} color={selected ? c.primary : c.textMuted} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: c.text, fontSize: 14, fontWeight: "800" }}>{name}</Text>
        {wanted ? <Text style={{ color: c.primary, fontSize: 12 }}>Choisi par le client</Text> : null}
      </View>
      <View style={{ alignItems: "flex-end" }}>
        <Text style={{ color: c.text, fontSize: 13, fontWeight: "700" }}>{price}</Text>
        {delay ? <Text style={{ color: c.textMuted, fontSize: 12 }}>{delay}</Text> : null}
      </View>
      <Radio selected={selected} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  parcel: { gap: 10, borderRadius: 14, borderWidth: 1, borderColor: HAIRLINE, padding: 12 },
  parcelTop: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  trash: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: HAIRLINE,
  },
  sides: { flexDirection: "row", gap: 8 },
  add: { minHeight: 44, flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6 },
  total: { gap: 4, borderRadius: 12, backgroundColor: "rgba(127,127,140,0.1)", padding: 12 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  totalText: { fontSize: 15, fontWeight: "800" },
  option: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
});
