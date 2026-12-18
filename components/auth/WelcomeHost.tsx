import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { useEffect } from "react";
import { Modal, StyleSheet, Text, View } from "react-native";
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
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ShipButton } from "@/components/ui/ShipButton";
import { haptic } from "@/src/animations/haptics";
import { useMotionEnabled } from "@/src/animations/motion.config";
import { useT } from "@/src/i18n";
import { usePrefs } from "@/src/prefs";
import { useSession, type Welcome } from "@/src/session";
import { BRAND } from "@/src/theme";
import { useColors } from "@/src/use-colors";

/** Durée de la gerbe de confettis (ms). */
const BURST_MS = 1700;
/** Le nom et le bouton arrivent une fois l'effet bien lancé. */
const REVEAL_AT = 1250;
const CTA_AT = 1550;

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
 * la gerbe est la même à chaque inscription.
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

/** « Merveille Kabongo » → « Merveille K. » : prénom et initiale. */
export function shortName(full: string) {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return parts[0] ?? "";
  const last = parts[parts.length - 1];
  return `${parts[0]} ${last.charAt(0).toUpperCase()}.`;
}

/**
 * Après la création d'un compte : page « Compte créé ! » (effet d'abord,
 * puis le nom et le bouton). « Découvrir ShipFeed » ouvre l'accueil sur
 * « Pour toi ».
 */
export function WelcomeHost() {
  const token = useSession((state) => state.token);
  const welcome = useSession((state) => state.welcome);
  if (!token || !welcome) return null;
  return <WelcomeScreen welcome={welcome} />;
}

function WelcomeScreen({ welcome }: { welcome: Welcome }) {
  const c = useColors();
  const t = useT();
  const insets = useSafeAreaInsets();
  const dark = usePrefs((state) => state.theme) === "dark";
  const closeWelcome = useSession((state) => state.closeWelcome);
  const motion = useMotionEnabled();
  const shown = motion ? 0 : 1;
  const pop = useSharedValue(shown);
  const ring = useSharedValue(0);
  const burst = useSharedValue(0);
  const title = useSharedValue(shown);
  const reveal = useSharedValue(shown);
  const cta = useSharedValue(shown);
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
    title.set(withDelay(300, withTiming(1, { duration: 320, easing: out })));
    reveal.set(withDelay(REVEAL_AT, withTiming(1, { duration: 380, easing: out })));
    cta.set(withDelay(CTA_AT, withTiming(1, { duration: 380, easing: out })));
  }, [motion, pop, ring, burst, title, reveal, cta]);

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
  const titleStyle = useAnimatedStyle(() => ({
    opacity: title.get(),
    transform: [{ translateY: (1 - title.get()) * 10 }],
  }));
  const revealStyle = useAnimatedStyle(() => ({
    opacity: reveal.get(),
    transform: [{ translateY: (1 - reveal.get()) * 14 }],
  }));
  const ctaStyle = useAnimatedStyle(() => ({
    opacity: cta.get(),
    transform: [{ translateY: (1 - cta.get()) * 24 }],
  }));

  function discover() {
    closeWelcome();
    router.navigate("/?feed=foryou" as Href);
  }

  const name = shortName(welcome.name);

  return (
    <Modal
      visible
      animationType="fade"
      statusBarTranslucent
      onRequestClose={discover}
    >
      <View
        style={[
          styles.page,
          {
            backgroundColor: c.background,
            paddingTop: insets.top + 24,
            paddingBottom: Math.max(insets.bottom, 16) + 16,
          },
        ]}
      >
        <View style={styles.center}>
          <View style={styles.stage}>
            <View
              style={[styles.halo, { borderColor: `${BRAND.green}33` }]}
            />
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

          <Animated.Text
            style={[styles.title, { color: c.text }, titleStyle]}
            accessibilityRole="header"
          >
            {t("welcomeTitle")}
          </Animated.Text>

          <Animated.View style={[styles.lead, revealStyle]}>
            <Text style={[styles.leadText, { color: c.textMuted }]}>
              {t("welcomeLead")}
            </Text>
            {name ? (
              <Text
                style={[styles.name, { color: c.primary }]}
                numberOfLines={1}
              >
                {name}
              </Text>
            ) : null}
            {welcome.noPhone ? (
              <Text style={[styles.note, { color: c.textMuted }]}>
                {t("welcomePhoneNote")}
              </Text>
            ) : null}
          </Animated.View>
        </View>

        <Animated.View style={[styles.cta, ctaStyle]}>
          <ShipButton label={t("welcomeCta")} onPress={discover} />
        </Animated.View>
      </View>
    </Modal>
  );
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
  page: { flex: 1, paddingHorizontal: 24 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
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
  title: {
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.3,
    textAlign: "center",
  },
  lead: { alignItems: "center", gap: 2, maxWidth: 360 },
  leadText: { fontSize: 15, fontWeight: "500", textAlign: "center" },
  name: { fontSize: 17, fontWeight: "800", textAlign: "center" },
  note: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: "center",
    marginTop: 10,
  },
  cta: { width: "100%", maxWidth: 440, alignSelf: "center" },
});
