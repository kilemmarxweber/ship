import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useEffect, type ComponentProps } from "react";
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

import { IconBackButton } from "@/components/ui/IconBackButton";
import { api } from "@/src/api";
import { useT, type MsgKey } from "@/src/i18n";
import { useInbox } from "@/src/inbox";
import { safeBack } from "@/src/nav";
import {
  applyAlertSettings,
  getPushPermission,
  isBatteryUnrestricted,
  isDelayedDelivery,
  openBatteryOptimizationSettings,
  openNotificationSettings,
  requestPushPermission,
  type PushPermission,
} from "@/src/push";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

export type Prefs = {
  enabled: boolean;
  sound: boolean;
  vibration: boolean;
  messages: boolean;
  orders: boolean;
  delivery: boolean;
  followedShops: boolean;
  promotions: boolean;
  recommendations: boolean;
  shopStreak: boolean;
  messagePreview: boolean;
  quietStart: string | null;
  quietEnd: string | null;
};

export type BoolKey = {
  [K in keyof Prefs]: Prefs[K] extends boolean ? K : never;
}[keyof Prefs];
type IconName = ComponentProps<typeof Ionicons>["name"];

export const GROUPS: { title: MsgKey; rows: [BoolKey, MsgKey, IconName][] }[] = [
  {
    title: "nsAlerts",
    rows: [
      ["sound", "nsSound", "volume-high"],
      // iOS : la vibration suit le réglage du téléphone, pas celui d'une app.
      ...(Platform.OS === "ios"
        ? []
        : ([["vibration", "nsVibration", "phone-portrait"]] as [BoolKey, MsgKey, IconName][])),
    ],
  },
  {
    title: "nsActivity",
    rows: [
      ["messages", "nsMessages", "chatbubble"],
      ["messagePreview", "nsPreview", "eye"],
      ["orders", "nsOrders", "receipt"],
      ["delivery", "nsDelivery", "bicycle"],
    ],
  },
  {
    title: "nsDiscover",
    rows: [
      ["followedShops", "nsShops", "storefront"],
      ["recommendations", "nsSuggestions", "location"],
      ["promotions", "nsPromotions", "pricetag"],
      ["shopStreak", "nsStreak", "flame"],
    ],
  },
];

/** Réglages absents des réponses d'un serveur pas encore à jour. */
export const NEW_DEFAULTS = { enabled: true, sound: true, vibration: true };

const QUIET = { start: "22:00", end: "07:00" };

/**
 * Autorisations système : notifications, et (Android) exclusion de
 * l'économie de batterie. Relu à chaque retour dans l'app (l'utilisateur a pu
 * changer les réglages du téléphone).
 */
function useSystemAccess() {
  const access = useQuery({
    queryKey: ["background-access"],
    enabled: Platform.OS !== "web",
    staleTime: 0,
    queryFn: async () => {
      const [permission, battery, delayed] = await Promise.all([
        getPushPermission().catch((): PushPermission => "denied"),
        isBatteryUnrestricted(),
        isDelayedDelivery().catch(() => false),
      ]);
      return { permission, battery, delayed };
    },
  });
  const { refetch } = access;

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void refetch();
    });
    return () => sub.remove();
  }, [refetch]);

  return access;
}

function AllowButton({
  on,
  onPress,
  label,
}: {
  on: boolean | null;
  onPress: () => void;
  label: string;
}) {
  const c = useColors();
  const t = useT();
  if (on === null) return <ActivityIndicator color={c.primary} />;
  if (on) {
    return (
      <View style={styles.active} accessibilityLabel={`${label} : ${t("nsActive")}`}>
        <Ionicons name="checkmark-circle" size={16} color="#00D68F" />
        <Text style={styles.activeText}>{t("nsActive")}</Text>
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.allow, pressed && { opacity: 0.8 }]}
      accessibilityRole="button"
      accessibilityLabel={`${t("nsAllow")} : ${label}`}
    >
      <Text style={styles.allowText}>{t("nsAllow")}</Text>
    </Pressable>
  );
}

function Row({
  icon,
  label,
  hint,
  children,
}: {
  icon: IconName;
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  const c = useColors();
  return (
    <View style={styles.row}>
      <Ionicons name={icon} size={20} color={c.textMuted} />
      <View style={styles.rowText}>
        <Text style={[styles.label, { color: c.text }]}>{label}</Text>
        {hint ? <Text style={[styles.hint, { color: c.textMuted }]}>{hint}</Text> : null}
      </View>
      {children}
    </View>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.group}>
      <Text style={[styles.groupTitle, { color: c.textMuted }]}>{title}</Text>
      <View style={[styles.card, { backgroundColor: c.card }]}>{children}</View>
    </View>
  );
}

