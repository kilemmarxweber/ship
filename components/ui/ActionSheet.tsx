import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { Modal } from "@/components/ui/Modal";
import { darkColors, HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

export type ActionSheetOption<K extends string> = {
  key: K;
  label: string;
  icon: ComponentProps<typeof Ionicons>["name"];
  destructive?: boolean;
  /** Choix en cours (coche à droite). */
  selected?: boolean;
};

/**
 * Feuille d'options venant du bas : une ligne par action, grande zone de
 * toucher, coche sur le choix actif. `dark` force le style sombre (écran
 * d'appel), sinon le thème de l'app.
 */
export function ActionSheet<K extends string>({
  open,
  title,
  options,
  onSelect,
  onClose,
  dark = false,
}: {
  open: boolean;
  title?: string;
  options: ActionSheetOption<K>[];
  onSelect: (key: K) => void;
  onClose: () => void;
  dark?: boolean;
}) {
  const fenetre = useFenetre();
  const theme = useColors();
  const c = dark ? darkColors : theme;
  const insets = useSafeAreaInsets();
  const danger = "#FF453A";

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
        accessibilityLabel="Fermer"
      />
      <View
        style={[
          styles.sheet,
          {
            backgroundColor: dark ? "#161618" : c.card,
            paddingBottom: insets.bottom + 12,
          },
          fenetre.feuille,
        ]}
      >
        <View style={styles.handle} />
        {title ? (
          <Text style={[styles.title, { color: c.textMuted }]}>{title}</Text>
        ) : null}
        {options.map((option, index) => {
          const color = option.destructive ? danger : c.text;
          return (
            <Pressable
              key={option.key}
              onPress={() => {
                onClose();
                onSelect(option.key);
              }}
              style={({ pressed }) => [
                styles.row,
                index > 0 && {
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderTopColor: dark ? "rgba(255,255,255,0.08)" : HAIRLINE,
                },
                pressed && { opacity: 0.6 },
              ]}
              accessibilityRole="button"
              accessibilityState={
                option.selected === undefined
                  ? undefined
                  : { selected: option.selected }
              }
            >
              <View
                style={[
                  styles.icon,
                  {
                    backgroundColor: option.destructive
                      ? "rgba(255,69,58,0.14)"
                      : dark
                        ? "rgba(255,255,255,0.08)"
                        : "rgba(127,127,140,0.12)",
                  },
                ]}
              >
                <Ionicons name={option.icon} size={19} color={color} />
              </View>
              <Text style={[styles.label, { color }]}>{option.label}</Text>
              {option.selected ? (
                <Ionicons name="checkmark" size={20} color={c.emerald} />
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderCurve: "continuous",
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(127,127,140,0.4)",
    marginBottom: 10,
  },
  title: {
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 6,
    marginLeft: 4,
  },
  row: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 4,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  label: { flex: 1, fontSize: 16, fontWeight: "600" },
});
