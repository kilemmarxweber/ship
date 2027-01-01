/**
 * Bande des filtres du direct, qui défile de gauche à droite.
 *
 * Elle reste dans la mise en page, à l'intérieur de son parent : sur Android, un
 * doigt posé hors de ces limites n'atteint pas le défilement. Et rien ici ne
 * reprend la main sur les touches, sinon un doigt qui bouge à peine annule
 * l'appui sur un filtre.
 */
import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ScrollView } from "react-native-gesture-handler";

import { AR_FILTERS } from "@/src/live-ar-filters";

/** Icônes des looks ; les autres filtres montrent l'emoji du catalogue. */
const ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  none: "close-circle-outline",
  naturel: "sunny-outline",
  studio: "sparkles-outline",
  doux: "flower-outline",
  vivid: "flash-outline",
  cinema: "film-outline",
  noir: "moon-outline",
};

export function FilterStrip({
  value,
  onPick,
  insetRight = 0,
}: {
  value: string;
  onPick: (id: string) => void;
  /** Place laissée à droite quand une colonne de boutons descend jusqu'ici. */
  insetRight?: number;
}) {
  return (
    <View style={[styles.shell, { marginRight: insetRight }]}>
      <ScrollView
        horizontal
        keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false}
        style={styles.scroll}
        contentContainerStyle={styles.row}
      >
        {AR_FILTERS.map((item) => {
          const on = value === item.id;
          const icon = ICONS[item.id];
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={item.name}
              accessibilityState={{ selected: on }}
              aria-selected={on}
              onPress={() => onPick(item.id)}
              style={[styles.chip, on && styles.chipOn]}
            >
              {icon ? (
                <Ionicons name={icon} size={18} color={on ? "#05140F" : "#fff"} />
              ) : (
                <Text style={styles.emoji}>{item.emoji}</Text>
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
    overflow: "hidden",
  },
  scroll: { flexGrow: 0, height: 46 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 8,
    minHeight: 46,
  },
  chip: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  chipOn: { backgroundColor: "#00D68F", borderColor: "#00D68F" },
  emoji: { fontSize: 16 },
});
