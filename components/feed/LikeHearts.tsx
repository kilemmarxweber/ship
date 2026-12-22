/**
 * Double appui « J'aime » sur le mur : un grand cœur sous le doigt, puis une
 * volée de petits cœurs qui partent vers le bouton J'aime et le remplissent.
 * Purement visuel (aucun appui capté) ; l'action est faite par le mur.
 * L'état vit dans un petit store : une volée ne redessine que ce calque et
 * le bouton J'aime, pas tout le mur.
 */
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, type ComponentProps } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";

import { FavoriteButton } from "@/components/motion/FavoriteButton";
import { useMotionEnabled } from "@/src/animations/motion.config";

/** Une volée : point d'appui (x, y) et centre du bouton J'aime (tx, ty), dans la page. */
export type HeartBurst = {
  key: number;
  productId: string;
  x: number;
  y: number;
  tx: number;
  ty: number;
};

const BIG = 96;
const COUNT = 7;
const START = 90;
const STAGGER = 55;
const FLIGHT = 470;

/** Arrivée des premiers petits cœurs sur le bouton J'aime. */
export const HEART_FLIGHT_MS = START + FLIGHT;
/** Fin de la volée : elle peut être retirée. */
export const HEART_LIFE_MS = START + STAGGER * (COUNT - 1) + FLIGHT + 120;

/** Hasard stable pour une volée (pas de Math.random au rendu). */
function seeded(seed: number) {
  const s = Math.sin(seed * 12.9898) * 43758.5453;
  return s - Math.floor(s);
}

const useHearts = create<{
  bursts: HeartBurst[];
  /** Arrivées des cœurs sur un article déjà aimé : relance le « pop ». */
  pulses: Record<string, number>;
}>(() => ({ bursts: [], pulses: {} }));
let lastKey = 0;

/** Lance une volée (au plus 5 à la fois), retirée à la fin. */
export function launchHearts(burst: Omit<HeartBurst, "key">) {
  const key = ++lastKey;
  useHearts.setState((state) => ({
    bursts: [...state.bursts.slice(-4), { ...burst, key }],
  }));
  setTimeout(
    () =>
      useHearts.setState((state) => ({
        bursts: state.bursts.filter((item) => item.key !== key),
      })),
    HEART_LIFE_MS,
  );
}

/** Les cœurs arrivent sur un bouton déjà rempli : il bat encore une fois. */
export function pulseLike(productId: string) {
  useHearts.setState((state) => ({
    pulses: { ...state.pulses, [productId]: (state.pulses[productId] ?? 0) + 1 },
  }));
}

/** Calque des cœurs d'un article (rien tant qu'il n'y a pas de volée). */
export function LikeHearts({
  productId,
  color,
}: {
  productId: string;
  color: string;
}) {
  const bursts = useHearts(
    useShallow((state) =>
      state.bursts.filter((burst) => burst.productId === productId),
    ),
  );
  if (!bursts.length) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {bursts.map((burst) => (
        <Volley key={burst.key} burst={burst} color={color} />
      ))}
    </View>
  );
}

/** Bouton J'aime du mur : bat quand les cœurs du double appui l'atteignent. */
export function WallLikeButton({
  productId,
  ...props
}: Omit<ComponentProps<typeof FavoriteButton>, "pulse"> & { productId: string }) {
  const pulse = useHearts((state) => state.pulses[productId] ?? 0);
  return <FavoriteButton {...props} pulse={pulse} />;
}

function Volley({ burst, color }: { burst: HeartBurst; color: string }) {
  const motion = useMotionEnabled();
  const palette = [color, "#FF3B5C", "#FF7A45", color, "#FF2D87", "#FFB020", "#FF3B5C"];
  const hearts = useMemo(
    () =>
      Array.from({ length: COUNT }, (_, i) => {
        const r = seeded(burst.key * 31 + i);
        return {
          size: 16 + Math.round(seeded(burst.key * 7 + i) * 10),
          // Courbe alternée à gauche / à droite : un éventail qui se resserre.
          bend: (i % 2 ? 1 : -1) * (40 + r * 110),
          spread: (r - 0.5) * 36,
          delay: START + i * STAGGER,
          spin: (r - 0.5) * 50,
        };
      }),
    [burst.key],
  );
  const tilt = (seeded(burst.key) - 0.5) * 36;
  return (
    <>
      <BigHeart x={burst.x} y={burst.y} tilt={tilt} color={color} motion={motion} />
      {motion
        ? hearts.map((heart, i) => (
            <SmallHeart
              key={i}
              {...heart}
              from={{ x: burst.x + heart.spread, y: burst.y + heart.spread / 2 }}
              to={{ x: burst.tx, y: burst.ty }}
              color={palette[i % palette.length]}
            />
          ))
        : null}
    </>
  );
}

function BigHeart({
  x,
  y,
  tilt,
  color,
  motion,
}: {
  x: number;
  y: number;
  tilt: number;
  color: string;
  motion: boolean;
}) {
  const scale = useSharedValue(motion ? 0.3 : 1);
  const lift = useSharedValue(0);
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (motion) {
      scale.set(withSpring(1, { damping: 8, stiffness: 260, mass: 0.7 }));
      lift.set(withDelay(380, withTiming(-70, { duration: 520, easing: Easing.out(Easing.quad) })));
    }
    opacity.set(withDelay(motion ? 420 : 300, withTiming(0, { duration: 440 })));
  }, [lift, motion, opacity, scale]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [
      { translateY: lift.get() },
      { rotate: `${tilt}deg` },
      { scale: scale.get() },
    ],
  }));

  return (
    <Animated.View style={[styles.big, { left: x - BIG / 2, top: y - BIG / 2 }, style]}>
      <Ionicons name="heart" size={BIG} color={color} style={styles.shadow} />
    </Animated.View>
  );
}

function SmallHeart({
  from,
  to,
  bend,
  delay,
  size,
  spin,
  color,
}: {
  from: { x: number; y: number };
  to: { x: number; y: number };
  bend: number;
  delay: number;
  size: number;
  spin: number;
  color: string;
}) {
  const t = useSharedValue(0);

  useEffect(() => {
    t.set(withDelay(delay, withTiming(1, { duration: FLIGHT, easing: Easing.inOut(Easing.cubic) })));
  }, [delay, t]);

  // Point de contrôle : milieu du trajet, poussé de côté et vers le haut.
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.max(1, Math.hypot(dx, dy));
  const cx = (from.x + to.x) / 2 + (-dy / length) * bend;
  const cy = (from.y + to.y) / 2 + (dx / length) * bend - 60;

  const style = useAnimatedStyle(() => {
    const p = t.get();
    const q = 1 - p;
    const x = q * q * from.x + 2 * q * p * cx + p * p * to.x;
    const y = q * q * from.y + 2 * q * p * cy + p * p * to.y;
    return {
      opacity: p <= 0 || p >= 1 ? 0 : interpolate(p, [0, 0.08, 0.88, 1], [0, 1, 1, 0]),
      transform: [
        { translateX: x - size / 2 },
        { translateY: y - size / 2 },
        { rotate: `${spin * q}deg` },
        { scale: interpolate(p, [0, 0.18, 0.8, 1], [0.3, 1.15, 0.95, 0.45]) },
      ],
    };
  });

  return (
    <Animated.View style={[styles.small, style]}>
      <Ionicons name="heart" size={size} color={color} style={styles.shadow} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  big: { position: "absolute", width: BIG, height: BIG },
  small: { position: "absolute", left: 0, top: 0 },
  shadow: {
    textShadowColor: "rgba(0,0,0,0.28)",
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 6,
  },
});
