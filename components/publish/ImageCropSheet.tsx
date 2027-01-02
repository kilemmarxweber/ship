import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import {
  FlipType,
  manipulateAsync,
  SaveFormat,
  type Action,
} from "expo-image-manipulator";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  type GestureResponderEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { Modal } from "@/components/ui/Modal";
import { friendlyError } from "@/src/errors";
import { BRAND } from "@/src/theme";
import { showToast } from "@/src/toast";

/** Formats proposés (largeur / hauteur). null = format d'origine. */
const RATIOS: { id: string; label: string; ratio: number | null }[] = [
  { id: "free", label: "Original", ratio: null },
  { id: "1:1", label: "Carré", ratio: 1 },
  { id: "4:5", label: "4:5", ratio: 4 / 5 },
  { id: "3:4", label: "3:4", ratio: 3 / 4 },
  { id: "9:16", label: "Story", ratio: 9 / 16 },
  { id: "16:9", label: "Paysage", ratio: 16 / 9 },
];

type Source = { uri: string; width: number; height: number };

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value));
}

/**
 * Zone gardée, en pixels de la photo : la plus grande possible au format
 * choisi, décalée le long de l'axe libre (`offset` 0 → 1).
 */
function cropRect(source: Source, ratio: number | null, offset: number) {
  const { width, height } = source;
  if (!ratio) return { x: 0, y: 0, width, height, axis: null };
  if (width / height > ratio) {
    const w = Math.round(height * ratio);
    return {
      x: Math.round((width - w) * offset),
      y: 0,
      width: w,
      height,
      axis: "x" as const,
    };
  }
  const h = Math.round(width / ratio);
  return {
    x: 0,
    y: Math.round((height - h) * offset),
    width,
    height: h,
    axis: "y" as const,
  };
}

/**
 * Recadrer une photo : format (carré, 4:5, story…), cadre à glisser au doigt,
 * rotation 90° et miroir. Le résultat est un nouveau fichier JPEG local que
 * l'écran parent envoie sur le serveur à la place de l'original.
 */
