import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
} from "react-native";

import { DiscoverEventCard } from "@/components/discover/DiscoverEventCard";
import { useMotionEnabled } from "@/src/animations/motion.config";
import type { PublicEvent } from "@/src/tickets";

/** Temps d'affichage d'une carte avant de passer à la suivante. */
const AUTO_DELAY_MS = 4000;
/** Pause après un swipe / toucher avant de relancer le défilement. */
const RESUME_AFTER_TOUCH_MS = 2500;
const GAP = 12;

/**
 * Carrousel « Concerts & billets » :
 * - défile tout seul en boucle (dernière carte → retour à la première) ;
 * - s'arrête au survol (souris), au toucher, au clic ou pendant un swipe,
 *   et repart quand le curseur / le doigt quitte le carrousel ;
 * - swipe manuel gauche/droite + flèches sur le web ;
 * - à l'arrêt quand l'écran n'est pas visible ou si l'utilisateur a
 *   désactivé les animations.
 */
export function DiscoverEventCarousel({
  events,
  cardWidth,
  cardHeight,
  active,
  priceLabel,
  onOpen,
}: {
  events: PublicEvent[];
  cardWidth: number;
  cardHeight: number;
  /** false quand Découvrir est masqué (autre onglet, page ouverte dessus). */
  active: boolean;
  priceLabel: (event: PublicEvent) => string | null;
  onOpen: (event: PublicEvent) => void;
}) {
  const motionOn = useMotionEnabled();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const indexRef = useRef(0);
  const [hovered, setHovered] = useState(false);
  const [touching, setTouching] = useState(false);
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const step = cardWidth + GAP;
  const count = events.length;

  const paused = !active || !motionOn || hovered || touching || count < 2;

  const goTo = useCallback(
    (target: number, animated = true) => {
      if (!count) return;
      const next = ((target % count) + count) % count;
      indexRef.current = next;
      scrollRef.current?.scrollTo({ x: next * step, animated });
    },
    [count, step],
  );

  // Boucle automatique : le minuteur repart de zéro à chaque reprise,
  // la carte reste donc affichée un temps complet après la sortie.
  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => goTo(indexRef.current + 1), AUTO_DELAY_MS);
    return () => clearInterval(timer);
  }, [paused, goTo]);

  // La liste a changé (rafraîchissement) : rester dans les bornes.
  useEffect(() => {
    if (indexRef.current >= count) goTo(0, false);
  }, [count, goTo]);

  useEffect(
    () => () => {
      if (resumeTimer.current) clearTimeout(resumeTimer.current);
    },
    [],
  );

  const holdTouch = () => {
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    resumeTimer.current = null;
    setTouching(true);
  };
  const releaseTouch = () => {
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    resumeTimer.current = setTimeout(() => {
      resumeTimer.current = null;
      setTouching(false);
    }, RESUME_AFTER_TOUCH_MS);
  };

  const syncIndex = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = event.nativeEvent.contentOffset.x;
    indexRef.current = Math.max(0, Math.min(count - 1, Math.round(x / step)));
  };

  const showArrows = Platform.OS === "web" && count > 1;

  return (
    <View
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onTouchStart={holdTouch}
      onTouchEnd={releaseTouch}
      onTouchCancel={releaseTouch}
    >
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.strip}
        decelerationRate="fast"
        snapToInterval={step}
        snapToAlignment="start"
        disableIntervalMomentum
        scrollEventThrottle={64}
        onScroll={syncIndex}
        onScrollBeginDrag={holdTouch}
        onScrollEndDrag={releaseTouch}
        onMomentumScrollEnd={syncIndex}
      >
        {events.map((event) => (
          <DiscoverEventCard
            key={event.id}
            event={event}
            width={cardWidth}
            height={cardHeight}
            priceLabel={priceLabel(event)}
            onPress={() => onOpen(event)}
          />
        ))}
      </ScrollView>

      {showArrows ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Événement précédent"
            onPress={() => goTo(indexRef.current - 1)}
            style={[
              styles.arrow,
              styles.arrowLeft,
              { top: cardHeight / 2 - 18 },
            ]}
          >
            <Ionicons name="chevron-back" size={20} color="#fff" />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Événement suivant"
            onPress={() => goTo(indexRef.current + 1)}
            style={[
              styles.arrow,
              styles.arrowRight,
              { top: cardHeight / 2 - 18 },
            ]}
          >
            <Ionicons name="chevron-forward" size={20} color="#fff" />
          </Pressable>
        </>
      ) : null}
    </View>
  );
}

/** Carte vide de même taille, affichée pendant le tout premier chargement. */
export function DiscoverEventCarouselSkeleton({
  cardWidth,
  cardHeight,
}: {
  cardWidth: number;
  cardHeight: number;
}) {
  return (
    <View style={styles.strip}>
      <View
        style={[styles.skeleton, { width: cardWidth, height: cardHeight }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { paddingHorizontal: 16, gap: GAP, flexDirection: "row" },
  arrow: {
    position: "absolute",
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.55)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
  },
  arrowLeft: { left: 22 },
  arrowRight: { right: 22 },
  skeleton: {
    borderRadius: 26,
    backgroundColor: "#10151F",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
});
