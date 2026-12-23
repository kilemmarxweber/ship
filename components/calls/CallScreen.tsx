import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { router, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState, type ComponentProps } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SecuritySheet } from "@/components/calls/SecuritySheet";
import { PressableScale } from "@/components/motion/PressableScale";
import { ActionSheet } from "@/components/ui/ActionSheet";
import { Face } from "@/components/ui/Face";
import { useMotionEnabled } from "@/src/animations/motion.config";
import {
  AUTO_CLOSE_ENDS,
  formatClock,
  formatDuration,
  groupCode,
  useCall,
  type ActiveCall,
  type AudioRoute,
  type CallEnd,
} from "@/src/calls/store";
import { useCallSeconds } from "@/src/calls/use-call-clock";
import { useT, type MsgKey } from "@/src/i18n";
import { BRAND } from "@/src/theme";

const GREEN = BRAND.green;
const RED = "#FF3B30";
const ON_GREEN = "#04281C";
const AMBER = "#FFC45C";
const AVATAR = 124;

type IconName = ComponentProps<typeof Ionicons>["name"];

const END_KEYS: Record<CallEnd, MsgKey> = {
  hangup: "callEnded",
  cancelled: "callCancelled",
  "no-answer": "callNoAnswer",
  declined: "callDeclined",
  missed: "callMissed",
  busy: "callBusy",
  failed: "callFailed",
  unreachable: "callUnreachable",
  "mic-denied": "callMicDenied",
};

const ROUTE_ICONS: Record<AudioRoute, IconName> = {
  earpiece: "ear-outline",
  speaker: "volume-high",
  bluetooth: "bluetooth",
};

const ROUTE_KEYS: Record<AudioRoute, MsgKey> = {
  earpiece: "callEarpiece",
  speaker: "callSpeaker",
  bluetooth: "callBluetooth",
};

function leave() {
  if (router.canGoBack()) router.back();
  else router.replace("/" as Href);
}

/** La fin d'appel ferme l'écran toute seule (pas de choix à proposer). */
function closesItself(call: ActiveCall) {
  if (call.phase !== "ended" || !call.end) return false;
  if (AUTO_CLOSE_ENDS.has(call.end)) return true;
  // Appel entrant refusé : la personne a déjà décidé.
  return call.direction === "in" && call.end === "declined";
}

