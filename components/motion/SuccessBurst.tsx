import { Ionicons } from "@expo/vector-icons";
import { useEffect, type ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { haptic } from "@/src/animations/haptics";
import { useMotionEnabled } from "@/src/animations/motion.config";
import { usePrefs } from "@/src/prefs";
import { BRAND } from "@/src/theme";

/** Durée de la gerbe de confettis (ms). */
const BURST_MS = 1700;

type Piece = {
  angle: number;
  distance: number;
  width: number;
  height: number;
  color: number;
  spin: number;
  fall: number;
};

/**
 * Confettis tirés une fois pour toutes (graine fixe) : le rendu reste pur et
 * la gerbe est la même à chaque fois.
 */
function makePieces(count: number): Piece[] {
  let seed = 11;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  return Array.from({ length: count }, (_, index) => ({
    angle: (index / count) * Math.PI * 2 + rand() * 0.6,
    distance: 110 + rand() * 140,
    width: 6 + rand() * 7,
    height: 5 + rand() * 10,
    color: index % 5,
    spin: (rand() - 0.5) * 900,
    fall: 30 + rand() * 90,
  }));
}

const PIECES = makePieces(46);

/**
 * Réussite : badge vert qui rebondit, onde et confettis. Joué une fois au
 * montage (compte créé, colis remis…). Sans animation, le badge reste seul.
 */
export function SuccessBurst() {
  const dark = usePrefs((state) => state.theme) === "dark";
  const motion = useMotionEnabled();
  const pop = useSharedValue(motion ? 0 : 1);
  const ring = useSharedValue(0);
  const burst = useSharedValue(0);
  // Blanc invisible sur fond clair : vert pâle à la place.
  const palette = [
    BRAND.green,
    BRAND.orange,
    "#FFC83D",
    dark ? "#FFFFFF" : "#7EE2A8",
    dark ? "#7EE2A8" : BRAND.greenDeep,
  ];

  useEffect(() => {
    haptic("success");
    if (!motion) return;
    const out = Easing.out(Easing.cubic);
    pop.set(withSpring(1, { damping: 11, stiffness: 170 }));
    ring.set(
      withDelay(
        150,
        withRepeat(withTiming(1, { duration: 1100, easing: out }), 3, false),
      ),
    );
    burst.set(
      withDelay(180, withTiming(1, { duration: BURST_MS, easing: Easing.linear })),
    );
  }, [motion, pop, ring, burst]);

  const popStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, pop.get() * 2),
    transform: [{ scale: pop.get() }],
  }));
  const ringStyle = useAnimatedStyle(() => {
    const value = ring.get();
    return {
      opacity: value === 0 ? 0 : 0.5 * (1 - value),
      transform: [{ scale: 1 + value * 0.9 }],
    };
  });

  return (
    <View style={styles.stage}>
      <View style={[styles.halo, { borderColor: `${BRAND.green}33` }]} />
      <Animated.View
        style={[styles.ring, { borderColor: BRAND.green }, ringStyle]}
      />
      <Animated.View
        style={[styles.badge, { backgroundColor: BRAND.green }, popStyle]}
      >
        <Ionicons name="checkmark-sharp" size={58} color="#FFFFFF" />
      </Animated.View>
      {motion ? (
        <View style={styles.confetti} pointerEvents="none">
          {PIECES.map((piece, index) => (
            <ConfettiPiece
              key={index}
              piece={piece}
              color={palette[piece.color]}
              burst={burst}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Contenu qui apparaît après l'effet : fondu et légère montée. */
export function Reveal({
  delay,
  from = 14,
  duration = 380,
  style,
  children,
}: {
  delay: number;
  from?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const motion = useMotionEnabled();
  const shown = useSharedValue(motion ? 0 : 1);

  useEffect(() => {
    if (!motion) return;
    shown.set(
      withDelay(
        delay,
        withTiming(1, { duration, easing: Easing.out(Easing.cubic) }),
      ),
    );
  }, [motion, shown, delay, duration]);

  const revealStyle = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [{ translateY: (1 - shown.get()) * from }],
  }));
  return <Animated.View style={[style, revealStyle]}>{children}</Animated.View>;
}

/** Un confetti : part du badge, s'écarte, retombe en tournant puis s'efface. */
function ConfettiPiece({
  piece,
  color,
  burst,
}: {
  piece: Piece;
  color: string;
  burst: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => {
    const p = burst.get();
    // Jaillit du bord du badge, éjection rapide, puis la gravité l'emporte.
    const push = 1 - Math.pow(1 - Math.min(1, p * 1.6), 3);
    const reach = START + piece.distance * push;
    const x = Math.cos(piece.angle) * reach;
    const y = Math.sin(piece.angle) * reach + piece.fall * p * p;
    const fade = p < 0.7 ? 1 : Math.max(0, 1 - (p - 0.7) / 0.3);
    return {
      opacity: p === 0 ? 0 : fade,
      transform: [
        { translateX: x },
        { translateY: y },
        { rotate: `${piece.spin * p}deg` },
      ],
    };
  });
  return (
    <Animated.View
      style={[
        styles.piece,
        {
          width: piece.width,
          height: piece.height,
          marginLeft: -piece.width / 2,
          marginTop: -piece.height / 2,
          backgroundColor: color,
        },
        style,
      ]}
    />
  );
}

const BADGE = 108;
/** Départ des confettis : juste à l'intérieur du bord du badge. */
const START = BADGE / 2 - 10;

const styles = StyleSheet.create({
  stage: {
    width: 200,
    height: 200,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  halo: {
    position: "absolute",
    width: BADGE + 44,
    height: BADGE + 44,
    borderRadius: (BADGE + 44) / 2,
    borderWidth: 1.5,
  },
  ring: {
    position: "absolute",
    width: BADGE,
    height: BADGE,
    borderRadius: BADGE / 2,
    borderWidth: 2,
  },
  badge: {
    width: BADGE,
    height: BADGE,
    borderRadius: BADGE / 2,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: BRAND.green,
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  confetti: {
    position: "absolute",
    left: "50%",
    top: "50%",
    width: 0,
    height: 0,
  },
  piece: { position: "absolute", borderRadius: 2 },
});
