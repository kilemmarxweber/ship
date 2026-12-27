import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, View } from "react-native";

import { apiUpload, mediaUrl } from "@/src/api";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import { pickMediaLibrary } from "@/src/pick-media";
import { showToast } from "@/src/toast";
import { appendUploadFile } from "@/src/upload-file";
import { useColors } from "@/src/use-colors";

const SIZE = 48;

/**
 * Logo d'une boutique : petit rond à droite du titre, sans libellé. Toucher
 * ouvre la galerie (recadrage carré) ; avec un logo, on peut aussi le retirer.
 */
export function LogoPicker({
  url,
  onChange,
  onBusy,
  disabled = false,
}: {
  url: string | null;
  /** Promesse : le rond reste en attente jusqu'à la fin (enregistrement). */
  onChange: (next: string | null) => void | Promise<void>;
  /** Envoi en cours : bloquer l'enregistrement du formulaire. */
  onBusy?: (busy: boolean) => void;
  disabled?: boolean;
}) {
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const locked = busy || disabled;

  function working(next: boolean) {
    setBusy(next);
    onBusy?.(next);
  }

  async function run(task: () => Promise<void>) {
    working(true);
    try {
      await task();
    } catch (cause) {
      showToast(friendlyError(cause, "Logo impossible à envoyer"), "error");
    } finally {
      working(false);
    }
  }

  const choose = () =>
    void run(async () => {
      const [asset] = await pickMediaLibrary({ kind: "images", limit: 1, crop: true });
      if (!asset) return;
      const form = new FormData();
      await appendUploadFile(form, asset);
      form.append("variant", "avatar");
      const sent = await apiUpload<{ url?: string }>("/api/upload", form);
      if (!sent.url) throw new Error("Image non reçue");
      await onChange(sent.url);
    });

  function press() {
    // Web : Alert n'a pas de boutons, on remplace directement.
    if (!url || Platform.OS === "web") {
      choose();
      return;
    }
    Alert.alert(
      "Logo",
      undefined,
      [
        { text: "Changer le logo", onPress: choose },
        {
          text: "Retirer le logo",
          style: "destructive",
          onPress: () =>
            void askConfirm({ title: "Retirer le logo ?", confirmLabel: "Retirer" }).then((sure) => {
              if (sure) void run(async () => onChange(null));
            }),
        },
        { text: "Annuler", style: "cancel" },
      ],
      { cancelable: true },
    );
  }

  return (
    <Pressable
      onPress={press}
      disabled={locked}
      hitSlop={6}
      style={({ pressed }) => [styles.wrap, pressed && { opacity: 0.7 }]}
      accessibilityRole="button"
      accessibilityLabel={url ? "Changer le logo" : "Choisir un logo"}
      accessibilityState={{ busy, disabled: locked }}
    >
      <View
        style={[
          styles.circle,
          url
            ? null
            : { borderWidth: 1.5, borderStyle: "dashed", borderColor: c.textMuted },
        ]}
      >
        {url ? (
          <Image
            source={{ uri: mediaUrl(url) ?? url }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
          />
        ) : busy ? null : (
          <Ionicons name="image-outline" size={20} color={c.textMuted} />
        )}
        {busy ? (
          <View style={[StyleSheet.absoluteFill, styles.center, url && styles.veil]}>
            <ActivityIndicator color={url ? "#fff" : c.primary} />
          </View>
        ) : null}
      </View>
      {busy ? null : (
        <View style={[styles.badge, { backgroundColor: c.primary, borderColor: c.card }]}>
          <Ionicons name={url ? "pencil" : "add"} size={url ? 9 : 12} color={c.primaryForeground} />
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { width: SIZE, height: SIZE },
  circle: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(127,127,140,0.14)",
  },
  center: { alignItems: "center", justifyContent: "center" },
  veil: { backgroundColor: "rgba(0,0,0,0.45)" },
  badge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
