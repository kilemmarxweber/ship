import { useQuery } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { liveInfoQuery, startsTime } from "@/src/event-live";
import { useSession } from "@/src/session";
import { useColors } from "@/src/use-colors";

/** Bouton du direct sur la fiche d'un événement ; l'organisateur y prépare le sien. */
export function LiveEntry({ eventId }: { eventId: string }) {
  const c = useColors();
  const token = useSession((state) => state.token);
  const info = useQuery({ ...liveInfoQuery(eventId, token), refetchInterval: 30_000 }).data;
  if (!info || (!info.enabled && !info.staff)) return null;
  const over = info.state === "ENDED" || info.state === "CANCELLED";
  if (info.enabled && over && !info.paid && !info.staff) return null;
  const onAir = info.enabled && info.state === "LIVE";
  const today = new Date(info.event.startsAt).toDateString() === new Date().toDateString();
  const label = !info.enabled
    ? "Diffuser cet événement en direct"
    : info.staff
      ? "Gérer le direct"
      : onAir
        ? "Voir en direct"
        : info.state === "REPLAY"
          ? "Revoir l’événement"
          : "Voir le direct";
  return (
    <View style={{ gap: 6 }}>
      {info.enabled && !over && info.state !== "REPLAY" && (onAir || today) ? (
        <Text style={styles.alert}>
          ● {onAir ? "En direct maintenant" : `Aujourd’hui à ${startsTime(info.event.startsAt)} en direct`}
        </Text>
      ) : null}
      <Pressable
        onPress={() => router.push(`/events/live/${eventId}` as Href)}
        accessibilityRole="button"
        style={[styles.button, onAir ? { backgroundColor: "#dc2626" } : { borderWidth: 1, borderColor: c.cardBorder }]}
      >
        <Text style={{ color: onAir ? "#fff" : c.text, fontWeight: "800" }}>{label}</Text>
      </Pressable>
      {info.enabled && !over && info.state !== "REPLAY" && !info.paid ? (
        <Text style={{ color: c.textMuted, fontSize: 12, textAlign: "center" }}>
          5 minutes gratuites, puis billet ou forfait
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  alert: { color: "#dc2626", fontWeight: "800", textAlign: "center" },
  button: { minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 14 },
});
