import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { Modal } from "@/components/ui/Modal";
import { api, isVideoUrl, mediaUrl } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { BRAND } from "@/src/theme";
import { showToast } from "@/src/toast";

/**
 * Filtres beauté appliqués au contenu réel de la photo (rendu serveur) :
 * peau lissée, teint doré / lumineux / rosé, éclat, glamour… Les vignettes et
 * l'aperçu sont la vraie photo filtrée, pas un calque posé dessus.
 */
const FILTERS = [
  { id: "original", label: "Original" },
  { id: "peau-douce", label: "Peau douce" },
  { id: "eclat", label: "Éclat" },
  { id: "teint-dore", label: "Teint doré" },
  { id: "lumineux", label: "Teint lumineux" },
  { id: "glamour", label: "Glamour" },
  { id: "velours", label: "Velours" },
  { id: "rose", label: "Rosé" },
  { id: "studio", label: "Studio net" },
  { id: "chic", label: "N&B chic" },
] as const;

const HINTS: Record<FilterId, string> = {
  original: "Sans retouche",
  "peau-douce": "Peau lissée, teint unifié",
  eclat: "Lumière douce et radieuse",
  "teint-dore": "Peau chaude, reflets dorés",
  lumineux: "Ombres relevées, peau éclatante",
  glamour: "Maquillage soirée, regard intense",
  velours: "Fini mat, élégant et doux",
  rose: "Joues rosées, teint frais",
  studio: "Produit net et lumineux",
  chic: "Noir et blanc élégant",
};

export type FilterId = (typeof FILTERS)[number]["id"];
type Intensity = "leger" | "normal" | "fort";

const INTENSITIES: { id: Intensity; label: string }[] = [
  { id: "leger", label: "Léger" },
  { id: "normal", label: "Normal" },
  { id: "fort", label: "Fort" },
];

/** Photo déjà envoyée sur Kuetu Shop (le serveur ne filtre que celles-là). */
export function canFilterPhoto(url: string | null | undefined) {
  if (!url || isVideoUrl(url)) return false;
  // Fichier encore local (pas envoyé) : pas de filtre serveur possible.
  return !/^(file|content|data|blob|ph|assets-library):/i.test(url.trim());
}

function previewUri(
  url: string,
  filter: FilterId,
  intensity: Intensity,
  w: number,
) {
  if (filter === "original") return mediaUrl(url) ?? url;
  const query =
    `url=${encodeURIComponent(url)}&filter=${filter}` +
    `&intensity=${intensity}&w=${w}`;
  return mediaUrl(`/api/media/filter?${query}`) ?? "";
}

