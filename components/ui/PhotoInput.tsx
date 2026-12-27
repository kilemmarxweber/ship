import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from "react-native";

import { mediaUrl } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { captureKycPhoto, pickKycFromLibrary } from "@/src/kyc-upload";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

/** Photos de preuve : envoyées tout de suite, à retirer avant l'envoi du formulaire. */
export function PhotoInput({
  photos,
  onChange,
  max = 1,
  gallery = false,
}: {
  photos: string[];
  onChange: (photos: string[]) => void;
  max?: number;
  /** Accepte aussi une photo déjà prise. */
  gallery?: boolean;
}) {
  const c = useColors();
  const [busy, setBusy] = useState(false);

  async function add(take: () => Promise<string | null>) {
    setBusy(true);
    try {
      const url = await take();
      if (url) onChange([...photos, url]);
    } catch (cause) {
      showToast(cause instanceof Error ? friendlyError(cause) : "Photo impossible", "error");
    } finally {
      setBusy(false);
    }
  }

  const button = (label: string, icon: "camera-outline" | "image-outline", take: () => Promise<string | null>) => (
    <Pressable
      onPress={() => void add(take)}
      disabled={busy}
      accessibilityRole="button"
      style={[styles.add, busy && { opacity: 0.6 }]}
    >
      <MaterialCommunityIcons name={icon} size={18} color={c.text} />
      <Text style={[styles.addText, { color: c.text }]}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={styles.block}>
      {photos.length ? (
        <View style={styles.row}>
          {photos.map((url, index) => (
            <View key={url}>
              <Image source={{ uri: mediaUrl(url) ?? undefined }} style={styles.thumb} contentFit="cover" />
              <Pressable
                onPress={() => onChange(photos.filter((photo) => photo !== url))}
                accessibilityRole="button"
                accessibilityLabel={`Retirer la photo ${index + 1}`}
                hitSlop={8}
                style={styles.remove}
              >
                <MaterialCommunityIcons name="close" size={14} color="#fff" />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      {photos.length < max ? (
        <View style={styles.row}>
          {button(gallery ? "Prendre une photo" : "Photo (facultatif)", "camera-outline", () => captureKycPhoto("back"))}
          {gallery ? button("Galerie", "image-outline", pickKycFromLibrary) : null}
          {busy ? <ActivityIndicator color={c.primary} /> : null}
        </View>
      ) : null}
    </View>
  );
}

/** Photos jointes à un dossier, à ouvrir en grand. */
export function PhotoRow({ photos }: { photos?: string[] | null }) {
  if (!photos?.length) return null;
  return (
    <View style={styles.row}>
      {photos.map((url, index) => {
        const uri = mediaUrl(url);
        return uri ? (
          <Pressable
            key={url}
            onPress={() => void Linking.openURL(uri)}
            accessibilityRole="imagebutton"
            accessibilityLabel={`Ouvrir la photo ${index + 1}`}
          >
            <Image source={{ uri }} style={styles.thumb} contentFit="cover" />
          </Pressable>
        ) : null;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 10 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  thumb: { width: 60, height: 60, borderRadius: 10, backgroundColor: "rgba(127,127,140,0.2)" },
  remove: {
    position: "absolute",
    top: -6,
    right: -6,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#111827",
  },
  add: {
    flexGrow: 1,
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: HAIRLINE,
    paddingHorizontal: 12,
  },
  addText: { fontWeight: "700", fontSize: 14 },
});
