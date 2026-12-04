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
import { BRAND } from "@/src/theme";

const BENEFITS: { icon: keyof typeof MaterialCommunityIcons.glyphMap; title: string; text: string }[] = [
  {
    icon: "moped",
    title: "Suivi de livraison",
    text: "Colis récupéré, livreur en route, livreur à 1 km puis devant chez vous.",
  },
  {
    icon: "message-text-outline",
    title: "Messages et offres",
    text: "Réponses des vendeurs et négociations, sans ouvrir l’app.",
  },
  {
    icon: "shield-check-outline",
    title: "Paiements et sécurité",
    text: "Paiement reçu, remboursement, connexion inhabituelle.",
  },
];

export default function NotificationsOnboarding() {
  const insets = useSafeAreaInsets();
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
      if (Platform.OS === "android") setStep("background");
      else close();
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
        <Text style={styles.title}>Alertes même app fermée</Text>
        <Text style={styles.lead}>
          Les notifications arrivent même quand ShipShop est fermé. Certains téléphones
          (Tecno, Infinix, itel, Xiaomi…) les retardent pour économiser la batterie : choisissez
          « Ne pas optimiser » ou « Autoriser en arrière-plan » pour ShipShop.
        </Text>

        <Pressable
          style={styles.row}
          onPress={() => void test()}
          accessibilityRole="button"
          accessibilityLabel="Envoyer une notification de test"
        >
          <MaterialCommunityIcons
            name={testSent ? "check-circle" : "bell-ring-outline"}
            size={22}
            color={BRAND.green}
          />
          <Text style={styles.rowText}>
            {testSent
              ? "Test envoyé : il arrive dans 3 secondes. Fermez l'app pour essayer."
              : "Envoyer une notification de test"}
          </Text>
        </Pressable>

        <View style={{ flex: 1 }} />
        <Pressable
          style={styles.cta}
          onPress={() => void openBatteryOptimizationSettings()}
          accessibilityRole="button"
        >
          <Text style={styles.ctaText}>Autoriser en arrière-plan</Text>
        </Pressable>
        <Pressable style={styles.later} onPress={close} accessibilityRole="button">
          <Text style={styles.laterText}>Terminer</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 20 }]}>
      <View style={styles.badge}>
        <MaterialCommunityIcons name="bell-ring-outline" size={40} color={BRAND.green} />
      </View>
      <Text style={styles.title}>Ne ratez pas votre livreur</Text>
      <Text style={styles.lead}>
        ShipShop vous prévient seulement quand c’est utile. Vous choisirez les catégories
        dans les réglages ; aucune publicité sans votre accord.
      </Text>

      <View style={styles.list}>
        {BENEFITS.map((item) => (
          <View key={item.title} style={styles.item}>
            <View style={styles.icon}>
              <MaterialCommunityIcons name={item.icon} size={22} color={BRAND.green} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.itemTitle}>{item.title}</Text>
              <Text style={styles.itemText}>{item.text}</Text>
            </View>
          </View>
        ))}
      </View>

      {blocked ? (
        <Text style={styles.blocked}>
          Les notifications sont désactivées pour ShipShop. Activez-les dans les réglages du
          téléphone.
        </Text>
      ) : null}

      <View style={{ flex: 1 }} />
      <Pressable
        style={[styles.cta, busy && { opacity: 0.6 }]}
        disabled={busy}
        onPress={() => void enable()}
        accessibilityRole="button"
      >
        <Text style={styles.ctaText}>
          {busy ? "…" : blocked ? "Ouvrir les réglages" : "Activer les notifications"}
        </Text>
      </Pressable>
      <Pressable style={styles.later} onPress={() => void later()} accessibilityRole="button">
        <Text style={styles.laterText}>Plus tard</Text>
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
