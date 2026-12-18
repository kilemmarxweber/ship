import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconBackButton } from "@/components/ui/IconBackButton";
import {
  LEGAL_DOCS,
  formatLegalDate,
  type LegalDoc,
  type LegalSection,
  type LegalSlug,
} from "@/src/legal";
import { useColors } from "@/src/use-colors";

/** Sans accents ni casse, pour la recherche. */
function fold(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

function matches(section: LegalSection, query: string) {
  const q = fold(query.trim());
  if (!q) return true;
  return fold([section.title, ...section.body].join(" ")).includes(q);
}

/** Une ligne de « body » (sous-titre, puce, tableau ou paragraphe). */
export function BodyLine({ line }: { line: string }) {
  const c = useColors();
  if (line.startsWith("# ")) {
    return (
      <Text style={[styles.subheading, { color: c.text }]}>
        {line.slice(2)}
      </Text>
    );
  }
  if (line.startsWith("• ")) {
    return (
      <View style={styles.bulletRow}>
        <Text style={[styles.body, styles.bullet, { color: c.emerald }]}>
          •
        </Text>
        <Text style={[styles.body, styles.bulletText, { color: c.textMuted }]}>
          {line.slice(2)}
        </Text>
      </View>
    );
  }
  if (line.startsWith("| ")) {
    const [label, ...values] = line.slice(2).split(" | ");
    return (
      <View style={[styles.tableRow, { borderTopColor: c.cardBorder }]}>
        <Text style={[styles.tableLabel, { color: c.text }]}>{label}</Text>
        {values.map((value) => (
          <Text key={value} style={[styles.body, { color: c.textMuted }]}>
            {value}
          </Text>
        ))}
      </View>
    );
  }
  return <Text style={[styles.body, { color: c.textMuted }]}>{line}</Text>;
}

/**
 * Lecture d'un document légal ou d'aide : en-tête (version, date), sections en
 * cartes, recherche facultative (lexique) et liens vers les autres documents.
 */
export function LegalArticle({
  doc,
  searchable = false,
  related = [],
}: {
  doc: LegalDoc;
  searchable?: boolean;
  related?: LegalSlug[];
}) {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const [query, setQuery] = useState("");
  const sections = useMemo(
    () => doc.sections.filter((s) => matches(s, query)),
    [doc.sections, query],
  );
  const links = related.filter((slug) => slug !== doc.slug);

  return (
    <ScrollView
      style={[styles.wrap, { backgroundColor: c.background }]}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        paddingTop: insets.top + 8,
        paddingBottom: insets.bottom + 28,
        paddingHorizontal: 16,
        gap: 14,
      }}
    >
      <IconBackButton color={c.text} />
      <Text style={[styles.title, { color: c.text }]}>{doc.title}</Text>
      <Text style={[styles.meta, { color: c.textMuted }]}>
        Version {doc.version} · mise à jour le {formatLegalDate(doc.updatedAt)}
      </Text>
      {doc.intro ? (
        <Text style={[styles.intro, { color: c.textMuted }]}>{doc.intro}</Text>
      ) : null}

      {searchable ? (
        <View
          style={[
            styles.search,
            { backgroundColor: c.card, borderColor: c.cardBorder },
          ]}
        >
          <Ionicons name="search" size={18} color={c.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Chercher un mot (ShipDeal, ShipCash…)"
            placeholderTextColor={c.textMuted}
            style={[styles.searchInput, { color: c.text }]}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            accessibilityLabel="Chercher dans le lexique"
          />
          {query ? (
            <Pressable
              onPress={() => setQuery("")}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Effacer la recherche"
            >
              <Ionicons name="close-circle" size={18} color={c.textMuted} />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {sections.map((section) => (
        <View
          key={section.title}
          style={[styles.card, { backgroundColor: c.card }]}
        >
          <Text style={[styles.section, { color: c.text }]}>
            {section.title}
          </Text>
          {section.body.map((line, i) => (
            <BodyLine key={`${i}-${line.slice(0, 24)}`} line={line} />
          ))}
        </View>
      ))}
      {searchable && !sections.length ? (
        <Text style={[styles.intro, { color: c.textMuted }]}>
          Aucun terme ne correspond à « {query.trim()} ».
        </Text>
      ) : null}

      {links.length ? (
        <View style={[styles.card, { backgroundColor: c.card }]}>
          <Text style={[styles.section, { color: c.text }]}>
            Autres documents
          </Text>
          {links.map((slug) => (
            <Pressable
              key={slug}
              onPress={() => router.push(`/legal/${slug}` as Href)}
              accessibilityRole="link"
              style={({ pressed }) => [
                styles.link,
                { borderTopColor: c.cardBorder, opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Text style={[styles.linkText, { color: c.text }]}>
                {LEGAL_DOCS[slug].label}
              </Text>
              <Ionicons name="chevron-forward" size={16} color={c.textMuted} />
            </Pressable>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  title: { fontSize: 24, fontWeight: "800" },
  meta: { fontSize: 12, fontWeight: "600", marginTop: -8 },
  intro: { lineHeight: 20 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    minHeight: 44,
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 10 },
  card: {
    gap: 8,
    borderRadius: 18,
    padding: 14,
  },
  section: { fontWeight: "800", fontSize: 16 },
  subheading: { fontWeight: "700", fontSize: 14, marginTop: 4 },
  body: { lineHeight: 20 },
  bulletRow: { flexDirection: "row", gap: 8 },
  bullet: { fontWeight: "800" },
  bulletText: { flex: 1 },
  tableRow: {
    gap: 2,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  tableLabel: { fontWeight: "700", lineHeight: 20 },
  link: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 44,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  linkText: { fontSize: 15, fontWeight: "600" },
});
