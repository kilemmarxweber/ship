import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  GROUPS,
  NEW_DEFAULTS,
  type BoolKey,
  type Prefs,
} from "@/components/settings/NotificationSettingsScreen";
import { api } from "@/src/api";
import { useT, type MsgKey } from "@/src/i18n";
import { markNotifySetupDone } from "@/src/notify-setup";
import {
  applyAlertSettings,
  canAskPushAgain,
  getPushPermission,
  markPushAsked,
  openBatteryOptimizationSettings,
  openNotificationSettings,
  requestPushPermission,
  sendTestNotification,
  type PushPermission,
} from "@/src/push";
import { useSession } from "@/src/session";
import { BRAND } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useWorkAccount } from "@/src/work-account";

const BENEFITS: { icon: keyof typeof MaterialCommunityIcons.glyphMap; title: MsgKey; text: MsgKey }[] = [
  { icon: "moped", title: "pushBenefitDelivery", text: "pushBenefitDeliveryText" },
  { icon: "message-text-outline", title: "pushBenefitMessages", text: "pushBenefitMessagesText" },
  { icon: "shield-check-outline", title: "pushBenefitSecurity", text: "pushBenefitSecurityText" },
];

/** Partenaire de livraison : ni achats ni découvertes, seulement son travail. */
const PARTNER_HIDDEN = new Set<BoolKey>([
  "orders",
  "followedShops",
  "recommendations",
  "promotions",
  "shopStreak",
]);

const isAllowed = (permission: PushPermission) =>
  permission === "granted" || permission === "provisional";

/**
 * Accueil des notifications (une fois par compte, ou depuis l'alerte
 * « désactivées ») : autoriser ou refuser sur ce téléphone, puis choisir les
 * alertes. Tout reste modifiable dans Paramètres › Notifications.
 */
export default function NotificationsOnboarding() {
  const insets = useSafeAreaInsets();
  const t = useT();
  const token = useSession((state) => state.token);
  const profile = useQuery({
    queryKey: ["profile", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<{ user?: { id?: string } | null }>("/api/profile"),
  });
  const userId = profile.data?.user?.id ?? null;
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  /** Android, après l'accord : étape « garder les alertes app fermée ». */
  const [step, setStep] = useState<"loading" | "ask" | "background" | "alerts">("loading");
  const [testSent, setTestSent] = useState(false);

  useEffect(() => {
    void (async () => {
      const [permission, canAsk] = await Promise.all([getPushPermission(), canAskPushAgain()]);
      // Déjà autorisé sur ce téléphone (autre compte, ancien accord) : les alertes.
      if (isAllowed(permission)) {
        setStep("alerts");
        return;
      }
      if (permission === "denied" && !canAsk) setBlocked(true);
      setStep("ask");
    })();
  }, []);

  // Retour des réglages du téléphone : autorisé entre-temps → les alertes.
  useEffect(() => {
    if (step !== "ask") return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      void getPushPermission().then((permission) => {
        if (isAllowed(permission)) setStep("alerts");
      });
    });
    return () => sub.remove();
  }, [step]);

  function close() {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }

  async function finish() {
    if (userId) await markNotifySetupDone(userId);
    close();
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
    if (isAllowed(permission)) {
      if (Platform.OS === "android") {
        setStep("background");
        // Activé par défaut : la fenêtre « toujours en arrière-plan » s'ouvre
        // tout de suite, l'utilisateur n'a qu'à toucher « Autoriser ».
        void openBatteryOptimizationSettings();
      } else setStep("alerts");
    } else setBlocked(!(await canAskPushAgain()));
  }

  async function refuse() {
    await markPushAsked();
    showToast(t("pushRefusedHint"));
    await finish();
  }

  async function test() {
    setTestSent(await sendTestNotification().catch(() => false));
  }

  const frame = { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 20 };

  if (step === "loading") {
    return (
      <View style={[styles.root, styles.center, frame]}>
        <ActivityIndicator color={BRAND.green} />
      </View>
    );
  }

  if (step === "alerts") {
    return <AlertChoices frame={frame} onDone={() => void finish()} onLater={close} />;
  }

  if (step === "background") {
    return (
      <View style={[styles.root, frame]}>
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
        <Pressable
          style={styles.later}
          onPress={() => setStep("alerts")}
          accessibilityRole="button"
        >
          <Text style={styles.laterText}>{t("pushContinue")}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.root, frame]}>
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
      <Pressable style={styles.later} onPress={() => void refuse()} accessibilityRole="button">
        <Text style={styles.laterText}>{t("pushRefuse")}</Text>
      </Pressable>
    </View>
  );
}

/**
 * Choix des alertes, selon le compte. Mêmes réglages que Paramètres ›
 * Notifications (même cache) : rien n'est envoyé avant « Enregistrer ».
 */
