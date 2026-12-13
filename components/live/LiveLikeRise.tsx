import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useEffect, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
    Easing,
    useAnimatedStyle,
    useSharedValue,
    withTiming,
} from "react-native-reanimated";

import { mediaUrl } from "@/src/api";
import { formatMoney } from "@/src/format";
import type { LivePurchaseBurst } from "@/src/live";

export type LiveFx = {
  id: string;
  kind: "like" | "gift" | "purchase";
  amountCents?: number;
  /** Achat d'un viewer : bannière nom du client + produit + prix. */
  purchase?: LivePurchaseBurst;
};

/** Durée d'affichage d'un achat (le temps de lire le nom et le prix). */
export const LIVE_PURCHASE_FX_MS = 3600;

const FLOWERS = ["🌸", "🌺", "🌼", "💮", "🌹", "🌷"];
const BILLS = ["💵", "💸"];

export function LiveLikeRise({ events }: { events: LiveFx[] }) {
  if (!events.length) return null;
  return (
    <View style={styles.wrap} pointerEvents="none">
      {events.map((event) =>
        event.kind === "like" ? (
          <LikeFx key={event.id} id={event.id} />
        ) : event.kind === "purchase" && event.purchase ? (
          <PurchaseFx key={event.id} id={event.id} purchase={event.purchase} />
        ) : (
          <GiftFx
            key={event.id}
            id={event.id}
            amountCents={event.amountCents ?? 0}
          />
        ),
      )}
    </View>
  );
}

function LikeFx({ id }: { id: string }) {
  const bits = useMemo(() => hashBits(id, 40), [id]);
  return (
    <>
      <Flash color="rgba(255,80,160,0.6)" />
      <Rays tint="#FFD6EE" />
      {Array.from({ length: 22 }, (_, i) => {
        const ang = (i / 22) * Math.PI * 2 + bits[i] * 0.45;
        const dist = 90 + bits[i + 18] * 130;
        return (
          <Fly
            key={`h-${i}`}
            dx={Math.cos(ang) * dist}
            dy={Math.sin(ang) * dist}
            delay={bits[i] * 90}
            duration={900 + bits[i] * 400}
          >
            <Ionicons name="heart" size={16 + bits[i] * 16} color="#FF4D8D" />
          </Fly>
        );
      })}
      {Array.from({ length: 16 }, (_, i) => {
        const ang = (i / 16) * Math.PI * 2;
        const dist = 50 + bits[i] * 140;
        return (
          <Fly
            key={`s-${i}`}
            dx={Math.cos(ang) * dist}
            dy={Math.sin(ang) * dist}
            delay={40 + bits[i] * 80}
            duration={800}
          >
            <Text style={styles.spark}>✦</Text>
          </Fly>
        );
      })}
    </>
  );
}

function GiftFx({ id, amountCents }: { id: string; amountCents: number }) {
  const bits = useMemo(() => hashBits(id, 32), [id]);
  return (
    <>
      <Flash color="rgba(125,255,179,0.58)" />
      <Rays tint="#C8FFE0" />
      {Array.from({ length: 14 }, (_, i) => {
        const ang = (i / 14) * Math.PI * 2 + bits[i] * 0.4;
        const dist = 80 + bits[i + 14] * 140;
        return (
          <Fly
            key={`f-${i}`}
            dx={Math.cos(ang) * dist}
            dy={Math.sin(ang) * dist - 16}
            delay={bits[i] * 100}
            duration={1100 + bits[i] * 400}
          >
            <Text style={styles.emoji}>{FLOWERS[i % FLOWERS.length]}</Text>
          </Fly>
        );
      })}
      {Array.from({ length: 12 }, (_, i) => {
        const ang = (i / 12) * Math.PI * 2 + 0.2;
        const dist = 60 + bits[i] * 150;
        return (
          <Fly
            key={`b-${i}`}
            dx={Math.cos(ang) * dist}
            dy={Math.sin(ang) * dist}
            delay={50 + bits[i] * 90}
            duration={1000}
          >
            <Text style={styles.emoji}>{BILLS[i % BILLS.length]}</Text>
          </Fly>
        );
      })}
      {amountCents > 0 ? <PopLabel text={formatMoney(amountCents)} /> : null}
    </>
  );
}

const PURCHASE_BITS = ["🎁", "🛍️", "🎉", "✨"];

