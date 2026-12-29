import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useMemo } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { useWantedTheme } from "@/components/wanted/WantedHomePane";

/** Briques de la publication d'un article, au même dessin que « Je cherche ». */

const STEPS = [
  { label: "Photos", text: "Photos et vidéos", icon: "images-outline" },
  { label: "Prix", text: "Titre et catégorie", icon: "pricetags-outline" },
  { label: "Publier", text: "Aperçu et envoi", icon: "rocket-outline" },
] as const;

/** Carte des 3 étapes. Une étape déjà faite se rouvre en la touchant. */
export function SellSteps({
  step,
  disabled,
  onStep,
}: {
  step: 1 | 2 | 3;
  disabled?: boolean;
  onStep?: (step: 1 | 2 | 3) => void;
}) {
  const { T } = useWantedTheme();
  const styles = useMemo(() => makeStyles(T), [T]);
  return (
    <View style={styles.stepper}>
      {STEPS.map((item, index) => {
        const n = (index + 1) as 1 | 2 | 3;
        const current = n === step;
        const done = n < step;
        return (
          <Pressable
            key={item.label}
            style={styles.stepItem}
            disabled={!done || disabled}
            onPress={() => onStep?.(n)}
            accessibilityRole="button"
            accessibilityLabel={`Étape ${n} : ${item.label}`}
            accessibilityState={{ selected: current, disabled: !done || disabled }}
          >
            <View style={[styles.stepIcon, current && styles.stepIconOn]}>
              <Ionicons name={item.icon} size={18} color={current ? "#fff" : T.orange} />
              <View style={[styles.stepNum, done && styles.stepNumDone]}>
                {done ? (
                  <Ionicons name="checkmark" size={11} color="#04281c" />
                ) : (
                  <Text style={styles.stepNumText}>{n}</Text>
                )}
              </View>
            </View>
            <Text style={[styles.stepTitle, !current && !done && styles.stepTitleOff]}>
              {item.label}
            </Text>
            <Text style={styles.stepText} numberOfLines={2}>
              {item.text}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Gros bouton orange du bas de l'écran. */
export function SellCta({
  label,
  icon,
  busy,
  disabled,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { T } = useWantedTheme();
  const styles = useMemo(() => makeStyles(T), [T]);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled || busy), busy: Boolean(busy) }}
      style={({ pressed }) => [(disabled || busy) && styles.off, pressed && styles.pressed]}
    >
      <LinearGradient
        colors={["#FF6A1F", "#E64A12"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.cta}
      >
        {busy ? <ActivityIndicator color="#fff" /> : <Ionicons name={icon} size={18} color="#fff" />}
        <Text style={styles.ctaText}>{label}</Text>
      </LinearGradient>
    </Pressable>
  );
}

function makeStyles(T: ReturnType<typeof useWantedTheme>["T"]) {
  return StyleSheet.create({
    stepper: {
      flexDirection: "row",
      gap: 8,
      backgroundColor: T.card,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: T.border,
      padding: 12,
    },
    stepItem: { flex: 1, alignItems: "center", gap: 3 },
    stepIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: "rgba(255,90,31,0.14)",
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 2,
    },
    stepIconOn: { backgroundColor: T.orange },
    stepNum: {
      position: "absolute",
      top: -3,
      right: -3,
      width: 17,
      height: 17,
      borderRadius: 9,
      backgroundColor: T.orange,
      borderWidth: 1.5,
      borderColor: T.card,
      alignItems: "center",
      justifyContent: "center",
    },
    stepNumDone: { backgroundColor: "#00D6A5" },
    stepNumText: { color: "#fff", fontSize: 9, fontWeight: "900" },
    stepTitle: { color: T.text, fontSize: 12.5, fontWeight: "800", textAlign: "center" },
    stepTitleOff: { color: T.muted },
    stepText: { color: T.muted, fontSize: 11, lineHeight: 14, textAlign: "center" },
    cta: {
      minHeight: 52,
      borderRadius: 999,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      paddingHorizontal: 16,
    },
    ctaText: { color: "#fff", fontSize: 16, fontWeight: "800" },
    off: { opacity: 0.45 },
    pressed: { opacity: 0.85 },
  });
}
