import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import type { ComponentProps, ReactNode } from "react";
import {
    ActivityIndicator,
    StyleSheet,
    Text,
    View,
    type StyleProp,
    type ViewStyle,
} from "react-native";
import Animated from "react-native-reanimated";

import { PressableScale } from "@/components/motion/PressableScale";
import type { HapticKind } from "@/src/animations/haptics";
import { motion } from "@/src/animations/motion.presets";
import { SCALE } from "@/src/animations/motion.tokens";
import { radius } from "@/src/theme";
import { useColors } from "@/src/use-colors";

/**
 * Libellé toujours lisible en entier, quel que soit l'appareil : une ligne,
 * légère réduction si la place manque (petits écrans, police système
 * agrandie) au lieu d'une lettre coupée, et taille plafonnée à ×1,3.
 */
const LABEL_FIT = {
  numberOfLines: 1,
  adjustsFontSizeToFit: true,
  minimumFontScale: 0.8,
  maxFontSizeMultiplier: 1.3,
} as const;

/** Texte d'un CTA orange désactivé (fond gris neutre, plus de brun). */
const DISABLED_INK = "rgba(255,255,255,0.42)";

type Variant = "orange" | "green" | "ghost" | "ink" | "white";

type Props = {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  icon?: ComponentProps<typeof Ionicons>["name"];
  busy?: boolean;
  /** Confirmation brève après une action réussie (coche animée). */
  success?: boolean;
  disabled?: boolean;
  /** Retour tactile au tap (désactivé par défaut). */
  haptic?: HapticKind | false;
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
  success,
  disabled,
  haptic = false,
  style,
  accessibilityLabel,
  children,
}: Props) {
  const c = useColors();
  const blocked = Boolean(disabled || busy);

  if (variant === "orange") {
    return (
      <PressableScale
        onPress={onPress}
        disabled={blocked}
        haptic={haptic}
        scaleTo={SCALE.button}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: blocked, busy: Boolean(busy) }}
        style={[styles.hit, busy && styles.disabled, style]}
      >
        <LinearGradient
          colors={
            disabled && !busy
              ? ["#2A2A2E", "#2A2A2E"]
              : [c.buyStart, c.buyEnd]
          }
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={[styles.pill, styles.pillFill]}
        >
          {busy ? (
            <ActivityIndicator color={c.primaryForeground} />
          ) : success ? (
            <SuccessMark color={c.primaryForeground} />
          ) : (
            <>
              {icon ? (
                <Ionicons
                  name={icon}
                  size={16}
                  color={disabled ? DISABLED_INK : c.primaryForeground}
                />
              ) : null}
              {children ?? (
                <Text
                  {...LABEL_FIT}
                  style={[
                    styles.label,
                    { color: disabled ? DISABLED_INK : c.primaryForeground },
                  ]}
                >
                  {label}
                </Text>
              )}
            </>
          )}
        </LinearGradient>
      </PressableScale>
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
    <PressableScale
      onPress={onPress}
      disabled={blocked}
      haptic={haptic}
      scaleTo={SCALE.button}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: blocked, busy: Boolean(busy) }}
      style={[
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
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={textColor} />
      ) : success ? (
        <SuccessMark color={textColor} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={16} color={textColor} /> : null}
          {children ?? (
            <Text {...LABEL_FIT} style={[styles.label, { color: textColor }]}>
              {label}
            </Text>
          )}
        </>
      )}
    </PressableScale>
  );
}

/** Coche qui apparaît avec un léger zoom (état « succès »). */
function SuccessMark({ color }: { color: string }) {
  return (
    <Animated.View entering={motion.zoomIn()} accessibilityLabel="Terminé">
      <Ionicons name="checkmark-circle" size={20} color={color} />
    </Animated.View>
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
    flexShrink: 1,
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 0.1,
    textAlign: "center",
  },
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