export function CallScreen({ id }: { id: string }) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const call = useCall((state) => state.call);
  const { accept, decline, hangup, toggleMute, setRoute, dismiss, startCall } =
    useCall.getState();
  const seconds = useCallSeconds(call);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [routeOpen, setRouteOpen] = useState(false);

  const current = call && call.id === id ? call : null;
  const autoClose = current ? closesItself(current) : false;

  // Appel inconnu (lien périmé) : rien à montrer.
  useEffect(() => {
    if (current) return;
    const timer = setTimeout(leave, 0);
    return () => clearTimeout(timer);
  }, [current]);

  useEffect(() => {
    if (!autoClose) return;
    const timer = setTimeout(() => {
      leave();
      dismiss();
    }, 1_600);
    return () => clearTimeout(timer);
  }, [autoClose, dismiss]);

  if (!current) {
    return <View style={styles.screen} />;
  }

  const { peer, phase } = current;
  const ringing =
    phase === "outgoing" || phase === "ringing" || phase === "incoming";
  const ended = phase === "ended";
  const live = !ended;

  let status: string;
  switch (phase) {
    case "outgoing":
      status = t("callCalling");
      break;
    case "ringing":
      status = t("callRinging");
      break;
    case "incoming":
      status = t("callIncoming");
      break;
    case "connecting":
      status = t("callConnecting");
      break;
    case "active":
      status = formatClock(seconds);
      break;
    case "reconnecting":
      status = t("callReconnecting");
      break;
    default: {
      const label = t(END_KEYS[current.end ?? "hangup"]);
      status =
        current.end === "hangup" && current.durationSec != null
          ? `${label} · ${formatDuration(current.durationSec)}`
          : label;
    }
  }

  const routeLabel = current.bluetooth
    ? t("callAudioOutput")
    : t("callSpeaker");

  function pressRoute() {
    if (!current) return;
    if (current.bluetooth) {
      setRouteOpen(true);
      return;
    }
    setRoute(current.route === "speaker" ? "earpiece" : "speaker");
  }

  function callBack() {
    if (!current) return;
    const next = startCall(current.peer);
    router.replace(`/call/${next}` as Href);
  }

  function openChat() {
    const conversationId = current?.peer.conversationId;
    dismiss();
    if (conversationId) {
      router.replace(`/messages/${conversationId}` as Href);
    } else {
      leave();
    }
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <LinearGradient
        colors={["#0B3A26", "#03140C", "#000000"]}
        locations={[0, 0.45, 1]}
        style={StyleSheet.absoluteFill}
      />

      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        {live ? (
          <PressableScale
            onPress={leave}
            haptic="tap"
            scaleTo={0.88}
            style={styles.topBtn}
            accessibilityRole="button"
            accessibilityLabel={t("callMinimize")}
          >
            <Ionicons name="chevron-down" size={24} color="#FFFFFF" />
          </PressableScale>
        ) : (
          <View style={styles.topBtn} />
        )}
        <Pressable
          onPress={() => setSecurityOpen(true)}
          style={({ pressed }) => [styles.e2ee, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityHint={t("callSecurityTitle")}
        >
          <Ionicons name="lock-closed" size={12} color={GREEN} />
          <Text style={styles.e2eeText}>{t("callE2ee")}</Text>
        </Pressable>
        <View style={styles.topBtn} />
      </View>

      {current.preview && __DEV__ ? <PreviewBar call={current} /> : null}

      <View style={styles.center}>
        <View style={styles.avatarWrap}>
          <Rings active={ringing} />
          <View style={styles.avatarRim}>
            <Face
              uri={peer.image}
              name={peer.name}
              size={AVATAR}
              fallbackColor="#1F4D38"
            />
          </View>
        </View>
        <Text style={styles.name} numberOfLines={2} accessibilityRole="header">
          {peer.name}
        </Text>
        {peer.context ? (
          <Text style={styles.context} numberOfLines={1}>
            {peer.context}
          </Text>
        ) : null}
        <View style={styles.statusRow} accessibilityLiveRegion="polite">
          {phase === "connecting" || phase === "reconnecting" ? (
            <ActivityIndicator size="small" color="rgba(255,255,255,0.7)" />
          ) : null}
          <Text
            style={[
              styles.status,
              phase === "active" && styles.statusClock,
              ended && current.end !== "hangup" && styles.statusEnd,
            ]}
          >
            {status}
          </Text>
        </View>

        {phase === "active" && current.weak ? (
          <View style={styles.weak}>
            <Ionicons name="cellular-outline" size={14} color={AMBER} />
            <Text style={styles.weakText}>{t("callWeak")}</Text>
          </View>
        ) : null}

        {phase === "active" && current.code ? (
          <Pressable
            onPress={() => setSecurityOpen(true)}
            style={({ pressed }) => [styles.codeChip, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityLabel={`${t("callSecurityCode")} ${current.code.split("").join(" ")}`}
          >
            <Ionicons name="shield-checkmark" size={14} color={GREEN} />
            <Text style={styles.codeText}>{groupCode(current.code)}</Text>
          </Pressable>
        ) : null}

        {ended && current.end === "mic-denied" ? (
          <Text style={styles.hint}>{t("callMicDeniedHint")}</Text>
        ) : null}
      </View>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + 28 }]}>
        {phase === "incoming" ? (
          <View style={styles.answerRow}>
            <RoundButton
              icon="call"
              rotate
              tone="danger"
              size={76}
              label={t("callDecline")}
              onPress={decline}
            />
            <AcceptButton label={t("callAccept")} onPress={accept} />
          </View>
        ) : ended ? (
          autoClose ? null : current.end === "mic-denied" ? (
            <View style={styles.endRow}>
              <RoundButton
                icon="close"
                label={t("callClose")}
                onPress={() => {
                  leave();
                  dismiss();
                }}
              />
              <RoundButton
                icon="settings-outline"
                tone="accept"
                label={t("callOpenSettings")}
                onPress={() => void Linking.openSettings()}
              />
            </View>
          ) : (
            <View style={styles.endRow}>
              <RoundButton
                icon="close"
                label={t("callClose")}
                onPress={() => {
                  leave();
                  dismiss();
                }}
              />
              {peer.conversationId ? (
                <RoundButton
                  icon="chatbubble-ellipses-outline"
                  label={t("callMessage")}
                  onPress={openChat}
                />
              ) : null}
              <RoundButton
                icon="call"
                tone="accept"
                label={t("callBack")}
                onPress={callBack}
              />
            </View>
          )
        ) : (
          <View style={styles.dock}>
            <RoundButton
              icon={ROUTE_ICONS[current.route]}
              label={routeLabel}
              a11y={`${routeLabel} : ${t(ROUTE_KEYS[current.route])}`}
              selected={current.route !== "earpiece"}
              onPress={pressRoute}
            />
            <RoundButton
              icon={current.muted ? "mic-off" : "mic"}
              label={t("callMute")}
              a11y={current.muted ? t("callUnmute") : t("callMute")}
              selected={current.muted}
              onPress={toggleMute}
            />
            <RoundButton
              icon="call"
              rotate
              tone="danger"
              label={t("callHangup")}
              onPress={hangup}
            />
          </View>
        )}
      </View>

      <SecuritySheet
        open={securityOpen}
        onClose={() => setSecurityOpen(false)}
        name={peer.name}
        code={phase === "active" || phase === "reconnecting" ? current.code : null}
      />
      <ActionSheet
        dark
        open={routeOpen}
        title={t("callAudioOutput")}
        onClose={() => setRouteOpen(false)}
        onSelect={setRoute}
        options={(["earpiece", "speaker", "bluetooth"] as const).map((route) => ({
          key: route,
          label: t(ROUTE_KEYS[route]),
          icon: ROUTE_ICONS[route],
          selected: current.route === route,
        }))}
      />
    </View>
  );
}

