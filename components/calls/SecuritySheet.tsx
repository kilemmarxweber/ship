import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { PressableScale } from "@/components/motion/PressableScale";
import { Modal } from "@/components/ui/Modal";
import { groupCode } from "@/src/calls/store";
import { useT } from "@/src/i18n";
import { BRAND } from "@/src/theme";

/**
 * Explique le chiffrement de bout en bout et montre le code de sécurité
 * à comparer à voix haute (même code des deux côtés = personne au milieu).
 */
export function SecuritySheet({
  open,
  onClose,
  name,
  code,
}: {
  open: boolean;
  onClose: () => void;
  name: string;
  code: string | null;
}) {
  const fenetre = useFenetre();
  const t = useT();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={open}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable
        style={[styles.backdrop, fenetre.fond]}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={t("callClose")}
      />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }, fenetre.feuille]}>
        <View style={styles.handle} />
        <View style={styles.badge}>
          <Ionicons name="lock-closed" size={24} color={BRAND.green} />
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {t("callSecurityTitle")}
        </Text>
        <Text style={styles.body}>
          {t("callSecurityBody").replace("{name}", name)}
        </Text>

        <View style={styles.codeBox}>
          <Text style={styles.codeLabel}>{t("callSecurityCode")}</Text>
          {code ? (
            <Text
              style={styles.code}
              accessibilityLabel={code.split("").join(" ")}
              selectable
            >
              {groupCode(code)}
            </Text>
          ) : (
            <Text style={styles.pending}>{t("callSecurityPending")}</Text>
          )}
        </View>
        {code ? (
          <Text style={styles.compare}>{t("callSecurityCompare")}</Text>
        ) : null}

        <PressableScale
          onPress={onClose}
          haptic="tap"
          style={styles.done}
          accessibilityRole="button"
        >
          <Text style={styles.doneText}>{t("callGotIt")}</Text>
        </PressableScale>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: {
    backgroundColor: "#161618",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderCurve: "continuous",
    paddingHorizontal: 22,
    paddingTop: 8,
    alignItems: "center",
    gap: 12,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.22)",
    marginBottom: 6,
  },
  badge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "rgba(0,200,83,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    color: "#FFFFFF",
    fontSize: 19,
    fontWeight: "800",
    textAlign: "center",
  },
  body: {
    color: "rgba(255,255,255,0.72)",
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
  codeBox: {
    alignSelf: "stretch",
    alignItems: "center",
    borderRadius: 18,
    borderCurve: "continuous",
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.1)",
    paddingVertical: 14,
    paddingHorizontal: 12,
    gap: 6,
    marginTop: 4,
  },
  codeLabel: {
    color: "rgba(255,255,255,0.55)",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  code: {
    color: "#FFFFFF",
    fontSize: 32,
    fontWeight: "800",
    letterSpacing: 4,
    fontVariant: ["tabular-nums"],
  },
  pending: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 14,
    textAlign: "center",
  },
  compare: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
  },
  done: {
    alignSelf: "stretch",
    minHeight: 50,
    borderRadius: 16,
    borderCurve: "continuous",
    backgroundColor: BRAND.green,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
  },
  doneText: { color: "#04281C", fontSize: 16, fontWeight: "800" },
});
