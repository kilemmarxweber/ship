import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { AddCity, AddCountry } from "@/components/seller/AddPlace";
import { SearchPicker } from "@/components/ui/SearchPicker";
import { foldText, reverseGeo, useCities } from "@/src/cities";
import { getDeviceCoords } from "@/src/geo";
import { composeShopAddress } from "@/src/shop-address";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

export type ShopLocationDraft = {
  /** Null : pays de la ville choisie, sinon celui du compte. */
  countryIso: string | null;
  cityId: string | null;
  commune: string;
  quartier: string;
  avenue: string;
  parcelle: string;
  /** Point GPS relevé dans la boutique. */
  gps: { lat: number; lng: number } | null;
};

export const EMPTY_SHOP_LOCATION: ShopLocationDraft = {
  countryIso: null,
  cityId: null,
  commune: "",
  quartier: "",
  avenue: "",
  parcelle: "",
  gps: null,
};

/** Champs attendus par les routes boutique. */
export function shopLocationPayload(d: ShopLocationDraft) {
  return {
    cityId: d.cityId,
    commune: d.commune.trim(),
    quartier: d.quartier.trim(),
    address: composeShopAddress(d.avenue, d.parcelle),
    ...(d.gps ?? {}),
  };
}

/** Pays et ville obligatoires, choisis dans les listes ; le reste est libre. */
export function ShopLocationFields({
  value,
  onChange,
  showErrors = false,
  withQuartier = false,
}: {
  value: ShopLocationDraft;
  onChange: (next: ShopLocationDraft) => void;
  /** Formulaire envoyé sans ville : montrer ce qui manque. */
  showErrors?: boolean;
  withQuartier?: boolean;
}) {
  const c = useColors();
  const { data, isError, isFetching, refetch } = useCities();
  const [citySearch, setCitySearch] = useState("");
  const [locating, setLocating] = useState(false);
  const retry = isError ? () => void refetch() : undefined;

  const city = data?.cities.find((item) => item.id === value.cityId) ?? null;
  const countryIso = value.countryIso ?? city?.countryIso ?? data?.homeCountry ?? null;
  const country = data?.countries.find((item) => item.iso2 === countryIso) ?? null;

  const countryOptions = useMemo(() => {
    const count = new Map<string, number>();
    for (const item of data?.cities ?? []) count.set(item.countryIso, (count.get(item.countryIso) ?? 0) + 1);
    return (data?.countries ?? []).map((item) => {
      const n = count.get(item.iso2) ?? 0;
      return {
        id: item.iso2,
        label: item.name,
        hint: n ? `${n} ville${n > 1 ? "s" : ""}` : "Pas encore disponible",
      };
    });
  }, [data]);
  const cityOptions = useMemo(
    () =>
      (data?.cities ?? [])
        .filter((item) => item.countryIso === country?.iso2)
        .map((item) => ({
          id: item.id,
          label: item.name,
          hint: foldText(item.provinceName) === foldText(item.name) ? undefined : item.provinceName || undefined,
        })),
    [data, country?.iso2],
  );
  const closed = country !== null && cityOptions.length === 0;

  /** Le point GPS et la commune désignaient l'ancienne ville. */
  function pickCity(next: string) {
    const moved = value.cityId !== null;
    onChange({
      ...value,
      countryIso: country?.iso2 ?? null,
      cityId: next,
      gps: null,
      ...(moved ? { commune: "", quartier: "" } : {}),
    });
  }

  function pickCountry(iso: string) {
    setCitySearch("");
    onChange({ ...value, countryIso: iso, cityId: null, commune: "", quartier: "", gps: null });
  }

  async function locate() {
    setLocating(true);
    try {
      const at = await getDeviceCoords();
      const place = await reverseGeo(at.latitude, at.longitude);
      const found = data?.cities.find((item) => item.id === place.city.id);
      if (!found) {
        showToast(
          place.city.name
            ? `Kwetu Shop n’est pas encore disponible à ${place.city.name}`
            : "Aucune ville Kwetu Shop à cet endroit : choisis-la dans la liste",
          "error",
        );
        return;
      }
      const moved = value.cityId !== null && value.cityId !== found.id;
      onChange({
        ...value,
        countryIso: found.countryIso,
        cityId: found.id,
        commune: moved || !value.commune.trim() ? place.commune : value.commune,
        quartier: moved ? "" : value.quartier,
        gps: { lat: at.latitude, lng: at.longitude },
      });
      showToast(`Position relevée à ${found.name}`, "success");
    } catch {
      showToast("Position introuvable : autorise la localisation ou choisis la ville à la main", "error");
    } finally {
      setLocating(false);
    }
  }

  const label = (text: string, required = false) => (
    <Text style={[styles.label, { color: c.text }]}>
      {text}
      {required ? (
        <Text style={{ color: "#FF453A" }}> *</Text>
      ) : (
        <Text style={{ color: c.textMuted, fontWeight: "400" }}> (facultatif)</Text>
      )}
    </Text>
  );
  const input = (key: "commune" | "quartier" | "avenue" | "parcelle", title: string, example: string, max: number) => (
    <View style={styles.cell}>
      {label(title)}
      <TextInput
        value={value[key]}
        onChangeText={(text) => onChange({ ...value, [key]: text })}
        placeholder={example}
        placeholderTextColor={c.textMuted}
        maxLength={max}
        style={[styles.input, { color: c.text, backgroundColor: c.fieldBg, borderColor: c.fieldBorder }]}
        accessibilityLabel={title}
      />
    </View>
  );

  return (
    <View style={{ gap: 14 }}>
      <View style={styles.cell}>
        {label("Pays", true)}
        <SearchPicker
          title="Pays"
          icon="globe-outline"
          options={countryOptions}
          selectedId={country?.iso2 ?? null}
          label={country?.name ?? ""}
          placeholder="Choisir le pays"
          searchPlaceholder="Chercher un pays"
          empty="Aucun pays de ce nom"
          loading={isFetching}
          onRetry={retry}
          onPick={pickCountry}
          invalid={showErrors && !country}
          palette={c}
        />
        {showErrors && !country ? <Text style={styles.error}>Choisis le pays</Text> : null}
        {data?.canEdit ? <AddCountry onAdded={pickCountry} /> : null}
      </View>

      <View style={styles.cell}>
        {label("Ville", true)}
        <SearchPicker
          title="Ville"
          icon="location-outline"
          options={cityOptions}
          selectedId={city?.id ?? null}
          label={city?.name ?? ""}
          placeholder={!country ? "Choisis d’abord le pays" : closed ? "Aucune ville" : "Choisir la ville"}
          searchPlaceholder="Chercher une ville"
          empty="Ville absente : Kwetu Shop n’y est pas encore disponible."
          loading={isFetching}
          onRetry={retry}
          onPick={pickCity}
          onSearch={setCitySearch}
          disabled={!country || closed}
          invalid={showErrors && country !== null && !city && !closed}
          palette={c}
        />
        {showErrors && country && !city && !closed ? <Text style={styles.error}>Choisis la ville</Text> : null}
        {closed ? (
          <Text style={[styles.closed, { color: c.text }]}>
            {country.name} : Kwetu Shop n’y est pas encore disponible. Tu ne peux pas y ouvrir de Business pour le moment.
          </Text>
        ) : null}
        {data?.canEdit && country ? <AddCity country={country} search={citySearch} onAdded={pickCity} /> : null}
      </View>

      <Pressable
        disabled={locating || !data}
        onPress={() => void locate()}
        style={[styles.gps, (locating || !data) && { opacity: 0.6 }]}
        accessibilityRole="button"
      >
        {locating ? (
          <ActivityIndicator color={c.primary} style={{ width: 22 }} />
        ) : (
          <Ionicons name={value.gps ? "checkmark-circle" : "locate"} size={22} color={c.primary} />
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: c.text, fontWeight: "800", fontSize: 14 }}>
            {locating ? "Recherche de la position…" : value.gps ? "Position exacte relevée" : "Je suis dans le Business"}
          </Text>
          <Text style={{ color: c.textMuted, fontSize: 12, lineHeight: 17 }}>
            {value.gps
              ? "Touche pour la relever à nouveau"
              : "Conseillé : le GPS remplit la ville et rend les frais de livraison exacts"}
          </Text>
        </View>
      </Pressable>

      {input("commune", "Commune", "Ex. Gombe", 120)}
      {withQuartier ? input("quartier", "Quartier", "Ex. Révolution", 120) : null}
      {input("avenue", "Avenue", "Ex. Av. du Commerce", 150)}
      {input("parcelle", "N° de parcelle", "Ex. 45", 30)}
    </View>
  );
}

const styles = StyleSheet.create({
  cell: { gap: 6 },
  label: { fontSize: 13, fontWeight: "700" },
  input: {
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 15,
    borderWidth: 1,
  },
  error: { color: "#FF453A", fontSize: 12 },
  closed: {
    fontSize: 13,
    lineHeight: 18,
    borderRadius: 12,
    padding: 12,
    backgroundColor: "rgba(245,165,36,0.14)",
  },
  gps: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "rgba(127,127,140,0.3)",
  },
});
