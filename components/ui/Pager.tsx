import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

/** « Précédent · 2 / 7 · Suivant ». Rien s'il n'y a qu'une page. */
export function Pager({
  page,
  pages,
  busy,
  onPage,
}: {
  page: number;
  pages: number;
  busy?: boolean;
  onPage: (page: number) => void;
}) {
  const c = useColors();
  if (pages <= 1) return null;
  const step = (label: string, icon: "chevron-back" | "chevron-forward", to: number) => {
    const off = busy || to < 1 || to > pages;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, page ${to}`}
        disabled={off}
        onPress={() => onPage(to)}
        style={[styles.button, { borderColor: HAIRLINE }, off && styles.off]}
      >
        {icon === "chevron-back" ? <Ionicons name={icon} size={16} color={c.text} /> : null}
        <Text style={[styles.label, { color: c.text }]}>{label}</Text>
        {icon === "chevron-forward" ? <Ionicons name={icon} size={16} color={c.text} /> : null}
      </Pressable>
    );
  };
  return (
    <View style={styles.row}>
      {step("Précédent", "chevron-back", page - 1)}
      <Text accessibilityLiveRegion="polite" style={[styles.count, { color: c.textMuted }]}>
        {page} / {pages}
      </Text>
      {step("Suivant", "chevron-forward", page + 1)}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  button: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, paddingHorizontal: 14, borderWidth: 1, borderRadius: 12 },
  off: { opacity: 0.4 },
  label: { fontSize: 13, fontWeight: "800" },
  count: { fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
});
