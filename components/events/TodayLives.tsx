import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { mediaUrl } from "@/src/api";
import { eventPosterUrl } from "@/src/event-poster";
import { startsTime, todayLivesQuery } from "@/src/event-live";
import { useColors } from "@/src/use-colors";

/** Alerte des événements diffusés aujourd'hui, avec le bouton du direct. */
export function TodayLives() {
  const c = useColors();
  const events = useQuery(todayLivesQuery).data?.events ?? [];
  if (!events.length) return null;
  return (
    <View style={styles.list}>
      {events.map((event) => {
        const poster = eventPosterUrl(event.imageUrl, event.id);
        const open = () => router.push(`/events/live/${event.id}` as Href);
        return (
          <Pressable
            key={event.id}
            onPress={open}
            accessibilityRole="button"
            accessibilityLabel={`${event.live ? "En direct" : "Direct aujourd’hui"} : ${event.title}`}
            style={[styles.card, { backgroundColor: c.card }]}
          >
            <Image source={{ uri: mediaUrl(poster) ?? poster }} style={styles.poster} contentFit="cover" />
            <View style={styles.body}>
              <View style={styles.kickerRow}>
                <View style={styles.dot} />
                <Text style={styles.kicker} numberOfLines={1}>
                  {event.live ? "En direct maintenant" : `Aujourd’hui à ${startsTime(event.startsAt)}`}
                </Text>
              </View>
              <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
                {event.title}
              </Text>
              <Text style={[styles.hint, { color: c.textMuted }]} numberOfLines={1}>
                5 min gratuites · {event.organizerName}
              </Text>
            </View>
            <View style={styles.button}>
              <Text style={styles.buttonText}>{event.live ? "Voir" : "Direct"}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8, paddingHorizontal: 16, marginBottom: 14 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(220,38,38,0.55)",
  },
  poster: { width: 56, height: 56, borderRadius: 12 },
  body: { flex: 1, gap: 2 },
  kickerRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#dc2626" },
  kicker: { flexShrink: 1, color: "#dc2626", fontSize: 11, fontWeight: "800", textTransform: "uppercase" },
  title: { fontSize: 14, fontWeight: "800" },
  hint: { fontSize: 12 },
  button: {
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: "#dc2626",
  },
  buttonText: { color: "#fff", fontWeight: "800" },
});
