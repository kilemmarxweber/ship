import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { formatDuration } from "@/src/calls/store";
import { useT, type MsgKey } from "@/src/i18n";

/** Trace d'appel jointe au message `kind: "CALL"` par le serveur. */
export type CallTrace = {
  status:
    | "ENDED"
    | "MISSED"
    | "NO_ANSWER"
    | "REJECTED"
    | "CANCELLED"
    | "BUSY"
    | "FAILED";
  durationSec?: number | null;
};

const MISSED_RED = "#FF453A";

/**
 * Bulle d'appel dans la conversation, du côté de la personne qui a appelé.
 * Appel manqué : en rouge, avec « Rappeler ».
 */
export function CallBubble({
  trace,
  mine,
  time,
  colors,
  onCallBack,
}: {
  trace: CallTrace;
  /** C'est moi qui ai appelé. */
  mine: boolean;
  time: string;
  colors: { bubble: string; text: string; meta: string; accent: string };
  onCallBack?: () => void;
}) {
  const t = useT();
  const unanswered =
    trace.status === "MISSED" ||
    trace.status === "NO_ANSWER" ||
    trace.status === "CANCELLED";
  // Je n'ai pas décroché : c'est un appel manqué pour moi.
  const missedForMe = unanswered && !mine;

  let titleKey: MsgKey = "callAudio";
  if (missedForMe) titleKey = "callMissed";
  else if (trace.status === "CANCELLED") titleKey = "callCancelled";
  else if (unanswered) titleKey = "callNoAnswer";
  else if (trace.status === "REJECTED") titleKey = "callDeclined";
  else if (trace.status === "BUSY") titleKey = "callBusy";
  else if (trace.status === "FAILED") titleKey = "callFailed";

  const duration =
    trace.status === "ENDED" && trace.durationSec
      ? formatDuration(trace.durationSec)
      : null;
  const icon = missedForMe
    ? "phone-missed"
    : mine
      ? "phone-outgoing"
      : "phone-incoming";
  const tint = missedForMe ? MISSED_RED : colors.accent;
  const direction = mine ? t("callOutgoingA11y") : t("callIncomingA11y");

  return (
    <View
      style={[styles.bubble, { backgroundColor: colors.bubble }]}
      accessible
      accessibilityLabel={[direction, t(titleKey), duration, time]
        .filter(Boolean)
        .join(", ")}
    >
      <View style={styles.row}>
        <View
          style={[
            styles.icon,
            {
              backgroundColor: missedForMe
                ? "rgba(255,69,58,0.16)"
                : "rgba(0,200,83,0.16)",
            },
          ]}
        >
          <MaterialCommunityIcons name={icon} size={18} color={tint} />
        </View>
        <View style={styles.texts}>
          <Text
            style={[
              styles.title,
              { color: missedForMe ? MISSED_RED : colors.text },
            ]}
            numberOfLines={1}
          >
            {t(titleKey)}
          </Text>
          <Text style={[styles.sub, { color: colors.meta }]} numberOfLines={1}>
            {duration ? `${duration} · ${time}` : time}
          </Text>
        </View>
      </View>
      {onCallBack ? (
        <Pressable
          onPress={onCallBack}
          style={({ pressed }) => [
            styles.back,
            { borderTopColor: colors.meta },
            pressed && { opacity: 0.6 },
          ]}
          accessibilityRole="button"
        >
          <Text style={[styles.backText, { color: colors.accent }]}>
            {t("callBack")}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: {
    minWidth: 210,
    maxWidth: "78%",
    borderRadius: 18,
    borderCurve: "continuous",
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 10,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  texts: { flex: 1, gap: 2 },
  title: { fontSize: 15, fontWeight: "700" },
  sub: { fontSize: 12, fontWeight: "500", fontVariant: ["tabular-nums"] },
  back: {
    marginTop: 10,
    paddingTop: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
  },
  backText: { fontSize: 14, fontWeight: "800" },
});
