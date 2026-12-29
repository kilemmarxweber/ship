/** Zones d'un livreur et couverture d'un partenaire, rangées par ville (tous les pays). */
import { Ionicons } from "@expo/vector-icons";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ToggleChips } from "@/components/shop-users/form-parts";
import { CityPicker } from "@/components/ui/CityPicker";
import { FormInput } from "@/components/ui/FormInput";
import { GpsButton, useGps, type GpsOutcome } from "@/components/ui/GpsButton";
import {
  cityNamed,
  foldText,
  NO_CITY,
  placeKey,
  useCities,
  useCommunes,
  type City,
  type GeoPlace,
} from "@/src/cities";
import {
  coverageCities,
  coversCity,
  coversCommune,
  toggleCity,
  toggleCommune,
  withoutCity,
  zonesOf,
} from "@/src/people-place";
import type { ZoneRef } from "@/src/shop-users";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

/** Au-delà, une recherche aide à trouver la commune. */
const SEARCH_FROM = 12;
const WHOLE_CITY = "*";

const unique = (ids: (string | null | undefined)[]) => [...new Set(ids.filter((id): id is string => Boolean(id)))];
const plural = (count: number, word: string) => (count > 0 ? `${count} ${word}${count > 1 ? "s" : ""}` : undefined);

