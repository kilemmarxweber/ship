import { Platform } from "react-native";

import { useMotionSettings } from "@/src/animations/motion.config";

type HapticsModule = typeof import("expo-haptics");

export type HapticKind =
  | "tap"
  | "select"
  | "success"
  | "warning"
  | "error"
  | "toggleOn"
  | "toggleOff";

let cached: HapticsModule | null | undefined;

/**
 * Chargement paresseux : un build installé avant l'ajout d'expo-haptics
 * n'a pas le module natif. On ne plante pas, on se tait.
 */
function load(): HapticsModule | null {
  if (cached !== undefined) return cached;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cached = require("expo-haptics") as HapticsModule;
  } catch {
    cached = null;
  }
  return cached;
}

function androidType(H: HapticsModule, kind: HapticKind) {
  const A = H.AndroidHaptics;
  switch (kind) {
    case "tap":
      return A.Virtual_Key;
    case "select":
      return A.Segment_Tick;
    case "success":
      return A.Confirm;
    case "warning":
    case "error":
      return A.Reject;
    case "toggleOn":
      return A.Toggle_On;
    case "toggleOff":
      return A.Toggle_Off;
  }
}

/** Retour tactile discret. Sans effet sur le web ou si désactivé. */
export function haptic(kind: HapticKind = "tap") {
  if (Platform.OS === "web") return;
  if (!useMotionSettings.getState().haptics) return;
  const H = load();
  if (!H) return;
  let run: Promise<void>;
  try {
    if (Platform.OS === "android" && H.performAndroidHapticsAsync) {
      // API Android recommandée : pas de permission VIBRATE.
      run = H.performAndroidHapticsAsync(androidType(H, kind));
    } else if (kind === "success" || kind === "warning" || kind === "error") {
      run = H.notificationAsync(
        kind === "success"
          ? H.NotificationFeedbackType.Success
          : kind === "warning"
            ? H.NotificationFeedbackType.Warning
            : H.NotificationFeedbackType.Error,
      );
    } else if (kind === "select") {
      run = H.selectionAsync();
    } else {
      run = H.impactAsync(H.ImpactFeedbackStyle.Light);
    }
  } catch {
    return;
  }
  run.catch(() => undefined);
}
