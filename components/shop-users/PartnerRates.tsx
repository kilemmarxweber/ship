import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { AddCity, CityGroup } from "@/components/shop-users/city-groups";
import { FieldPair, FormSection } from "@/components/shop-users/form-parts";
import { ActionButton } from "@/components/shop-users/ui";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type Grid = {
  rates: { cityId: string; baseCents: number; ratePerKmCents: number }[];
  cities: { id: string; name: string }[];
};
type Row = { base: string; km: string };
type Draft = Record<string, Row>;

const EMPTY: Row = { base: "", km: "" };
const EXAMPLE_KM = 5;
const DANGER = "#EF4444";
/** Plafonds du serveur, en dollars. */
const MAX_BASE = 10_000;
const MAX_KM = 1_000;

/** Vide : 0. Illisible, négatif ou trop grand : null. */
function cents(text: string, max: number) {
  const value = Number(text.trim().replace(",", "."));
  return Number.isFinite(value) && value >= 0 && value <= max ? Math.round(value * 100) : null;
}

const amount = (value: number) => String(value / 100).replace(".", ",");
const draftOf = (grid: Grid): Draft =>
  Object.fromEntries(grid.rates.map((r) => [r.cityId, { base: amount(r.baseCents), km: amount(r.ratePerKmCents) }]));

/** Grille de la société de livraison : un tarif à la distance par ville. */
export function PartnerRates({ partnerId, homeCityId }: { partnerId: string; homeCityId?: string | null }) {
  const c = useColors();
  const queryClient = useQueryClient();
  const url = `/api/partners/${encodeURIComponent(partnerId)}/rates`;
  const key = ["partner-rates", partnerId];
  const query = useQuery({ queryKey: key, queryFn: () => api<Grid>(url) });
  // Saisie en cours ; null : la grille du serveur s'affiche.
  const [edited, setEdited] = useState<Draft | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const muted = [styles.note, { color: c.textMuted }];

  const grid = query.data;
  if (!grid) return <Text style={muted}>{query.isError ? "Tarifs indisponibles." : "Chargement…"}</Text>;

  const saved = draftOf(grid);
  const draft = edited ?? saved;
  const nameOf = (cityId: string) => grid.cities.find((city) => city.id === cityId)?.name;
  const priced = Object.keys(draft);
  // Rien encore : la ville de la société est proposée d'office.
  const home = homeCityId && nameOf(homeCityId) ? homeCityId : null;
  const shown = priced.length === 0 && home ? [home] : priced;
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);
  const edit = (next: Draft) => {
    setProblem(null);
    setEdited(next);
  };

  async function save() {
    if (busy) return;
    const rates = Object.entries(draft).map(([cityId, row]) => ({
      cityId,
      baseCents: cents(row.base, MAX_BASE),
      ratePerKmCents: cents(row.km, MAX_KM),
    }));
    const wrong = rates.find((row) => row.baseCents === null || row.ratePerKmCents === null);
    if (wrong) {
      setProblem(`${nameOf(wrong.cityId) ?? "Tarif"} : indiquez un montant en dollars, par exemple 2,50.`);
      return;
    }
    setBusy(true);
    try {
      queryClient.setQueryData(key, await api<Grid>(url, { method: "PUT", body: JSON.stringify({ rates }) }));
      setEdited(null);
      showToast("Tarifs enregistrés");
    } catch (error) {
      showToast(friendlyError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormSection
      title="Tarifs par ville"
      hint="Prix d’une course : prise en charge + prix par km entre la boutique et le client. Dans une ville sans tarif, celui de la zone s’applique."
    >
      {shown.map((cityId) => {
        const row = draft[cityId] ?? EMPTY;
        const base = cents(row.base, MAX_BASE);
        const km = cents(row.km, MAX_KM);
        const field = (name: keyof Row, label: string, wrong: boolean) => (
          <View style={styles.field}>
            <Text style={muted}>{label}</Text>
            <View style={[styles.box, { borderColor: wrong ? DANGER : HAIRLINE, backgroundColor: c.card }]}>
              <TextInput
                value={row[name]}
                onChangeText={(value) => edit({ ...draft, [cityId]: { ...row, [name]: value } })}
                keyboardType="decimal-pad"
                maxLength={9}
                placeholder="0"
                placeholderTextColor={c.textMuted}
                accessibilityLabel={`${label} à ${nameOf(cityId) ?? "cette ville"}`}
                style={[styles.input, { color: c.text }]}
              />
              <Text style={{ color: c.textMuted }}>$</Text>
            </View>
          </View>
        );
        return (
          <CityGroup
            key={cityId}
            cityId={cityId}
            name={nameOf(cityId)}
            onRemove={
              draft[cityId]
                ? () => edit(Object.fromEntries(Object.entries(draft).filter(([id]) => id !== cityId)))
                : undefined
            }
          >
            <FieldPair>
              {field("base", "Prise en charge", base === null)}
              {field("km", "Prix par km", km === null)}
            </FieldPair>
            {base !== null && km !== null && base + km > 0 ? (
              <Text style={muted}>
                Course de {EXAMPLE_KM} km :{" "}
                <Text style={[styles.price, { color: c.text }]}>{formatMoney(base + km * EXAMPLE_KM)}</Text>
              </Text>
            ) : null}
          </CityGroup>
        );
      })}
      <AddCity
        first={shown.length === 0}
        only={grid.cities.map((city) => city.id).filter((id) => !shown.includes(id))}
        onAdd={(id) => edit({ ...draft, [id]: EMPTY })}
      />
      {problem ? (
        <Text accessibilityRole="alert" style={[styles.problem, { color: DANGER }]}>
          {problem}
        </Text>
      ) : null}
      <ActionButton
        icon="save"
        label={busy ? "Enregistrement…" : "Enregistrer les tarifs"}
        tone="blue"
        disabled={busy || !changed}
        onPress={() => void save()}
      />
      <Text style={muted}>
        ShipShop prélève sa commission sur chaque course. Un nouveau tarif ne change que les prochains achats.
      </Text>
    </FormSection>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 12, lineHeight: 17 },
  field: { gap: 6 },
  box: { flexDirection: "row", alignItems: "center", minHeight: 46, borderWidth: 1, borderRadius: 12, paddingRight: 12 },
  input: { flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: 12, fontSize: 15 },
  price: { fontWeight: "800" },
  problem: { fontSize: 13, lineHeight: 18, fontWeight: "600" },
});