/** Achat pendant le live : effet cadeau + bannière qui encourage les autres. */
function PurchaseFx({
  id,
  purchase,
}: {
  id: string;
  purchase: LivePurchaseBurst;
}) {
  const bits = useMemo(() => hashBits(id, 40), [id]);
  const photo = mediaUrl(purchase.productImage ?? undefined);
  const price = formatMoney(purchase.amountCents, purchase.currency);
  return (
    <>
      <Flash color="rgba(255,190,60,0.6)" />
      <Rays tint="#FFE3A3" />
      {Array.from({ length: 18 }, (_, i) => {
        const ang = (i / 18) * Math.PI * 2 + bits[i] * 0.4;
        const dist = 90 + bits[i + 18] * 150;
        return (
          <Fly
            key={`p-${i}`}
            dx={Math.cos(ang) * dist}
            dy={Math.sin(ang) * dist - 20}
            delay={bits[i] * 120}
            duration={1200 + bits[i] * 500}
          >
            <Text style={styles.emoji}>
              {PURCHASE_BITS[i % PURCHASE_BITS.length]}
            </Text>
          </Fly>
        );
      })}
      {Array.from({ length: 10 }, (_, i) => {
        const ang = (i / 10) * Math.PI * 2 + 0.3;
        const dist = 60 + bits[i + 4] * 140;
        return (
          <Fly
            key={`m-${i}`}
            dx={Math.cos(ang) * dist}
            dy={Math.sin(ang) * dist}
            delay={80 + bits[i] * 90}
            duration={1100}
          >
            <Text style={styles.emoji}>{BILLS[i % BILLS.length]}</Text>
          </Fly>
        );
      })}
      <PurchaseBanner
        buyer={purchase.buyerName}
        title={purchase.productTitle}
        quantity={purchase.quantity}
        price={price}
        photo={photo}
      />
    </>
  );
}

function PurchaseBanner({
  buyer,
  title,
  quantity,
  price,
  photo,
}: {
  buyer: string;
  title: string;
  quantity: number;
  price: string;
  photo: string | null | undefined;
}) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withTiming(1, {
      duration: LIVE_PURCHASE_FX_MS,
      easing: Easing.linear,
    });
  }, [p]);
  const style = useAnimatedStyle(() => {
    // Entrée rapide (pop), lecture, sortie douce.
    const enter = Math.min(1, p.value / 0.1);
    const leave = p.value > 0.85 ? (1 - p.value) / 0.15 : 1;
    return {
      opacity: Math.min(enter, leave),
      transform: [
        { translateY: (1 - enter) * 26 - (1 - leave) * 18 },
        { scale: 0.86 + enter * 0.14 },
      ],
    };
  });
  return (
    <Animated.View
      style={[styles.banner, style]}
      accessibilityLiveRegion="polite"
      accessibilityLabel={`${buyer} vient d'acheter ${title} pour ${price}`}
    >
      {photo ? (
        <Image source={{ uri: photo }} style={styles.bannerPhoto} />
      ) : (
        <View style={[styles.bannerPhoto, styles.bannerPhotoEmpty]}>
          <Text style={styles.emoji}>🛍️</Text>
        </View>
      )}
      <View style={styles.bannerText}>
        <Text style={styles.bannerKicker} numberOfLines={1}>
          🎉 {buyer} vient d&apos;acheter
        </Text>
        <Text style={styles.bannerTitle} numberOfLines={2}>
          {quantity > 1 ? `${quantity} × ` : ""}
          {title}
        </Text>
        <Text style={styles.bannerPrice}>{price}</Text>
      </View>
    </Animated.View>
  );
}

function Rays({ tint }: { tint: string }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withTiming(1, { duration: 950, easing: Easing.out(Easing.quad) });
  }, [p]);
  const style = useAnimatedStyle(() => ({
    opacity: p.value < 0.2 ? p.value / 0.2 : (1 - p.value) * 1.1,
    transform: [
      { rotate: `${p.value * 70}deg` },
      { scale: 0.45 + p.value * 1.15 },
    ],
  }));
  return (
    <Animated.View style={[styles.rays, style]}>
      {Array.from({ length: 12 }, (_, i) => (
        <View
          key={i}
          style={[
            styles.ray,
            {
              backgroundColor: tint,
              transform: [{ rotate: `${i * 30}deg` }],
            },
          ]}
        />
      ))}
    </Animated.View>
  );
}

