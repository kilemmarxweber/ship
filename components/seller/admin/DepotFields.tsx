import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { ParcelMap } from "@/components/orders/ParcelMap";
import { LabeledInput } from "@/components/shipments/parts";
import { CityPicker } from "@/components/ui/CityPicker";
import { PlaceChips } from "@/components/ui/PlaceChips";
import { placeKey, reverseGeo, useCommunes, type CityChoice } from "@/src/cities";
import { geoErrorCode, getDeviceCoords, openAppPermissionSettings, openDeviceLocationSettings } from "@/src/geo";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

/** Point de retrait : ville, adresse détaillée et position GPS. */
export type Depot = {
  city: CityChoice;
  commune: string;
  quartier: string;
  avenue: string;
  parcelle: string;
  /** « latitude, longitude ». Vide : centre de la ville. */
  position: string;
};

/** « -11.66, 27.48 », tel que copié depuis une carte. Vide : pas de position. */
export function parsePosition(text: string) {
  if (!text.trim()) return { lat: null, lng: null };
  const match = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(text);
  return match ? { lat: Number(match[1]), lng: Number(match[2]) } : null;
}

type Outcome = { text: string; failed?: boolean; settings?: () => void };

/** Même saisie que l'adresse de livraison du panier. */
export function DepotFields({
  value,
  onChange,
  cityLocked,
}: {
  value: Depot;
  onChange: (next: Depot) => void;
  /** Partenaire existant : sa ville ne change pas. */
  cityLocked: boolean;
}) {
  const c = useColors();
  const [locating, setLocating] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const communes = useCommunes(value.city.id);
  const set = (patch: Partial<Depot>) => onChange({ ...value, ...patch });
  const at = parsePosition(value.position);

  async function locate() {
    setLocating(true);
    setOutcome(null);
    try {
      const here = await getDeviceCoords();
      const position = `${here.latitude.toFixed(6)}, ${here.longitude.toFixed(6)}`;
      const precision = here.accuracy && here.accuracy > 0 ? ` · précision ~${Math.round(here.accuracy)} m` : "";
      const geo = await reverseGeo(here.latitude, here.longitude).catch(() => null);
      if (!geo) {
        set({ position });
        setOutcome({ text: `Position enregistrée${precision}. Complétez l’adresse à la main.` });
        return;
      }
      // La ville déjà choisie ne change pas : la position doit s'y trouver.
      if (value.city.id && geo.city.id !== value.city.id) {
        setOutcome({
          text: `Votre position n’est pas à ${value.city.name}${geo.city.name ? ` (${geo.city.name})` : ""}. Saisissez l’adresse, ou copiez les coordonnées du point depuis une carte.`,
          failed: true,
        });
        return;
      }
      set({
        city: geo.city.id ? geo.city : value.city,
        commune: geo.commune || value.commune,
        quartier: geo.quartier || value.quartier,
        avenue: geo.avenue || value.avenue,
        parcelle: geo.houseNumber || value.parcelle,
        position,
      });
      setOutcome({ text: `Position enregistrée${precision}` });
    } catch (cause) {
      const code = geoErrorCode(cause);
      setOutcome(
        code === "permission"
          ? {
              text: "Autorisez l’accès à la position pour ShipShop.",
              failed: true,
              settings: () => void openAppPermissionSettings(),
            }
          : code === "services"
            ? {
                text: "Le GPS du téléphone est éteint.",
                failed: true,
                settings: () => void openDeviceLocationSettings(),
              }
            : { text: "Position introuvable. Réessayez dans quelques secondes.", failed: true },
      );
    } finally {
      setLocating(false);
    }
  }

  return (
    <View style={{ gap: 12 }}>
      {cityLocked ? null : (
        <View style={{ gap: 6 }}>
          <Text style={[styles.label, { color: c.textMuted }]}>Ville d’arrivée</Text>
          <CityPicker
            palette={c}
            value={value.city}
            // Autre ville : l'adresse et la position saisies n'y correspondent plus.
            onChange={(city) => {
              setOutcome(null);
              onChange({ city, commune: "", quartier: "", avenue: "", parcelle: "", position: "" });
            }}
          />
        </View>
      )}
      <Pressable
        onPress={() => void locate()}
        disabled={locating}
        accessibilityRole="button"
        accessibilityLabel="Utiliser ma position"
        style={[styles.gps, { borderColor: c.primary }]}
      >
        {locating ? (
          <ActivityIndicator color={c.primary} />
        ) : (
          <Ionicons name="locate" size={18} color={c.primary} />
        )}
        <Text style={{ color: c.primary, fontSize: 14, fontWeight: "800" }}>{locating ? "GPS…" : "Ma position"}</Text>
      </Pressable>
      {outcome ? (
        <View style={{ gap: 4 }}>
          <Text
            accessibilityRole={outcome.failed ? "alert" : undefined}
            style={{ color: outcome.failed ? "#E5484D" : c.textMuted, fontSize: 13, lineHeight: 18 }}
          >
            {outcome.text}
          </Text>
          {outcome.settings ? (
            <Pressable onPress={outcome.settings} accessibilityRole="button" style={styles.link}>
              <Text style={{ color: c.primary, fontSize: 13, fontWeight: "800" }}>Ouvrir les réglages</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {at?.lat != null && at.lng != null ? (
        <ParcelMap mode="pin" courier={null} destination={{ lat: at.lat, lng: at.lng }} label="Point de retrait" />
      ) : null}
      <View>
        <LabeledInput label="Commune" maxLength={80} value={value.commune} onChangeText={(commune) => set({ commune })} />
        <PlaceChips
          names={communes.map((row) => row.name)}
          text={value.commune}
          onPick={(commune) => set({ commune, quartier: "", avenue: "" })}
          palette={c}
        />
      </View>
      <View>
        <LabeledInput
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
      <LabeledInput label="Avenue" maxLength={120} value={value.avenue} onChangeText={(avenue) => set({ avenue })} />
      <LabeledInput
        label="Parcelle / n°"
        maxLength={60}
        value={value.parcelle}
        onChangeText={(parcelle) => set({ parcelle })}
      />
      <LabeledInput
        label="Position (facultatif)"
        hint="Remplie par « Ma position ». Sert au prix et au trajet des livraisons ; vide : centre de la ville"
        placeholder="-11.66, 27.48"
        value={value.position}
        onChangeText={(position) => set({ position })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 12, fontWeight: "700" },
  gps: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: HAIRLINE,
  },
  link: { minHeight: 36, justifyContent: "center", alignSelf: "flex-start" },
});
