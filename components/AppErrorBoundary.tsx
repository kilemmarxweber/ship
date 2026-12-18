import Ionicons from "@expo/vector-icons/Ionicons";
import type { ErrorBoundaryProps } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { errorScreenText, friendlyError, rawErrorMessage } from "@/src/errors";
import { usePrefs } from "@/src/prefs";
import { paletteOf } from "@/src/theme";

/**
 * Remplace l'ErrorBoundary par défaut d'expo-router (qui affiche le message
 * brut et la stack). L'utilisateur voit une phrase claire dans sa langue ;
 * le détail technique n'apparaît qu'en développement.
 */
export function AppErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const locale = usePrefs((state) => state.locale);
  const theme = usePrefs((state) => state.theme);
  const c = paletteOf(theme);
  const text = errorScreenText(locale);

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <Ionicons name="cloud-offline-outline" size={56} color={c.textMuted} />
      <Text style={[styles.title, { color: c.text }]}>{text.title}</Text>
      <Text style={[styles.body, { color: c.textMuted }]}>
        {friendlyError(error)}
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => void retry()}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: c.text, opacity: pressed ? 0.8 : 1 },
        ]}
      >
        <Text style={[styles.buttonText, { color: c.background }]}>{text.retry}</Text>
      </Pressable>
      {__DEV__ ? (
        <Text style={[styles.dev, { color: c.textMuted }]} numberOfLines={6}>
          {rawErrorMessage(error)}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    gap: 12,
  },
  title: { fontSize: 19, fontWeight: "800", textAlign: "center" },
  body: { fontSize: 15, lineHeight: 21, textAlign: "center" },
  button: {
    marginTop: 8,
    paddingHorizontal: 28,
    paddingVertical: 13,
    borderRadius: 999,
  },
  buttonText: { fontSize: 15, fontWeight: "700" },
  dev: { marginTop: 16, fontSize: 11, textAlign: "center", opacity: 0.7 },
});
