/**
 * Retour par geste : un doigt posé au bord gauche qui glisse vers la droite
 * fait exactement ce que fait la flèche Retour (`goBack`). La page suit un peu
 * le doigt, une pastille montre quand lever le doigt suffit.
 *
 * Le téléphone a parfois son propre geste, et il n'y a jamais deux retours :
 * - Android avec navigation par gestes : le système prend le doigt (le nôtre est
 *   annulé) et envoie son Retour, qui passe aussi par `goBack`.
 * - iPhone : la navigation native garde le sien pour revenir à l'écran
 *   précédent ; le nôtre sert aux fenêtres, aux étapes et aux liens directs.
 */
import { Ionicons } from "@expo/vector-icons";
import { router, usePathname } from "expo-router";
import type { ReactNode } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector, PointerType } from "react-native-gesture-handler";
import Animated, {
  interpolateColor,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { haptic } from "@/src/animations/haptics";
import { useMotionEnabled } from "@/src/animations/motion.config";
import { endSwipe, startSwipe, useBackStep, useHardwareBack } from "@/src/nav/back";
import { pageShift, shouldGoBack, SWIPE_BACK, swipeProgress } from "@/src/nav/swipe-rules";
import { BRAND, HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

/** Onglets : pas de flèche Retour, le geste n'y quitte rien. */
const TAB_ROOTS = new Set(["/", "/boutique", "/company-wallet", "/publish", "/messages", "/cart"]);
const PILL = 44;

function now() {
  "worklet";
  return Date.now();
}

/** Autour de la navigation, une fois : le geste des écrans et le Retour du téléphone. */
export function SwipeBack({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const atRoot = TAB_ROOTS.has(pathname);
  const step = useBackStep();
  useHardwareBack(atRoot);
  const leaves = step.kind === "leave";
  const native = Platform.OS === "ios" && leaves && router.canGoBack();
  return (
    <SwipeArea enabled={!(leaves && atRoot) && !native} follow={step.kind !== "level"}>
      {children}
    </SwipeArea>
  );
}

/** Zone qui écoute le geste. `follow` : le contenu suit le doigt. */
export function SwipeArea({
  enabled = true,
  follow = false,
  children,
}: {
  enabled?: boolean;
  follow?: boolean;
  children: ReactNode;
}) {
  const c = useColors();
  const motionOn = useMotionEnabled();
  /** Doigt posé ici : `translationX` ne compte pas les premiers pixels sur Android. */
  const from = useSharedValue(0);
  const since = useSharedValue(0);
  const dx = useSharedValue(0);
  const ready = useSharedValue(false);
  /** Mouvements reçus depuis que le doigt a franchi `lock`. */
  const crossed = useSharedValue(0);

  const pan = Gesture.Pan()
    .enabled(enabled)
    .hitSlop({ left: 0, width: SWIPE_BACK.edge })
    .maxPointers(1)
    .activeOffsetX(SWIPE_BACK.lock)
    .failOffsetX(-SWIPE_BACK.lock)
    .failOffsetY([-SWIPE_BACK.lock, SWIPE_BACK.lock])
    .onBegin((event) => {
      from.set(event.absoluteX);
      since.set(now());
      crossed.set(0);
      runOnJS(startSwipe)();
    })
    .onUpdate((event) => {
      // Souris (version web) : sélectionner du texte n'est pas un geste.
      if (event.pointerType === PointerType.MOUSE) return;
      const moved = event.absoluteX - from.get();
      dx.set(Math.max(0, moved));
      const enough = moved >= SWIPE_BACK.distance;
      if (enough && !ready.get()) runOnJS(haptic)("select");
      ready.set(enough);
    })
    .onEnd((event, success) => {
      if (!success || event.pointerType === PointerType.MOUSE) return;
      const moved = event.absoluteX - from.get();
      // Téléphone chargé : Android annonce une vitesse nulle, la moyenne la remplace.
      const speed = event.velocityX / 1000 || moved / Math.max(1, now() - since.get());
      if (shouldGoBack(moved, speed)) runOnJS(endSwipe)();
    })
    .onFinalize(() => {
      ready.set(false);
      dx.set(withTiming(0, { duration: 180 }));
    });

  // Ce geste voit chaque mouvement avant la page. Un doigt rapide franchit d'un
  // coup son seuil et celui d'une bande qui défile : il prendrait toujours le
  // doigt. Il attend donc le mouvement suivant, ou le lever du doigt ; si une
  // bande a pris le doigt entre-temps, le système a déjà annulé ce geste.
  if (Platform.OS !== "web") {
    pan
      .manualActivation(true)
      .onTouchesMove((event, manager) => {
        "worklet";
        const touch = event.allTouches[0];
        if (!touch || touch.absoluteX - from.get() < SWIPE_BACK.lock || crossed.get() > 1) return;
        crossed.set(crossed.get() + 1);
        if (crossed.get() > 1) manager.activate();
      })
      .onTouchesUp((_event, manager) => {
        "worklet";
        if (crossed.get() !== 1) return;
        crossed.set(2);
        manager.activate();
      });
  }

  const moves = follow && motionOn;
  const pageStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: moves ? pageShift(dx.get()) : 0 }],
  }));
  const pillStyle = useAnimatedStyle(() => {
    const progress = swipeProgress(dx.get());
    return {
      opacity: Math.min(1, progress * 1.6),
      backgroundColor: interpolateColor(progress >= 1 ? 1 : 0, [0, 1], [c.card, BRAND.orange]),
      transform: [{ translateX: progress * 58 - 46 }, { scale: 0.8 + progress * 0.2 }],
    };
  });

  return (
    // La page décalée ne doit pas élargir l'écran.
    <View style={styles.clip}>
      <GestureDetector gesture={pan} touchAction="pan-y">
        <Animated.View style={[styles.fill, pageStyle]} collapsable={false}>
          {children}
          <Animated.View
            style={[styles.pill, pillStyle]}
            pointerEvents="none"
            aria-hidden
            importantForAccessibility="no-hide-descendants"
          >
            <Ionicons name="chevron-back" size={22} color={c.text} />
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { flex: 1, overflow: "hidden" },
  fill: { flex: 1 },
  pill: {
    position: "absolute",
    left: 0,
    top: "50%",
    width: PILL,
    height: PILL,
    marginTop: -PILL / 2,
    borderRadius: PILL / 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: HAIRLINE,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 90,
    elevation: 6,
  },
});
