import { useQuery } from "@tanstack/react-query";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconBackButton } from "@/components/ui/IconBackButton";
import { safeBack } from "@/src/nav";
import { useRequireSession } from "@/src/require-session";
import { fetchImportHistory } from "@/src/shipconnect";
import { useColors } from "@/src/use-colors";
import { statusWord } from "@/src/status-words";

export default function ShipConnectHistoryScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const { token, allowed } = useRequireSession();
  const query = useQuery({
    queryKey: ["shipconnect-history", token ?? "guest"],
    enabled: Boolean(token) && allowed,
    queryFn: fetchImportHistory,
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
        <Text style={[styles.title, { color: c.text }]}>Historique</Text>
        <View style={{ width: 40 }} />
      </View>
      <ScrollView
        contentContainerStyle={{
          padding: 16,
          paddingBottom: insets.bottom + 24,
          gap: 10,
        }}
      >
        <Text style={[styles.section, { color: c.textMuted }]}>Imports</Text>
        {(query.data?.imports ?? []).map((job) => (
          <View
            key={job.id}
            style={[
              styles.card,
              { backgroundColor: c.card, borderColor: c.cardBorder },
            ]}
          >
            <Text style={[styles.rowTitle, { color: c.text }]}>
              {statusWord("platform", job.platform)} · {statusWord("importJob", job.status)}
            </Text>
            <Text style={{ color: c.textMuted, fontSize: 12 }}>
              {job.importedItems}/{job.totalItems} ·{" "}
              {new Date(job.createdAt).toLocaleString("fr-FR")}
            </Text>
          </View>
        ))}
        <Text style={[styles.section, { color: c.textMuted, marginTop: 12 }]}>
          Synchronisations
        </Text>
        {(query.data?.syncs ?? []).map((job) => (
          <View
            key={job.id}
            style={[
              styles.card,
              { backgroundColor: c.card, borderColor: c.cardBorder },
            ]}
          >
            <Text style={[styles.rowTitle, { color: c.text }]}>
              {statusWord("syncMode", job.mode)} · {statusWord("importJob", job.status)}
            </Text>
            <Text style={{ color: c.textMuted, fontSize: 12 }}>
              {new Date(job.createdAt).toLocaleString("fr-FR")}
            </Text>
          </View>
        ))}
        {!query.data?.imports?.length && !query.data?.syncs?.length ? (
          <Text style={{ color: c.textMuted }}>
            Aucun historique pour l’instant.
          </Text>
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
  section: { fontSize: 12, fontWeight: "700", textTransform: "uppercase" },
  card: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 4,
  },
  rowTitle: { fontWeight: "700", fontSize: 14 },
});
