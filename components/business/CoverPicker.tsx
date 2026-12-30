import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { apiUpload, mediaUrl } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { pickMediaLibrary } from "@/src/pick-media";
import { showToast } from "@/src/toast";
import { appendUploadFile } from "@/src/upload-file";
import { useColors } from "@/src/use-colors";

/**
 * Image de couverture d'un Business : bandeau 16:9, recadré à l'envoi. Le
 * fichier part tout de suite ; on peut le remplacer ou le retirer.
 */
export function CoverPicker({
  url,
  onChange,
  onBusy,
  disabled = false,
}: {
  url: string | null;
  onChange: (next: string | null) => void;
  onBusy?: (busy: boolean) => void;
  disabled?: boolean;
}) {
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const locked = busy || disabled;

  async function choose() {
    setBusy(true);
    onBusy?.(true);
    try {
      const [asset] = await pickMediaLibrary({ kind: "images", limit: 1, crop: true, aspect: [16, 9] });
      if (!asset) return;
      const form = new FormData();
      await appendUploadFile(form, asset);
      const sent = await apiUpload<{ url?: string }>("/api/upload", form);
      if (!sent.url) throw new Error("Image non reçue");
      onChange(sent.url);
    } catch (cause) {
      showToast(friendlyError(cause, "Couverture impossible à envoyer"), "error");
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => void choose()}
        disabled={locked}
        style={({ pressed }) => [
          styles.box,
          { backgroundColor: c.fieldBg, borderColor: c.fieldBorder },
          !url && styles.dashed,
          pressed && { opacity: 0.8 },
        ]}
        accessibilityRole="button"
        accessibilityLabel={url ? "Changer l’image de couverture" : "Choisir une image de couverture"}
        accessibilityState={{ busy, disabled: locked }}
      >
        {url ? (
          <Image source={{ uri: mediaUrl(url) ?? url }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : busy ? null : (
          <View style={styles.empty}>
            <Ionicons name="image-outline" size={24} color={c.textMuted} />
            <Text style={[styles.emptyText, { color: c.textMuted }]}>Ajouter une couverture (16:9)</Text>
          </View>
        )}
        {busy ? (
          <View style={[StyleSheet.absoluteFill, styles.center, url ? styles.veil : null]}>
            <ActivityIndicator color={url ? "#fff" : c.primary} />
          </View>
        ) : null}
      </Pressable>
      {url && !busy ? (
        <Pressable
          onPress={() => onChange(null)}
          disabled={locked}
          style={styles.remove}
          accessibilityRole="button"
          accessibilityLabel="Retirer la couverture"
          hitSlop={8}
        >
          <Ionicons name="trash-outline" size={16} color="#fff" />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: "stretch" },
  box: {
    alignSelf: "stretch",
    aspectRatio: 16 / 9,
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  dashed: { borderStyle: "dashed", borderWidth: 1.5 },
  empty: { alignSelf: "stretch", alignItems: "center", gap: 6, paddingHorizontal: 16 },
  emptyText: { alignSelf: "stretch", textAlign: "center", fontSize: 13, fontWeight: "600" },
  center: { alignItems: "center", justifyContent: "center" },
  veil: { backgroundColor: "rgba(0,0,0,0.45)" },
  remove: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.6)",
  },
});
