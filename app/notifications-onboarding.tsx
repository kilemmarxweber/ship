import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
    canAskPushAgain,
    getPushPermission,
    markPushAsked,
    openBatteryOptimizationSettings,
    openNotificationSettings,
    requestPushPermission,
    sendTestNotification,
    type PushPermission,
} from "@/src/push";
import { useT, type MsgKey } from "@/src/i18n";
import { BRAND } from "@/src/theme";

const BENEFITS: { icon: keyof typeof MaterialCommunityIcons.glyphMap; title: MsgKey; text: MsgKey }[] = [
  { icon: "moped", title: "pushBenefitDelivery", text: "pushBenefitDeliveryText" },
  { icon: "message-text-outline", title: "pushBenefitMessages", text: "pushBenefitMessagesText" },
  { icon: "shield-check-outline", title: "pushBenefitSecurity", text: "pushBenefitSecurityText" },
];

export default function NotificationsOnboarding() {
  const insets = useSafeAreaInsets();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  /** Android, après l'accord : étape « garder les alertes app fermée ». */
  const [step, setStep] = useState<"ask" | "background">("ask");
  const [testSent, setTestSent] = useState(false);

  useEffect(() => {
    void (async () => {
      const [permission, canAsk] = await Promise.all([getPushPermission(), canAskPushAgain()]);
      if (permission === "denied" && !canAsk) setBlocked(true);
    })();
  }, []);

  function close() {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }

  async function enable() {
    if (blocked) {
      await openNotificationSettings();
      return;
    }
    setBusy(true);
    let permission: PushPermission = "denied";
    try {
      permission = await requestPushPermission();
    } finally {
      setBusy(false);
    }
    if (permission === "granted" || permission === "provisional") {
      if (Platform.OS === "android") {
        setStep("background");
        // Activé par défaut : la fenêtre « toujours en arrière-plan » s'ouvre
        // tout de suite, l'utilisateur n'a qu'à toucher « Autoriser ».
        void openBatteryOptimizationSettings();
      } else close();
    } else setBlocked(!(await canAskPushAgain()));
  }

  async function later() {
    await markPushAsked();
    close();
  }

  async function test() {
    setTestSent(await sendTestNotification().catch(() => false));
  }

  if (step === "background") {
    return (
      <View style={[styles.root, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 20 }]}>
        <View style={styles.badge}>
          <MaterialCommunityIcons name="battery-heart-variant" size={40} color={BRAND.green} />
        </View>
        <Text style={styles.title}>{t("pushBgTitle")}</Text>
        <Text style={styles.lead}>{t("pushBgLead")}</Text>

        <Pressable
          style={styles.row}
          onPress={() => void test()}
          accessibilityRole="button"
          accessibilityLabel={t("pushTest")}
        >
          <MaterialCommunityIcons
            name={testSent ? "check-circle" : "bell-ring-outline"}
            size={22}
            color={BRAND.green}
          />
          <Text style={styles.rowText}>
            {testSent ? t("pushTestSent") : t("pushTest")}
          </Text>
        </Pressable>

        <View style={{ flex: 1 }} />
        <Pressable
          style={styles.cta}
          onPress={() => void openBatteryOptimizationSettings()}
          accessibilityRole="button"
        >
          <Text style={styles.ctaText}>{t("pushBgAllow")}</Text>
        </Pressable>
        <Pressable style={styles.later} onPress={close} accessibilityRole="button">
          <Text style={styles.laterText}>{t("pushDone")}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 20 }]}>
      <View style={styles.badge}>
        <MaterialCommunityIcons name="bell-ring-outline" size={40} color={BRAND.green} />
      </View>
      <Text style={styles.title}>{t("pushTitle")}</Text>
      <Text style={styles.lead}>{t("pushLead")}</Text>

      <View style={styles.list}>
        {BENEFITS.map((item) => (
          <View key={item.title} style={styles.item}>
            <View style={styles.icon}>
              <MaterialCommunityIcons name={item.icon} size={22} color={BRAND.green} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.itemTitle}>{t(item.title)}</Text>
              <Text style={styles.itemText}>{t(item.text)}</Text>
            </View>
          </View>
        ))}
      </View>

      {blocked ? (
        <Text style={styles.blocked}>{t("pushBlocked")}</Text>
      ) : null}

      <View style={{ flex: 1 }} />
      <Pressable
        style={[styles.cta, busy && { opacity: 0.6 }]}
        disabled={busy}
        onPress={() => void enable()}
        accessibilityRole="button"
      >
        <Text style={styles.ctaText}>
          {busy ? "…" : blocked ? t("pushOpenSettings") : t("pushEnable")}
        </Text>
      </Pressable>
      <Pressable style={styles.later} onPress={() => void later()} accessibilityRole="button">
        <Text style={styles.laterText}>{t("pushLater")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000", paddingHorizontal: 22 },
  badge: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: "rgba(0,200,83,0.12)",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  title: {
    color: "#fff",
    fontSize: 26,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 18,
  },
  lead: {
    color: "rgba(255,255,255,0.66)",
    textAlign: "center",
    lineHeight: 20,
    marginTop: 10,
  },
  list: { gap: 16, marginTop: 30 },
  item: { flexDirection: "row", gap: 14, alignItems: "center" },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.06)",
    alignItems: "center",
    justifyContent: "center",
  },
  itemTitle: { color: "#fff", fontWeight: "800", fontSize: 15 },
  itemText: { color: "rgba(255,255,255,0.6)", marginTop: 2, lineHeight: 18 },
  blocked: { color: "#fbbf24", marginTop: 22, lineHeight: 19, textAlign: "center" },
  cta: {
    backgroundColor: BRAND.green,
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: "center",
  },
  ctaText: { color: "#04281c", fontWeight: "800", fontSize: 16 },
  later: { alignItems: "center", paddingVertical: 14, minHeight: 44 },
  laterText: { color: "rgba(255,255,255,0.7)", fontWeight: "700" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 28,
    padding: 14,
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  rowText: { color: "#fff", fontWeight: "700", flex: 1, lineHeight: 19 },
});
