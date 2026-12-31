import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconBackButton } from "@/components/ui/IconBackButton";
import {
  HELP_SLUGS,
  LEGAL_DOCS,
  POLICY_SLUGS,
  formatLegalDate,
  type LegalSlug,
} from "@/src/legal";
import { useColors } from "@/src/use-colors";

const ICONS: Record<LegalSlug, keyof typeof Ionicons.glyphMap> = {
  aide: "help-circle",
  lexique: "book",
  shiprewards: "gift",
  cgu: "document-text",
  utilisation: "checkmark-circle",
  confidentialite: "shield",
  vendeur: "storefront",
  "mentions-legales": "information-circle",
};

function DocRow({ slug }: { slug: LegalSlug }) {
  const c = useColors();
  const doc = LEGAL_DOCS[slug];
  return (
    <Pressable
      onPress={() => router.push(`/legal/${slug}` as Href)}
      accessibilityRole="link"
      style={({ pressed }) => [
        styles.row,
        { borderTopColor: c.cardBorder, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <Ionicons name={ICONS[slug]} size={20} color={c.emerald} />
      <View style={styles.rowText}>
        <Text style={[styles.rowLabel, { color: c.text }]}>{doc.label}</Text>
        <Text style={[styles.rowMeta, { color: c.textMuted }]}>
          Mis à jour le {formatLegalDate(doc.updatedAt)}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={c.textMuted} />
    </Pressable>
  );
}

/** « Conditions et politiques » : tous les documents en un endroit. */
export function LegalIndexScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{
        paddingTop: insets.top + 8,
        paddingBottom: insets.bottom + 28,
        paddingHorizontal: 16,
        gap: 14,
      }}
    >
      <IconBackButton color={c.text} />
      <Text style={[styles.title, { color: c.text }]}>
        Conditions et politiques
      </Text>
      <Text style={[styles.intro, { color: c.textMuted }]}>
        Les règles de Kuetu Shop, ce que nous faisons de tes données, et les mots
        de l’app expliqués simplement. La version française fait foi.
      </Text>
      <View style={[styles.card, { backgroundColor: c.card }]}>
        <Text style={[styles.cardTitle, { color: c.text }]}>Documents</Text>
        {POLICY_SLUGS.map((slug) => (
          <DocRow key={slug} slug={slug} />
        ))}
      </View>
      <View style={[styles.card, { backgroundColor: c.card }]}>
        <Text style={[styles.cardTitle, { color: c.text }]}>
          Comprendre Kuetu Shop
        </Text>
        {HELP_SLUGS.map((slug) => (
          <DocRow key={slug} slug={slug} />
        ))}
      </View>
      <View style={[styles.card, { backgroundColor: c.card }]}>
        <Pressable
          onPress={() => router.push("/profile/delete-account" as Href)}
          accessibilityRole="link"
          style={({ pressed }) => [styles.rowFirst, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Ionicons name="trash" size={20} color={c.live} />
          <Text style={[styles.rowLabel, styles.rowText, { color: c.live }]}>
            Supprimer mon compte et mes données
          </Text>
          <Ionicons name="chevron-forward" size={16} color={c.textMuted} />
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 24, fontWeight: "800" },
  intro: { lineHeight: 20 },
  card: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 6 },
  cardTitle: { fontWeight: "800", fontSize: 16, paddingVertical: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  rowFirst: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 52,
  },
  rowText: { flex: 1 },
  rowLabel: { fontSize: 15, fontWeight: "600" },
  rowMeta: { fontSize: 12, marginTop: 2 },
});
