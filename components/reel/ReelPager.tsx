import {
  useCallback,
  useEffect,
  useRef,
  type ComponentRef,
  type ReactNode,
} from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { useWheelPaging } from "@/src/use-wheel-paging";

/** Part de la hauteur à glisser pour changer de carte. */
const SWIPE_RATIO = 0.14;
/** Vitesse (px/s) qui suffit à changer de carte avec un geste court. */
const SWIPE_VELOCITY = 550;
/** Tirer vers le bas sur la 1re carte au-delà de ce seuil = sortir du mode reel. */
const PULL_TOP_PX = 70;
const SETTLE = { duration: 220, easing: Easing.out(Easing.cubic) };

type Props = {
  count: number;
  index: number;
  onIndexChange: (index: number) => void;
  width: number;
  height: number;
  keyOf: (index: number) => string;
  renderPage: (index: number) => ReactNode;
  /** Geste vers le haut depuis la 1re carte (retour à la présentation). */
  onPullPastTop?: () => void;
};

/**
 * Pager vertical plein écran, type Pour toi : un geste = une carte, jamais
 * deux (pas d'inertie qui enchaîne les produits). Seules la carte courante
 * et ses voisines sont montées.
 */
export function ReelPager({
  count,
  index,
  onIndexChange,
  width,
  height,
  keyOf,
  renderPage,
  onPullPastTop,
}: Props) {
  const pos = useSharedValue(index);
  /** Carte courante côté gestes (valeur partagée : lisible hors rendu). */
  const current = useSharedValue(index);
  const rootRef = useRef<ComponentRef<typeof View>>(null);

  // Changement d'index venu de l'extérieur (ex. entrée sur un produit précis).
  useEffect(() => {
    if (current.get() !== index) {
      current.set(index);
      pos.set(withTiming(index, SETTLE));
    }
  }, [current, index, pos]);

  const goTo = useCallback(
    (target: number) => {
      const next = Math.max(0, Math.min(count - 1, target));
      pos.set(withTiming(next, SETTLE));
      if (next !== current.get()) {
        current.set(next);
        onIndexChange(next);
      }
    },
    [count, current, onIndexChange, pos],
  );

  const step = useCallback(
    (direction: 1 | -1) => {
      const at = current.get();
      if (direction === -1 && at === 0) {
        onPullPastTop?.();
        return;
      }
      goTo(at + direction);
    },
    [current, goTo, onPullPastTop],
  );

  useWheelPaging(rootRef, step);

  const pan = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetY([-10, 10])
    .failOffsetX([-24, 24])
    .onUpdate((event) => {
      const at = current.get();
      let travel = event.translationY;
      const atTop = at === 0 && travel > 0;
      const atEnd = at >= count - 1 && travel < 0;
      if (atTop || atEnd) travel *= 0.35; // résistance aux bords
      pos.set(at - travel / Math.max(1, height));
    })
    .onEnd((event) => {
      const at = current.get();
      const travel = event.translationY;
      const fast = Math.abs(event.velocityY) > SWIPE_VELOCITY;
      const far = Math.abs(travel) > height * SWIPE_RATIO;
      if (!fast && !far) {
        goTo(at);
        return;
      }
      const direction = travel < 0 ? 1 : -1;
      if (direction === -1 && at === 0) {
        goTo(0);
        if (onPullPastTop && travel > PULL_TOP_PX) onPullPastTop();
        return;
      }
      goTo(at + direction); // une seule carte par geste
    });

  const pages: number[] = [];
  for (let i = index - 1; i <= index + 1; i += 1) {
    if (i >= 0 && i < count) pages.push(i);
  }

  return (
    <GestureDetector gesture={pan}>
      <View
        ref={rootRef}
        collapsable={false}
        style={[styles.root, { width, height }]}
      >
        {pages.map((i) => (
          <PagerPage
            key={keyOf(i)}
            index={i}
            pos={pos}
            width={width}
            height={height}
          >
            {renderPage(i)}
          </PagerPage>
        ))}
      </View>
    </GestureDetector>
  );
}

function PagerPage({
  index,
  pos,
  width,
  height,
  children,
}: {
  index: number;
  pos: SharedValue<number>;
  width: number;
  height: number;
  children: ReactNode;
}) {
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: (index - pos.get()) * height }],
  }));
  return (
    <Animated.View style={[styles.page, { width, height }, style]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { overflow: "hidden", backgroundColor: "#000" },
  page: { position: "absolute", top: 0, left: 0, overflow: "hidden" },
});