function Flash({ color }: { color: string }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withTiming(1, { duration: 900, easing: Easing.out(Easing.quad) });
  }, [p]);
  const style = useAnimatedStyle(() => ({
    opacity: p.value < 0.25 ? p.value / 0.25 : (1 - p.value) / 0.75,
    transform: [{ scale: 0.4 + p.value * 2.1 }],
  }));
  return (
    <Animated.View style={[styles.flash, { backgroundColor: color }, style]} />
  );
}

function PopLabel({ text }: { text: string }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withTiming(1, {
      duration: 1350,
      easing: Easing.out(Easing.cubic),
    });
  }, [p]);
  const style = useAnimatedStyle(() => ({
    opacity:
      p.value < 0.18 ? p.value / 0.18 : p.value > 0.7 ? (1 - p.value) / 0.3 : 1,
    transform: [
      {
        scale:
          p.value < 0.18
            ? 0.4 + (p.value / 0.18) * 0.78
            : 1.18 - p.value * 0.18,
      },
    ],
  }));
  return (
    <Animated.View style={[styles.amountWrap, style]}>
      <Text style={styles.amount}>{text}</Text>
    </Animated.View>
  );
}

function Fly({
  dx,
  dy,
  delay,
  duration,
  children,
}: {
  dx: number;
  dy: number;
  delay: number;
  duration: number;
  children: React.ReactNode;
}) {
  const p = useSharedValue(0);
  useEffect(() => {
    const t = setTimeout(() => {
      p.value = withTiming(1, {
        duration,
        easing: Easing.out(Easing.cubic),
      });
    }, delay);
    return () => clearTimeout(t);
  }, [delay, duration, p]);
  const style = useAnimatedStyle(() => ({
    opacity:
      p.value < 0.12
        ? p.value / 0.12
        : p.value > 0.72
          ? (1 - p.value) / 0.28
          : 1,
    transform: [
      { translateX: dx * p.value },
      { translateY: dy * p.value },
      { scale: p.value < 0.14 ? 0.2 + p.value * 6 : 1.15 - p.value * 0.5 },
    ],
  }));
  return <Animated.View style={[styles.bit, style]}>{children}</Animated.View>;
}

function hashBits(id: string, n: number) {
  const out: number[] = [];
  let h = 2166136261;
  for (let i = 0; i < id.length; i++)
    h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  for (let i = 0; i < n; i++) {
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    out.push((h >>> 0) / 2 ** 32);
  }
  return out;
}

const styles = StyleSheet.create({
  wrap: {
    ...StyleSheet.absoluteFill,
    zIndex: 45,
    elevation: 45,
    alignItems: "center",
    justifyContent: "center",
  },
  flash: {
    position: "absolute",
    width: 160,
    height: 160,
    borderRadius: 80,
  },
  rays: {
    position: "absolute",
    width: 220,
    height: 220,
    alignItems: "center",
    justifyContent: "center",
  },
  ray: {
    position: "absolute",
    width: 8,
    height: 110,
    borderRadius: 4,
    opacity: 0.55,
  },
  bit: {
    position: "absolute",
  },
  spark: {
    color: "#FFE08A",
    fontSize: 14,
    textShadowColor: "rgba(255,220,120,0.9)",
    textShadowRadius: 8,
  },
  emoji: { fontSize: 26 },
  banner: {
    position: "absolute",
    top: "24%",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    maxWidth: "88%",
    paddingVertical: 10,
    paddingLeft: 10,
    paddingRight: 16,
    borderRadius: 20,
    backgroundColor: "rgba(20,14,4,0.82)",
    borderWidth: 1.5,
    borderColor: "rgba(255,196,80,0.85)",
    shadowColor: "#FFB020",
    shadowOpacity: 0.55,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 0 },
    elevation: 12,
  },
  bannerPhoto: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  bannerPhotoEmpty: { alignItems: "center", justifyContent: "center" },
  bannerText: { flexShrink: 1, gap: 2 },
  bannerKicker: { color: "#FFC24D", fontSize: 13, fontWeight: "900" },
  bannerTitle: {
    color: "#fff",
    fontSize: 15,
    lineHeight: 19,
    fontWeight: "800",
  },
  bannerPrice: { color: "#7dffb3", fontSize: 17, fontWeight: "900" },
  amountWrap: { position: "absolute" },
  amount: {
    color: "#7dffb3",
    fontSize: 28,
    fontWeight: "900",
    textShadowColor: "rgba(0,0,0,0.55)",
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 10,
  },
});
