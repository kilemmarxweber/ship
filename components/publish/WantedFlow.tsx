import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import type { Href } from "expo-router";
import { useMemo, useRef, useState, type ComponentRef } from "react";
import {
    ActivityIndicator,
    Alert,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";

import { ParcelMap } from "@/components/orders/ParcelMap";
import { CityPicker } from "@/components/ui/CityPicker";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { MediaStrip } from "@/components/publish/MediaStrip";
import { useWantedTheme } from "@/components/wanted/wanted-theme";
import { api, mediaUrl } from "@/src/api";
import {
    geoErrorCode,
    getDeviceCoords,
    openAppPermissionSettings,
    openDeviceLocationSettings,
} from "@/src/geo";
import { NO_CITY, reverseGeo, searchKey, useCities, type CityChoice } from "@/src/cities";
import { useChanged, useGuardedClose } from "@/src/nav/back";
import { priceToCents, sanitizePriceInput } from "@/src/product-options";
import { categories, categoryLabel } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import {
    WANTED_FEED_KEY,
    WANTED_MARKET_KEY,
    wantedDetailKey,
    type WantedListItem,
} from "@/src/wanted";
import { friendlyError } from "@/src/errors";

type Condition = "NEW_SHOP" | "USED" | "";
type Draft = {
  key: string;
  title: string;
  description: string;
  images: string[];
  category: string;
  budget: string;
  quantity: string;
  condition: Condition;
  busy: boolean;
};

const STEPS = ["Besoin", "Budget", "Lieu"];
const STEP_INFO = [
  { icon: "create-outline", text: "Article et photos" },
  { icon: "pricetags-outline", text: "État et prix" },
  { icon: "location-outline", text: "Ville et commune" },
] as const;
const CONDITIONS = [
  { value: "NEW_SHOP", icon: "storefront-outline", title: "Neuf", text: "En magasin" },
  { value: "USED", icon: "refresh-outline", title: "Occasion", text: "Déjà utilisé" },
] as const;

function emptyDraft(): Draft {
  return {
    key: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    title: "",
    description: "",
    images: [],
    category: "Tech",
    budget: "",
    quantity: "",
    condition: "",
    busy: false,
  };
}

/** Comme le serveur (WANTED_QUANTITY_MAX). */
const QUANTITY_MAX = 999;

function draftOf(edit: WantedListItem): Draft {
  return {
    key: edit.id,
    title: edit.title,
    description: edit.description ?? "",
    images: edit.images,
    category: edit.category,
    budget: String(edit.budgetCents / 100),
    quantity: edit.quantity ? String(edit.quantity) : "",
    condition: edit.condition,
    busy: false,
  };
}

export function WantedFlow({
  onBack,
  edit,
  initialText,
}: {
  onBack: () => void;
  /** Phrase déjà tapée ailleurs : reprise comme titre, ou comme détails si longue. */
  initialText?: string;
  /** Demande à corriger, tant qu'aucun vendeur n'a répondu. */
  edit?: WantedListItem;
}) {
  const c = useColors();
  const { T } = useWantedTheme();
  const styles = useMemo(() => makeWantedStyles(T), [T]);
  const queryClient = useQueryClient();
  const [products, setProducts] = useState<Draft[]>(() => {
    if (edit) return [draftOf(edit)];
    const text = initialText?.trim() ?? "";
    return [{ ...emptyDraft(), ...(text.length > 80 ? { description: text } : { title: text }) }];
  });
  const { data: geo } = useCities();
  const [pickedCity, setCity] = useState<CityChoice | null>(null);
  // La demande ne garde que le nom de la ville : on retrouve son identifiant.
  const city: CityChoice =
    pickedCity ??
    (edit?.city
      ? {
          id: geo?.cities.find((row) => searchKey(row.name) === searchKey(edit.city!))?.id ?? null,
          name: edit.city,
        }
      : NO_CITY);
  const [commune, setCommune] = useState(edit?.commune ?? "");
  const [quartier, setQuartier] = useState(edit?.quartier ?? "");
  const [avenue, setAvenue] = useState(edit?.avenue ?? "");
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [step, setStep] = useState(0);
  const [focus, setFocus] = useState("");
  const changed = useChanged([products, pickedCity, commune, quartier, avenue], edit?.id ?? "");
  const leave = useGuardedClose(onBack, {
    dirty: edit
      ? changed
      : products.some((row) => row.title.trim() || row.description.trim() || row.images.length || row.budget),
    busy: loading,
  });
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [accuracyM, setAccuracyM] = useState<number | null>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  function revealPublish() {
    requestAnimationFrame(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    });
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 320);
  }

  async function captureGps() {
    if (locating) return;
    revealPublish();
    setLocating(true);
    try {
      const position = await getDeviceCoords();
      const nextLat = position.latitude;
      const nextLng = position.longitude;
      setLat(nextLat);
      setLng(nextLng);
      setAccuracyM(position.accuracy);
      revealPublish();
      try {
        const geo = await reverseGeo(nextLat, nextLng);
        if (geo.city.name) setCity(geo.city);
        if (geo.commune) setCommune(geo.commune);
        if (geo.quartier) setQuartier(geo.quartier);
        if (geo.avenue) setAvenue(geo.avenue);
        showToast("Point GPS enregistré", "success");
      } catch {
        showToast(
          "Position GPS OK — complète commune / quartier à la main",
          "info",
        );
      }
    } catch (cause) {
      const code = geoErrorCode(cause);
      if (code === "permission") {
        Alert.alert(
          "Autorisation requise",
          "Kuetu Shop n’a pas encore l’accès à ta position. Autorise la localisation pour cette application.",
          [
            { text: "Plus tard", style: "cancel" },
            {
              text: "Autoriser dans Réglages",
              onPress: () => void openAppPermissionSettings(),
            },
          ],
        );
      } else if (code === "services") {
        Alert.alert(
          "Localisation désactivée",
          "Le GPS du téléphone est éteint. Active-le puis appuie encore sur Ma position.",
          [
            { text: "Plus tard", style: "cancel" },
            {
              text: "Ouvrir la localisation",
              onPress: () => void openDeviceLocationSettings(),
            },
          ],
        );
      } else {
        showToast(
          "Position introuvable. Réessaie dans quelques secondes.",
          "error",
        );
      }
    } finally {
      setLocating(false);
      revealPublish();
    }
  }

  function patch(key: string, next: Partial<Draft>) {
    setProducts((current) =>
      current.map((item) => (item.key === key ? { ...item, ...next } : item)),
    );
  }

  function nextStep() {
    const item = products[0];
    if (!item) return;
    if (step === 0 && item.title.trim().length < 2) {
      showToast("Indique ce que tu recherches", "error");
      return;
    }
    if (step === 1) {
      if (!item.condition) {
        showToast("Choisis l’état souhaité", "error");
        return;
      }
      if (priceToCents(item.budget) < 100) {
        showToast("Indique un budget minimum de 1 $", "error");
        return;
      }
    }
    setStep((value) => Math.min(2, value + 1));
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  async function submit() {
    if (loading) return;
    const items: {
      title: string;
      description: string | null;
      images: string[];
      category: string;
      budgetCents: number;
      quantity: number | null;
      condition: "NEW_SHOP" | "USED";
    }[] = [];
    for (let i = 0; i < products.length; i += 1) {
      const item = products[i];
      const budgetCents = priceToCents(item.budget);
      if (item.title.trim().length < 2) {
        showToast(`Produit ${i + 1} : indique un titre`, "error");
        return;
      }
      if (!item.condition) {
        showToast(`Produit ${i + 1} : neuf / magasin ou occasion`, "error");
        return;
      }
      if (budgetCents < 100) {
        showToast(`Produit ${i + 1} : budget minimum 1 $`, "error");
        return;
      }
      items.push({
        title: item.title.trim(),
        description: item.description.trim() || null,
        images: item.images,
        category: item.category,
        budgetCents,
        quantity: Number(item.quantity) || null,
        condition: item.condition,
      });
    }
    if (!city.name) {
      showToast("Choisis ta ville", "error");
      return;
    }
    const place = {
      city: city.name,
      commune: commune.trim() || null,
      quartier: quartier.trim() || null,
      avenue: avenue.trim() || null,
    };
    setLoading(true);
    try {
      if (edit) {
        await api(`/api/wanted/${edit.id}`, {
          method: "PATCH",
          body: JSON.stringify({ ...items[0], ...place }),
        });
        await queryClient.invalidateQueries({ queryKey: wantedDetailKey(edit.id) });
        void queryClient.invalidateQueries({ queryKey: WANTED_FEED_KEY });
        void queryClient.invalidateQueries({ queryKey: WANTED_MARKET_KEY });
        showToast("Demande modifiée", "success");
        onBack();
        return;
      }
      const data = await api<{
        request?: { id: string };
        requests?: { id: string }[];
      }>("/api/wanted", {
        method: "POST",
        body: JSON.stringify({ items, ...place }),
      });
      const first = data.request ?? data.requests?.[0];
      if (!first) {
        showToast("Publication impossible", "error");
        return;
      }
      void queryClient.invalidateQueries({ queryKey: WANTED_MARKET_KEY });
      await queryClient.invalidateQueries({ queryKey: WANTED_FEED_KEY });
      const n = data.requests?.length ?? 1;
      const cover = items[0]?.images?.[0] ?? null;
      setProducts([emptyDraft()]);
      setCity(NO_CITY);
      setCommune("");
      setQuartier("");
      setAvenue("");
      setLat(null);
      setLng(null);
      setAccuracyM(null);
      setStep(0);
      showToast(
        n > 1
          ? `${n} demandes publiées — touche pour voir`
          : "Demande publiée — touche pour voir",
        "success",
        {
          href: `/wanted/${first.id}` as Href,
          image: cover,
          label: "Voir la demande",
        },
      );
      onBack();
    } catch (cause) {
      showToast(
        cause instanceof Error
          ? friendlyError(cause)
          : edit
            ? "Modification impossible"
            : "Publication impossible",
        "error",
      );
    } finally {
      setLoading(false);
    }
  }

  const item = products[0] ?? emptyDraft();

  // Le champ en cours de saisie est entouré d'orange.
  const watch = (name: string) => ({
    onFocus: () => setFocus(name),
    onBlur: () => setFocus((current) => (current === name ? "" : current)),
  });
  const place = [commune.trim(), city.name].filter(Boolean).join(", ");
  const cover = item.images[0];

  return (
    <ScrollView
      ref={scrollRef}
      contentContainerStyle={styles.wrap}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <IconBackButton color={T.text} onPress={step > 0 ? () => setStep(step - 1) : leave} />
        <Text style={styles.title}>{edit ? "Modifier ma demande" : "Je cherche"}</Text>
        <View style={styles.headerSpace} />
      </View>

      <View style={styles.stepper}>
        {STEPS.map((label, index) => {
          const current = index === step;
          const done = index < step;
          return (
            <Pressable
              key={label}
              style={styles.stepItem}
              disabled={!done}
              onPress={() => setStep(index)}
              accessibilityRole="button"
              accessibilityLabel={`Étape ${index + 1} : ${label}`}
              accessibilityState={{ selected: current, disabled: !done }}
            >
              <View style={[styles.stepIcon, current && styles.stepIconOn]}>
                <Ionicons
                  name={STEP_INFO[index].icon}
                  size={18}
                  color={current ? "#fff" : T.orange}
                />
                <View style={[styles.stepNum, done && styles.stepNumDone]}>
                  {done ? (
                    <Ionicons name="checkmark" size={11} color="#04281c" />
                  ) : (
                    <Text style={styles.stepNumText}>{index + 1}</Text>
                  )}
                </View>
              </View>
              <Text style={[styles.stepTitle, !current && !done && styles.stepTitleOff]}>
                {label}
              </Text>
              <Text style={styles.stepText} numberOfLines={2}>
                {STEP_INFO[index].text}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {step === 0 ? (
        <Animated.View entering={FadeInDown.springify()} style={styles.card}>
          <Text style={styles.cardTitle}>Que recherches-tu ?</Text>
          <View style={[styles.field, focus === "title" && styles.focused]}>
            <Ionicons name="search" size={18} color={T.orange} />
            <TextInput
              value={item.title}
              onChangeText={(title) => patch(item.key, { title })}
              placeholder="Ex. Robe wax taille M, iPhone 13…"
              placeholderTextColor={T.muted}
              style={styles.fieldInput}
              autoFocus={!edit}
              {...watch("title")}
              autoCorrect={false}
              returnKeyType="next"
              onSubmitEditing={nextStep}
            />
          </View>
          <Text style={styles.label}>Photos (facultatif)</Text>
          <MediaStrip
            compact
            urls={item.images}
            onChange={(images) => patch(item.key, { images })}
            max={8}
            kind="images"
            busy={item.busy}
            setBusy={(busy) => patch(item.key, { busy })}
          />
          <Text style={styles.label}>Détails (facultatif)</Text>
          <TextInput
            value={item.description}
            onChangeText={(description) => patch(item.key, { description })}
            placeholder="Modèle, couleur, taille…"
            placeholderTextColor={T.muted}
            style={[styles.input, styles.area, focus === "details" && styles.focused]}
            multiline
            {...watch("details")}
          />
          <Text style={styles.hint}>
            Un titre précis et une photo aident les vendeurs à répondre vite.
          </Text>
        </Animated.View>
      ) : null}

      {step === 1 ? (
        <Animated.View entering={FadeInDown.springify()} style={styles.card}>
          <Text style={styles.cardTitle}>Budget et préférences</Text>
          <Text style={styles.label}>Catégorie</Text>
          <View style={styles.rowWrap}>
            {categories.map((cat) => {
              const on = item.category === cat;
              return (
                <Pressable
                  key={cat}
                  onPress={() => patch(item.key, { category: cat })}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={[styles.chip, on && styles.selected]}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{categoryLabel(cat)}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.label}>État souhaité</Text>
          <View style={styles.pair}>
            {CONDITIONS.map((choice) => {
              const on = item.condition === choice.value;
              return (
                <Pressable
                  key={choice.value}
                  onPress={() => patch(item.key, { condition: choice.value })}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={[styles.cond, on && styles.selected]}
                >
                  <Ionicons name={choice.icon} size={20} color={on ? T.orange : T.muted} />
                  <View style={styles.fill}>
                    <Text style={styles.condTitle}>{choice.title}</Text>
                    <Text style={styles.condText}>{choice.text}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.label}>Ton budget maximum</Text>
          <View style={[styles.field, focus === "budget" && styles.focused]}>
            <Text style={styles.currency}>$</Text>
            <TextInput
              value={item.budget}
              onChangeText={(budget) =>
                patch(item.key, { budget: sanitizePriceInput(budget) })
              }
              placeholder="Budget max"
              placeholderTextColor={T.muted}
              keyboardType="decimal-pad"
              {...watch("budget")}
              accessibilityLabel="Budget maximum en dollars"
              style={[styles.fieldInput, styles.budget]}
            />
            <Text style={styles.unit}>USD</Text>
          </View>
          <Text style={styles.label}>Quantité (facultatif)</Text>
          <TextInput
            value={item.quantity}
            onChangeText={(text) => {
              const digits = text.replace(/\D/g, "").replace(/^0+/, "");
              patch(item.key, {
                quantity: Number(digits) > QUANTITY_MAX ? String(QUANTITY_MAX) : digits,
              });
            }}
            placeholder="Ex. 2"
            placeholderTextColor={T.muted}
            keyboardType="number-pad"
            accessibilityLabel="Quantité"
            style={[styles.input, focus === "quantity" && styles.focused]}
            {...watch("quantity")}
          />
          <View style={styles.reassure}>
            <Ionicons name="shield-checkmark" size={16} color={T.activeFg} />
            <Text style={styles.reassureText}>
              Les vendeurs voient ton besoin et ton budget. Ton numéro n’est
              partagé qu’avec le vendeur dont tu acceptes l’offre, pour la
              livraison.
            </Text>
          </View>
        </Animated.View>
      ) : null}

      {step === 2 ? (
        <Animated.View entering={FadeInDown.springify()} style={styles.card}>
          <Text style={styles.cardTitle}>Où recevoir les offres ?</Text>
          <Text style={styles.hint}>
            La ville et la commune suffisent. Le GPS reste facultatif.
          </Text>
          <Pressable
            style={styles.gpsBtn}
            onPress={() => void captureGps()}
            disabled={locating}
          >
            {locating ? (
              <ActivityIndicator color={T.orange} />
            ) : (
              <Ionicons name="locate" size={18} color={T.orange} />
            )}
            <Text style={styles.gpsText} numberOfLines={1}>
              {locating ? "Localisation…" : "Utiliser ma position"}
            </Text>
          </Pressable>

          {lat != null && lng != null ? (
            <View style={styles.pointBox}>
              <ParcelMap
                mode="pin"
                courier={null}
                destination={{ lat, lng }}
                label={
                  accuracyM != null
                    ? `Tu es ici · ~${Math.round(accuracyM)} m`
                    : "Tu es ici"
                }
              />
              <Text style={styles.hint}>
                Position enregistrée
                {accuracyM != null
                  ? ` · précision ~${Math.round(accuracyM)} m`
                  : ""}
              </Text>
            </View>
          ) : null}

          <CityPicker
            palette={{ ...c, fieldBg: T.cardSoft, fieldBorder: T.border }}
            value={city}
            onChange={(next) => {
              setCity(next);
              setCommune("");
              setQuartier("");
              setAvenue("");
            }}
          />
          <TextInput
            value={commune}
            onChangeText={setCommune}
            placeholder="Commune"
            placeholderTextColor={T.muted}
            style={[styles.input, focus === "commune" && styles.focused]}
            {...watch("commune")}
          />
          <View style={styles.pair}>
            <TextInput
              value={quartier}
              onChangeText={setQuartier}
              placeholder="Quartier"
              placeholderTextColor={T.muted}
              style={[styles.input, styles.fill, focus === "quartier" && styles.focused]}
              {...watch("quartier")}
            />
            <TextInput
              value={avenue}
              onChangeText={setAvenue}
              placeholder="Avenue"
              placeholderTextColor={T.muted}
              style={[styles.input, styles.fill, focus === "avenue" && styles.focused]}
              {...watch("avenue")}
            />
          </View>
          <Text style={styles.hint}>Quartier et avenue sont facultatifs.</Text>
        </Animated.View>
      ) : null}

      {step === 2 ? (
        <View style={styles.summary}>
          {cover ? (
            <Image
              source={{ uri: mediaUrl(cover) ?? cover }}
              style={styles.summaryCover}
              contentFit="cover"
            />
          ) : (
            <View style={[styles.summaryCover, styles.summaryIcon]}>
              <Ionicons name="search" size={20} color={T.orange} />
            </View>
          )}
          <View style={styles.fill}>
            <Text style={styles.summaryTitle} numberOfLines={1}>
              {item.title}
            </Text>
            <Text style={styles.summaryMeta} numberOfLines={1}>
              {item.condition === "USED" ? "Occasion" : "Neuf / magasin"} · max{" "}
              {item.budget || "—"} USD · {categoryLabel(item.category)}
              {item.quantity ? ` · Qté ${item.quantity}` : ""}
            </Text>
            <Text style={styles.summaryMeta} numberOfLines={1}>
              {place || "Lieu à préciser"}
            </Text>
          </View>
        </View>
      ) : null}

      <Pressable
        style={[styles.footer, loading && { opacity: 0.7 }]}
        disabled={loading}
        onPress={step < 2 ? nextStep : () => void submit()}
        accessibilityRole="button"
      >
        <LinearGradient
          colors={["#FF6A1F", "#E64A12"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.cta}
        >
          {loading ? <ActivityIndicator color="#fff" /> : null}
          <Text style={styles.ctaText}>
            {step < 2
              ? "Continuer"
              : edit
                ? loading
                  ? "Enregistrement…"
                  : "Enregistrer"
                : loading
                  ? "Publication…"
                  : "Publier la demande"}
          </Text>
          {step < 2 ? <Ionicons name="arrow-forward" size={18} color="#fff" /> : null}
        </LinearGradient>
      </Pressable>
    </ScrollView>
  );
}

// Web : le cadre du navigateur doublait la bordure orange du champ.
const NO_OUTLINE = Platform.select({
  web: { outlineStyle: "solid" as const, outlineWidth: 0 },
  default: {},
});

function makeWantedStyles(T: ReturnType<typeof useWantedTheme>["T"]) {
  return StyleSheet.create({
    wrap: { flexGrow: 1, gap: 12, paddingBottom: 4 },
    fill: { flex: 1, minWidth: 0 },
    header: { flexDirection: "row", alignItems: "center", marginTop: -6 },
    title: { flex: 1, color: T.text, fontSize: 18, fontWeight: "800", textAlign: "center" },
    headerSpace: { width: 34 },
    stepper: {
      flexDirection: "row",
      gap: 8,
      backgroundColor: T.card,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: T.border,
      padding: 12,
    },
    stepItem: { flex: 1, alignItems: "center", gap: 3 },
    stepIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: "rgba(255,90,31,0.14)",
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 2,
    },
    stepIconOn: { backgroundColor: T.orange },
    stepNum: {
      position: "absolute",
      top: -3,
      right: -3,
      width: 17,
      height: 17,
      borderRadius: 9,
      backgroundColor: T.orange,
      borderWidth: 1.5,
      borderColor: T.card,
      alignItems: "center",
      justifyContent: "center",
    },
    stepNumDone: { backgroundColor: "#00D6A5" },
    stepNumText: { color: "#fff", fontSize: 9, fontWeight: "900" },
    stepTitle: { color: T.text, fontSize: 12.5, fontWeight: "800", textAlign: "center" },
    stepTitleOff: { color: T.muted },
    stepText: { color: T.muted, fontSize: 11, lineHeight: 14, textAlign: "center" },
    card: {
      backgroundColor: T.card,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: T.border,
      padding: 14,
      gap: 10,
    },
    cardTitle: { color: T.text, fontSize: 17, fontWeight: "800" },
    label: { color: T.muted, fontSize: 12, fontWeight: "700", marginTop: 2 },
    hint: { color: T.muted, fontSize: 12, lineHeight: 17 },
    field: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 52,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: T.border,
      backgroundColor: T.cardSoft,
      paddingHorizontal: 14,
    },
    fieldInput: {
      flex: 1,
      minWidth: 0,
      color: T.text,
      fontSize: 15,
      fontWeight: "600",
      paddingVertical: 12,
      ...NO_OUTLINE,
    },
    currency: { color: T.orange, fontSize: 22, fontWeight: "800" },
    budget: { fontSize: 22, fontWeight: "800" },
    unit: { color: T.muted, fontSize: 12, fontWeight: "800" },
    input: {
      minHeight: 48,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: T.border,
      backgroundColor: T.cardSoft,
      color: T.text,
      paddingHorizontal: 14,
      paddingVertical: 12,
      ...NO_OUTLINE,
    },
    focused: { borderColor: T.orange },
    area: { minHeight: 72, textAlignVertical: "top" },
    rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: {
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 999,
      backgroundColor: T.cardSoft,
      borderWidth: 1,
      borderColor: T.border,
    },
    chipText: { color: T.muted, fontWeight: "700", fontSize: 12 },
    chipTextOn: { color: T.text, fontWeight: "800" },
    selected: { backgroundColor: "rgba(255,90,31,0.16)", borderColor: T.orange },
    pair: { flexDirection: "row", gap: 8 },
    cond: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: T.border,
      backgroundColor: T.cardSoft,
      padding: 12,
    },
    condTitle: { color: T.text, fontSize: 13.5, fontWeight: "800" },
    condText: { color: T.muted, fontSize: 11 },
    reassure: {
      flexDirection: "row",
      gap: 8,
      alignItems: "flex-start",
      padding: 10,
      borderRadius: 14,
      backgroundColor: T.activeBg,
    },
    reassureText: { flex: 1, color: T.text, fontSize: 12, lineHeight: 17 },
    gpsBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      minHeight: 48,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: T.orange,
      backgroundColor: "rgba(255,90,31,0.14)",
      paddingHorizontal: 10,
    },
    gpsText: { color: T.text, fontWeight: "800", flexShrink: 0 },
    pointBox: { gap: 8 },
    summary: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      backgroundColor: T.card,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: T.border,
      padding: 12,
    },
    summaryCover: { width: 56, height: 56, borderRadius: 14 },
    summaryIcon: {
      backgroundColor: "rgba(255,90,31,0.14)",
      alignItems: "center",
      justifyContent: "center",
    },
    summaryTitle: { color: T.text, fontSize: 14.5, fontWeight: "800" },
    summaryMeta: { color: T.muted, fontSize: 12, marginTop: 2 },
    footer: { marginTop: "auto" },
    cta: {
      minHeight: 52,
      borderRadius: 999,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
    },
    ctaText: { color: "#fff", fontSize: 16, fontWeight: "800" },
  });
}
