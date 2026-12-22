import { Ionicons } from "@expo/vector-icons";
import { useRef } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  interpolate,
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";

import { PressableScale } from "@/components/motion/PressableScale";
import { haptic } from "@/src/animations/haptics";
import { SCALE } from "@/src/animations/motion.tokens";
import { useFavoriteAnimation } from "@/src/animations/useFavoriteAnimation";
import { useT } from "@/src/i18n";

const FAVORITE_RED = "#FF3B5C";
const SAVED_GOLD = "#FFD600";
const PARTICLES = 6;

type Props = {
  /** « like » : cœur (J'aime) ; « favorite » : signet (garder l'article). */
  kind?: "like" | "favorite";
  /** État réel (cache produit) : le bouton ne garde aucun état local. */
  liked: boolean;
  /**
   * Action métier existante (ex. toggleProductLike). Si elle renvoie une
   * promesse, les appuis suivants sont ignorés tant qu'elle n'est pas
   * terminée : pas de doublon de requêtes.
   */
  onToggle: () => unknown;
  size?: number;
  color?: string;
  likedColor?: string;
  /** Fond rond (ex. blanc sur une photo). */
  background?: string;
  diameter?: number;
  /** Petites particules au « J'aime » (légères, 6 points). */
  particles?: boolean;
  /** Nouvelle valeur : relance le « pop » (cœurs du double appui). */
  pulse?: number;
  style?: StyleProp<ViewStyle>;
};

/** Cœur « J'aime » ou signet « Favori » : pop + contour → plein + particules + retour tactile. */
export function FavoriteButton({
  kind = "like",
  liked,
  onToggle,
  size = 22,
  color = "#FFFFFF",
  likedColor = kind === "favorite" ? SAVED_GOLD : FAVORITE_RED,
  background = "transparent",
  diameter = 40,
  particles = true,
  pulse,
  style,
}: Props) {
  const t = useT();
  const { iconStyle, burst } = useFavoriteAnimation(liked, pulse);
  const busy = useRef(false);
  const icon = kind === "favorite" ? "bookmark" : "heart";
  const label =
    kind === "favorite"
      ? t(liked ? "favRemove" : "favAdd")
      : t(liked ? "likeRemove" : "likeAdd");

  function press() {
    if (busy.current) return;
    haptic(liked ? "toggleOff" : "toggleOn");
    const result = onToggle();
    if (result && typeof (result as Promise<unknown>).finally === "function") {
      busy.current = true;
      void (result as Promise<unknown>).finally(() => {
        busy.current = false;
      });
    }
  }

  return (
    <PressableScale
      onPress={press}
      scaleTo={SCALE.icon}
      pressedOpacity={1}
      hitSlop={Math.max(0, Math.ceil((44 - diameter) / 2))}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: liked }}
      style={[
        styles.base,
        {
          width: diameter,
          height: diameter,
          borderRadius: diameter / 2,
          backgroundColor: background,
        },
        style,
      ]}
    >
      {particles ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Ring burst={burst} size={size} color={likedColor} />
          {Array.from({ length: PARTICLES }, (_, i) => (
            <Particle
              key={i}
              burst={burst}
              angle={(i / PARTICLES) * Math.PI * 2 - Math.PI / 2}
              distance={size * 0.95}
              color={i % 2 ? likedColor : "#FFD600"}
            />
          ))}
        </View>
      ) : null}
      <Animated.View style={iconStyle}>
        <Ionicons
          name={liked ? icon : `${icon}-outline`}
          size={size}
          color={liked ? likedColor : color}
        />
      </Animated.View>
    </PressableScale>
  );
}

function Ring({
  burst,
  size,
  color,
}: {
  burst: SharedValue<number>;
  size: number;
  color: string;
}) {
  const style = useAnimatedStyle(() => ({
    opacity: burst.value > 0 && burst.value < 1 ? 0.55 * (1 - burst.value) : 0,
    transform: [{ scale: interpolate(burst.value, [0, 1], [0.4, 1.5]) }],
  }));
  return (
    <View style={styles.center}>
      <Animated.View
        style={[
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderWidth: 2,
            borderColor: color,
          },
          style,
        ]}
      />
    </View>
  );
}

function Particle({
  burst,
  angle,
  distance,
  color,
}: {
  burst: SharedValue<number>;
  angle: number;
  distance: number;
  color: string;
}) {
  const style = useAnimatedStyle(() => {
    const t = burst.value;
    const r = interpolate(t, [0, 1], [distance * 0.35, distance]);
    return {
      opacity: t > 0 && t < 1 ? interpolate(t, [0, 0.2, 1], [0, 1, 0]) : 0,
      transform: [
        { translateX: Math.cos(angle) * r },
        { translateY: Math.sin(angle) * r },
        { scale: interpolate(t, [0, 1], [1, 0.4]) },
      ],
    };
  });
  return (
    <View style={styles.center}>
      <Animated.View style={[styles.dot, { backgroundColor: color }, style]} />
    </View>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: "center", justifyContent: "center" },
  center: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: { width: 5, height: 5, borderRadius: 3 },
});
