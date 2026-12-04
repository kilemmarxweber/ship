import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";

import { PressableScale } from "@/components/motion/PressableScale";
import type { HapticKind } from "@/src/animations/haptics";
import { OPACITY, SCALE } from "@/src/animations/motion.tokens";

type Props = {
  icon: ComponentProps<typeof Ionicons>["name"];
  onPress?: () => void;
  /** Obligatoire : lu par TalkBack / VoiceOver. */
  accessibilityLabel: string;
  accessibilityHint?: string;
  size?: number;
  color?: string;
  /** Fond rond ; transparent par défaut. */
  background?: string;
  /** Diamètre de la zone visible (la zone tactile fait au moins 44 px). */
  diameter?: number;
  disabled?: boolean;
  haptic?: HapticKind | false;
  style?: StyleProp<ViewStyle>;
};

/** Bouton icône (favoris, partager, retour, fermer…) avec scale au toucher. */
export function AnimatedIconButton({
  icon,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  size = 22,
  color = "#FFFFFF",
  background = "transparent",
  diameter = 40,
  disabled,
  haptic = false,
  style,
}: Props) {
  const slop = Math.max(0, Math.ceil((44 - diameter) / 2));
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      haptic={haptic}
      scaleTo={SCALE.icon}
      hitSlop={slop}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={[
        styles.base,
        {
          width: diameter,
          height: diameter,
          borderRadius: diameter / 2,
          backgroundColor: background,
        },
        disabled && { opacity: OPACITY.disabled },
        style,
      ]}
    >
      <Ionicons name={icon} size={size} color={color} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: "center", justifyContent: "center" },
});
