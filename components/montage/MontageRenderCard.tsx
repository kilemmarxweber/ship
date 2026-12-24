/**
 * Carte flottante après la publication : avancement de la vidéo MP4, puis
 * « Partager » (WhatsApp, Status, TikTok…), « Enregistrer » (galerie) et
 * « Quitter » (ferme la carte et revient à l'accueil).
 * Montée une seule fois dans app/_layout.tsx ; ne bloque pas l'app.
 */
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router, usePathname } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { mediaUrl } from "@/src/api";
import { isCancel } from "@/src/export-doc";
import { friendlyError } from "@/src/errors";
import {
  saveMontageVideo,
  shareMontageVideo,
  useMontageRender,
} from "@/src/montage/render";
import { colors } from "@/src/theme";
import { showToast } from "@/src/toast";

export function MontageRenderCard() {
  const insets = useSafeAreaInsets();
  const tracked = useMontageRender((state) => state.tracked);
  const dismiss = useMontageRender((state) => state.dismiss);
  const pathname = usePathname();
  const [busy, setBusy] = useState<"share" | "save" | null>(null);

  if (!tracked || tracked.job.status === "CANCELLED") return null;
  const { job, title } = tracked;
  const done = job.status === "DONE" && job.outputUrl;
  const failed = job.status === "FAILED";
  const pct = Math.max(3, Math.min(100, Math.round(job.progress)));

  async function run(kind: "share" | "save") {
    if (!job.outputUrl || busy) return;
    setBusy(kind);
    try {
      if (kind === "share") await shareMontageVideo(job.outputUrl, title);
      else {
        await saveMontageVideo(job.outputUrl, title);
        showToast("Vidéo enregistrée dans la galerie", "success");
      }
    } catch (cause) {
      if (!isCancel(cause)) {
        showToast(
          cause instanceof Error ? friendlyError(cause) : "Action impossible",
          "error",
        );
      }
    } finally {
      setBusy(null);
    }
  }

  /** Ferme la carte et revient à l'accueil (déjà dessus : ferme seulement). */
  function quit() {
    dismiss();
    if (pathname !== "/") router.replace("/");
  }

  return (
    <Animated.View
      entering={FadeInDown.duration(220)}
      exiting={FadeOutDown.duration(160)}
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: insets.bottom + 76 }]}
    >
      <View style={styles.card} accessibilityLiveRegion="polite">
        <View style={styles.row}>
          <View style={styles.thumb}>
            {done && job.posterUrl ? (
              <Image
                source={{ uri: mediaUrl(job.posterUrl) ?? job.posterUrl }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
              />
            ) : failed ? (
              <Ionicons name="alert-circle-outline" size={22} color="#FFFFFF" />
            ) : (
              <ActivityIndicator color="#FFFFFF" />
            )}
          </View>
          <View style={styles.body}>
            <Text style={styles.title} numberOfLines={1}>
              {done
                ? "Ta vidéo est prête"
                : failed
                  ? "Vidéo non créée"
                  : "Ta vidéo se prépare…"}
            </Text>
            {done ? (
              <Text style={styles.sub} numberOfLines={1}>
                Partage-la ou enregistre-la, puis quitte.
              </Text>
            ) : failed ? (
              <Text style={styles.sub} numberOfLines={2}>
                Ton article est publié avec l’animation. Réessaie en le
                modifiant.
              </Text>
            ) : (
              <>
                <Text style={styles.sub} numberOfLines={1}>
                  {pct} % · tu peux continuer, on te garde la vidéo
                </Text>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${pct}%` }]} />
                </View>
              </>
            )}
          </View>
          {done ? null : (
            <Pressable
              onPress={dismiss}
              hitSlop={10}
              style={styles.close}
              accessibilityRole="button"
              accessibilityLabel="Fermer"
            >
              <Ionicons name="close" size={18} color="rgba(255,255,255,0.8)" />
            </Pressable>
          )}
        </View>
        {done ? (
          <View style={styles.actions}>
            <Pressable
              onPress={() => void run("share")}
              style={[styles.btn, styles.btnMain]}
              accessibilityRole="button"
              accessibilityLabel="Partager la vidéo"
            >
              {busy === "share" ? (
                <ActivityIndicator size="small" color="#000000" />
              ) : (
                <Ionicons name="share-social" size={15} color="#000000" />
              )}
              <Text style={[styles.btnText, styles.btnMainText]}>Partager</Text>
            </Pressable>
            <Pressable
              onPress={() => void run("save")}
              style={styles.btn}
              accessibilityRole="button"
              accessibilityLabel="Enregistrer la vidéo dans la galerie"
            >
              {busy === "save" ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="download-outline" size={15} color="#FFFFFF" />
              )}
              <Text style={styles.btnText}>Enregistrer</Text>
            </Pressable>
            <Pressable
              onPress={quit}
              style={styles.btn}
              accessibilityRole="button"
              accessibilityLabel="Quitter et revenir à l’accueil"
            >
              <Ionicons name="home-outline" size={15} color="#FFFFFF" />
              <Text style={styles.btnText}>Quitter</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 12, right: 12, zIndex: 50 },
  card: {
    gap: 10,
    padding: 10,
    borderRadius: 16,
    borderCurve: "continuous",
    backgroundColor: "rgba(18,18,20,0.96)",
    boxShadow: "0 6px 20px rgba(0,0,0,0.35)",
  },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  thumb: {
    width: 44,
    height: 64,
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: "#2A2A2E",
    alignItems: "center",
    justifyContent: "center",
  },
  body: { flex: 1, gap: 6 },
  title: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  sub: { color: "rgba(255,255,255,0.7)", fontSize: 12 },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.15)",
    overflow: "hidden",
  },
  fill: { height: 4, borderRadius: 2, backgroundColor: colors.primary },
  actions: { flexDirection: "row", gap: 8 },
  btn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  btnMain: { backgroundColor: colors.primary },
  btnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  btnMainText: { color: "#000000" },
  close: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
});
