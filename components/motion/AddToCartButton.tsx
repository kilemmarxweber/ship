import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import Animated from "react-native-reanimated";

import { PressableScale } from "@/components/motion/PressableScale";
import { haptic } from "@/src/animations/haptics";
import { motion } from "@/src/animations/motion.presets";
import { OPACITY, SCALE } from "@/src/animations/motion.tokens";
import { useT } from "@/src/i18n";

type Props = {
  /**
   * Action métier existante. Doit renvoyer true seulement si l'ajout a
   * vraiment réussi : jamais de succès simulé.
   */
  onAdd: () => Promise<boolean>;
  label?: string;
  outOfStockLabel?: string;
  outOfStock?: boolean;
  disabled?: boolean;
  /** Dégradé du fond (vert Kuetu Shop par défaut). */
  gradient?: readonly [string, string];
  ink?: string;
  style?: StyleProp<ViewStyle>;
  fillStyle?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
};

/**
 * « Ajouter au sac » : appui, chargement puis coche de confirmation.
 * Le rebond de l'icône Panier et son compteur sont gérés par la tab bar
 * (useCart). Ignore les doubles taps pendant la requête.
 */
export function AddToCartButton({
  onAdd,
  label: labelProp,
  outOfStockLabel: outOfStockProp,
  outOfStock = false,
  disabled = false,
  gradient = ["#00E676", "#00C853"],
  ink = "#FFFFFF",
  style,
  fillStyle,
  textStyle,
}: Props) {
  const t = useT();
  const label = labelProp ?? t("addToBag");
  const outOfStockLabel = outOfStockProp ?? t("outOfStock");
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const running = useRef(false);

  // La coche reste visible un court instant puis le bouton revient.
  useEffect(() => {
    if (state !== "done") return;
    const timer = setTimeout(() => setState("idle"), 1400);
    return () => clearTimeout(timer);
  }, [state]);

  const blocked = disabled || outOfStock || state === "busy";

  async function press() {
    if (running.current || blocked) return;
    running.current = true;
    setState("busy");
    let ok = false;
    try {
      ok = await onAdd();
    } catch {
      ok = false;
    } finally {
      running.current = false;
    }
    if (ok) {
      haptic("success");
      setState("done");
    } else {
      setState("idle");
    }
  }

  return (
    <PressableScale
      disabled={blocked}
      onPress={() => void press()}
      scaleTo={SCALE.button}
      accessibilityRole="button"
      accessibilityLabel={outOfStock ? outOfStockLabel : label}
      accessibilityState={{ disabled: blocked, busy: state === "busy" }}
      style={[style, (disabled || outOfStock) && { opacity: OPACITY.disabled }]}
    >
      <LinearGradient
        colors={gradient}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={[styles.fill, fillStyle]}
      >
        {state === "busy" ? (
          <ActivityIndicator color={ink} />
        ) : state === "done" ? (
          <Animated.View entering={motion.zoomIn()} style={styles.row}>
            <Ionicons name="checkmark-circle" size={18} color={ink} />
            <Text style={[styles.text, { color: ink }, textStyle]}>{t("addedShort")}</Text>
          </Animated.View>
        ) : (
          <Animated.View entering={motion.fadeIn()} style={styles.row}>
            <Ionicons name="bag-handle" size={18} color={ink} />
            <Text style={[styles.text, { color: ink }, textStyle]}>
              {outOfStock ? outOfStockLabel : label}
            </Text>
          </Animated.View>
        )}
      </LinearGradient>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  fill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  text: { fontSize: 15, fontWeight: "800" },
});