function RoundButton({
  icon,
  label,
  onPress,
  tone = "glass",
  size = 64,
  selected,
  rotate = false,
  a11y,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  tone?: "glass" | "danger" | "accept";
  size?: number;
  selected?: boolean;
  rotate?: boolean;
  a11y?: string;
}) {
  const background =
    tone === "danger"
      ? RED
      : tone === "accept"
        ? GREEN
        : selected
          ? "#FFFFFF"
          : "rgba(255,255,255,0.14)";
  const foreground =
    tone === "accept"
      ? ON_GREEN
      : tone === "glass" && selected
        ? "#0B0B0C"
        : "#FFFFFF";
  return (
    <View style={styles.btnCol}>
      <PressableScale
        onPress={onPress}
        haptic="tap"
        scaleTo={0.9}
        accessibilityRole="button"
        accessibilityLabel={a11y ?? label}
        accessibilityState={selected === undefined ? undefined : { selected }}
        style={[
          styles.round,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: background,
          },
        ]}
      >
        <Ionicons
          name={icon}
          size={Math.round(size * 0.4)}
          color={foreground}
          style={rotate ? styles.hangIcon : undefined}
        />
      </PressableScale>
      <Text style={styles.btnLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** Accepter : léger battement pour attirer le pouce. */
function AcceptButton({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  const motionOn = useMotionEnabled();
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (!motionOn) return;
    pulse.set(
      withRepeat(
        withSequence(
          withTiming(1.08, { duration: 520, easing: Easing.out(Easing.quad) }),
          withTiming(1, { duration: 520, easing: Easing.in(Easing.quad) }),
        ),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(pulse);
  }, [motionOn, pulse]);

  const style = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.get() }],
  }));

  return (
    <Animated.View style={style}>
      <RoundButton
        icon="call"
        tone="accept"
        size={76}
        label={label}
        onPress={onPress}
      />
    </Animated.View>
  );
}

/** Ondes autour de la photo pendant que ça sonne. */
function Rings({ active }: { active: boolean }) {
  const motionOn = useMotionEnabled();
  if (!active || !motionOn) return null;
  return (
    <>
      <Ring delay={0} />
      <Ring delay={800} />
      <Ring delay={1_600} />
    </>
  );
}

function Ring({ delay }: { delay: number }) {
  const wave = useSharedValue(0);

  useEffect(() => {
    wave.set(
      withDelay(
        delay,
        withRepeat(
          withTiming(1, { duration: 2_400, easing: Easing.out(Easing.quad) }),
          -1,
          false,
        ),
      ),
    );
    return () => cancelAnimation(wave);
  }, [delay, wave]);

  const style = useAnimatedStyle(() => ({
    opacity: (1 - wave.get()) * 0.45,
    transform: [{ scale: 1 + wave.get() * 0.75 }],
  }));

  return <Animated.View pointerEvents="none" style={[styles.ring, style]} />;
}

