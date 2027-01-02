/**
 * Paiement sans quitter le direct : le panier s'ouvre par-dessus la vidéo, qui
 * continue. Le QR reste dans « Mes commandes », à revoir après le live.
 */
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import CartScreen from "@/components/cart/CartScreen";
import { useFenetre } from "@/components/layout/Colonne";
import type { LiveCheckoutLine, LivePaid } from "@/src/cart-in-live";
import { backLevels, sayBusy, useBackLevel } from "@/src/nav/back";
import { useColors } from "@/src/use-colors";

export function LiveCheckoutSheet({
  line,
  keyboardHeight,
  onClose,
}: {
  line: LiveCheckoutLine;
  keyboardHeight: number;
  /** `paid` : la commande est payée (la liste des produits ne se rouvre pas). */
  onClose: (paid: boolean) => void;
}) {
  const c = useColors();
  const fenetre = useFenetre();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [paid, setPaid] = useState<LivePaid | null>(null);

  function close() {
    // Un paiement en cours n'est jamais interrompu.
    if (backLevels.pageState().busy) {
      sayBusy();
      return;
    }
    onClose(Boolean(paid));
  }
  useBackLevel(true, close);

  return (
    <View style={[StyleSheet.absoluteFill, styles.layer, { paddingBottom: keyboardHeight }]}>
      <Pressable
        style={[fenetre.fond, styles.backdrop]}
        onPress={close}
        accessibilityRole="button"
        accessibilityLabel="Revenir au live"
      />
      <View
        style={[
          styles.sheet,
          { backgroundColor: c.background },
          fenetre.feuille,
          paid
            ? { padding: 20, paddingBottom: insets.bottom + 20 }
            : { height: Math.round(height * 0.86), flexShrink: 1 },
        ]}
      >
        {paid ? (
          <View style={styles.done} accessibilityLiveRegion="polite">
            <Ionicons name="checkmark-circle" size={52} color={c.emerald} />
            <Text style={[styles.title, { color: c.text }]}>{paid.message}</Text>
            <Text style={[styles.text, { color: c.muted }]}>
              Ton QR est dans Mes commandes : tu peux le revoir après le live.
            </Text>
            <Pressable style={[styles.button, { backgroundColor: c.buyStart }]} onPress={close} accessibilityRole="button">
              <Text style={styles.buttonText}>Revenir au live</Text>
            </Pressable>
            <Pressable
              style={styles.link}
              onPress={() => {
                // Le direct reste ouvert dessous : « Retour » y ramène.
                onClose(true);
                router.push(paid.path);
              }}
              accessibilityRole="button"
            >
              <Text style={[styles.linkText, { color: c.text }]}>Voir mon QR maintenant</Text>
            </Pressable>
          </View>
        ) : (
          <CartScreen live={{ line, onClose: close, onPaid: setPaid }} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { justifyContent: "flex-end", zIndex: 90, elevation: 90 },
  backdrop: { backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, overflow: "hidden" },
  done: { alignItems: "center", gap: 12 },
  title: { alignSelf: "stretch", textAlign: "center", fontSize: 18, fontWeight: "800" },
  text: { alignSelf: "stretch", textAlign: "center", fontSize: 14 },
  button: { alignSelf: "stretch", minHeight: 50, borderRadius: 25, alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#fff", fontSize: 15, fontWeight: "800", paddingHorizontal: 8 },
  link: { minHeight: 44, justifyContent: "center" },
  linkText: { fontSize: 14, fontWeight: "700", textDecorationLine: "underline", paddingHorizontal: 8 },
});
