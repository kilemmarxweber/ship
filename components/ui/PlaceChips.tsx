import { Pressable, ScrollView, StyleSheet, Text } from "react-native";

import { placeKey } from "@/src/cities";
import type { ThemeColors } from "@/src/theme";

/** Lieux du catalogue à toucher, sous un champ d'adresse : ceux qui contiennent le texte saisi. */
export function PlaceChips({
  names,
  text,
  onPick,
  palette,
}: {
  names: string[];
  text: string;
  onPick: (name: string) => void;
  palette: ThemeColors;
}) {
  const typed = placeKey(text);
  // Lieu déjà choisi : plus rien à proposer.
  if (names.some((name) => placeKey(name) === typed)) return null;
  const rows = names.filter((name) => placeKey(name).includes(typed));
  if (rows.length === 0) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      // Le premier toucher choisit, même clavier ouvert.
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.row}
    >
      {rows.map((name) => (
        <Pressable
          key={name}
          onPress={() => onPick(name)}
          accessibilityRole="button"
          style={[styles.chip, { borderColor: palette.cardBorder, backgroundColor: palette.card }]}
        >
          <Text style={[styles.text, { color: palette.text }]}>{name}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8, paddingTop: 6 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, minHeight: 36, justifyContent: "center" },
  text: { fontSize: 13, fontWeight: "700" },
});