export function PhotoFilterSheet({
  open,
  url,
  onClose,
  onApplied,
  extraAction,
  initialFilter = "original",
  title,
}: {
  open: boolean;
  url: string | null;
  onClose: () => void;
  /** Nouvelle photo filtrée (remplace l'originale). */
  onApplied: (nextUrl: string) => void;
  /** Lien optionnel (ex. essayage mannequin). Monter avec `key` = url. */
  extraAction?: { label: string; onPress: () => void };
  /** Filtre présélectionné à l'ouverture (ex. « Améliorer » → studio). */
  initialFilter?: FilterId;
  /** Titre affiché en haut (par défaut celui des filtres). */
  title?: string;
}) {
  const fenetre = useFenetre();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<FilterId>(initialFilter);
  const [intensity, setIntensity] = useState<Intensity>("normal");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);

  if (!url) return null;
  const ready = canFilterPhoto(url);
  const shown = showOriginal ? "original" : filter;
  const bigUri = previewUri(url, shown, intensity, 720);

  async function apply() {
    if (!url || filter === "original") {
      onClose();
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ url?: string }>("/api/media/filter", {
        method: "POST",
        body: JSON.stringify({ url, filter, intensity }),
      });
      if (!res.url) throw new Error("Photo filtrée non reçue");
      onApplied(res.url);
      showToast("Filtre appliqué", "success");
      onClose();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Filtre impossible",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.root, { paddingTop: insets.top + 8 }, fenetre.marge(0)]}>
        <View style={styles.header}>
          <Pressable
            onPress={onClose}
            hitSlop={10}
            accessibilityLabel="Annuler"
            style={styles.headerBtn}
          >
            <Ionicons name="close" size={24} color="#fff" />
          </Pressable>
          <Text style={styles.title}>{title ?? "Filtres beauté"}</Text>
          <Pressable
            onPress={() => void apply()}
            disabled={busy || !ready}
            accessibilityLabel="Appliquer le filtre"
            style={[styles.applyBtn, busy || !ready ? styles.dim : null]}
          >
            {busy ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={styles.applyText}>Appliquer</Text>
            )}
          </Pressable>
        </View>

        <Pressable
          style={styles.stage}
          onPressIn={() => setShowOriginal(true)}
          onPressOut={() => setShowOriginal(false)}
          accessibilityLabel="Maintenir pour voir l'original"
        >
          <Image
            source={{ uri: bigUri }}
            style={StyleSheet.absoluteFill}
            contentFit="contain"
            cachePolicy="memory-disk"
            transition={120}
            onLoadStart={() => setLoading(true)}
            onLoad={() => setLoading(false)}
            onError={() => setLoading(false)}
          />
          {loading ? (
            <View style={styles.stageLoader} pointerEvents="none">
              <ActivityIndicator color="#fff" />
            </View>
          ) : null}
          {filter !== "original" ? (
            <View style={styles.badge} pointerEvents="none">
              <Text style={styles.badgeText}>
                {showOriginal ? "Original" : "Maintenir : avant / après"}
              </Text>
            </View>
          ) : null}
        </Pressable>

        {ready ? (
          <>
            <Text style={styles.hint}>{HINTS[filter]}</Text>
            <View style={styles.intensityRow}>
              {INTENSITIES.map((item) => {
                const active = item.id === intensity;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => setIntensity(item.id)}
                    disabled={filter === "original"}
                    style={[
                      styles.chip,
                      active ? styles.chipActive : null,
                      filter === "original" ? styles.dim : null,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        active ? styles.chipTextActive : null,
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <ScrollView
              horizontal
              style={styles.stripScroll}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.strip}
            >
              {FILTERS.map((item) => {
                const active = item.id === filter;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => setFilter(item.id)}
                    accessibilityLabel={`Filtre ${item.label}`}
                    style={styles.thumbWrap}
                  >
                    <View
                      style={[styles.thumb, active ? styles.thumbActive : null]}
                    >
                      <Image
                        source={{
                          uri: previewUri(url, item.id, "normal", 160),
                        }}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                        cachePolicy="memory-disk"
                      />
                    </View>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.thumbLabel,
                        active ? styles.thumbLabelActive : null,
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </>
        ) : (
          <Text style={styles.wait}>
            Photo en cours d’envoi — réessaie dans un instant.
          </Text>
        )}

        <View style={{ paddingBottom: insets.bottom + 10 }}>
          {extraAction ? (
            <Pressable onPress={extraAction.onPress} style={styles.extra}>
              <Ionicons name="shirt-outline" size={16} color="#ddd" />
              <Text style={styles.extraText}>{extraAction.label}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#07070B" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingBottom: 10,
  },
  headerBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: "#fff", fontSize: 17, fontWeight: "800" },
  applyBtn: {
    minWidth: 96,
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 18,
    backgroundColor: BRAND.orange,
    alignItems: "center",
    justifyContent: "center",
  },
  applyText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  dim: { opacity: 0.45 },
  stage: {
    flex: 1,
    marginHorizontal: 10,
    borderRadius: 16,
    overflow: "hidden",
  },
  stageLoader: {
    position: "absolute",
    top: 12,
    right: 12,
    padding: 6,
    borderRadius: 14,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  badge: {
    position: "absolute",
    bottom: 10,
    alignSelf: "center",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  badgeText: { color: "#fff", fontSize: 11, fontWeight: "700" },
  hint: {
    color: "#bbb",
    textAlign: "center",
    fontSize: 13,
    fontWeight: "600",
    marginTop: 10,
  },
  intensityRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    marginTop: 10,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  chipActive: { backgroundColor: "#fff" },
  chipText: { color: "#ddd", fontWeight: "700", fontSize: 12 },
  chipTextActive: { color: "#000" },
  stripScroll: { flexGrow: 0 },
  strip: { paddingHorizontal: 12, paddingTop: 12, gap: 10 },
  thumbWrap: { width: 68, alignItems: "center" },
  thumb: {
    width: 64,
    height: 84,
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "transparent",
    backgroundColor: "#1a1a22",
  },
  thumbActive: { borderColor: BRAND.orange },
  thumbLabel: { color: "#aaa", fontSize: 11, fontWeight: "600", marginTop: 4 },
  thumbLabelActive: { color: "#fff", fontWeight: "800" },
  wait: { color: "#ccc", textAlign: "center", marginTop: 14, fontSize: 13 },
  extra: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 12,
    paddingVertical: 8,
  },
  extraText: { color: "#ddd", fontSize: 13, fontWeight: "700" },
});
