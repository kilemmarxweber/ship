import { Ionicons } from "@expo/vector-icons";
import type { Href } from "expo-router";
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";

import { PressableScale } from "@/components/motion/PressableScale";
import { SCALE } from "@/src/animations/motion.tokens";

import { goBack, usePageBack } from "@/src/nav/back";

type Props = {
  onPress?: () => void;
  color?: string;
  fallback?: Href;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * Chevron seul, cible 44 pt. Le libellé reste pour le lecteur d’écran. Le geste
 * depuis le bord et le Retour du téléphone font la même chose que lui.
 */
export function IconBackButton({
  onPress,
  color = "#F5F7FA",
  fallback,
  accessibilityLabel = "Retour",
  style,
}: Props) {
  usePageBack(onPress, fallback);
  return (
    <PressableScale
      scaleTo={SCALE.icon}
      pressedOpacity={1}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={4}
      onPress={() => goBack(fallback)}
      style={[styles.hit, style]}
    >
      <Ionicons name="chevron-back" size={22} color={color} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  hit: {
    width: 44,
    height: 44,
    marginLeft: -10,
    alignItems: "center",
    justifyContent: "center",
  },
});