export function ImageCropSheet({
  open,
  uri,
  onClose,
  onApplied,
}: {
  open: boolean;
  /** Photo à recadrer (URL complète ou fichier local). */
  uri: string;
  onClose: () => void;
  /** Photo recadrée (fichier local). Renvoie true si elle a été enregistrée. */
  onApplied: (localUri: string) => Promise<boolean>;
}) {
  const fenetre = useFenetre();
  const insets = useSafeAreaInsets();
  const { width: windowW, height: windowH } = useWindowDimensions();
  const [rotation, setRotation] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [ratioId, setRatioId] = useState("free");
  const [offset, setOffset] = useState(0.5);
  const [source, setSource] = useState<Source | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const ratio = RATIOS.find((row) => row.id === ratioId)?.ratio ?? null;

  // Copie locale tournée / retournée : sert d'aperçu ET de base au recadrage.
  useEffect(() => {
    let cancelled = false;
    const actions: Action[] = [];
    if (rotation) actions.push({ rotate: rotation });
    if (flipped) actions.push({ flip: FlipType.Horizontal });
    manipulateAsync(uri, actions, { compress: 1, format: SaveFormat.JPEG })
      .then((result) => {
        if (cancelled) return;
        setSource({
          uri: result.uri,
          width: result.width,
          height: result.height,
        });
        setFailed(false);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [uri, rotation, flipped]);

  const rect = source ? cropRect(source, ratio, offset) : null;

  // Aperçu : toute la photo, la zone hors cadre est assombrie.
  const maxW = Math.min(windowW - 32, 460);
  const maxH = windowH * 0.5;
  const scale = source
    ? Math.min(maxW / source.width, maxH / source.height)
    : 1;
  const boxW = source ? source.width * scale : maxW;
  const boxH = source ? source.height * scale : maxW;

  // Glisser le cadre le long de l'axe libre (distance parcourable en points).
  const axis = rect?.axis ?? null;
  const travel =
    source && rect
      ? axis === "x"
        ? (source.width - rect.width) * scale
        : axis === "y"
          ? (source.height - rect.height) * scale
          : 0
      : 0;
  const drag = useRef({ x: 0, y: 0, offset: 0.5 });
  const frameTouch = {
    onStartShouldSetResponder: () => axis !== null && travel > 0,
    onMoveShouldSetResponder: () => axis !== null && travel > 0,
    onResponderTerminationRequest: () => false,
    onResponderGrant: (event: GestureResponderEvent) => {
      drag.current = {
        x: event.nativeEvent.pageX,
        y: event.nativeEvent.pageY,
        offset,
      };
    },
    onResponderMove: (event: GestureResponderEvent) => {
      if (!axis || travel <= 0) return;
      const moved =
        axis === "x"
          ? event.nativeEvent.pageX - drag.current.x
          : event.nativeEvent.pageY - drag.current.y;
      setOffset(clamp01(drag.current.offset + moved / travel));
    },
  };

  function pickRatio(id: string) {
    setRatioId(id);
    setOffset(0.5);
  }

  async function apply() {
    if (!source || !rect || busy) return;
    if (!ratio && !rotation && !flipped) {
      onClose();
      return;
    }
    setBusy(true);
    try {
      const result = await manipulateAsync(
        source.uri,
        ratio
          ? [
              {
                crop: {
                  originX: rect.x,
                  originY: rect.y,
                  width: rect.width,
                  height: rect.height,
                },
              },
            ]
          : [],
        { compress: 0.92, format: SaveFormat.JPEG },
      );
      if (await onApplied(result.uri)) onClose();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Recadrage impossible",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  const frame = rect
    ? {
        left: rect.x * scale,
        top: rect.y * scale,
        width: rect.width * scale,
        height: rect.height * scale,
      }
    : null;

  return (
    <Modal
      visible={open}
      animationType="slide"
      transparent
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 14 }, fenetre.feuille]}>
          <View style={styles.header}>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Fermer le recadrage"
            >
              <Ionicons name="close" size={24} color="#fff" />
            </Pressable>
            <Text style={styles.title}>Recadrer</Text>
            <Pressable
              onPress={() => void apply()}
              disabled={!source || busy}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Appliquer le recadrage"
            >
              {busy ? (
                <ActivityIndicator color={BRAND.orange} />
              ) : (
                <Text style={[styles.done, !source && { opacity: 0.4 }]}>
                  OK
                </Text>
              )}
            </Pressable>
          </View>

          <View style={[styles.stage, { height: maxH + 8 }]}>
            {failed ? (
              <Text style={styles.error}>
                Cette photo n’est pas disponible pour le recadrage.
              </Text>
            ) : !source || !frame ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <View style={{ width: boxW, height: boxH }}>
                <Image
                  source={{ uri: source.uri }}
                  style={StyleSheet.absoluteFill}
                  contentFit="fill"
                />
                {/* Zones hors cadre assombries */}
                <View
                  pointerEvents="none"
                  style={[
                    styles.shade,
                    { left: 0, right: 0, top: 0, height: frame.top },
                  ]}
                />
                <View
                  pointerEvents="none"
                  style={[
                    styles.shade,
                    {
                      left: 0,
                      right: 0,
                      top: frame.top + frame.height,
                      bottom: 0,
                    },
                  ]}
                />
                <View
                  pointerEvents="none"
                  style={[
                    styles.shade,
                    {
                      left: 0,
                      top: frame.top,
                      width: frame.left,
                      height: frame.height,
                    },
                  ]}
                />
                <View
                  pointerEvents="none"
                  style={[
                    styles.shade,
                    {
                      left: frame.left + frame.width,
                      right: 0,
                      top: frame.top,
                      height: frame.height,
                    },
                  ]}
                />
                <View
                  {...frameTouch}
                  style={[styles.frame, frame]}
                  accessibilityLabel="Cadre de recadrage, glisse pour le déplacer"
                >
                  <View style={[styles.gridV, { left: "33.33%" }]} />
                  <View style={[styles.gridV, { left: "66.66%" }]} />
                  <View style={[styles.gridH, { top: "33.33%" }]} />
                  <View style={[styles.gridH, { top: "66.66%" }]} />
                </View>
              </View>
            )}
          </View>

          {rect?.axis ? (
            <Text style={styles.hint}>
              Glisse le cadre pour choisir la partie gardée
            </Text>
          ) : null}

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.ratios}
          >
            {RATIOS.map((row) => {
              const on = row.id === ratioId;
              return (
                <Pressable
                  key={row.id}
                  onPress={() => pickRatio(row.id)}
                  style={[styles.ratio, on && styles.ratioOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`Format ${row.label}`}
                >
                  <Text style={[styles.ratioText, on && styles.ratioTextOn]}>
                    {row.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.tools}>
            <Pressable
              onPress={() => {
                setRotation((value) => (value + 90) % 360);
                setOffset(0.5);
              }}
              style={styles.tool}
              accessibilityRole="button"
              accessibilityLabel="Pivoter de 90 degrés"
            >
              <Ionicons name="refresh" size={20} color="#fff" />
              <Text style={styles.toolText}>Pivoter</Text>
            </Pressable>
            <Pressable
              onPress={() => setFlipped((value) => !value)}
              style={[styles.tool, flipped && styles.toolOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: flipped }}
              accessibilityLabel="Effet miroir"
            >
              <Ionicons name="swap-horizontal" size={20} color="#fff" />
              <Text style={styles.toolText}>Miroir</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setRotation(0);
                setFlipped(false);
                pickRatio("free");
              }}
              style={styles.tool}
              accessibilityRole="button"
              accessibilityLabel="Réinitialiser"
            >
              <Ionicons name="arrow-undo" size={20} color="#fff" />
              <Text style={styles.toolText}>Réinitialiser</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  sheet: {
    backgroundColor: "#0B0B10",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 14,
    gap: 12,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
  },
  title: { color: "#fff", fontSize: 17, fontWeight: "800" },
  done: { color: BRAND.orange, fontSize: 16, fontWeight: "900" },
  stage: { alignItems: "center", justifyContent: "center" },
  error: { color: "#F87171", textAlign: "center", paddingHorizontal: 24 },
  shade: { position: "absolute", backgroundColor: "rgba(0,0,0,0.6)" },
  frame: {
    position: "absolute",
    borderWidth: 2,
    borderColor: "#fff",
  },
  gridV: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255,255,255,0.6)",
  },
  gridH: {
    position: "absolute",
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255,255,255,0.6)",
  },
  hint: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 12,
    textAlign: "center",
  },
  ratios: { paddingHorizontal: 16, gap: 8 },
  ratio: {
    minHeight: 38,
    paddingHorizontal: 16,
    borderRadius: 999,
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderColor: "transparent",
  },
  ratioOn: {
    backgroundColor: "rgba(255,102,0,0.18)",
    borderColor: BRAND.orange,
  },
  ratioText: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 13,
    fontWeight: "700",
  },
  ratioTextOn: { color: "#fff" },
  tools: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 12,
    paddingHorizontal: 16,
  },
  tool: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  toolOn: { backgroundColor: "rgba(255,102,0,0.25)" },
  toolText: { color: "#fff", fontSize: 11, fontWeight: "700" },
});
