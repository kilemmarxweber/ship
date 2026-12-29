import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

import { SearchPicker } from "@/components/ui/SearchPicker";
import { useCities, type CityChoice } from "@/src/cities";
import type { ThemeColors } from "@/src/theme";

/** Ville du référentiel Kwetu Shop, tous pays confondus : champ + liste avec recherche. */
export function CityPicker({
  value,
  onChange,
  palette,
  placeholder = "Choisir la ville",
  only,
}: {
  value: CityChoice;
  onChange: (city: CityChoice) => void;
  palette?: ThemeColors;
  /** Texte du champ vide. */
  placeholder?: string;
  /** Seulement ces villes ; absent : toutes. */
  only?: string[];
}) {
  const { data, isError, isFetching, refetch } = useCities();
  const options = useMemo(() => {
    const countries = new Map(data?.countries.map((c) => [c.iso2, c.name]));
    const cities = (data?.cities ?? []).filter((city) => !only || only.includes(city.id));
    return cities.map((city) => ({
      id: city.id,
      label: city.name,
      hint: [city.provinceName === city.name ? "" : city.provinceName, countries.get(city.countryIso)]
        .filter(Boolean)
        .join(" · "),
    }));
  }, [data, only]);
  const nameOf = (id: string) => data?.cities.find((city) => city.id === id)?.name ?? "";
  const unknown = Boolean(value.name) && !value.id && Boolean(data);

  return (
    <View style={{ gap: 4 }}>
      <SearchPicker
        title="Ville"
        icon="location-outline"
        options={options}
        selectedId={value.id}
        // Identifiant connu avant que la liste soit chargée : le nom suit.
        label={value.name || (value.id ? nameOf(value.id) : "")}
        placeholder={placeholder}
        searchPlaceholder="Ville, province ou pays"
        empty="Aucune ville trouvée"
        loading={isFetching}
        onRetry={isError ? () => void refetch() : undefined}
        onPick={(id) => onChange({ id, name: nameOf(id) })}
        palette={palette}
      />
      {unknown ? (
        <Text style={styles.warn}>
          Cette ville n’est pas encore dans la liste. Choisis la plus proche.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  warn: { color: "#f5b040", fontSize: 12, lineHeight: 17 },
});
