import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useState, type RefObject } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import {
  isCancel,
  saveViewToGallery,
  shareHtmlAsPdf,
  shareViewAsImage,
  shareViewAsPdf,
  type ViewInstance,
} from "@/src/export-doc";
import { showToast } from "@/src/toast";
import { friendlyError } from "@/src/errors";

/** Jaune vif : bien visible sur la bande verte de l'affiche. */
const COMPACT_YELLOW = "#FFD600";

type Extra = {
  key: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  run: () => Promise<void>;
};

/**
 * Image (partage), galerie et PDF à partir d'un aperçu capturable
 * et d'un gabarit HTML. Sur le web, seul le PDF (impression) est proposé.
 */
export function ExportActions({
  viewRef,
  fileName,
  buildHtml,
  extra = [],
  tone = "dark",
  pdfFromView = false,
  compact = false,
}: {
  viewRef: RefObject<ViewInstance | null>;
  fileName: string;
  buildHtml: () => Promise<string>;
  extra?: Extra[];
  tone?: "dark" | "light";
  /** PDF = capture de l'aperçu posée pleine page (identique à l'image). */
  pdfFromView?: boolean;
  /** Petites icônes rondes sans libellé (posées sur un aperçu). */
  compact?: boolean;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const native = Platform.OS !== "web";

  async function run(key: string, task: () => Promise<void>, success?: string) {
    if (busy) return;
    setBusy(key);
    try {
      await task();
      if (success) showToast(success, "success");
    } catch (error) {
      if (!isCancel(error)) {
        showToast(
          error instanceof Error ? friendlyError(error) : "Export impossible",
          "error",
        );
      }
    } finally {
      setBusy(null);
    }
  }

  const actions: Extra[] = [
    ...(native
      ? [
          {
            key: "image",
            icon: "image-outline" as const,
            label: "Image",
            run: () => shareViewAsImage(viewRef, fileName),
          },
          {
            key: "gallery",
            icon: "download-outline" as const,
            label: "Galerie",
            run: () => saveViewToGallery(viewRef, fileName),
          },
        ]
      : []),
    {
      key: "pdf",
      icon: "file-pdf-box",
      label: "PDF",
      run: async () =>
        pdfFromView
          ? shareViewAsPdf(viewRef, fileName, buildHtml)
          : shareHtmlAsPdf(await buildHtml(), fileName),
    },
    ...extra,
  ];

  const light = tone === "light";
  return (
    <View style={compact ? styles.compactRow : styles.row}>
      {actions.map((action) => (
        <Pressable
          key={action.key}
          disabled={Boolean(busy)}
          onPress={() =>
            void run(
              action.key,
              action.run,
              action.key === "gallery"
                ? "Image enregistrée dans la galerie"
                : undefined,
            )
          }
          hitSlop={compact ? 4 : undefined}
          style={[
            compact ? styles.icon : styles.btn,
            !compact && (light ? styles.btnLight : styles.btnDark),
            busy && busy !== action.key && { opacity: 0.5 },
          ]}
          accessibilityRole="button"
          accessibilityLabel={action.label}
        >
          {busy === action.key ? (
            <ActivityIndicator
              size="small"
              color={compact ? "#000" : light ? "#00855A" : "#fff"}
            />
          ) : (
            <MaterialCommunityIcons
              name={action.icon}
              size={compact ? 15 : 22}
              color={compact ? "#000" : light ? "#00855A" : "#fff"}
            />
          )}
          {compact ? null : (
            <Text style={[styles.label, { color: light ? "#0B2A1E" : "#fff" }]}>
              {action.label}
            </Text>
          )}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 10 },
  btn: {
    flex: 1,
    minHeight: 64,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderWidth: 1,
  },
  btnDark: {
    backgroundColor: "rgba(255,255,255,0.06)",
    borderColor: "rgba(255,255,255,0.14)",
  },
  btnLight: { backgroundColor: "#F2FBF6", borderColor: "rgba(0,133,90,0.2)" },
  label: { fontSize: 12, fontWeight: "800" },
  compactRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: 4,
  },
  icon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COMPACT_YELLOW,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.18)",
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
});
