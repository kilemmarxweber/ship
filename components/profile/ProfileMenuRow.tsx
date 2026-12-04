import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import {
    Pressable,
    StyleSheet,
    Text,
    View,
    type StyleProp,
    type ViewStyle,
} from "react-native";

import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

type IconName = ComponentProps<typeof Ionicons>["name"];

type ProfileMenuRowProps = {
  icon: IconName;
  label: string;
  hint?: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  /** Ligne dans un groupe (carte commune, séparateur fin, pas de bordure). */
  grouped?: boolean;
  /** Dernière ligne du groupe : pas de séparateur. */
  last?: boolean;
  /** Action sensible (déconnexion…) : rouge. */
  destructive?: boolean;
  /** Valeur courte à droite (ex. « Français », « Vérifié »). */
  value?: string;
};

export function ProfileMenuRow({
  icon,
  label,
  hint,
  onPress,
  style,
  grouped,
  last,
  destructive,
  value,
}: ProfileMenuRowProps) {
  const c = useColors();
  const tint = destructive ? "#FF453A" : c.primary;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint ? `${label}. ${hint}` : label}
      android_ripple={{ color: `${c.primary}33` }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        grouped
          ? [
              styles.groupedRow,
              {
                backgroundColor: pressed ? `${tint}14` : "transparent",
                borderBottomColor: last ? "transparent" : HAIRLINE,
              },
            ]
          : {
              backgroundColor: pressed ? `${tint}14` : c.card,
              borderColor: pressed ? `${tint}55` : HAIRLINE,
            },
        style,
      ]}
    >
      <View style={[styles.iconWrap, { backgroundColor: `${tint}18` }]}>
        <Ionicons name={icon} size={18} color={tint} />
      </View>
      <View style={styles.copy}>
        <Text
          style={[styles.label, { color: destructive ? tint : c.text }]}
          numberOfLines={2}
        >
          {label}
        </Text>
        {hint ? (
          <Text style={[styles.hint, { color: c.textMuted }]} numberOfLines={2}>
            {hint}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text style={[styles.value, { color: c.textMuted }]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {destructive ? null : (
        <Ionicons
          name="chevron-forward"
          size={16}
          color={grouped ? c.textMuted : c.primary}
        />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 52,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  groupedRow: {
    borderRadius: 0,
    borderWidth: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 56,
  },
  value: { fontSize: 13, fontWeight: "600", maxWidth: 110 },
  copy: { flex: 1, gap: 2 },
  label: { fontWeight: "700", fontSize: 15 },
  hint: { fontSize: 12, lineHeight: 16 },
});
