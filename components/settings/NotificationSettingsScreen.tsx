import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
import {
  getPushPermission,
  isBatteryUnrestricted,
  openBatteryOptimizationSettings,
  openNotificationSettings,
  requestPushPermission,
} from "@/src/push";
import { safeBack } from "@/src/nav";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type Prefs = {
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

type BoolKey = {
  [K in keyof Prefs]: Prefs[K] extends boolean ? K : never;
}[keyof Prefs];

const GROUPS: {
  title: string;
  rows: [BoolKey, string, ComponentProps<typeof Ionicons>["name"]][];
}[] = [
  {
    title: "Activité",
    rows: [
      ["messages", "Messages", "chatbubble"],
      ["messagePreview", "Aperçu du message", "eye"],
      ["orders", "Commandes", "receipt"],
      ["delivery", "Livraison", "bicycle"],
    ],
  },
  {
    title: "Découvertes",
    rows: [
      ["followedShops", "Boutiques suivies", "storefront"],
      ["recommendations", "Suggestions et boutiques proches", "location"],
      ["promotions", "Promotions", "pricetag"],
      ["shopStreak", "Série de la boutique", "flame"],
    ],
  },
];

const QUIET = { start: "22:00", end: "07:00" };

/**
 * Autorisations système pour recevoir les alertes app fermée :
 * notifications, et (Android) exclusion de l'optimisation de batterie.
 * Relu à chaque retour dans l'app (l'utilisateur a pu changer les réglages).
 */
function useBackgroundAccess() {
  const access = useQuery({
    queryKey: ["background-access"],
    staleTime: 0,
    queryFn: async () => {
      const [permission, battery] = await Promise.all([
        getPushPermission().catch(() => "denied" as const),
        isBatteryUnrestricted(),
      ]);
      return {
        push: permission === "granted" || permission === "provisional",
        battery,
      };
    },
  });
  const { refetch } = access;

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void refetch();
    });
    return () => sub.remove();
  }, [refetch]);

  async function allowPush() {
    const permission = await requestPushPermission();
    if (permission === "denied") await openNotificationSettings();
    await refetch();
  }

  async function allowBattery() {
    await openBatteryOptimizationSettings();
    await refetch();
  }

  return {
    push: access.data?.push ?? null,
    battery: access.data?.battery ?? null,
    allowPush,
    allowBattery,
  };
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
  if (on === null) return <ActivityIndicator color={c.primary} />;
  if (on) {
    return (
      <View style={styles.active} accessibilityLabel={`${label} : actif`}>
        <Ionicons name="checkmark-circle" size={16} color="#00D68F" />
        <Text style={styles.activeText}>Actif</Text>
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.allow, pressed && { opacity: 0.8 }]}
      accessibilityRole="button"
      accessibilityLabel={`Autoriser : ${label}`}
    >
      <Text style={styles.allowText}>Autoriser</Text>
    </Pressable>
  );
}

/** Notifications : ce que l'utilisateur veut recevoir (push + cloche). */
export function NotificationSettingsScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const token = useSession((state) => state.token);
  const queryClient = useQueryClient();
  const key = ["notify-prefs", token ?? "guest"];
  const prefs = useQuery({
    queryKey: key,
    enabled: Boolean(token),
    queryFn: () =>
      api<{ preferences: Prefs }>("/api/notify/preferences").then(
        (data) => data.preferences,
      ),
  });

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
      showToast("Réglage non enregistré, réessaie", "error");
    }
  }

  const access = useBackgroundAccess();
  const data = prefs.data;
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
          <Text style={[styles.title, { color: c.text }]}>Notifications</Text>
        </View>
        {Platform.OS !== "web" ? (
          <View style={styles.group}>
            <Text style={[styles.groupTitle, { color: c.textMuted }]}>
              Arrière-plan
            </Text>
            <View style={[styles.card, { backgroundColor: c.card }]}>
              <View style={styles.row}>
                <Ionicons name="notifications" size={20} color={c.textMuted} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: c.text }]}>
                    Notifications
                  </Text>
                  <Text style={[styles.hint, { color: c.textMuted }]}>
                    Alertes même quand l’app est fermée
                  </Text>
                </View>
                <AllowButton
                  on={access.push}
                  label="Notifications"
                  onPress={() => void access.allowPush()}
                />
              </View>
              {Platform.OS === "android" ? (
                <View style={styles.row}>
                  <Ionicons
                    name="battery-charging"
                    size={20}
                    color={c.textMuted}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.label, { color: c.text }]}>
                      Toujours actif
                    </Text>
                    <Text style={[styles.hint, { color: c.textMuted }]}>
                      Sans optimisation de batterie : aucune alerte retardée
                    </Text>
                  </View>
                  <AllowButton
                    on={access.battery}
                    label="Toujours actif"
                    onPress={() => void access.allowBattery()}
                  />
                </View>
              ) : null}
            </View>
          </View>
        ) : null}
        {prefs.isError ? (
          <Text
            style={[styles.hint, { color: c.textMuted, textAlign: "center" }]}
            onPress={() => void prefs.refetch()}
          >
            Réglages indisponibles. Touche pour réessayer.
          </Text>
        ) : !data ? (
          <ActivityIndicator color={c.primary} style={{ marginTop: 24 }} />
        ) : (
          <>
            {GROUPS.map((group) => (
              <View key={group.title} style={styles.group}>
                <Text style={[styles.groupTitle, { color: c.textMuted }]}>
                  {group.title}
                </Text>
                <View style={[styles.card, { backgroundColor: c.card }]}>
                  {group.rows.map(([field, label, icon]) => (
                    <View key={field} style={styles.row}>
                      <Ionicons name={icon} size={20} color={c.textMuted} />
                      <Text style={[styles.label, { color: c.text }]}>
                        {label}
                      </Text>
                      <Switch
                        value={data[field]}
                        onValueChange={(value) =>
                          void update({ [field]: value })
                        }
                        accessibilityLabel={label}
                      />
                    </View>
                  ))}
                </View>
              </View>
            ))}
            <View style={styles.group}>
              <Text style={[styles.groupTitle, { color: c.textMuted }]}>
                Pause
              </Text>
              <View style={[styles.card, { backgroundColor: c.card }]}>
                <View style={styles.row}>
                  <Ionicons name="moon" size={20} color={c.textMuted} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.label, { color: c.text }]}>
                      Heures silencieuses
                    </Text>
                    <Text style={[styles.hint, { color: c.textMuted }]}>
                      Pas de son de {QUIET.start} à {QUIET.end}
                    </Text>
                  </View>
                  <Switch
                    value={quiet}
                    onValueChange={(on) =>
                      void update(
                        on
                          ? { quietStart: QUIET.start, quietEnd: QUIET.end }
                          : { quietStart: null, quietEnd: null },
                      )
                    }
                    accessibilityLabel="Heures silencieuses"
                  />
                </View>
              </View>
            </View>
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
  },
  label: { flex: 1, fontSize: 16, fontWeight: "700" },
  hint: { fontSize: 12, marginTop: 2 },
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
