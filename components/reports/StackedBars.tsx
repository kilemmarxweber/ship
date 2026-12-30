import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { usePrefs } from "@/src/prefs";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

export type BarPoint = { key: string; label: string; values: number[]; note?: string };

/** Teintes validées pour daltoniens (ordre fixe), la dernière pour « Autres ». */
const HUES = {
  light: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#8e8e93"],
  dark: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#8e8e93"],
};

/** États : toujours accompagnés d'un libellé, jamais la couleur seule. */
export const STATUS_HUES = { done: "#0aac23", pending: "#fbb315", lost: "#dc3c3d" };

const HEIGHT = 140;
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

export function StackedBars({
  data,
  series,
  format,
  empty,
}: {
  data: BarPoint[];
  /** `color` absent : teinte de la palette, selon le thème et le rang. */
  series: { label: string; color?: string }[];
  format: (value: number) => string;
  empty: string;
}) {
  const c = useColors();
  const theme = usePrefs((state) => state.theme);
  const [active, setActive] = useState<number | null>(null);
  const colorOf = (i: number) => series[i].color ?? HUES[theme === "light" ? "light" : "dark"][i % 7];
  const max = Math.max(0, ...data.map((point) => sum(point.values)));
  // Seules les familles présentes sur la période figurent dans la légende.
  const shown = series.map((_, i) => i).filter((i) => data.some((p) => p.values[i] > 0));

  if (max <= 0) {
    return <Text style={[styles.empty, { color: c.textMuted }]}>{empty}</Text>;
  }

  const point = active == null ? undefined : data[active];

  return (
    <View style={{ gap: 8 }}>
      <Text style={[styles.readout, { color: point ? c.text : c.textMuted }]}>
        {point
          ? [
              `${point.label} · ${format(sum(point.values))}`,
              ...shown
                .filter((i) => point.values[i] > 0)
                .map((i) => `${series[i].label} ${format(point.values[i])}`),
              ...(point.note ? [point.note] : []),
            ].join(" · ")
          : `Maximum ${format(max)} · touche une barre pour le détail`}
      </Text>
      <View style={[styles.plot, { borderBottomColor: HAIRLINE, gap: data.length > 45 ? 1 : 2 }]}>
        {data.map((p, index) => (
          <Pressable
            key={p.key}
            accessibilityRole="button"
            accessibilityLabel={`${p.label} : ${format(sum(p.values))}`}
            onPress={() => setActive(index)}
            style={[styles.column, active === index && { backgroundColor: "rgba(127,127,140,0.16)" }]}
          >
            {shown
              .filter((i) => p.values[i] > 0)
              .map((i) => (
                <View
                  key={i}
                  style={[
                    styles.segment,
                    { height: Math.max(2, (p.values[i] / max) * HEIGHT), backgroundColor: colorOf(i) },
                  ]}
                />
              ))}
          </Pressable>
        ))}
      </View>
      <View style={styles.axis}>
        <Text style={[styles.tick, { color: c.textMuted }]}>{data[0]?.label}</Text>
        {data.length > 4 ? (
          <Text style={[styles.tick, { color: c.textMuted }]}>
            {data[Math.floor((data.length - 1) / 2)]?.label}
          </Text>
        ) : null}
        {data.length > 1 ? (
          <Text style={[styles.tick, { color: c.textMuted }]}>{data[data.length - 1]?.label}</Text>
        ) : null}
      </View>
      <View style={styles.legend}>
        {shown.map((i) => (
          <View key={i} style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: colorOf(i) }]} />
            <Text style={[styles.legendText, { color: c.text }]}>
              {series[i].label} {format(sum(data.map((p) => p.values[i])))}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { textAlign: "center", paddingVertical: 24, fontSize: 12 },
  readout: { fontSize: 11, minHeight: 30, lineHeight: 15 },
  plot: {
    height: HEIGHT + 2,
    flexDirection: "row",
    alignItems: "stretch",
    borderBottomWidth: 1,
  },
  column: {
    flex: 1,
    flexDirection: "column-reverse",
    alignItems: "center",
    gap: 1,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    overflow: "hidden",
  },
  segment: { width: "100%", maxWidth: 24, borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  axis: { flexDirection: "row", justifyContent: "space-between" },
  tick: { fontSize: 10, includeFontPadding: false, paddingRight: 4 },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 4 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  legendText: { fontSize: 11, flexShrink: 1, paddingRight: 2 },
});
