import type { ReactNode } from "react";
import {
  Pressable,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated from "react-native-reanimated";

import { haptic, type HapticKind } from "@/src/animations/haptics";
import { OPACITY, SCALE } from "@/src/animations/motion.tokens";
import { usePressAnimation } from "@/src/animations/usePressAnimation";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type PressableScaleProps = Omit<PressableProps, "style" | "children"> & {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Échelle à l'appui (0.97 carte, 0.96 bouton, 0.86 icône). */
  scaleTo?: number;
  /** Opacité à l'appui (1 = inchangée). */
  pressedOpacity?: number;
  /** Retour tactile au tap (désactivé par défaut). */
  haptic?: HapticKind | false;
};

/**
 * Pressable avec scale léger + ressort, sur le thread UI.
 * Brique de base de tous les boutons et cartes animés Kwetu Shop.
 */
export function PressableScale({
  children,
  style,
  scaleTo = SCALE.button,
  pressedOpacity = OPACITY.pressed,
  haptic: hapticKind = false,
  disabled,
  onPress,
  onPressIn,
  onPressOut,
  ...rest
}: PressableScaleProps) {
  const press = usePressAnimation({
    scaleTo,
    opacityTo: pressedOpacity,
    disabled: Boolean(disabled),
  });

  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={(event: GestureResponderEvent) => {
        press.onPressIn();
        onPressIn?.(event);
      }}
      onPressOut={(event: GestureResponderEvent) => {
        press.onPressOut();
        onPressOut?.(event);
      }}
      onPress={
        onPress
          ? (event: GestureResponderEvent) => {
              if (hapticKind) haptic(hapticKind);
              onPress(event);
            }
          : undefined
      }
      style={[style, press.style]}
    >
      {children}
    </AnimatedPressable>
  );
}
