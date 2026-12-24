import { Ionicons } from "@expo/vector-icons";
import { router, usePathname, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useMemo, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import {
  SafeAreaInsetsContext,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { PressableScale } from "@/components/motion/PressableScale";
import { useMotionEnabled } from "@/src/animations/motion.config";
import { formatClock, useCall, type ActiveCall } from "@/src/calls/store";
import { useCallSeconds } from "@/src/calls/use-call-clock";
import { useT } from "@/src/i18n";
import { BRAND } from "@/src/theme";

const BAR_HEIGHT = 40;
const INK = "#04281C";

/**
 * Appel réduit : bandeau vert tout en haut, comme WhatsApp. Il pousse l'app
 * vers le bas au lieu de la recouvrir : les écrans dessous reçoivent une
 * marge haute nulle (le bandeau occupe déjà la barre d'état).
 * L'arbre reste le même avec ou sans bandeau : la navigation n'est jamais
 * remontée.
 */
export function CallReturnFrame({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const call = useCall((state) => state.call);
  const shown =
    enabled &&
    call != null &&
    call.phase !== "ended" &&
    !pathname.startsWith("/call/");
  const below = useMemo(() => ({ ...insets, top: 0 }), [insets]);

  return (
    <View style={styles.frame}>
      {shown && call ? <ReturnBar call={call} top={insets.top} /> : null}
      <SafeAreaInsetsContext.Provider value={shown ? below : insets}>
        {children}
      </SafeAreaInsetsContext.Provider>
    </View>
  );
}

function ReturnBar({ call, top }: { call: ActiveCall; top: number }) {
  const t = useT();
  const motionOn = useMotionEnabled();
  const seconds = useCallSeconds(call);

  const status =
    call.phase === "active"
      ? formatClock(seconds)
      : call.phase === "incoming"
        ? t("callIncoming")
        : call.phase === "ringing"
          ? t("callRinging")
          : call.phase === "reconnecting"
            ? t("callReconnecting")
            : call.phase === "connecting"
              ? t("callConnecting")
              : t("callCalling");

  return (
    <Animated.View
      entering={motionOn ? FadeIn.duration(200) : undefined}
      style={[styles.bar, { paddingTop: top }]}
    >
      <StatusBar style="dark" />
      <PressableScale
        onPress={() => router.push(`/call/${call.id}` as Href)}
        haptic="tap"
        scaleTo={0.97}
        style={styles.row}
        accessibilityRole="button"
        accessibilityLabel={`${t("callReturn")}, ${call.peer.name}, ${status}`}
      >
        <Ionicons name="call" size={15} color={INK} />
        <Text style={styles.name} numberOfLines={1}>
          {call.peer.name}
        </Text>
        <Text style={styles.dot}>·</Text>
        <Text style={styles.status} numberOfLines={1}>
          {status}
        </Text>
        <Text style={styles.back} numberOfLines={1}>
          {t("callReturn")}
        </Text>
        <Ionicons name="chevron-forward" size={15} color={INK} />
      </PressableScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1 },
  bar: { backgroundColor: BRAND.green },
  row: {
    height: BAR_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 16,
  },
  name: {
    color: INK,
    fontSize: 14,
    fontWeight: "800",
    flexShrink: 1,
  },
  dot: { color: INK, fontSize: 14, fontWeight: "800" },
  status: {
    color: INK,
    fontSize: 14,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  back: {
    color: "rgba(4,40,28,0.7)",
    fontSize: 13,
    fontWeight: "600",
    marginLeft: 6,
    flexShrink: 2,
  },
});
