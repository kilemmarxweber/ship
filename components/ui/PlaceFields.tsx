import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ParcelMap } from "@/components/orders/ParcelMap";
import { CityPicker } from "@/components/ui/CityPicker";
import { FormInput } from "@/components/ui/FormInput";
import { GpsButton, useGps } from "@/components/ui/GpsButton";
import { PlaceChips } from "@/components/ui/PlaceChips";
import { placeKey, useCommunes } from "@/src/cities";
import { parsePosition, type PlaceDraft } from "@/src/people-place";
import { useColors } from "@/src/use-colors";

/**
 * Adresse par GPS ou à la main, comme l'adresse de livraison du panier : point
 * de retrait d'un transporteur, base d'un livreur, siège d'un partenaire.
 */
export function PlaceFields({
  value,
  onChange,
  cityLabel = "Ville",
  cityLocked = false,
  pinLabel,
  coordinates = false,
}: {
  value: PlaceDraft;
  onChange: (next: PlaceDraft) => void;
  cityLabel?: string;
  /** La ville ne change pas : la position doit s'y trouver. */
  cityLocked?: boolean;
  /** Nom du point sur la carte. */
  pinLabel: string;
  /** Coordonnées à lire et à coller ; sinon la position se retire d'un toucher. */
  coordinates?: boolean;
}) {
  const c = useColors();
  const gps = useGps();
  const communes = useCommunes(value.city.id);
  const set = (patch: Partial<PlaceDraft>) => onChange({ ...value, ...patch });
  const at = parsePosition(value.position);

  const locate = () =>
    gps.locate((here, geo) => {
      const position = `${here.latitude.toFixed(6)}, ${here.longitude.toFixed(6)}`;
      const saved = `Position enregistrée${here.accuracy && here.accuracy > 0 ? ` · précision ~${Math.round(here.accuracy)} m` : ""}`;
      if (!geo) {
        set({ position });
        return { text: `${saved}. Complétez l’adresse à la main.` };
      }
      const elsewhere = Boolean(value.city.id) && geo.city.id !== value.city.id;
      if (elsewhere && geo.city.id && !cityLocked && !coordinates) {
        // Autre ville : toute l'adresse suit, rien de l'ancienne n'y correspond.
        onChange({
          city: geo.city,
          commune: geo.commune,
          quartier: geo.quartier,
          avenue: geo.avenue,
          parcelle: geo.houseNumber,
          position,
        });
        return { text: saved };
      }
      // Sinon la ville déjà choisie ne change pas : la position doit s'y trouver.
      if (elsewhere) {
        return {
          text: `Votre position n’est pas à ${value.city.name}${geo.city.name ? ` (${geo.city.name})` : ""}. ${coordinates ? "Saisissez l’adresse, ou copiez les coordonnées du point depuis une carte." : "Écrivez l’adresse à la main."}`,
          failed: true,
        };
      }
      set({
        city: geo.city.id ? geo.city : value.city,
        commune: geo.commune || value.commune,
        quartier: geo.quartier || value.quartier,
        avenue: geo.avenue || value.avenue,
        parcelle: geo.houseNumber || value.parcelle,
        position,
      });
      return { text: saved };
    });

  return (
    <View style={{ gap: 12 }}>
      {cityLocked ? null : (
        <View style={{ gap: 6 }}>
          <Text style={[styles.label, { color: c.textMuted }]}>{cityLabel}</Text>
          <CityPicker
            palette={c}
            value={value.city}
            // Autre ville : l'adresse et la position saisies n'y correspondent plus.
            onChange={(city) => {
              gps.clear();
              onChange({ city, commune: "", quartier: "", avenue: "", parcelle: "", position: "" });
            }}
          />
        </View>
      )}
      <GpsButton gps={gps} onPress={() => void locate()} />
      {at?.lat != null && at.lng != null ? (
        <ParcelMap mode="pin" courier={null} destination={{ lat: at.lat, lng: at.lng }} label={pinLabel} />
      ) : null}
      <View>
        <FormInput label="Commune" maxLength={80} value={value.commune} onChangeText={(commune) => set({ commune })} />
        <PlaceChips
          names={communes.map((row) => row.name)}
          text={value.commune}
          onPick={(commune) => set({ commune, quartier: "", avenue: "" })}
          palette={c}
        />
      </View>
      <View>
        <FormInput
          label="Quartier"
          maxLength={80}
          value={value.quartier}
          onChangeText={(quartier) => set({ quartier })}
        />
        <PlaceChips
          names={communes.find((row) => placeKey(row.name) === placeKey(value.commune))?.quartiers ?? []}
          text={value.quartier}
          onPick={(quartier) => set({ quartier })}
          palette={c}
        />
      </View>
      <FormInput label="Avenue" maxLength={120} value={value.avenue} onChangeText={(avenue) => set({ avenue })} />
      <FormInput
        label="Parcelle / n°"
        maxLength={60}
        value={value.parcelle}
        onChangeText={(parcelle) => set({ parcelle })}
      />
      {coordinates ? (
        <FormInput
          label="Position (facultatif)"
          hint="Remplie par « Ma position ». Sert au prix et au trajet des livraisons ; vide : centre de la ville"
          placeholder="-11.66, 27.48"
          value={value.position}
          onChangeText={(position) => set({ position })}
        />
      ) : value.position ? (
        <View style={styles.saved}>
          <Ionicons name="location" size={17} color={SAVED} />
          <Text style={[styles.savedText, { color: SAVED }]}>Position enregistrée</Text>
          <Pressable
            onPress={() => {
              gps.clear();
              set({ position: "" });
            }}
            accessibilityRole="button"
            accessibilityLabel="Retirer la position"
            style={styles.remove}
          >
            <Ionicons name="close" size={16} color={SAVED} />
            <Text style={{ color: SAVED, fontSize: 13, fontWeight: "800" }}>Retirer</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

/** Vert lisible sur fond clair comme sombre. */
const SAVED = "#00A84F";

const styles = StyleSheet.create({
  label: { fontSize: 12, fontWeight: "700" },
  saved: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 12,
    paddingLeft: 12,
    backgroundColor: "rgba(0,200,83,0.14)",
  },
  savedText: { flex: 1, minWidth: 0, fontSize: 13, fontWeight: "700" },
  remove: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, paddingHorizontal: 12 },
});
