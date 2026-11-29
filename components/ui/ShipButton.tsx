import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import type { ComponentProps, ReactNode } from "react";
import {
    ActivityIndicator,
    Pressable,
    StyleSheet,
    Text,
    View,
    type StyleProp,
    type ViewStyle,
} from "react-native";

import { radius } from "@/src/theme";
import { useColors } from "@/src/use-colors";

type Variant = "orange" | "green" | "ghost" | "ink" | "white";

type Props = {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  icon?: ComponentProps<typeof Ionicons>["name"];
  busy?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  children?: ReactNode;
};

/**
 * CTA ShipShop — capsule orange (texte noir) comme « Publie ton ShipNeed ».
 * Variantes : green (confiance), ink (pills noires ShipCard), ghost.
 */
export function ShipButton({
  label,
  onPress,
  variant = "orange",
  icon,
  busy,
  disabled,
  style,
  accessibilityLabel,
  children,
}: Props) {
  const c = useColors();
  const blocked = Boolean(disabled || busy);

  if (variant === "orange") {
    return (
      <Pressable
        onPress={onPress}
        disabled={blocked}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        style={({ pressed }) => [
          styles.hit,
          blocked && styles.disabled,
          pressed && !blocked && styles.pressed,
          style,
        ]}
      >
        <LinearGradient
          colors={[c.buyStart, c.buyEnd]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={[styles.pill, styles.pillFill]}
        >
          {busy ? (
            <ActivityIndicator color={c.primaryForeground} />
          ) : (
            <>
              {icon ? (
                <Ionicons name={icon} size={16} color={c.primaryForeground} />
              ) : null}
              {children ?? (
                <Text style={[styles.label, { color: c.primaryForeground }]}>
                  {label}
                </Text>
              )}
            </>
          )}
        </LinearGradient>
      </Pressable>
    );
  }

  const fill =
    variant === "green"
      ? c.emerald
      : variant === "ink"
        ? "#000000"
        : variant === "white"
          ? "#FFFFFF"
          : "transparent";
  const border =
    variant === "ghost"
      ? c.cardBorder
      : variant === "white"
        ? "rgba(255,255,255,0.92)"
        : "transparent";
  // Vert / orange / blanc : texte noir (contraste AA). Ink : texte blanc.
  const textColor =
    variant === "ink"
      ? "#FFFFFF"
      : variant === "green" || variant === "white" || variant === "orange"
        ? "#000000"
        : c.text;

  return (
    <Pressable
      onPress={onPress}
      disabled={blocked}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={({ pressed }) => [
        styles.pill,
        {
          backgroundColor: fill,
          borderColor: border,
          borderWidth:
            variant === "ghost" || variant === "white"
              ? StyleSheet.hairlineWidth * 2
              : 0,
        },
        blocked && styles.disabled,
        pressed && !blocked && styles.pressed,
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={16} color={textColor} /> : null}
          {children ?? (
            <Text style={[styles.label, { color: textColor }]}>{label}</Text>
          )}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hit: { borderRadius: radius.pill, overflow: "hidden" },
  pill: {
    minHeight: 48,
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  /** Remplit le hit sans écraser la H (évite les CTA aplatis). */
  pillFill: {
    width: "100%",
    minHeight: 48,
    paddingVertical: 12,
    alignSelf: "stretch",
  },
  label: {
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 0.1,
  },
  pressed: { opacity: 0.88 },
  disabled: { opacity: 0.45 },
});

/** Pastille confiance noire (ShipCard) — check + libellé blanc. */
export function ShipTrustPill({ label }: { label: string }) {
  return (
    <View style={stylesTrust.pill}>
      <Ionicons name="checkmark" size={12} color="#fff" />
      <Text style={stylesTrust.text}>{label}</Text>
    </View>
  );
}

const stylesTrust = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#000000",
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  text: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
});
