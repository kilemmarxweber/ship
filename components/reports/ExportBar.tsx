import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { friendlyError } from "@/src/errors";
import { isCancel } from "@/src/export-doc";
import { exportReport, type ExportAction, type ReportName } from "@/src/report-export";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type Button = { action: ExportAction; label: string; icon: keyof typeof Ionicons.glyphMap };

/** Sur le web, une seule boîte sert à imprimer et à enregistrer le PDF. */
const BUTTONS: Button[] =
  Platform.OS === "web"
    ? [
        { action: "pdf", label: "Imprimer / PDF", icon: "print-outline" },
        { action: "xlsx", label: "Excel", icon: "grid-outline" },
      ]
    : [
        { action: "print", label: "Imprimer", icon: "print-outline" },
        { action: "pdf", label: "PDF", icon: "document-text-outline" },
        { action: "xlsx", label: "Excel", icon: "grid-outline" },
      ];

/** `query` : la période et les filtres affichés, pour exporter ce qu'on voit. */
export function ExportBar({ report, query }: { report: ReportName; query: string }) {
  const c = useColors();
  const [busy, setBusy] = useState<ExportAction | null>(null);

  async function run(action: ExportAction) {
    if (busy) return;
    setBusy(action);
    try {
      await exportReport(report, query, action);
    } catch (error) {
      if (!isCancel(error)) {
        showToast(error instanceof Error ? friendlyError(error) : "Export impossible", "error");
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={styles.row}>
      {BUTTONS.map((button) => (
        <Pressable
          key={button.action}
          accessibilityRole="button"
          accessibilityLabel={button.label}
          accessibilityState={{ busy: busy === button.action, disabled: Boolean(busy) }}
          disabled={Boolean(busy)}
          onPress={() => void run(button.action)}
          style={[
            styles.button,
            { backgroundColor: c.card, borderColor: c.fieldBorder },
            busy && busy !== button.action ? styles.dim : null,
          ]}
        >
          {busy === button.action ? (
            <ActivityIndicator size="small" color={c.primary} />
          ) : (
            <Ionicons name={button.icon} size={16} color={c.primary} />
          )}
          <Text style={[styles.label, { color: c.text }]} numberOfLines={1}>
            {button.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 8 },
  button: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 8,
  },
  label: { fontSize: 13, fontWeight: "700", flexShrink: 1 },
  dim: { opacity: 0.5 },
});
