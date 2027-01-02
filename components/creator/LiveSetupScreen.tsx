/**
 * Avant le live : l'aperçu de la caméra (personne ne le voit), le titre, les
 * articles à montrer, les invités, puis « Lancer le live ».
 */
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Image } from "expo-image";
import { Redirect, router, useLocalSearchParams, type Href } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BagArt } from "@/components/creator/LiveArt";
import { Modal } from "@/components/ui/Modal";
import { api } from "@/src/api";
import { coverOf } from "@/src/media";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { useGrowthLive } from "@/src/growth-live";
import { liveFacing, setLiveFacing } from "@/src/live-facing";
import { setShowcase } from "@/src/live-showcase";
import { goBack, usePageBack } from "@/src/nav/back";
import { useRequireSession } from "@/src/require-session";
import { showToast } from "@/src/toast";
import { useEcran } from "@/src/useEcran";

const INK = "#1A0D03";
const ORANGE = "#FF6B00";
const MAX_PICKS = 20;
const NO_OUTLINE = Platform.select({ web: { outlineStyle: "solid" as const, outlineWidth: 0 }, default: {} });

type Row = { id: string; title: string; images?: string[]; priceCents: number; currency?: string };

export function LiveSetupScreen() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { large } = useEcran();
  const queryClient = useQueryClient();
  const { allowed } = useRequireSession();
  const { shopId: wantedShopId } = useLocalSearchParams<{ shopId?: string }>();
  const { me, shops, canGoLive, activeLive } = useGrowthLive();
  const [permission, requestPermission] = useCameraPermissions();

  const [title, setTitle] = useState("");
  const [allowGuests, setAllowGuests] = useState(false);
  const [pickedShopId, setPickedShopId] = useState<string | null>(null);
  const [picks, setPicks] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [facing, setFacing] = useState(liveFacing);
  /** Le live ouvre la caméra à son tour : l'aperçu la rend d'abord. */
  const [leaving, setLeaving] = useState(false);
  usePageBack(undefined, "/creator" as Href);

  const shop =
    shops.find((row) => row.id === (pickedShopId ?? wantedShopId)) ?? shops[0] ?? null;

  const products = useQuery({
    queryKey: ["live-setup-products", shop?.id],
    enabled: Boolean(shop),
    queryFn: () => api<{ products?: Row[] }>(`/api/products?shopId=${encodeURIComponent(shop!.id)}&limit=40`),
  });
  const rows = products.data?.products ?? [];
  const chosen = picks.flatMap((id) => rows.find((row) => row.id === id) ?? []);

  const canAsk = permission && !permission.granted && permission.canAskAgain;
  useEffect(() => {
    if (canAsk) void requestPermission();
  }, [canAsk, requestPermission]);

  if (allowed && me.data && !canGoLive) return <Redirect href={"/creator" as Href} />;

  function toggle(id: string) {
    setPicks((list) =>
      list.includes(id) ? list.filter((item) => item !== id) : list.length < MAX_PICKS ? [...list, id] : list,
    );
  }

  async function start() {
    const name = title.trim() || "Live shopping";
    if (busy || !shop || name.length < 2) return;
    setBusy(true);
    setLeaving(true);
    try {
      const data = await api<{ live?: { id: string } }>("/api/growth/lives", {
        method: "POST",
        body: JSON.stringify({
          title: name,
          allowGuests,
          shopId: shop.id,
          ...(chosen[0] ? { productId: chosen[0].id } : {}),
          ...(chosen.length ? { productIds: chosen.map((row) => row.id) } : {}),
        }),
      });
      if (!data.live?.id) throw new Error("Live impossible");
      setShowcase(data.live.id, chosen.map((row) => row.id));
      await queryClient.invalidateQueries({ queryKey: ["growth-lives"] });
      router.replace(`/live/${data.live.id}` as Href);
    } catch (cause) {
      setLeaving(false);
      setBusy(false);
      showToast(cause instanceof Error ? friendlyError(cause) : "Live impossible", "error");
    }
  }

  const camera = Boolean(permission?.granted) && !leaving;
  const disabled = busy || !shop || title.trim().length === 1;

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {/* Sans filtre, comme au départ du direct. */}
      {camera ? <CameraView style={StyleSheet.absoluteFill} facing={facing === "user" ? "front" : "back"} /> : null}

      <View style={[styles.top, { paddingTop: insets.top + 10 }]}>
        <Pressable
          onPress={() => goBack("/creator" as Href)}
          style={styles.close}
          accessibilityRole="button"
          accessibilityLabel="Fermer"
        >
          <Ionicons name="close" size={24} color="#fff" />
        </Pressable>
        <View style={styles.preview}>
          <Text style={styles.previewText}>Aperçu, personne ne te voit</Text>
        </View>
        {camera ? (
          <Pressable
            onPress={() => {
              const next = facing === "user" ? "environment" : "user";
              setLiveFacing(next);
              setFacing(next);
            }}
            style={styles.close}
            accessibilityRole="button"
            accessibilityLabel={facing === "user" ? "Passer à la caméra arrière" : "Passer à la caméra avant"}
          >
            <Ionicons name="camera-reverse" size={22} color="#fff" />
          </Pressable>
        ) : (
          <View style={styles.spacer} />
        )}
      </View>

      {/* Tant que la caméra n'est pas autorisée : le dessin, posé sur le panneau. */}
      <View style={styles.stage} pointerEvents="none">
        {camera ? null : (
          <>
            <View style={styles.floor} />
            <View style={styles.art}>
              <BagArt width={Math.min(large ? 340 : 260, width * 0.7, height * 0.32)} />
            </View>
          </>
        )}
      </View>

      <View style={[styles.sheet, { maxHeight: height * 0.68 }]}>
        <ScrollView
          contentContainerStyle={[styles.form, { paddingBottom: Math.max(insets.bottom, 12) }]}
          keyboardShouldPersistTaps="handled"
          bounces={false}
        >
          {permission && !permission.granted && !permission.canAskAgain ? (
            <Text style={styles.hint}>Caméra refusée : autorise-la dans les réglages du téléphone.</Text>
          ) : null}

          {shops.length > 1 || shops.some((row) => row.promo) ? (
            <View style={styles.chips}>
              {shops.map((row) => {
                const on = row.id === shop?.id;
                return (
                  <Pressable
                    key={row.id}
                    onPress={() => {
                      setPickedShopId(row.id);
                      setPicks([]);
                    }}
                    style={[styles.chip, on && styles.chipOn]}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>
                      {row.promo ? `${row.name} · commission` : row.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          <Text style={styles.label}>Titre de ton live</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            maxLength={80}
            placeholder="Ex. Arrivage de sacs"
            placeholderTextColor="#8E8E93"
            accessibilityLabel="Titre de ton live"
            style={styles.input}
          />

          <Pressable
            onPress={() => setPicking(true)}
            style={styles.row}
            accessibilityRole="button"
            accessibilityLabel="Articles à montrer"
          >
            <View style={styles.grow}>
              <Text style={styles.rowTitle}>Articles à montrer</Text>
              <Text style={styles.rowText} numberOfLines={1}>
                {chosen.length
                  ? `${chosen.length} choisi${chosen.length > 1 ? "s" : ""} · ${chosen.map((row) => row.title).join(", ")}`
                  : "Choisis-les dans ton Business"}
              </Text>
            </View>
            <Ionicons name="add" size={30} color="#FF8A3D" />
          </Pressable>

          <View style={styles.row}>
            <View style={styles.grow}>
              <Text style={styles.rowTitle}>Inviter sur scène</Text>
              <Text style={styles.rowText}>Les spectateurs peuvent te rejoindre</Text>
            </View>
            <Switch
              value={allowGuests}
              onValueChange={setAllowGuests}
              accessibilityLabel="Inviter sur scène"
              trackColor={{ false: "#6E6E73", true: ORANGE }}
              thumbColor="#fff"
              {...(Platform.OS === "web" ? { activeThumbColor: "#fff" } : {})}
            />
          </View>

          {activeLive ? (
            <Text style={styles.hint}>
              Tu as déjà un live ouvert : il sera fermé quand tu lances celui-ci.
            </Text>
          ) : null}

          <Pressable
            disabled={disabled}
            onPress={() => void start()}
            style={[styles.go, disabled && styles.goOff]}
            accessibilityRole="button"
          >
            {busy ? (
              <ActivityIndicator color={INK} />
            ) : (
              <>
                <Ionicons name="radio-outline" size={22} color={INK} />
                <Text style={styles.goText}>Lancer le live</Text>
              </>
            )}
          </Pressable>
        </ScrollView>
      </View>

      <Modal visible={picking} transparent animationType="slide" statusBarTranslucent onRequestClose={() => setPicking(false)}>
        <View style={styles.frame}>
          <Pressable style={styles.backdrop} onPress={() => setPicking(false)} accessibilityLabel="Fermer la liste" />
          <View style={[styles.picker, { maxHeight: height * 0.75, paddingBottom: Math.max(insets.bottom, 12) }]}>
            <Text style={styles.pickerTitle}>Articles à montrer</Text>
            <Text style={styles.rowText}>Le premier choisi s’affiche dans le live.</Text>
            <ScrollView contentContainerStyle={styles.list}>
              {products.isLoading ? (
                <ActivityIndicator color={ORANGE} />
              ) : products.isError ? (
                <Text style={styles.hint}>{friendlyError(products.error, "Articles indisponibles")}</Text>
              ) : !rows.length ? (
                <Text style={styles.hint}>Aucun article en vente pour l’instant.</Text>
              ) : (
                rows.map((row) => {
                  const rank = picks.indexOf(row.id);
                  const thumb = coverOf(row.images);
                  return (
                    <Pressable
                      key={row.id}
                      onPress={() => toggle(row.id)}
                      style={styles.item}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: rank >= 0 }}
                      accessibilityLabel={row.title}
                    >
                      <Image source={thumb ? { uri: thumb } : undefined} style={styles.thumb} contentFit="cover" />
                      <View style={styles.grow}>
                        <Text style={styles.rowTitle} numberOfLines={2}>
                          {row.title}
                        </Text>
                        <Text style={styles.price}>{formatMoney(row.priceCents, row.currency)}</Text>
                      </View>
                      <View style={[styles.mark, rank >= 0 && styles.markOn]}>
                        {rank >= 0 ? <Text style={styles.markText}>{rank + 1}</Text> : null}
                      </View>
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
            <Pressable onPress={() => setPicking(false)} style={styles.go} accessibilityRole="button">
              <Text style={styles.goText}>Terminé</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#FFD0A6" },
  stage: { flex: 1, minHeight: 0, justifyContent: "flex-end", alignItems: "center" },
  // Le sol passe sous les coins ronds du panneau.
  floor: { position: "absolute", left: 0, right: 0, bottom: -30, height: 84, backgroundColor: ORANGE },
  art: { marginBottom: 22 },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingHorizontal: 12 },
  close: { width: 44, height: 44, borderRadius: 22, backgroundColor: INK, alignItems: "center", justifyContent: "center" },
  spacer: { width: 44, height: 44 },
  preview: { flexShrink: 1, borderRadius: 999, backgroundColor: INK, paddingHorizontal: 14, paddingVertical: 9 },
  previewText: { color: "#fff", fontSize: 12, fontWeight: "700", textAlign: "center", paddingHorizontal: 2 },
  sheet: {
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
    backgroundColor: "#121212",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: "hidden",
  },
  form: { padding: 12, paddingTop: 18, gap: 10 },
  hint: { color: "#BDBDC2", fontSize: 13, lineHeight: 18 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { maxWidth: "100%", borderRadius: 999, borderWidth: 1, borderColor: "#3A3A3C", paddingHorizontal: 14, paddingVertical: 8 },
  chipOn: { backgroundColor: "#FFD0A6", borderColor: "#FFD0A6" },
  chipText: { color: "#fff", fontSize: 12, fontWeight: "800" },
  chipTextOn: { color: INK },
  label: { alignSelf: "stretch", color: "#fff", fontSize: 13, fontWeight: "700", paddingHorizontal: 2 },
  input: {
    minHeight: 50,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#6E6E73",
    backgroundColor: "#000",
    color: "#fff",
    paddingHorizontal: 16,
    fontSize: 15,
    ...NO_OUTLINE,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 58, borderRadius: 16, backgroundColor: "#232325", paddingHorizontal: 14, paddingVertical: 8 },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { color: "#fff", fontSize: 14, fontWeight: "800" },
  rowText: { color: "#BDBDC2", fontSize: 12, lineHeight: 17 },
  go: { minHeight: 54, borderRadius: 999, backgroundColor: ORANGE, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 18, marginTop: 2 },
  goOff: { opacity: 0.5 },
  goText: { color: INK, fontSize: 16, fontWeight: "800", textAlign: "center", paddingHorizontal: 2 },
  frame: { flex: 1, justifyContent: "flex-end" },
  backdrop: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: "rgba(0,0,0,0.6)" },
  picker: { width: "100%", maxWidth: 640, alignSelf: "center", backgroundColor: "#121212", borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 14, gap: 8 },
  pickerTitle: { color: "#fff", fontSize: 18, fontWeight: "800" },
  list: { gap: 8, paddingVertical: 6 },
  item: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 14, backgroundColor: "#232325", padding: 8 },
  thumb: { width: 52, height: 52, borderRadius: 10, backgroundColor: "#3A3A3C" },
  price: { color: "#00C853", fontSize: 13, fontWeight: "800" },
  mark: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: "#6E6E73", alignItems: "center", justifyContent: "center" },
  markOn: { backgroundColor: ORANGE, borderColor: ORANGE },
  markText: { color: INK, fontSize: 13, fontWeight: "800" },
});
