import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useLocalSearchParams } from "expo-router";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconBackButton } from "@/components/ui/IconBackButton";
import { safeBack } from "@/src/nav";
import { useRequireSession } from "@/src/require-session";
import { fetchExternalMedia } from "@/src/shipconnect";
import { useColors } from "@/src/use-colors";

export default function ShipConnectMediaScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const { token, allowed } = useRequireSession();
  const params = useLocalSearchParams<{ connectionId?: string }>();
  const connectionId = params.connectionId ?? "";

  const query = useQuery({
    queryKey: ["shipconnect-media", connectionId],
    enabled: Boolean(token) && allowed && Boolean(connectionId),
    queryFn: () => fetchExternalMedia(connectionId),
  });

  if (!allowed) return null;

  return (
    <View style={[styles.screen, { backgroundColor: c.background }]}>
      <View
        style={[
          styles.top,
          { paddingTop: insets.top + 8, borderBottomColor: c.cardBorder },
        ]}
      >
        <IconBackButton onPress={() => safeBack("/profile/shipconnect")} />
        <Text style={[styles.title, { color: c.text }]}>Médias</Text>
        <View style={{ width: 40 }} />
      </View>
      <ScrollView
        contentContainerStyle={{
          padding: 16,
          paddingBottom: insets.bottom + 24,
          gap: 10,
        }}
      >
        <Text style={{ color: c.textMuted, fontSize: 13 }}>
          Affichage via métadonnées / liens officiels — pas de republication
          automatique.
        </Text>
        {(query.data?.items ?? []).map((item) => (
          <View
            key={item.externalId}
            style={[
              styles.card,
              { backgroundColor: c.card, borderColor: c.cardBorder },
            ]}
          >
            {item.thumbnailUrl ? (
              <Image
                source={{ uri: item.thumbnailUrl }}
                style={{ width: "100%", height: 160, borderRadius: 10 }}
                contentFit="cover"
              />
            ) : null}
            <Text style={[styles.rowTitle, { color: c.text }]}>
              {item.title || item.externalId}
            </Text>
            {item.embedUrl ? (
              <Text
                style={{ color: c.textMuted, fontSize: 11 }}
                numberOfLines={2}
              >
                {item.embedUrl}
              </Text>
            ) : null}
          </View>
        ))}
        {!query.data?.items?.length && !query.isLoading ? (
          <Text style={{ color: c.textMuted }}>Aucun média accessible.</Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 18, fontWeight: "800" },
  card: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 8,
  },
  rowTitle: { fontWeight: "700", fontSize: 14 },
});
