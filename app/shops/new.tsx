import { router, type Href } from "expo-router";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { OnboardFlow } from "@/components/publish/OnboardFlow";
import { safeBack } from "@/src/nav";
import { useRequireSession } from "@/src/require-session";
import { useColors } from "@/src/use-colors";

/**
 * « Devenir Business » (créer une boutique).
 *
 * Écran empilé, hors des onglets : ouvert depuis Mes boutiques, le Profil ou
 * les Réglages, Retour (bouton ou geste / retour Android) revient sur cet
 * écran. Sous `/publish` (un onglet), l'écran d'origine était refermé et le
 * retour finissait sur l'Accueil.
 */
export default function NewShopRoute() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { allowed } = useRequireSession();

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: c.background }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View
        style={[
          styles.wrap,
          {
            paddingTop: insets.top + 16,
            paddingBottom: Math.max(insets.bottom, 16) + 16,
          },
        ]}
      >
        {allowed ? (
          <OnboardFlow
            onBack={() => safeBack("/shops" as Href)}
            onCreated={() => router.replace("/shops" as Href)}
          />
        ) : (
          <View style={styles.center}>
            <ActivityIndicator color={c.primary} />
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { flex: 1, paddingHorizontal: 20 },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
});
