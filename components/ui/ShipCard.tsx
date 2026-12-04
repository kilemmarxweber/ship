import type { ReactNode } from "react";
import {
    StyleSheet,
    View,
    type StyleProp,
    type ViewStyle,
} from "react-native";

import { PressableScale } from "@/components/motion/PressableScale";
import { SCALE } from "@/src/animations/motion.tokens";
import { radius } from "@/src/theme";
import { useColors } from "@/src/use-colors";

type Tone = "dark" | "light" | "offer";

type Props = {
  children: ReactNode;
  tone?: Tone;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  stacked?: boolean;
  stackIndex?: number;
};

/**
 * Carte ShipShop — dark (ShipNeed), light (ShipCard blanche), offer (offre empilée).
 */
export function ShipCard({
  children,
  tone = "dark",
  onPress,
  style,
  stacked,
  stackIndex = 0,
}: Props) {
  const c = useColors();
  const surface =
    tone === "light" || tone === "offer" ? c.white : c.cardElevated;
  const border = tone === "dark" ? c.cardBorder : "rgba(0,0,0,0.06)";

  const stackStyle: ViewStyle | null = stacked
    ? {
        marginTop: stackIndex === 0 ? 0 : -10,
        marginHorizontal: stackIndex * 6,
        zIndex: 10 - stackIndex,
        transform: [{ scale: 1 - stackIndex * 0.02 }],
      }
    : null;

  const body = (
    <View
      style={[
        styles.base,
        {
          backgroundColor: surface,
          borderColor: border,
          borderRadius: tone === "offer" ? radius.lg : radius.xl,
        },
        tone === "light" && styles.elevated,
        stackStyle,
        style,
      ]}
    >
      {children}
    </View>
  );

  if (!onPress) return body;
  return (
    <PressableScale onPress={onPress} scaleTo={SCALE.card} pressedOpacity={0.94}>
      {body}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: {
    borderWidth: StyleSheet.hairlineWidth * 2,
    padding: 14,
    overflow: "hidden",
  },
  elevated: {
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
});
