import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { mediaUrl } from "@/src/api";
import { eventWhen } from "@/src/event-live";
import { eventPosterUrl } from "@/src/event-poster";
import { formatMoney } from "@/src/format";
import type { EventHit } from "@/src/public-events";
import { useColors } from "@/src/use-colors";

/** Ce qu'on peut faire avec : revoir (payé ou à payer), billet déjà payé, ou direct annoncé. */
function tag(event: EventHit) {
  if (event.over) {
    if (!event.hasReplay) return "Terminé";
    if (event.paid || event.organizer) return "Revoir";
    return event.replayCents ? `Revoir · ${formatMoney(event.replayCents, "USD")}` : "Terminé";
  }
  if (event.paid) return "Payé";
  if (event.organizer) return "Organisateur";
  return event.liveEnabled ? "● Direct" : null;
}

/** Événements trouvés par la recherche de Découvrir. */
export function EventSearchResults({ events }: { events: EventHit[] }) {
  const c = useColors();
  if (!events.length) return null;
  return (
    <View style={styles.list}>
      <Text style={[styles.head, { color: c.text }]}>Événements</Text>
      {events.map((event) => {
        const poster = eventPosterUrl(event.imageUrl, event.id);
        // La rediffusion (à voir ou à acheter) est sur l'écran du direct ; l'organisateur l'y envoie aussi.
        const replay = event.over && event.liveEnabled && (event.hasReplay || event.paid || event.organizer);
        const badge = tag(event);
        return (
          <Pressable
            key={event.id}
            onPress={() => router.push((replay ? `/events/live/${event.id}` : `/events/${event.id}`) as Href)}
            accessibilityRole="button"
            style={[styles.row, { backgroundColor: c.card, borderColor: c.cardBorder }]}
          >
            <Image source={{ uri: mediaUrl(poster) ?? poster }} style={styles.poster} contentFit="cover" />
            <View style={styles.copy}>
              <Text style={{ color: c.text, fontWeight: "800" }} numberOfLines={1}>
                {event.title}
              </Text>
              <Text style={{ color: c.textMuted, fontSize: 12 }} numberOfLines={1}>
                {[event.organizerName, event.venue, event.city].filter(Boolean).join(" · ")}
              </Text>
              <Text style={{ color: c.text, fontSize: 12, fontWeight: "700" }}>{eventWhen(event.startsAt)}</Text>
            </View>
            {badge ? (
              <Text
                style={[
                  styles.badge,
                  badge === "● Direct"
                    ? { color: "#fff", backgroundColor: "#dc2626" }
                    : { color: c.text, backgroundColor: c.background },
                ]}
              >
                {badge}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 16, gap: 8, marginTop: 12, marginBottom: 8 },
  head: { fontSize: 17, fontWeight: "800" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 16, borderWidth: 1 },
  poster: { width: 56, height: 56, borderRadius: 12 },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: "hidden", fontSize: 12, fontWeight: "800" },
});
