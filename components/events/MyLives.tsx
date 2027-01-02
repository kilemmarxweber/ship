import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

import { mediaUrl } from "@/src/api";
import { eventPosterUrl } from "@/src/event-poster";
import { eventWhen, myLivesQuery, type LiveState, type MyLives } from "@/src/event-live";
import { goBack } from "@/src/nav/back";
import { useSession } from "@/src/session";
import { useColors } from "@/src/use-colors";

const STATE: Record<LiveState, string> = {
  LIVE: "En direct",
  SOON: "À venir",
  REPLAY: "Revoir",
  ENDED: "Terminé",
  CANCELLED: "Annulé",
};

/** Raccourci de l'onglet Abonnements, seulement quand quelque chose est payé. */
export function MyLivesChip({ top }: { top?: number }) {
  const token = useSession((state) => state.token);
  const c = useColors();
  const data = useQuery(myLivesQuery(token)).data;
  if (!token || !data || (!data.events.length && !data.passes.length)) return null;
  const live = data.events.some((event) => event.state === "LIVE");
  return (
    <View style={[styles.chipRow, top !== undefined && { position: "absolute", top }]} pointerEvents="box-none">
      <Pressable
        onPress={() => router.push("/events/mine" as Href)}
        accessibilityRole="button"
        style={[styles.chip, { backgroundColor: c.card, borderColor: c.cardBorder }]}
      >
        <View style={[styles.dot, { backgroundColor: live ? "#dc2626" : c.emerald }]} />
        <Text style={{ color: c.text, fontWeight: "800" }}>
          Mes directs{data.events.length ? ` · ${data.events.length}` : ""}
        </Text>
      </Pressable>
    </View>
  );
}

type Row = MyLives["events"][number];

/** En direct, puis à venir (le plus proche en tête), puis ce qui est passé. */
function grouped(events: Row[]) {
  return [
    { title: "En direct maintenant", rows: events.filter((event) => event.state === "LIVE") },
    {
      title: "À venir",
      rows: events.filter((event) => event.state === "SOON").sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    },
    { title: "Rediffusions et passés", rows: events.filter((event) => event.state !== "LIVE" && event.state !== "SOON") },
  ].filter((group) => group.rows.length);
}

export function MyLivesScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const query = useQuery(myLivesQuery(token));

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24, padding: 16, gap: 10 }}
    >
      <Pressable
        onPress={() => goBack()}
        accessibilityRole="button"
        accessibilityLabel="Retour"
        hitSlop={8}
        style={styles.back}
      >
        <Ionicons name="chevron-back" size={22} color={c.text} />
      </Pressable>
      <Text style={[styles.title, { color: c.text }]}>Mes directs</Text>
      <Text style={{ color: c.textMuted }}>Les événements que tu as payés, à voir en direct ou à revoir.</Text>
      {!token ? (
        <Pressable onPress={openAuth} style={[styles.signIn, { backgroundColor: c.emerald }]} accessibilityRole="button">
          <Text style={{ color: "#04140E", fontWeight: "800" }}>Se connecter</Text>
        </Pressable>
      ) : query.isPending ? (
        <ActivityIndicator color={c.emerald} />
      ) : !query.data ? (
        <Pressable onPress={() => void query.refetch()} accessibilityRole="button">
          <Text style={{ color: c.textMuted }}>Chargement impossible. Toucher pour réessayer.</Text>
        </Pressable>
      ) : (
        <>
          {query.data.passes.map((pass) => (
            <Text key={`${pass.kind}-${pass.endsAt}`} style={[styles.pass, { color: c.text, backgroundColor: `${c.emerald}1f` }]}>
              Forfait {pass.kind === "DAY" ? "jour" : "mois"} actif jusqu’au{" "}
              {new Date(pass.endsAt).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })}
            </Text>
          ))}
          {grouped(query.data.events).map((group) => (
          <View key={group.title} style={{ gap: 10 }}>
          <Text style={[styles.group, { color: c.text }]}>{group.title}</Text>
          {group.rows.map((event) => {
            const poster = eventPosterUrl(event.imageUrl, event.id);
            return (
              <Pressable
                key={event.id}
                onPress={() => router.push(`/events/live/${event.id}` as Href)}
                accessibilityRole="button"
                style={[styles.row, { backgroundColor: c.card, borderColor: c.cardBorder }]}
              >
                <Image source={{ uri: mediaUrl(poster) ?? poster }} style={styles.poster} contentFit="cover" />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: c.text, fontWeight: "800" }} numberOfLines={1}>
                    {event.title}
                  </Text>
                  <Text style={{ color: c.textMuted, fontSize: 12 }} numberOfLines={1}>
                    {event.organizerName}
                  </Text>
                  <Text style={{ color: c.text, fontSize: 12, fontWeight: "700" }}>{eventWhen(event.startsAt)}</Text>
                </View>
                <Text
                  style={[
                    styles.state,
                    event.state === "LIVE"
                      ? { color: "#fff", backgroundColor: "#dc2626" }
                      : { color: c.text, backgroundColor: c.background },
                  ]}
                >
                  {STATE[event.state]}
                </Text>
              </Pressable>
            );
          })}
          </View>
          ))}
          {!query.data.events.length ? (
            <Text style={{ color: c.textMuted }}>Rien pour l’instant. Un billet ou un forfait payé apparaît ici.</Text>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  chipRow: { left: 0, right: 0, alignItems: "center" },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 36,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  back: { minWidth: 44, minHeight: 44, justifyContent: "center" },
  title: { fontSize: 22, fontWeight: "800" },
  signIn: { minHeight: 46, alignItems: "center", justifyContent: "center", borderRadius: 12 },
  pass: { padding: 10, borderRadius: 12, overflow: "hidden" },
  group: { fontSize: 16, fontWeight: "800", marginTop: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 16, borderWidth: 1 },
  poster: { width: 56, height: 56, borderRadius: 12 },
  state: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: "hidden", fontSize: 12, fontWeight: "800" },
});
