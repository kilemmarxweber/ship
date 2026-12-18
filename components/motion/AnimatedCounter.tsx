import { useState } from "react";
import {
  StyleSheet,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import Animated, { FadeInDown, FadeInUp } from "react-native-reanimated";

import { useMotionEnabled } from "@/src/animations/motion.config";
import { EASE_OUT } from "@/src/animations/motion.presets";
import { DURATION } from "@/src/animations/motion.tokens";

type Props = {
  value: number;
  /** Mise en forme (ex. compactCount) ; par défaut String(value). */
  format?: (value: number) => string;
  style?: StyleProp<TextStyle>;
  containerStyle?: StyleProp<ViewStyle>;
};

/**
 * Nombre qui glisse vers le haut quand il augmente, vers le bas quand il
 * baisse (panier, non lus, quantités, j'aime). Aucun effet au montage.
 */
export function AnimatedCounter({ value, format, style, containerStyle }: Props) {
  const enabled = useMotionEnabled();
  // Sens du dernier changement (0 = premier rendu, pas d'animation).
  const [shown, setShown] = useState({ value, direction: 0 });
  if (shown.value !== value) {
    setShown({ value, direction: value > shown.value ? 1 : -1 });
  }
  const text = format ? format(value) : String(value);
  const entering =
    enabled && shown.direction !== 0
      ? (shown.direction > 0 ? FadeInUp : FadeInDown)
          .duration(DURATION.fast + 40)
          .easing(EASE_OUT)
      : undefined;

  return (
    <View style={[styles.clip, containerStyle]}>
      <Animated.Text
        key={text}
        entering={entering}
        style={style}
        accessibilityLiveRegion="polite"
      >
        {text}
      </Animated.Text>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
});
