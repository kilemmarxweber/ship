/**
 * Socle des écrans de la maquette « écrans clés » : couleurs (sombre comme la
 * maquette, et leur équivalent clair), police des titres et boutons.
 */
import { Ionicons } from "@expo/vector-icons";
import { useFonts } from "expo-font";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { IconBackButton } from "@/components/ui/IconBackButton";
import { usePrefs } from "@/src/prefs";

const dark = {
  bg: "#050806",
  surface: "#0D1410",
  surface2: "#141E18",
  line: "#22302A",
  border: "#3A4A42",
  track: "#1E2A24",
  tile: "#1E3A2A",
  panel: "#12261B",
  text: "#FFFFFF",
  muted: "#A9B8B0",
  green: "#00C853",
  greenBright: "#00E05E",
  greenSoft: "rgba(0,200,83,0.10)",
  greenText: "#7CF0AE",
  orange: "#FF6B00",
  orangeSoft: "#FFB37A",
  orangeTint: "rgba(255,107,0,0.14)",
  /** Texte posé sur un aplat orange ou vert. */
  onAccent: "#050806",
};

const light: typeof dark = {
  bg: "#F4FAF6",
  surface: "#FFFFFF",
  surface2: "#E9F3ED",
  line: "#DCE8E1",
  border: "#C3D3CA",
  track: "#DFEBE4",
  tile: "#D6EBDF",
  panel: "#E3F4EA",
  text: "#0F2A1C",
  muted: "#55695E",
  green: "#00A344",
  greenBright: "#007A34",
  greenSoft: "rgba(0,163,68,0.10)",
  greenText: "#00662B",
  orange: "#FF6B00",
  orangeSoft: "#A84B00",
  orangeTint: "rgba(255,107,0,0.12)",
  onAccent: "#050806",
};

/** Fond de page de la maquette, pour les marges de la colonne sur grand écran. */
export const MAQUETTE_BG = { dark: dark.bg, light: light.bg };

const TITLE = "SpaceGrotesk_700Bold";

export function useMaquette() {
  const theme = usePrefs((state) => state.theme);
  const [loaded] = useFonts({ [TITLE]: require("@/assets/fonts/SpaceGrotesk_700Bold.ttf") });
  // Police chargée : pas de graisse en plus, Android retomberait sur la police système.
  const title = loaded ? { fontFamily: TITLE } : { fontWeight: "700" as const };
  return { ...(theme === "light" ? light : dark), title };
}

export type Maquette = ReturnType<typeof useMaquette>;

/** Retour rond de la maquette. */
export function BackCircle({ m }: { m: Maquette }) {
  return <IconBackButton color={m.text} style={[styles.back, { backgroundColor: m.surface2 }]} />;
}

/** Poignée en haut d'un volet. */
export function Grip({ m }: { m: Maquette }) {
  return <View style={[styles.grip, { backgroundColor: m.border }]} />;
}

type Kind = "primary" | "outline" | "green" | "greenOutline" | "link";

export function MButton({
  m,
  label,
  onPress,
  kind = "primary",
  icon,
  disabled,
  busy,
  height,
  style,
  accessibilityLabel,
}: {
  m: Maquette;
  label: string;
  onPress: () => void;
  kind?: Kind;
  icon?: keyof typeof Ionicons.glyphMap;
  disabled?: boolean;
  busy?: boolean;
  height?: number;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const fill = kind === "primary" ? m.orange : kind === "green" ? m.green : "transparent";
  const border = kind === "outline" ? m.border : kind === "greenOutline" ? m.green : "transparent";
  const ink = kind === "primary" || kind === "green" ? m.onAccent : kind === "outline" ? m.text : m.green;
  const big = kind === "primary" || kind === "green";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: Boolean(disabled), busy: Boolean(busy) }}
      style={[
        styles.button,
        { minHeight: height ?? (big ? 52 : 44), backgroundColor: fill, borderColor: border, borderWidth: border === "transparent" ? 0 : 1 },
        disabled && styles.off,
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={ink} />
      ) : (
        <View style={styles.buttonRow}>
          {icon ? <Ionicons name={icon} size={18} color={ink} /> : null}
          <Text style={[styles.buttonText, { color: ink, fontSize: big ? 17 : 14, fontWeight: big ? "700" : "600" }]}>
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  back: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  grip: { width: 40, height: 4, borderRadius: 2, alignSelf: "center" },
  button: { borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 10 },
  buttonRow: { alignSelf: "stretch", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  // Peut rétrécir mais jamais se mesurer au plus juste (gras coupé sur certains Android).
  buttonText: { flexShrink: 1, textAlign: "center", paddingHorizontal: 2 },
  off: { opacity: 0.55 },
});
