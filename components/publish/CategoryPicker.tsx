import { Ionicons } from "@expo/vector-icons";
import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useWantedTheme } from "@/components/wanted/WantedHomePane";
import { categories, CATEGORY_GROUPS, categoryLabel, categoryLooks } from "@/src/theme";

/** Choix de la catégorie, rangé par famille : Mode, Beauté, le reste. */
export function CategoryPicker({
  options,
  value,
  onChange,
}: {
  options: string[];
  value: string;
  onChange: (category: string) => void;
}) {
  const { T } = useWantedTheme();
  const styles = useMemo(() => makeStyles(T), [T]);

  const groups = useMemo(() => {
    const known = new Set(CATEGORY_GROUPS.flatMap((group) => group.items));
    // Les catégories ajoutées par le serveur vont avec « le reste ».
    const added = options.filter((name) => !known.has(name));
    return CATEGORY_GROUPS.map((group, index) => ({
      title: group.title,
      items: [
        ...group.items.filter((name) => options.includes(name)),
        ...(index === CATEGORY_GROUPS.length - 1 ? added : []),
      ],
    }));
  }, [options]);

  return (
    <View style={styles.wrap}>
      {groups.map((group) => (
        <View key={group.title} style={styles.group}>
          <Text style={styles.groupTitle}>{group.title}</Text>
          <View style={styles.chips}>
            {group.items.map((name) => {
              const on = value === name;
              const look = categories.includes(name as (typeof categories)[number])
                ? categoryLooks[name as (typeof categories)[number]]
                : null;
              return (
                <Pressable
                  key={name}
                  onPress={() => onChange(name)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={[styles.chip, on && styles.chipOn]}
                >
                  <View
                    style={[styles.icon, { backgroundColor: look?.colors[0] ?? "#8E8E93" }]}
                  >
                    <Ionicons name={look?.icon ?? "pricetag"} size={12} color="#fff" />
                  </View>
                  <Text style={[styles.text, on && styles.textOn]}>{categoryLabel(name)}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

function makeStyles(T: ReturnType<typeof useWantedTheme>["T"]) {
  return StyleSheet.create({
    wrap: { gap: 10 },
    group: { gap: 6 },
    groupTitle: { color: T.muted, fontSize: 12, fontWeight: "700" },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 7,
      minHeight: 38,
      paddingLeft: 7,
      paddingRight: 12,
      borderRadius: 999,
      backgroundColor: T.cardSoft,
      borderWidth: 1,
      borderColor: T.border,
    },
    chipOn: { backgroundColor: "rgba(255,90,31,0.16)", borderColor: T.orange },
    icon: {
      width: 24,
      height: 24,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
    },
    text: { color: T.text, fontSize: 12.5, fontWeight: "700" },
    textOn: { fontWeight: "900" },
  });
}