/** Ce qui se règle dans une ville : son nom, son pays, puis `children`. */
export function CityGroup({
  cityId,
  name,
  note,
  onRemove,
  children,
}: {
  cityId: string;
  /** Nom connu avant que la liste des villes soit chargée. */
  name?: string;
  note?: string;
  /** Absent : la ville ne se retire pas. */
  onRemove?: () => void;
  children: ReactNode;
}) {
  const c = useColors();
  const { data } = useCities();
  const city = data?.cities.find((row) => row.id === cityId);
  const title = city?.name ?? name ?? "Ville";
  const country = data?.countries.find((row) => row.iso2 === city?.countryIso)?.name;
  return (
    <View style={[styles.group, { borderColor: HAIRLINE }]}>
      <View style={styles.head}>
        <Ionicons name="location" size={16} color={c.primary} />
        <Text style={[styles.title, { color: c.text }]}>
          {title}
          <Text style={[styles.note, { color: c.textMuted }]}>
            {[country, note].filter(Boolean).map((text) => ` · ${text}`).join("")}
          </Text>
        </Text>
        {onRemove ? (
          <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Retirer ${title}`} style={styles.cross}>
            <Ionicons name="close" size={18} color={c.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/** Ajoute une ville, cherchée par ville, province ou pays. `only` : les seules villes possibles. */
export function AddCity({ only, first, onAdd }: { only?: string[]; first: boolean; onAdd: (cityId: string) => void }) {
  const c = useColors();
  return (
    <CityPicker
      value={NO_CITY}
      placeholder={first ? "Choisir une ville" : "Ajouter une ville"}
      only={only}
      palette={c}
      onChange={(city) => (city.id ? onAdd(city.id) : undefined)}
    />
  );
}

type FoundCity = GeoPlace & { city: { id: string; name: string } };

/** Ville ajoutée à la main, ou par « Ma position » : `onFound` coche la commune et dit ce qui est fait. */
function PickCity({
  first,
  onAdd,
  onFound,
}: {
  first: boolean;
  onAdd: (cityId: string) => void;
  onFound: (geo: FoundCity) => string;
}) {
  const c = useColors();
  const gps = useGps();
  const found = (geo: GeoPlace | null): GpsOutcome => {
    if (!geo) return { text: "Adresse introuvable ici. Choisissez la ville à la main.", failed: true };
    const { id, name } = geo.city;
    if (!id) return { text: `${name || "Cette ville"} n’est pas encore proposée. Choisissez une ville à la main.`, failed: true };
    onAdd(id);
    return { text: onFound({ ...geo, city: { id, name } }) };
  };
  return (
    <View style={styles.pick}>
      <Text style={[styles.label, { color: c.textMuted }]}>Ville</Text>
      <AddCity
        first={first}
        onAdd={(id) => {
          gps.clear();
          onAdd(id);
        }}
      />
      <GpsButton gps={gps} label="Ajouter la ville et la commune où je suis" onPress={() => void gps.locate((_here, geo) => found(geo))} />
    </View>
  );
}

/** Pastilles d'une ville, avec une recherche quand la liste est longue. */
function Choices({
  label,
  options,
  onToggle,
}: {
  label: string;
  options: { id: string; text: string; on: boolean; main?: boolean }[];
  onToggle: (id: string) => void;
}) {
  const c = useColors();
  const [query, setQuery] = useState("");
  const shown = options.filter((option) => foldText(option.text).includes(foldText(query)));
  return (
    <>
      {options.length > SEARCH_FROM ? (
        <FormInput
          label="Rechercher une commune"
          autoCapitalize="none"
          autoCorrect={false}
          value={query}
          onChangeText={setQuery}
        />
      ) : null}
      <ToggleChips label={label} options={shown} onToggle={onToggle} />
      {shown.length === 0 ? <Text style={[styles.note, { color: c.textMuted }]}>Aucune commune ne correspond.</Text> : null}
    </>
  );
}

/**
 * Zones d'un livreur : celles de la ville de son adresse, puis des villes
 * qu'on ajoute. La première zone choisie est la principale.
 */
export function ZonesByCity({
  zones,
  homeCityId,
  value,
  onChange,
}: {
  zones: ZoneRef[];
  homeCityId: string | null;
  value: string[];
  /** Reçoit une mise à jour : la réponse du GPS arrive après d'autres choix. */
  onChange: (update: (zoneIds: string[]) => string[]) => void;
}) {
  const c = useColors();
  const [added, setAdded] = useState<string[]>([]);
  const toggle = (id: string) =>
    onChange((ids) => (ids.includes(id) ? ids.filter((zoneId) => zoneId !== id) : [...ids, id]));
  const optionsOf = (list: ZoneRef[]) =>
    list.map((zone) => ({ id: zone.id, text: zone.commune, on: value.includes(zone.id), main: value[0] === zone.id }));

  // Un ancien serveur ne dit pas la ville des zones : une seule liste.
  if (zones.some((zone) => !zone.cityId)) {
    return <Choices label="Zones de livraison" options={optionsOf(zonesOf(zones, homeCityId, value))} onToggle={toggle} />;
  }

  const cityOf = (zoneId: string) => zones.find((zone) => zone.id === zoneId)?.cityId;
  const cityIds = unique([homeCityId, ...value.map(cityOf), ...added]);
  return (
    <>
      <PickCity
        first={cityIds.length === 0}
        onAdd={(id) => setAdded((ids) => unique([...ids, id]))}
        onFound={({ city, commune }) => {
          const here = zones.filter((zone) => zone.cityId === city.id);
          const zone = here.find((row) => placeKey(row.commune) === placeKey(commune));
          if (!zone) return `${city.name} : ville ajoutée.${here.length > 0 ? " Cochez les zones à la main." : ""}`;
          onChange((ids) => unique([...ids, zone.id]));
          return `${zone.commune}, ${city.name} : zone cochée.`;
        }}
      />
      {cityIds.map((cityId) => {
        const here = zones.filter((zone) => zone.cityId === cityId);
        const count = here.filter((zone) => value.includes(zone.id)).length;
        return (
          <CityGroup
            key={cityId}
            cityId={cityId}
            note={plural(count, "zone")}
            onRemove={
              cityId === homeCityId
                ? undefined
                : () => {
                    setAdded((ids) => ids.filter((id) => id !== cityId));
                    if (count > 0) onChange((ids) => ids.filter((id) => cityOf(id) !== cityId));
                  }
            }
          >
            {here.length > 0 ? (
              <Choices label="Zones de livraison" options={optionsOf(here)} onToggle={toggle} />
            ) : (
              <Text style={[styles.note, { color: c.textMuted }]}>
                Aucune zone de livraison n’est encore ouverte dans cette ville.
              </Text>
            )}
          </CityGroup>
        );
      })}
    </>
  );
}

/** Communes ou villes entières couvertes par un partenaire, dans un ou plusieurs pays. */
export function CoverageByCity({
  homeCityId,
  text,
  onChange,
}: {
  homeCityId: string | null;
  text: string;
  /** Reçoit une mise à jour : la réponse du GPS arrive après d'autres choix. */
  onChange: (update: (text: string) => string) => void;
}) {
  const { data } = useCities();
  const [added, setAdded] = useState<string[]>([]);
  const cities = data?.cities ?? [];
  const written = coverageCities(text).map((name) => cityNamed(cities, name)?.id);
  const shown = unique([homeCityId, ...written, ...added]).flatMap((id) => cities.find((city) => city.id === id) ?? []);
  return (
    <>
      <PickCity
        first={shown.length === 0}
        onAdd={(id) => setAdded((ids) => unique([...ids, id]))}
        onFound={({ city, commune }) => {
          if (!commune) return `${city.name} : ville ajoutée. Cochez les communes à la main.`;
          const home = city.id === homeCityId;
          onChange((now) =>
            coversCity(now, city.name) || coversCommune(now, commune, city.name, home)
              ? now
              : toggleCommune(now, commune, city.name, home),
          );
          return `${commune}, ${city.name} : commune cochée.`;
        }}
      />
      {shown.map((city) => (
        <CoverageCity
          key={city.id}
          city={city}
          home={city.id === homeCityId}
          text={text}
          onChange={onChange}
          onRemove={() => {
            setAdded((ids) => ids.filter((id) => id !== city.id));
            onChange((now) => withoutCity(now, city.name));
          }}
        />
      ))}
    </>
  );
}

function CoverageCity({
  city,
  home,
  text,
  onChange,
  onRemove,
}: {
  city: City;
  home: boolean;
  text: string;
  onChange: (update: (text: string) => string) => void;
  onRemove: () => void;
}) {
  const communes = useCommunes(city.id).map((commune) => commune.name);
  const whole = coversCity(text, city.name);
  const covered = (name: string) => coversCommune(text, name, city.name, home);
  return (
    <CityGroup
      cityId={city.id}
      note={whole ? "toute la ville" : plural(communes.filter(covered).length, "commune")}
      onRemove={home ? undefined : onRemove}
    >
      <Choices
        label="Communes couvertes"
        options={[
          { id: WHOLE_CITY, text: "Toute la ville", on: whole },
          ...communes.map((name) => ({ id: name, text: name, on: covered(name) })),
        ]}
        onToggle={(id) =>
          onChange((now) =>
            id === WHOLE_CITY
              ? toggleCity(now, city.name, communes, home)
              : toggleCommune(now, id, city.name, home),
          )
        }
      />
    </CityGroup>
  );
}

const styles = StyleSheet.create({
  pick: { gap: 8 },
  label: { fontSize: 12, fontWeight: "700" },
  group: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 10 },
  head: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 32 },
  title: { flex: 1, minWidth: 0, fontSize: 14, lineHeight: 19, fontWeight: "800" },
  note: { fontSize: 12, lineHeight: 17, fontWeight: "500" },
  cross: { width: 44, height: 44, marginVertical: -8, marginRight: -8, alignItems: "center", justifyContent: "center" },
});