/** Aperçu (développement) : passer d'un état à l'autre pour régler le design. */
function PreviewBar({ call }: { call: ActiveCall }) {
  const { preview } = useCall.getState();
  const steps: { label: string; patch: Partial<ActiveCall> }[] = [
    {
      label: "Sortant",
      patch: { direction: "out", phase: "ringing", end: null, connectedAt: null, durationSec: null },
    },
    {
      label: "Entrant",
      patch: { direction: "in", phase: "incoming", end: null, connectedAt: null, durationSec: null },
    },
    { label: "Connexion", patch: { phase: "connecting", end: null } },
    { label: "En cours", patch: { phase: "active", end: null, weak: false } },
    { label: "Réseau faible", patch: { phase: "active", end: null, weak: true } },
    { label: "Reconnexion", patch: { phase: "reconnecting", end: null } },
    {
      label: "Sans réponse",
      patch: { direction: "out", phase: "ended", end: "no-answer", connectedAt: null, durationSec: null },
    },
    {
      label: "Manqué",
      patch: { direction: "in", phase: "ended", end: "missed", connectedAt: null, durationSec: null },
    },
    {
      label: "Injoignable",
      patch: { direction: "out", phase: "ended", end: "unreachable", connectedAt: null, durationSec: null },
    },
    {
      label: "Micro refusé",
      patch: { phase: "ended", end: "mic-denied", connectedAt: null, durationSec: null },
    },
    { label: "Terminé", patch: { phase: "ended", end: "hangup" } },
    {
      label: call.bluetooth ? "Bluetooth ✓" : "Bluetooth",
      patch: { bluetooth: !call.bluetooth },
    },
  ];
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.previewBar}
      contentContainerStyle={styles.previewRow}
    >
      <Text style={styles.previewTag}>Aperçu</Text>
      {steps.map((step) => (
        <Pressable
          key={step.label}
          onPress={() => preview(step.patch)}
          style={({ pressed }) => [styles.previewChip, pressed && { opacity: 0.6 }]}
        >
          <Text style={styles.previewText}>{step.label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#000000" },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
  },
  topBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  e2ee: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  e2eeText: {
    color: "rgba(255,255,255,0.82)",
    fontSize: 12,
    fontWeight: "700",
  },
  previewBar: { flexGrow: 0, marginTop: 8 },
  previewRow: { gap: 6, paddingHorizontal: 12, alignItems: "center" },
  previewTag: {
    color: AMBER,
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
    marginRight: 2,
  },
  previewChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,196,92,0.5)",
    backgroundColor: "rgba(255,196,92,0.1)",
  },
  previewText: { color: "#FFE2AE", fontSize: 12, fontWeight: "700" },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    gap: 6,
  },
  avatarWrap: {
    width: AVATAR + 80,
    height: AVATAR + 80,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  avatarRim: {
    padding: 4,
    borderRadius: (AVATAR + 8) / 2,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  ring: {
    position: "absolute",
    width: AVATAR + 8,
    height: AVATAR + 8,
    borderRadius: (AVATAR + 8) / 2,
    borderWidth: 2,
    borderColor: "rgba(0,200,83,0.7)",
    backgroundColor: "rgba(0,200,83,0.08)",
  },
  name: {
    color: "#FFFFFF",
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.4,
    textAlign: "center",
  },
  context: {
    color: "rgba(255,255,255,0.55)",
    fontSize: 14,
    fontWeight: "600",
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 6,
    minHeight: 24,
  },
  status: {
    color: "rgba(255,255,255,0.78)",
    fontSize: 17,
    fontWeight: "600",
    textAlign: "center",
  },
  statusClock: {
    color: "#FFFFFF",
    fontVariant: ["tabular-nums"],
    letterSpacing: 0.5,
  },
  statusEnd: { color: "#FF8A80" },
  weak: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,196,92,0.14)",
  },
  weakText: { color: AMBER, fontSize: 13, fontWeight: "700" },
  codeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(0,200,83,0.4)",
    backgroundColor: "rgba(0,200,83,0.1)",
  },
  codeText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 1.5,
    fontVariant: ["tabular-nums"],
  },
  hint: {
    color: "rgba(255,255,255,0.65)",
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 8,
  },
  bottom: { paddingHorizontal: 20 },
  dock: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "flex-start",
    paddingVertical: 18,
    paddingHorizontal: 8,
    borderRadius: 32,
    borderCurve: "continuous",
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
  answerRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "flex-start",
    paddingHorizontal: 12,
  },
  endRow: {
    flexDirection: "row",
    justifyContent: "space-evenly",
    alignItems: "flex-start",
  },
  btnCol: { alignItems: "center", gap: 8, minWidth: 84 },
  round: { alignItems: "center", justifyContent: "center" },
  hangIcon: { transform: [{ rotate: "135deg" }] },
  btnLabel: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 13,
    fontWeight: "600",
  },
});
