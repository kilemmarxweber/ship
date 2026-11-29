import { router } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";

import { useSession } from "@/src/session";
import { useColors } from "@/src/use-colors";

/** Deep link shipshop://auth/callback?token=… (cold start). */
export default function AuthCallbackScreen() {
  const c = useColors();
  const setToken = useSession((s) => s.setToken);
  const params = useLocalSearchParams<{ token?: string; error?: string }>();

  useEffect(() => {
    let cancelled = false;
    async function run() {
      if (params.error) {
        router.replace("/");
        return;
      }
      const token = typeof params.token === "string" ? params.token : null;
      if (token) {
        await setToken(token);
      }
      if (!cancelled) router.replace("/");
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [params.error, params.token, setToken]);

  return (
    <View style={[styles.wrap, { backgroundColor: c.background }]}>
      <ActivityIndicator color={c.emerald} />
      <Text style={[styles.label, { color: c.textMuted }]}>
        Finalisation de la connexion…
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  label: { fontSize: 14 },
});
