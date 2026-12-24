import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { Tabs, useGlobalSearchParams, usePathname } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
    Easing,
    interpolate,
    interpolateColor,
    useAnimatedStyle,
    useSharedValue,
    withDelay,
    withRepeat,
    withSequence,
    withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AnimatedTabIcon } from "@/components/motion/AnimatedTabIcon";
import { haptic } from "@/src/animations/haptics";
import { useMotionEnabled } from "@/src/animations/motion.config";

import { useCart } from "@/src/cart-store";
import { useT } from "@/src/i18n";
import { compactCount } from "@/src/format";
import { useInbox } from "@/src/inbox";
import { prefetchPublicEvents } from "@/src/public-events";
import { syncAppBadge } from "@/src/push";
import { progressiveScreenLayout } from "@/src/screen-open";
import { useSession } from "@/src/session";
import { useTabBarMetrics } from "@/src/tab-bar-metrics";
import { usePrefs } from "@/src/prefs";
import { BRAND } from "@/src/theme";
import { useColors } from "@/src/use-colors";
import { usePartnerAccount } from "@/src/work-account";

const LOGO_ORANGE = BRAND.orange;

function PublishFab() {
  const { fab, cy, plus } = useTabBarMetrics();
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withRepeat(
      withSequence(
        withDelay(
          1400,
          withTiming(1, { duration: 520, easing: Easing.inOut(Easing.cubic) }),
        ),
        withDelay(
          900,
          withTiming(0, { duration: 520, easing: Easing.inOut(Easing.cubic) }),
        ),
      ),
      -1,
      false,
    );
  }, [progress]);

  const fabStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      ["#FFFFFF", LOGO_ORANGE],
    ),
    borderColor: interpolateColor(
      progress.value,
      [0, 1],
      [LOGO_ORANGE, "#FFFFFF"],
    ),
  }));

  const foxStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.55, 1], [1, 0.2, 0]),
    transform: [
      { scale: interpolate(progress.value, [0, 1], [1, 0.35]) },
      { rotate: `${interpolate(progress.value, [0, 1], [0, 90])}deg` },
    ],
  }));

  const plusStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.45, 1], [0, 0.35, 1]),
    transform: [
      { scale: interpolate(progress.value, [0, 1], [0.35, 1]) },
      { rotate: `${interpolate(progress.value, [0, 1], [-80, 0])}deg` },
    ],
  }));

  return (
    <Animated.View
      style={[
        styles.fab,
        fabStyle,
        {
          width: fab,
          height: fab,
          borderRadius: fab / 2,
          marginTop: cy - fab / 2,
        },
      ]}
    >
      <Animated.View style={[styles.fabLayer, foxStyle]}>
        <Image
          source={require("@/assets/images/fox-emoji.jpg")}
          style={{
            width: fab - 4,
            height: fab - 4,
            borderRadius: (fab - 4) / 2,
          }}
          contentFit="cover"
        />
      </Animated.View>
      <Animated.View style={[styles.fabLayer, plusStyle]} pointerEvents="none">
        <Ionicons name="add" size={plus} color="#fff" />
      </Animated.View>
    </Animated.View>
  );
}

