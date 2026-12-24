import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { ActionButton, Card } from "@/components/shop-users/ui";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type Grid = {
  rates: { cityId: string; baseCents: number; ratePerKmCents: number }[];
  cities: { id: string; name: string }[];
};
type Draft = Record<string, { base: string; km: string }>;

const cents = (value: string) => Math.max(0, Math.round(Number(value.replace(",", ".")) * 100) || 0);

/** Grille de la société de livraison : un tarif à la distance par ville. */
export function PartnerRates({ partnerId }: { partnerId: string }) {
  const c = useColors();
  const queryClient = useQueryClient();
  const url = `/api/partners/${encodeURIComponent(partnerId)}/rates`;
  const key = ["partner-rates", partnerId];
  const query = useQuery({ queryKey: key, queryFn: () => api<Grid>(url) });
  // Saisie en cours ; tant qu'elle est vide, la grille du serveur s'affiche.
  const [edited, setEdited] = useState<Draft>({});
  const [busy, setBusy] = useState(false);
  const muted = [styles.note, { color: c.textMuted }];

  const grid = query.data;
  if (!grid) return <Text style={muted}>{query.isError ? "Tarifs indisponibles." : "Chargement…"}</Text>;

  const saved: Draft = Object.fromEntries(
    grid.rates.map((r) => [r.cityId, { base: String(r.baseCents / 100), km: String(r.ratePerKmCents / 100) }]),
  );
  const draft: Draft = { ...saved, ...edited };

  async function save() {
    if (busy) return;
    setBusy(true);
    try {
      const rates = Object.entries(draft).map(([cityId, row]) => ({
        cityId,
        baseCents: cents(row.base),
        ratePerKmCents: cents(row.km),
      }));
      queryClient.setQueryData(key, await api<Grid>(url, { method: "PUT", body: JSON.stringify({ rates }) }));
      setEdited({});
      showToast("Tarifs enregistrés");
    } catch (error) {
      showToast(friendlyError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Text style={muted}>Prix d’une course : prise en charge + prix par km entre la boutique et le client. ShipShop prélève sa commission sur chaque course. Ville vide : le tarif de zone s’applique. Les nouveaux achats seulement.</Text>
      {grid.cities.map((city) => {
        const row = draft[city.id] ?? { base: "", km: "" };
        const field = (name: "base" | "km", label: string) => (
          <View style={styles.field}>
            <Text style={muted}>{label}</Text>
            <TextInput
              value={row[name]}
              onChangeText={(value) => setEdited((all) => ({ ...all, [city.id]: { ...row, [name]: value } }))}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={c.textMuted}
              accessibilityLabel={`${label} à ${city.name}`}
              style={[styles.input, { color: c.text, borderColor: c.cardBorder }]}
            />
          </View>
        );
        return (
          <Card key={city.id}>
            <Text style={[styles.city, { color: c.text }]}>{city.name}</Text>
            <View style={styles.row}>
              {field("base", "Prise en charge (USD)")}
              {field("km", "Prix par km (USD)")}
            </View>
          </Card>
        );
      })}
      <ActionButton icon="save" label={busy ? "Enregistrement…" : "Enregistrer les tarifs"} tone="blue" onPress={save} />
    </>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 12, lineHeight: 17 },
  city: { fontSize: 15, fontWeight: "800" },
  row: { flexDirection: "row", gap: 10 },
  field: { flex: 1, gap: 4 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14 },
});
