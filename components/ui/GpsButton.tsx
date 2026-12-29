import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { reverseGeo, type GeoPlace } from "@/src/cities";
import { geoErrorCode, getDeviceCoords, openAppPermissionSettings, openDeviceLocationSettings } from "@/src/geo";
import { useColors } from "@/src/use-colors";

/** Ce que la position a donné, dit sous le bouton. */
export type GpsOutcome = { text: string; failed?: boolean; settings?: () => void };
export type GpsPoint = { latitude: number; longitude: number; accuracy?: number | null };

/** Position du téléphone et son adresse ; `geo` est null si l'adresse est introuvable. */
export function useGps() {
  const [locating, setLocating] = useState(false);
  const [outcome, setOutcome] = useState<GpsOutcome | null>(null);

  async function locate(found: (here: GpsPoint, geo: GeoPlace | null) => GpsOutcome) {
    setLocating(true);
    setOutcome(null);
    try {
      const here = await getDeviceCoords();
      const geo = await reverseGeo(here.latitude, here.longitude).catch(() => null);
      setOutcome(found(here, geo));
    } catch (cause) {
      const code = geoErrorCode(cause);
      setOutcome(
        code === "permission"
          ? {
              text: "Autorisez l’accès à la position pour Kwetu Shop.",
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

  return { locating, outcome, locate, clear: () => setOutcome(null) };
}

/** « Ma position » et son résultat. */
export function GpsButton({
  gps,
  label = "Utiliser ma position",
  onPress,
}: {
  gps: ReturnType<typeof useGps>;
  /** Lu par le lecteur d'écran. */
  label?: string;
  onPress: () => void;
}) {
  const c = useColors();
  const { locating, outcome } = gps;
  return (
    <>
      <Pressable
        onPress={onPress}
        disabled={locating}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[styles.button, { borderColor: c.primary }]}
      >
        {locating ? <ActivityIndicator color={c.primary} /> : <Ionicons name="locate" size={18} color={c.primary} />}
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
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  link: { minHeight: 36, justifyContent: "center", alignSelf: "flex-start" },
});
