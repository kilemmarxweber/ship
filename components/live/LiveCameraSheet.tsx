import { Ionicons } from "@expo/vector-icons";
import { type ComponentProps } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { Modal } from "@/components/ui/Modal";
import { SheetReduce } from "@/components/ui/SheetReduce";
import {
  LIVE_QUALITY_PROFILES,
  uploadGbPerHour,
  type LiveQualityChoice,
  type LiveQualityProfileId,
  type LiveQualityStatsSnapshot,
  type LiveSoundMode,
} from "@/src/live-quality";

type IconName = ComponentProps<typeof Ionicons>["name"];

const perHour = (id: LiveQualityProfileId) =>
  `Jusqu’à ${uploadGbPerHour(id).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Go par heure`;

const QUALITIES: { id: LiveQualityChoice; title: string; sub: string; icon: IconName }[] = [
  {
    id: "auto",
    title: "Automatique",
    sub: "Full HD en Wi-Fi, HD en données mobiles",
    icon: "sparkles-outline",
  },
  { id: "high", title: "Full HD", sub: perHour("high"), icon: "tv-outline" },
  { id: "standard", title: "HD", sub: perHour("standard"), icon: "videocam-outline" },
  { id: "economy", title: "Économie", sub: perHour("economy"), icon: "leaf-outline" },
];

const SOUNDS: { id: LiveSoundMode; title: string; sub: string; icon: IconName }[] = [
  { id: "voice", title: "Voix", sub: "Retire l’écho et les bruits de fond", icon: "mic-outline" },
  {
    id: "concert",
    title: "Concert",
    sub: "Garde la musique telle quelle. Mets un casque si un invité monte.",
    icon: "musical-notes-outline",
  },
];

/** Phrase sur l'image réellement filmée et envoyée. */
function imageNow(stats: LiveQualityStatsSnapshot | null) {
  if (!stats?.captureWidth || !stats.captureHeight) return "Caméra coupée";
  const camera = `Ta caméra filme en ${Math.max(stats.captureWidth, stats.captureHeight)}×${Math.min(stats.captureWidth, stats.captureHeight)}`;
  return `${camera} · envoi en ${LIVE_QUALITY_PROFILES[stats.profileId].label}`;
}

export function LiveCameraSheet({
  open,
  choice,
  sound,
  stats,
  busy,
  onChoice,
  onSound,
  onClose,
}: {
  open: boolean;
  choice: LiveQualityChoice;
  sound: LiveSoundMode;
  stats: LiveQualityStatsSnapshot | null;
  busy?: boolean;
  onChoice: (choice: LiveQualityChoice) => void;
  onSound: (sound: LiveSoundMode) => void;
  onClose: () => void;
}) {
  const fenetre = useFenetre();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const filmed = stats?.captureWidth && stats.captureHeight ? Math.min(stats.captureWidth, stats.captureHeight) : null;
  const hdOnly = filmed != null && filmed < 900;

  return (
    <Modal visible={open} animationType="slide" transparent statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.frame}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Fermer" />
        <View style={[styles.sheet, { maxHeight: height * 0.86 }, fenetre.feuille]}>
          <SheetReduce onPress={onClose} />
          <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 16 }]}>
            <View style={styles.head}>
              <Text style={styles.title}>Caméra et son</Text>
              <Text style={styles.sub}>{imageNow(stats)}</Text>
            </View>

            <Text style={styles.section}>Qualité de l’image</Text>
            {QUALITIES.map((row) => {
              const off = row.id === "high" && hdOnly;
              return (
                <Choice
                  key={row.id}
                  icon={row.icon}
                  title={row.title}
                  sub={off ? "Ta caméra filme en HD au maximum" : row.sub}
                  on={choice === row.id}
                  disabled={off}
                  onPress={() => onChoice(row.id)}
                />
              );
            })}

            <Text style={styles.section}>Son</Text>
            {SOUNDS.map((row) => (
              <Choice
                key={row.id}
                icon={row.icon}
                title={row.title}
                sub={row.sub}
                on={sound === row.id}
                disabled={busy}
                onPress={() => onSound(row.id)}
              />
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Choice({
  icon,
  title,
  sub,
  on,
  disabled,
  onPress,
}: {
  icon: IconName;
  title: string;
  sub: string;
  on: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: on, disabled }}
      accessibilityLabel={`${title}. ${sub}`}
      style={[styles.row, on && styles.rowOn, disabled && styles.rowOff]}
    >
      <Ionicons name={icon} size={20} color={on ? "#7dffb3" : "#fff"} />
      <View style={styles.rowBody}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowSub}>{sub}</Text>
      </View>
      {on ? <Ionicons name="checkmark-circle" size={20} color="#00D68F" /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: {
    backgroundColor: "#12121A",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 8,
    borderTopWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  body: { paddingHorizontal: 16, gap: 8 },
  head: { gap: 2, marginBottom: 2 },
  title: { color: "#fff", fontSize: 17, fontWeight: "800" },
  sub: { color: "rgba(255,255,255,0.65)", fontSize: 13, fontWeight: "600", lineHeight: 18 },
  section: { color: "#fff", fontSize: 14, fontWeight: "800", marginTop: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  rowOn: { borderColor: "rgba(0,214,143,0.55)", backgroundColor: "rgba(0,214,143,0.12)" },
  rowOff: { opacity: 0.45 },
  rowBody: { flex: 1, gap: 2 },
  rowTitle: { color: "#fff", fontSize: 15, fontWeight: "800" },
  rowSub: { color: "rgba(255,255,255,0.65)", fontSize: 12, fontWeight: "600", lineHeight: 16 },
});
