import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { StyleSheet, Text } from "react-native";

import { PressableScale } from "@/components/motion/PressableScale";
import { SCALE } from "@/src/animations/motion.tokens";

/** Retour direct à l'accueil depuis une page profonde (suivi de commande). */
export function HomeButton({ color = "#F5F7FA", iconOnly = false }: { color?: string; iconOnly?: boolean }) {
  return (
    <PressableScale
      scaleTo={SCALE.icon}
      pressedOpacity={1}
      accessibilityRole="button"
      accessibilityLabel="Accueil"
      hitSlop={4}
      onPress={() => router.dismissTo("/" as Href)}
      style={styles.hit}
    >
      <Ionicons name="home-outline" size={iconOnly ? 22 : 18} color={color} />
      {iconOnly ? null : <Text style={[styles.label, { color }]}>Accueil</Text>}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  hit: {
    minWidth: 44,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  label: { fontSize: 13, fontWeight: "700" },
});