/** `plain` : barre pleine, sans le creux du bouton « Publier ». */
function TabBarShape({ plain }: { plain?: boolean }) {
  const { holeR, cy, radius } = useTabBarMetrics();
  // Fond de la barre selon le thème choisi (blanc en clair, noir en sombre).
  const c = useColors();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const diskR =
    box.w > 0
      ? Math.ceil(Math.hypot(box.w / 2, Math.max(0, box.h - cy)) + 8)
      : 0;
  return (
    <View
      pointerEvents="none"
      style={[
        styles.bar,
        { borderTopLeftRadius: radius, borderTopRightRadius: radius },
      ]}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setBox((current) =>
          current.w === width && current.h === height
            ? current
            : { w: width, h: height },
        );
      }}
    >
      {diskR > holeR && !plain ? (
        <View
          style={{
            position: "absolute",
            left: box.w / 2 - diskR,
            top: cy - diskR,
            width: diskR * 2,
            height: diskR * 2,
            borderRadius: diskR,
            borderWidth: diskR - holeR,
            borderColor: c.tabBar,
            backgroundColor: "transparent",
          }}
        />
      ) : (
        <View style={[styles.barFill, { backgroundColor: c.tabBar }]} />
      )}
    </View>
  );
}

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const metrics = useTabBarMetrics();
  const t = useT();
  /** Partenaire : société, Découvrir, portefeuille et messages seulement. */
  const partner = usePartnerAccount();
  const pathname = usePathname();
  const params = useGlobalSearchParams<{ mode?: string | string[] }>();
  const modeRaw = params.mode;
  const mode = Array.isArray(modeRaw) ? modeRaw[0] : modeRaw;
  /** Studio / flux immersifs : pas de tab bar sous « Publier un article ». */
  const hideTabBar =
    (pathname === "/publish" || pathname.endsWith("/publish")) &&
    (mode === "sell" || mode === "wanted" || mode === "onboard");
  const cartCount = useCart((state) => state.count);
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const inbox = useInbox();
  const messageBadge = inbox.data?.unreadMessages ?? 0;
  const appBadge = token ? (inbox.data?.badge ?? null) : 0;
  // Pastille de l'icône = même total que l'app (lanceurs compatibles, iOS).
  useEffect(() => {
    if (appBadge != null) syncAppBadge(appBadge);
  }, [appBadge]);
  // Événements de Découvrir chargés dès l'ouverture de l'app, pas à l'arrivée
  // sur l'onglet : la section « Concerts & billets » s'affiche tout de suite.
  const queryClient = useQueryClient();
  useEffect(() => {
    void prefetchPublicEvents(queryClient);
  }, [queryClient]);
  const barHeight = metrics.barBody + insets.bottom;
  const motionOn = useMotionEnabled();
  const theme = usePrefs((state) => state.theme);
  const c = useColors();

  const tabBarStyle = useMemo(
    () =>
      hideTabBar
        ? {
            display: "none" as const,
            height: 0,
            overflow: "hidden" as const,
            position: "absolute" as const,
            left: 0,
            right: 0,
            bottom: 0,
            borderTopWidth: 0,
            elevation: 0,
          }
        : {
            position: "absolute" as const,
            left: 0,
            right: 0,
            bottom: 0,
            height: barHeight,
            paddingTop: 0,
            paddingBottom: Math.max(insets.bottom, 8),
            backgroundColor: "transparent",
            borderTopWidth: 0,
            elevation: 0,
            overflow: "visible" as const,
          },
    [hideTabBar, barHeight, insets.bottom],
  );

  return (
    <Tabs
      // 1er passage sur un onglet : contenu monté après le fondu (src/screen-open).
      screenLayout={progressiveScreenLayout}
      screenListeners={{ tabPress: () => haptic("select") }}
      screenOptions={{
        headerShown: false,
        // Changement d'onglet : fondu court (aucun si animations réduites).
        animation: motionOn ? "fade" : "none",
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor:
          theme === "dark" ? "rgba(255,255,255,0.48)" : "rgba(15,15,22,0.5)",
        tabBarShowLabel: true,
        tabBarBackground: hideTabBar ? undefined : () => <TabBarShape plain={partner} />,
        tabBarStyle,
        tabBarLabelStyle: {
          fontSize: metrics.label,
          fontWeight: "700",
          includeFontPadding: false,
          lineHeight: Math.round(metrics.label * 1.3),
          marginTop: Math.round(1 * metrics.scale),
        },
        tabBarItemStyle: {
          paddingTop: metrics.padTop,
          paddingBottom: 0,
          justifyContent: "flex-start",
          overflow: "visible",
        },
        // Icône à sa taille réelle : laisse la place au libellé (sinon coupé).
        tabBarIconStyle: { height: metrics.icon },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: partner ? "Société" : t("tabHome"),
          tabBarIcon: ({ color, focused }) => (
            <AnimatedTabIcon
              name={partner ? "business-outline" : "home-outline"}
              focusedName={partner ? "business" : "home"}
              focused={focused}
              size={metrics.icon}
              color={typeof color === "string" ? color : "#9AA0A6"}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="boutique"
        options={{
          title: t("tabDiscover"),
          tabBarIcon: ({ color, focused }) => (
            <AnimatedTabIcon
              name="compass-outline"
              focusedName="compass"
              focused={focused}
              size={metrics.icon}
              color={typeof color === "string" ? color : "#9AA0A6"}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="company-wallet"
        options={{
          title: "Portefeuille",
          href: partner ? undefined : null,
          tabBarIcon: ({ color, focused }) => (
            <AnimatedTabIcon
              name="wallet-outline"
              focusedName="wallet"
              focused={focused}
              size={metrics.icon}
              color={typeof color === "string" ? color : "#9AA0A6"}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="publish"
        // Expo Router refuse `href` avec un bouton sur mesure : l'un ou l'autre.
        options={partner ? { href: null } : {
          title: t("tabPublish"),
          tabBarItemStyle: {
            paddingTop: 0,
            paddingBottom: 0,
            justifyContent: "flex-start",
            overflow: "visible",
          },
          tabBarLabel: () => null,
          tabBarIcon: () => null,
          tabBarButton: (props) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("tabPublish")}
              onPress={(event) => {
                if (!token) {
                  openAuth();
                  return;
                }
                props.onPress?.(event);
              }}
              style={[props.style, styles.fabHit]}
            >
              <PublishFab />
            </Pressable>
          ),
        }}
      />
      <Tabs.Screen
        name="messages"
        options={{
          title: t("tabMessages"),
          tabBarBadge:
            messageBadge > 0 ? compactCount(messageBadge) : undefined,
          tabBarBadgeStyle: {
            backgroundColor: c.buyStart,
            color: "#fff",
            fontSize: metrics.badge,
            fontWeight: "800",
          },
          tabBarIcon: ({ color, focused }) => (
            <AnimatedTabIcon
              name="chatbubble-outline"
              focusedName="chatbubble"
              focused={focused}
              size={metrics.icon}
              color={typeof color === "string" ? color : "#9AA0A6"}
              count={messageBadge}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="cart"
        options={{
          title: t("tabCart"),
          href: partner ? null : undefined,
          tabBarBadge: cartCount > 0 ? compactCount(cartCount) : undefined,
          tabBarBadgeStyle: {
            backgroundColor: c.buyStart,
            color: "#fff",
            fontSize: metrics.badge,
            fontWeight: "800",
          },
          tabBarIcon: ({ color, focused }) => (
            <AnimatedTabIcon
              name="cart-outline"
              focusedName="cart"
              focused={focused}
              size={metrics.icon}
              color={typeof color === "string" ? color : "#9AA0A6"}
              count={cartCount}
            />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    flex: 1,
    overflow: "hidden",
  },
  barFill: { flex: 1 },
  fabHit: {
    width: "100%",
    overflow: "visible",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "flex-start",
  },
  fab: {
    backgroundColor: "#fff",
    borderWidth: 2,
    borderColor: LOGO_ORANGE,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    shadowColor: LOGO_ORANGE,
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  fabLayer: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
});