function AlertChoices({
  frame,
  onDone,
  onLater,
}: {
  frame: { paddingTop: number; paddingBottom: number };
  onDone: () => void;
  onLater: () => void;
}) {
  const t = useT();
  const token = useSession((state) => state.token);
  const queryClient = useQueryClient();
  const { work } = useWorkAccount();
  const key = ["notify-prefs", token ?? "guest"];
  const prefs = useQuery({
    queryKey: key,
    enabled: Boolean(token),
    queryFn: () =>
      api<{ preferences: Prefs }>("/api/notify/preferences").then((data) => ({
        ...NEW_DEFAULTS,
        ...data.preferences,
      })),
  });
  const [draft, setDraft] = useState<Partial<Prefs>>({});
  const [saving, setSaving] = useState(false);

  const partner = work?.role === "partner";
  const groups = GROUPS.map((group) => ({
    ...group,
    rows: group.rows.filter(([field]) => !(partner && PARTNER_HIDDEN.has(field))),
  })).filter((group) => group.rows.length > 0);

  const data = prefs.data ? { ...prefs.data, ...draft } : null;

  async function save() {
    const before = prefs.data;
    if (!before) return;
    if (Object.keys(draft).length === 0) {
      onDone();
      return;
    }
    setSaving(true);
    try {
      await api("/api/notify/preferences", {
        method: "PATCH",
        body: JSON.stringify(draft),
      });
      const next = { ...before, ...draft };
      queryClient.setQueryData(key, next);
      void applyAlertSettings({
        sound: next.sound,
        vibration: next.vibration,
        quiet: Boolean(next.quietStart && next.quietEnd),
      });
      onDone();
    } catch {
      showToast(t("nsSaveError"), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={[styles.root, { paddingTop: frame.paddingTop, paddingBottom: frame.paddingBottom }]}>
      <View style={styles.badge}>
        <Ionicons name="options-outline" size={38} color={BRAND.green} />
      </View>
      <Text style={styles.title}>{t("pushAlertsTitle")}</Text>
      <Text style={styles.lead}>{t("pushAlertsLead")}</Text>

      {!data ? (
        <View style={[styles.center, { flex: 1 }]}>
          {prefs.isError ? (
            <Text style={styles.blocked}>{t("nsLoadError")}</Text>
          ) : (
            <ActivityIndicator color={BRAND.green} />
          )}
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1, marginTop: 18 }}
          contentContainerStyle={{ gap: 16, paddingBottom: 12 }}
          showsVerticalScrollIndicator={false}
        >
          <ChoiceRow
            icon="notifications"
            label={t("nsAll")}
            hint={t("nsAllHint")}
            value={data.enabled}
            onChange={(enabled) => setDraft((current) => ({ ...current, enabled }))}
          />
          {data.enabled
            ? groups.map((group) => (
                <View key={group.title} style={{ gap: 8 }}>
                  <Text style={styles.groupTitle}>{t(group.title)}</Text>
                  <View style={styles.card}>
                    {group.rows.map(([field, label, icon]) => (
                      <ChoiceRow
                        key={field}
                        icon={icon}
                        label={t(label)}
                        value={data[field]}
                        disabled={field === "messagePreview" && !data.messages}
                        onChange={(value) =>
                          setDraft((current) => ({ ...current, [field]: value }))
                        }
                        flat
                      />
                    ))}
                  </View>
                </View>
              ))
            : null}
        </ScrollView>
      )}

      {data ? (
        <Pressable
          style={[styles.cta, saving && { opacity: 0.6 }]}
          disabled={saving}
          onPress={() => void save()}
          accessibilityRole="button"
        >
          <Text style={styles.ctaText}>{saving ? "…" : t("pushAlertsSave")}</Text>
        </Pressable>
      ) : prefs.isError ? (
        <Pressable
          style={styles.cta}
          onPress={() => void prefs.refetch()}
          accessibilityRole="button"
        >
          <Text style={styles.ctaText}>{t("pushRetry")}</Text>
        </Pressable>
      ) : null}
      {prefs.isError ? (
        <Pressable style={styles.later} onPress={onLater} accessibilityRole="button">
          <Text style={styles.laterText}>{t("pushLater")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function ChoiceRow({
  icon,
  label,
  hint,
  value,
  disabled,
  onChange,
  flat,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  hint?: string;
  value: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
  /** Dans une carte de groupe (pas de fond propre). */
  flat?: boolean;
}) {
  return (
    <View style={[styles.choice, !flat && styles.card, disabled && { opacity: 0.45 }]}>
      <View style={styles.choiceIcon}>
        <Ionicons name={icon} size={18} color={BRAND.green} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.choiceLabel}>{label}</Text>
        {hint ? <Text style={styles.choiceHint}>{hint}</Text> : null}
      </View>
      <Switch
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ false: "rgba(255,255,255,0.18)", true: BRAND.green }}
        thumbColor="#fff"
        ios_backgroundColor="rgba(255,255,255,0.18)"
        accessibilityLabel={label}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000", paddingHorizontal: 22 },
  center: { alignItems: "center", justifyContent: "center" },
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
    marginTop: 8,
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
  groupTitle: {
    color: "rgba(255,255,255,0.55)",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    marginLeft: 4,
  },
  card: {
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.06)",
    paddingHorizontal: 12,
  },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    paddingVertical: 8,
  },
  choiceIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: "rgba(0,200,83,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  choiceLabel: { color: "#fff", fontWeight: "700", fontSize: 15 },
  choiceHint: { color: "rgba(255,255,255,0.55)", fontSize: 12, marginTop: 2, lineHeight: 16 },
});