/** État du téléphone : autorisation, batterie, accès direct aux réglages. */
function PhoneGroup() {
  const c = useColors();
  const t = useT();
  const access = useSystemAccess();
  const state = access.data;
  const allowed = state
    ? state.permission === "granted" || state.permission === "provisional"
    : null;

  async function allowPush() {
    const permission = await requestPushPermission().catch((): PushPermission => "denied");
    if (permission === "denied") await openNotificationSettings();
    await access.refetch();
  }

  async function allowBattery() {
    await openBatteryOptimizationSettings();
    await access.refetch();
  }

  return (
    <Group title={t("nsPhone")}>
      <Row icon="notifications" label={t("nsAllowed")} hint={t("nsAllowedHint")}>
        <AllowButton on={allowed} label={t("nsAllowed")} onPress={() => void allowPush()} />
      </Row>
      {Platform.OS === "android" ? (
        <Row icon="battery-charging" label={t("nsAlways")} hint={t("nsAlwaysHint")}>
          <AllowButton
            on={state ? state.battery : null}
            label={t("nsAlways")}
            onPress={() => void allowBattery()}
          />
        </Row>
      ) : null}
      {state?.permission === "denied" ? (
        <Text style={[styles.note, { color: c.text }]}>{t("nsRefused")}</Text>
      ) : state?.delayed ? (
        <Text style={[styles.note, { color: c.textMuted }]}>{t("nsPullHint")}</Text>
      ) : null}
      <Pressable
        onPress={() => void openNotificationSettings()}
        style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
        accessibilityRole="button"
      >
        <Ionicons name="settings" size={20} color={c.textMuted} />
        <Text style={[styles.label, styles.rowText, { color: c.text }]}>{t("nsOpenSystem")}</Text>
        <Ionicons name="open-outline" size={18} color={c.textMuted} />
      </Pressable>
    </Group>
  );
}

/** Notifications : ce que l'utilisateur veut recevoir, et comment. */
export function NotificationSettingsScreen() {
  const c = useColors();
  const t = useT();
  const insets = useSafeAreaInsets();
  const token = useSession((state) => state.token);
  const queryClient = useQueryClient();
  const unread = useInbox().data?.badge ?? 0;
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
  const data = prefs.data;

  // Son et vibration sont portés par les canaux Android de ce téléphone.
  useEffect(() => {
    if (!data) return;
    void applyAlertSettings({
      sound: data.sound,
      vibration: data.vibration,
      quiet: Boolean(data.quietStart && data.quietEnd),
    });
  }, [data]);

  async function update(patch: Partial<Prefs>) {
    const before = prefs.data;
    if (!before) return;
    queryClient.setQueryData(key, { ...before, ...patch });
    try {
      await api("/api/notify/preferences", {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
    } catch {
      queryClient.setQueryData(key, before);
      showToast(t("nsSaveError"), "error");
    }
  }

  const quiet = Boolean(data?.quietStart && data?.quietEnd);

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom + 32,
          paddingHorizontal: 16,
          gap: 18,
        }}
      >
        <View style={styles.header}>
          <IconBackButton color={c.text} onPress={() => safeBack()} />
          <Text style={[styles.title, { color: c.text }]}>{t("nsTitle")}</Text>
        </View>
        {Platform.OS !== "web" ? <PhoneGroup /> : null}
        {prefs.isError && !data ? (
          <Text
            style={[styles.hint, { color: c.textMuted, textAlign: "center" }]}
            onPress={() => void prefs.refetch()}
          >
            {t("nsLoadError")}
          </Text>
        ) : !data ? (
          <ActivityIndicator color={c.primary} style={{ marginTop: 24 }} />
        ) : (
          <>
            <View style={[styles.card, { backgroundColor: c.card }]}>
              <Row icon="notifications" label={t("nsAll")} hint={t("nsAllHint")}>
                <Switch
                  value={data.enabled}
                  onValueChange={(value) => void update({ enabled: value })}
                  accessibilityLabel={t("nsAll")}
                />
              </Row>
              <Pressable
                onPress={() => router.push("/messages" as Href)}
                accessibilityRole="button"
                accessibilityLabel={`${t("nsUnread")} : ${unread}`}
              >
                <Row icon="mail-unread" label={t("nsUnread")}>
                  <Text style={[styles.count, { color: unread ? "#00D68F" : c.textMuted }]}>
                    {unread}
                  </Text>
                </Row>
              </Pressable>
            </View>
            {data.enabled ? (
              <>
                {GROUPS.map((group) => (
                  <Group key={group.title} title={t(group.title)}>
                    {group.rows.map(([field, label, icon]) => (
                      <Row key={field} icon={icon} label={t(label)}>
                        <Switch
                          value={data[field]}
                          disabled={field === "messagePreview" && !data.messages}
                          onValueChange={(value) => void update({ [field]: value })}
                          accessibilityLabel={t(label)}
                        />
                      </Row>
                    ))}
                  </Group>
                ))}
                <Group title={t("nsPause")}>
                  <Row
                    icon="moon"
                    label={t("nsQuiet")}
                    hint={t("nsQuietHint")
                      .replace("{start}", data.quietStart ?? QUIET.start)
                      .replace("{end}", data.quietEnd ?? QUIET.end)}
                  >
                    <Switch
                      value={quiet}
                      onValueChange={(on) =>
                        void update(
                          on
                            ? { quietStart: QUIET.start, quietEnd: QUIET.end }
                            : { quietStart: null, quietEnd: null },
                        )
                      }
                      accessibilityLabel={t("nsQuiet")}
                    />
                  </Row>
                </Group>
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { gap: 14, paddingBottom: 4 },
  title: { fontSize: 28, fontWeight: "800", paddingHorizontal: 12 },
  group: { gap: 8 },
  groupTitle: { fontSize: 14, fontWeight: "600", marginLeft: 12 },
  card: { borderRadius: 14, overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 58,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  rowText: { flex: 1 },
  label: { fontSize: 16, fontWeight: "700" },
  hint: { fontSize: 12, marginTop: 2 },
  note: { fontSize: 13, lineHeight: 18, paddingHorizontal: 16, paddingVertical: 8 },
  count: { fontSize: 16, fontWeight: "800" },
  allow: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: "#00D68F",
  },
  allowText: { color: "#03140F", fontSize: 13, fontWeight: "800" },
  active: { flexDirection: "row", alignItems: "center", gap: 4 },
  activeText: { color: "#00D68F", fontSize: 13, fontWeight: "800" },
});
