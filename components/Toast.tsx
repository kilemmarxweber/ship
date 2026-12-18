import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { motion } from "@/src/animations/motion.presets";
import { DURATION, SPRING } from "@/src/animations/motion.tokens";
import { isVideoUrl, mediaUrl } from "@/src/api";
import { translate } from "@/src/i18n";
import { colors } from "@/src/theme";
import { useToast, type ToastItem, type ToastKind } from "@/src/toast";

const ICONS: Record<ToastKind, keyof typeof Ionicons.glyphMap> = {
  success: "checkmark-circle",
  error: "alert-circle",
  info: "information-circle",
  warning: "warning",
  cart: "bag-check",
  favorite: "heart",
  delivery: "bicycle",
  message: "chatbubble-ellipses",
};

const TINT: Record<ToastKind, string> = {
  success: colors.emerald,
  error: "#FF5A6A",
  info: "#8AB4FF",
  warning: "#FFD600",
  cart: colors.emerald,
  favorite: "#FF3B5C",
  delivery: colors.buyStart,
  message: "#8AB4FF",
};

/** Toasts visibles en même temps (le plus récent devant). */
const VISIBLE = 2;

export function ToastHost() {
  const insets = useSafeAreaInsets();
  const items = useToast((state) => state.items);
  const visible = items.slice(-VISIBLE);
  const top = Math.max(insets.top, 12) + 6;

  return (
    <View pointerEvents="box-none" style={styles.layer}>
      {visible.map((item, i) => (
        <ToastCard
          key={item.id}
          item={item}
          depth={visible.length - 1 - i}
          top={top}
        />
      ))}
    </View>
  );
}

function ToastCard({
  item,
  depth,
  top,
}: {
  item: ToastItem;
  /** 0 = devant ; 1 = derrière (légèrement réduit). */
  depth: number;
  top: number;
}) {
  const dismiss = useToast((state) => state.dismiss);
  const { id, message, kind, action, duration, repeat } = item;

  // Minuteur relancé à chaque répétition du même message.
  useEffect(() => {
    const timer = setTimeout(() => dismiss(id), duration);
    return () => clearTimeout(timer);
  }, [id, duration, repeat, dismiss]);

  // Empilement : la carte de derrière descend un peu et rétrécit.
  const stack = useSharedValue(depth);
  useEffect(() => {
    stack.set(withSpring(depth, SPRING.gentle));
  }, [depth, stack]);

  // Glisser vers le haut (ou sur le côté) pour fermer.
  const dragY = useSharedValue(0);
  const dragX = useSharedValue(0);
  const pan = Gesture.Pan()
    .activeOffsetY([-8, 8])
    .activeOffsetX([-12, 12])
    .onUpdate((e) => {
      dragY.set(Math.min(0, e.translationY));
      dragX.set(e.translationX);
    })
    .onEnd((e) => {
      const away =
        e.translationY < -24 ||
        e.velocityY < -500 ||
        Math.abs(e.translationX) > 90 ||
        Math.abs(e.velocityX) > 800;
      if (away) {
        runOnJS(dismiss)(id);
        return;
      }
      dragY.set(withSpring(0, SPRING.press));
      dragX.set(withSpring(0, SPRING.press));
    });

  const cardStyle = useAnimatedStyle(() => ({
    opacity: withTiming(1 - stack.value * 0.35, { duration: DURATION.fast }),
    transform: [
      { translateX: dragX.value },
      { translateY: dragY.value + stack.value * 8 },
      { scale: 1 - stack.value * 0.05 },
    ],
  }));

  const cover = action?.image ? (mediaUrl(action.image) ?? action.image) : null;
  const video = Boolean(cover && isVideoUrl(cover));

  function open() {
    dismiss(id);
    if (action?.href) router.push(action.href);
  }

  return (
    <Animated.View
      entering={motion.fadeInDown()}
      exiting={motion.fadeOutUp()}
      pointerEvents={depth === 0 ? "auto" : "none"}
      style={[styles.toast, { top, zIndex: 10 - depth }]}
    >
      <GestureDetector gesture={pan}>
        <Animated.View style={cardStyle}>
          <View style={[styles.card, Platform.OS === "ios" ? styles.ios : styles.android]}>
            <Pressable
              onPress={open}
              // Carte de derrière : seule la tranche dépasse, sans texte.
              style={[styles.inner, depth > 0 && styles.hidden]}
              accessibilityRole={action ? "button" : "alert"}
              accessibilityLiveRegion="polite"
              accessibilityHint={action ? translate("toastSeePost") : undefined}
            >
              {cover ? (
                <View style={styles.thumbWrap}>
                  <Image
                    source={{ uri: cover }}
                    style={styles.thumb}
                    contentFit="cover"
                  />
                  {video ? (
                    <View style={styles.play}>
                      <Ionicons name="play" size={10} color="#fff" />
                    </View>
                  ) : null}
                </View>
              ) : (
                <View style={[styles.badge, { backgroundColor: `${TINT[kind]}22` }]}>
                  <Ionicons name={ICONS[kind]} size={20} color={TINT[kind]} />
                </View>
              )}
              <View style={styles.copy}>
                <Text style={styles.text} numberOfLines={3}>
                  {message}
                </Text>
                {action ? (
                  <Text style={styles.cta}>
                    {action.label ?? translate("toastTapToSee")}
                  </Text>
                ) : null}
              </View>
              {action ? (
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={colors.emerald}
                />
              ) : (
                <Pressable
                  onPress={() => dismiss(id)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={translate("closeNotification")}
                  style={styles.close}
                >
                  <Ionicons name="close" size={16} color="rgba(255,255,255,0.6)" />
                </Pressable>
              )}
            </Pressable>
          </View>
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFill,
    zIndex: 80,
    elevation: 80,
    alignItems: "center",
  },
  toast: {
    position: "absolute",
    maxWidth: 420,
    width: "92%",
  },
  card: {
    backgroundColor: "rgba(22,22,28,0.97)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.12)",
    shadowColor: "#000",
    shadowOpacity: 0.28,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
  },
  ios: { borderRadius: 22 },
  android: { borderRadius: 16, elevation: 10 },
  hidden: { opacity: 0 },
  inner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 64,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  badge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  thumbWrap: {
    width: 48,
    height: 48,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#222",
  },
  thumb: { width: 48, height: 48 },
  play: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.35)",
  },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  text: {
    color: "#fff",
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
  },
  cta: {
    color: colors.emerald,
    fontSize: 12,
    fontWeight: "800",
  },
  close: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
});
