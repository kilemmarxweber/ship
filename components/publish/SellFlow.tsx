import { Ionicons } from "@expo/vector-icons";
import { useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, { FadeInRight } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ArticleProcessingSheet } from "@/components/publish/ArticleProcessingSheet";
import { ArticleStudio } from "@/components/publish/ArticleStudio";
import { uploadLocalSoundtrack } from "@/components/publish/MusicStudio";
import { MyStorySheet } from "@/components/publish/MyStorySheet";
import { ProductMeasuresFields } from "@/components/publish/ProductMeasuresFields";
import { ColorSwatch } from "@/components/ui/ColorSwatch";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { ShipButton } from "@/components/ui/ShipButton";
import { api, isVideoUrl } from "@/src/api";
import { goBack, useGuardedClose, usePageBack } from "@/src/nav/back";
import {
  cancelDraftMix,
  DEFAULT_VIDEO_MIX,
  draftMixKey,
  isVideoOnlyMedia,
  startDraftMix,
  type VideoMixSettings,
} from "@/src/video-mix";
import { formatMoney } from "@/src/format";
import { buildMontage, legacyMotions } from "@/src/montage/build";
import { resolveVideo, type VideoChoice } from "@/src/montage/choice";
import {
  cancelRender,
  newDraftKey,
  renderKey,
  startRender,
  type MediaJobView,
} from "@/src/montage/render";
import { kvSet } from "@/src/offline/db";
import { feedQueryKey } from "@/src/offline/keys";
import {
  APP_CURRENCIES,
  CLOTHING_SIZES,
  PRESET_COLORS,
  priceToCents,
  sanitizePriceInput,
  SHOE_SIZES,
  type AppCurrency,
} from "@/src/product-options";
import {
  formatMeasures,
  measuresError,
  pickMeasures,
  type ProductMeasures,
} from "@/src/product-measures";
import { useSession } from "@/src/session";
import {
  LOCAL_SOUNDTRACK_ID,
  normalizeMotions,
  type LocalSoundtrackClip,
} from "@/src/soundtrack";
import {
  categories,
  categoryLabel,
  categoryLooks,
  colors,
  HAIRLINE,
  type ThemeColors,
} from "@/src/theme";
import { useCities } from "@/src/cities";
import { showToast } from "@/src/toast";
import type { FeedPage, Product } from "@/src/types";
import { useColors } from "@/src/use-colors";
import { friendlyError } from "@/src/errors";

export type SellShop = {
  id: string;
  name: string;
  cityId?: string | null;
  currency?: string;
  logoUrl?: string | null;
};

/** Pause de frappe avant de poser d'avance le titre et le prix sur la vidéo. */
const TEXT_RENDER_DELAY_MS = 1_200;

export function SellFlow({
  shops,
  initialShopId,
  onBack,
  onNeedShop,
}: {
  shops: SellShop[];
  initialShopId?: string;
  onBack: () => void;
  onNeedShop: () => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeSellStyles(c), [c]);
  const queryClient = useQueryClient();
  const token = useSession((state) => state.token);
  const [step, setStep] = useState(1);
  const [shopId, setShopId] = useState(
    shops.some((shop) => shop.id === initialShopId)
      ? initialShopId!
      : (shops[0]?.id ?? ""),
  );
  const [images, setImages] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState<AppCurrency>(
    ((shops.find((shop) => shop.id === initialShopId) ?? shops[0])?.currency as AppCurrency) || "USD",
  );
  const [quantity, setQuantity] = useState("1");
  const [category, setCategory] = useState("");
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [extraCategories, setExtraCategories] = useState<string[]>([]);
  const categoryTouched = useRef(false);
  const [description, setDescription] = useState("");
  const [pickedColors, setPickedColors] = useState<string[]>([]);
  const [pickedSizes, setPickedSizes] = useState<string[]>([]);
  const [measures, setMeasures] = useState<ProductMeasures>({});
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mediaBusy, setMediaBusy] = useState(false);
  const leave = useGuardedClose(onBack, {
    dirty: Boolean(images.length || title.trim() || price || description.trim()),
    busy,
  });
  // Étape 1 : la flèche est dans le studio ; ensuite, `IconBackButton`.
  usePageBack(step === 1 ? leave : undefined, "/publish");
  const [publishProgress, setPublishProgress] = useState(0);
  const [soundtrackId, setSoundtrackId] = useState<string | null>(null);
  const [soundtrackStartMs, setSoundtrackStartMs] = useState(0);
  /** Musique mixée dans la vidéo (articles « vidéo seulement »). */
  const [videoMix, setVideoMix] = useState<VideoMixSettings | null>(null);
  const [localClip, setLocalClip] = useState<LocalSoundtrackClip | null>(null);
  const [imageMotions, setImageMotions] = useState<string[]>([]);
  const [storyOpen, setStoryOpen] = useState(false);
  /** Vidéo à partir des photos : aucune tant qu’un modèle n’est pas choisi. */
  const [videoChoice, setVideoChoice] = useState<VideoChoice | null>(null);
  /** Brouillon auquel le rendu MP4 est rattaché avant la publication. */
  const draftKeyRef = useRef<string | null>(null);
  /** Rendu MP4 lancé au « Suivant » (clé locale : modèle, photos, son). */
  const renderRef = useRef<{
    key: string;
    job: MediaJobView;
    sound: { id: string | null; startMs: number };
  } | null>(null);
  /** Rendu de base lancé (sa clé) : la passe des textes peut partir d'avance. */
  const [startedRender, setStartedRender] = useState<string | null>(null);
  /** Dernière passe des textes demandée d'avance (titre, prix, devise). */
  const textKeyRef = useRef<string | null>(null);
  /** Mixage musique + vidéo lancé d'avance au « Suivant » (clé locale). */
  const mixRef = useRef<string | null>(null);
  /** Dernière clé de mixage connue (lue après les appels réseau). */
  const liveMixKeyRef = useRef<string | null>(null);
  /** Son importé déjà envoyé (pas de double envoi au « Suivant » puis à la publication). */
  const clipUploadRef = useRef<{ key: string; id: string } | null>(null);
  /** Dernière clé de rendu connue (lue après les appels réseau). */
  const liveKeyRef = useRef<string | null>(null);

  const video = useMemo(() => resolveVideo(videoChoice, images), [images, videoChoice]);

  /** Clé du rendu tel qu'il serait fait maintenant (son importé : fichier local). */
  const soundKey =
    soundtrackId === LOCAL_SOUNDTRACK_ID
      ? localClip
        ? `local:${localClip.uri}`
        : null
      : soundtrackId;
  const liveRenderKey = video
    ? renderKey({
        templateId: video.templateId,
        durationMs: video.durationMs,
        images,
        soundtrackId: soundKey,
        soundStartMs: soundKey ? soundtrackStartMs : 0,
      })
    : null;

  // Modèle, photos ou son changés : l'ancien rendu est annulé tout de suite
  // (le serveur arrête ffmpeg) ; le prochain « Suivant » en relance un.
  useEffect(() => {
    liveKeyRef.current = liveRenderKey;
    const pending = renderRef.current;
    if (pending && pending.key !== liveRenderKey) {
      cancelRender(pending.job.id);
      renderRef.current = null;
    }
  }, [liveRenderKey]);

  /** Mixage tel qu'il serait fait maintenant (vidéo seulement + musique). */
  const liveMixKey =
    soundKey && isVideoOnlyMedia(images)
      ? draftMixKey({
          videos: images.filter((url) => isVideoUrl(url)),
          soundtrackId: soundKey,
          soundStartMs: soundtrackStartMs,
          settings: videoMix ?? DEFAULT_VIDEO_MIX,
        })
      : null;

  // Vidéo, son ou réglages changés : le mixage d'avance est annulé ; le
  // prochain « Suivant » en relance un.
  useEffect(() => {
    liveMixKeyRef.current = liveMixKey;
    if (mixRef.current && mixRef.current !== liveMixKey) {
      if (draftKeyRef.current) cancelDraftMix(draftKeyRef.current);
      mixRef.current = null;
    }
  }, [liveMixKey]);

  // Publication abandonnée : rendu et mixage annulés (le serveur purge aussi
  // après 24 h).
  useEffect(
    () => () => {
      const pending = renderRef.current;
      if (pending) cancelRender(pending.job.id);
      if (mixRef.current && draftKeyRef.current) cancelDraftMix(draftKeyRef.current);
    },
    [],
  );

  // Titre et prix saisis : les textes sont posés d'avance sur la vidéo (après
  // une courte pause de frappe). La publication reprend cette passe si rien
  // n'a changé : la vidéo est alors prête tout de suite ou presque.
  const titleNow = title.trim();
  const priceCentsNow = priceToCents(price);
  useEffect(() => {
    if (step < 2 || !video || !shopId || !startedRender) return;
    if (titleNow.length < 2 || priceCentsNow < 100) return;
    const timer = setTimeout(() => {
      const pending = renderRef.current;
      const draftKey = draftKeyRef.current;
      if (!pending || !draftKey || pending.key !== liveKeyRef.current) return;
      const key = JSON.stringify([pending.key, titleNow, priceCentsNow, currency]);
      if (textKeyRef.current === key) return;
      textKeyRef.current = key;
      startRender({
        draftKey,
        shopId,
        templateId: video.templateId,
        durationMs: video.durationMs,
        images,
        soundtrackId: pending.sound.id,
        soundStartMs: pending.sound.startMs,
        texts: { title: titleNow, priceCents: priceCentsNow, currency },
      }).catch(() => {
        // Pas de textes d'avance : la publication les posera.
        if (textKeyRef.current === key) textKeyRef.current = null;
      });
    }, TEXT_RENDER_DELAY_MS);
    return () => clearTimeout(timer);
  }, [currency, images, priceCentsNow, shopId, startedRender, step, titleNow, video]);

  async function uploadClipOnce(clip: LocalSoundtrackClip, startMs: number) {
    const key = `${clip.uri}:${startMs}`;
    const done = clipUploadRef.current;
    if (done?.key === key) return done.id;
    const id = await uploadLocalSoundtrack(clip, startMs);
    clipUploadRef.current = { key, id };
    return id;
  }

  /**
   * Premier « Suivant » : la vidéo de base part en fabrication pendant que
   * la personne remplit le prix (même rendu gardé si rien n'a changé).
   */
  async function startBackgroundRender() {
    if (!video || !shopId || !liveRenderKey) return;
    const key = liveRenderKey;
    const pending = renderRef.current;
    if (pending?.key === key) return;
    try {
      let sound: { id: string | null; startMs: number } = {
        id: soundtrackId,
        startMs: soundtrackId ? soundtrackStartMs : 0,
      };
      if (soundtrackId === LOCAL_SOUNDTRACK_ID) {
        if (!localClip) return;
        sound = { id: await uploadClipOnce(localClip, soundtrackStartMs), startMs: 0 };
      }
      draftKeyRef.current ??= newDraftKey();
      const job = await startRender({
        draftKey: draftKeyRef.current,
        shopId,
        templateId: video.templateId,
        durationMs: video.durationMs,
        images,
        soundtrackId: sound.id,
        soundStartMs: sound.startMs,
      });
      // Changement pendant l'envoi : ce rendu ne sert plus.
      if (liveKeyRef.current !== key) {
        cancelRender(job.id);
        return;
      }
      renderRef.current = { key, job, sound };
      setStartedRender(key);
    } catch {
      // Pas de rendu d'avance : la publication le fera en entier.
    }
  }

  /**
   * « Suivant » avec seulement des vidéos et une musique : le serveur mixe
   * pendant la saisie du prix (même mixage gardé si rien n'a changé).
   */
  async function startBackgroundMix() {
    const key = liveMixKey;
    if (!key || !soundtrackId || mixRef.current === key) return;
    try {
      let sound = { id: soundtrackId, startMs: soundtrackStartMs };
      if (soundtrackId === LOCAL_SOUNDTRACK_ID) {
        if (!localClip) return;
        sound = { id: await uploadClipOnce(localClip, soundtrackStartMs), startMs: 0 };
      }
      draftKeyRef.current ??= newDraftKey();
      const draftKey = draftKeyRef.current;
      await startDraftMix({
        draftKey,
        videos: images.filter((url) => isVideoUrl(url)),
        soundtrackId: sound.id,
        soundStartMs: sound.startMs,
        settings: videoMix ?? DEFAULT_VIDEO_MIX,
      });
      // Changement pendant l'envoi : ce mixage ne sert plus.
      if (liveMixKeyRef.current !== key) {
        cancelDraftMix(draftKey);
        return;
      }
      mixRef.current = key;
    } catch {
      // Pas de mixage d'avance : la publication le lancera.
    }
  }

  function goToDetails() {
    setStep(2);
    void startBackgroundRender();
    void startBackgroundMix();
  }

  const categoryOptions = useMemo(() => {
    const seen = new Set<string>();
    const next: string[] = [];
    for (const name of [...categories, ...extraCategories]) {
      const trimmed = name.trim();
      // « Mode » vient d'un ancien serveur : elle est maintenant séparée.
      if (!trimmed || trimmed === "Mode" || seen.has(trimmed.toLowerCase())) continue;
      seen.add(trimmed.toLowerCase());
      next.push(trimmed);
    }
    return next;
  }, [extraCategories]);

  useEffect(() => {
    let alive = true;
    void api<{ categories?: string[] }>("/api/catalog/categories")
      .then((data) => {
        if (!alive) return;
        const known = new Set(categories.map((item) => item.toLowerCase()));
        setExtraCategories(
          (data.categories ?? []).filter(
            (name) => !known.has(name.trim().toLowerCase()),
          ),
        );
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const shop = useMemo(
    () => shops.find((item) => item.id === shopId) ?? shops[0],
    [shops, shopId],
  );
  const { data: geo } = useCities();
  const shopCity =
    geo?.cities.find((item) => item.id === shop?.cityId)?.name ??
    "ville non indiquée";

  function toggle(
    list: string[],
    value: string,
    set: (next: string[]) => void,
  ) {
    set(
      list.includes(value)
        ? list.filter((item) => item !== value)
        : [...list, value],
    );
  }

  async function save(status: "DRAFT" | "ACTIVE") {
    const priceCents = priceToCents(price);
    if (mediaBusy) {
      showToast("Patiente : upload média en cours", "error");
      return;
    }
    if (!shopId) {
      onNeedShop();
      return;
    }
    if (!images.length) {
      showToast("Ajoute au moins une photo ou vidéo", "error");
      return;
    }
    if (title.trim().length < 2) {
      showToast("Indique un titre", "error");
      return;
    }
    if (!category.trim()) {
      setStep(2);
      setCategoryOpen(true);
      showToast("Choisis une catégorie", "error");
      return;
    }
    if (priceCents < 100) {
      showToast(`Prix minimum 1 ${currency}`, "error");
      return;
    }
    setBusy(true);
    setPublishProgress(8);
    try {
      let publishedSoundtrackId = soundtrackId;
      let publishedStartMs = soundtrackId ? soundtrackStartMs : 0;
      if (soundtrackId === LOCAL_SOUNDTRACK_ID) {
        if (!localClip) {
          showToast("Son temporaire introuvable — réimporte", "error");
          return;
        }
        setPublishProgress(28);
        publishedSoundtrackId = await uploadClipOnce(localClip, soundtrackStartMs);
        publishedStartMs = 0;
      }
      setPublishProgress(55);
      // Vidéo : le serveur reprend le rendu du brouillon et ajoute les textes.
      const montage = video
        ? {
            templateId: video.templateId,
            durationMs: video.durationMs,
            draftKey: draftKeyRef.current,
          }
        : undefined;
      const motions = video
        ? legacyMotions(
            buildMontage({
              templateId: video.templateId,
              imageCount: images.length,
              durationMs: video.durationMs,
            }),
          )
        : normalizeMotions(images.length, imageMotions);
      const posted = await api<{
        product?: Product;
        montageJob?: MediaJobView | null;
      }>("/api/products", {
        method: "POST",
        body: JSON.stringify({
          shopId,
          title: title.trim(),
          description: description.trim() || undefined,
          priceCents,
          currency,
          quantity: Math.max(1, Number.parseInt(quantity, 10) || 1),
          category,
          images: [...new Set(images.map((url) => url.trim()).filter(Boolean))],
          colors: pickedColors,
          sizes: pickedSizes,
          ...pickMeasures(measures),
          soundtrackId: publishedSoundtrackId,
          soundtrackStartMs: publishedStartMs,
          imageMotions: motions,
          montage,
          // Vidéo seulement + musique : le serveur mixe en arrière-plan, ou
          // reprend le mixage lancé d'avance au « Suivant » (brouillon).
          ...(publishedSoundtrackId && isVideoOnlyMedia(images)
            ? {
                videoMix: {
                  ...(videoMix ?? DEFAULT_VIDEO_MIX),
                  ...(mixRef.current && draftKeyRef.current
                    ? { draftKey: draftKeyRef.current }
                    : {}),
                },
              }
            : {}),
          status,
        }),
      });
      // Le rendu appartient maintenant à l'article : il ne doit plus être annulé.
      renderRef.current = null;
      draftKeyRef.current = null;
      clipUploadRef.current = null;
      mixRef.current = null;
      textKeyRef.current = null;
      setStartedRender(null);
      // Publication directe : pas de carte « Partager / Enregistrer » ici, la
      // vidéo se finit en arrière-plan (partage depuis « Mes articles »).
      setPublishProgress(100);
      await queryClient.invalidateQueries({ queryKey: ["seller-products"] });
      const productId = posted.product?.id;
      const published = posted.product;
      if (published && status === "ACTIVE") {
        queryClient.setQueryData<InfiniteData<FeedPage>>(
          feedQueryKey(token, "foryou"),
          (old) => {
            if (!old?.pages?.length) {
              return {
                pages: [{ products: [published], nextCursor: null }],
                pageParams: [""],
              };
            }
            const pages = old.pages.map((page, index) => {
              const without = page.products.filter(
                (item) => item.id !== published.id,
              );
              if (index !== 0) return { ...page, products: without };
              return { ...page, products: [published, ...without] };
            });
            return { ...old, pages };
          },
        );
        void queryClient.invalidateQueries({
          queryKey: feedQueryKey(token, "foryou"),
        });
      }
      setStep(1);
      setTitle("");
      setImages([]);
      setPrice("");
      setQuantity("1");
      categoryTouched.current = false;
      setCategory("");
      setCategoryOpen(false);
      setDescription("");
      setPickedColors([]);
      setPickedSizes([]);
      setMeasures({});
      setOptionsOpen(false);
      setSoundtrackId(null);
      setSoundtrackStartMs(0);
      setVideoMix(null);
      setLocalClip(null);
      setImageMotions([]);
      setVideoChoice(null);
      if (status === "DRAFT") {
        showToast("Brouillon enregistré", "success");
        onBack();
        return;
      }
      showToast("Article publié", "success");
      kvSet("lastTab", "foryou");
      if (productId) {
        router.replace({
          pathname: "/",
          params: { focus: productId },
        });
      } else {
        router.replace("/");
      }
    } catch (cause) {
      showToast(
        cause instanceof Error
          ? friendlyError(cause)
          : "Publication impossible",
        "error",
      );
    } finally {
      setBusy(false);
      setPublishProgress(0);
    }
  }

  if (step === 1) {
    return (
      <>
        <ArticleStudio
          shops={shops}
          shopId={shopId}
          onShopId={(id) => {
            setShopId(id);
            const next = shops.find((item) => item.id === id);
            if (next?.currency) setCurrency(next.currency as AppCurrency);
          }}
          images={images}
          onImages={(next) => {
            categoryTouched.current = false;
            setImages(next);
          }}
          soundtrackId={soundtrackId}
          onSoundtrackId={setSoundtrackId}
          soundtrackStartMs={soundtrackStartMs}
          onSoundtrackStartMs={setSoundtrackStartMs}
          localClip={localClip}
          onLocalClip={setLocalClip}
          imageMotions={imageMotions}
          onImageMotions={setImageMotions}
          videoMix={videoMix}
          onVideoMix={setVideoMix}
          video={video}
          videoChoice={videoChoice}
          onVideoChoice={setVideoChoice}
          mediaBusy={mediaBusy}
          setMediaBusy={setMediaBusy}
          shopLogoUrl={shop?.logoUrl}
          onBack={() => goBack()}
          onNext={goToDetails}
          onStory={() => {
            if (!shopId) {
              onNeedShop();
              return;
            }
            setStoryOpen(true);
          }}
        />
        <MyStorySheet
          open={storyOpen}
          onClose={() => setStoryOpen(false)}
          shopId={shopId}
          shopName={shop?.name}
          shopLogoUrl={shop?.logoUrl}
          media={images}
          mediaBusy={mediaBusy}
        />
      </>
    );
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.background }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? insets.top : 0}
    >
      <ScrollView
        style={{ flex: 1, backgroundColor: c.background }}
        contentContainerStyle={[
          styles.wrap,
          {
            paddingTop: insets.top + 12,
            paddingBottom: insets.bottom + 112,
            paddingHorizontal: 20,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}
      >
        <IconBackButton
          color={c.text}
          accessibilityLabel="Étape précédente"
          onPress={() => setStep((value) => value - 1)}
        />

        <View style={styles.bars}>
          {[1, 2, 3].map((n) => (
            <View
              key={n}
              style={[
                styles.bar,
                n < step && styles.barDone,
                n === step && styles.barNow,
              ]}
            />
          ))}
        </View>
        <Text style={styles.kicker}>
          {step === 2 ? "Prix · 2/3" : "Poster · 3/3"}
        </Text>
        <Text style={styles.title}>
          {step === 2 ? "Prix & détails" : "Poster"}
        </Text>

        {step === 2 ? (
          <Animated.View
            entering={FadeInRight.springify()}
            style={styles.block}
          >
            <Text style={styles.label}>Titre</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Nom d’article ou produit"
              placeholderTextColor={c.textMuted}
              style={styles.input}
            />
            <View style={styles.priceLine}>
              <TextInput
                value={price}
                onChangeText={(value) => setPrice(sanitizePriceInput(value))}
                keyboardType="decimal-pad"
                placeholder="Prix"
                placeholderTextColor={c.textMuted}
                style={[styles.input, styles.priceInput, styles.priceField]}
              />
              {APP_CURRENCIES.map((item) => (
                <Pressable
                  key={item}
                  onPress={() => {
                    if (item === currency) return;
                    setCurrency(item);
                    setPrice("");
                  }}
                  style={[styles.curChip, currency === item && styles.chipOn]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      currency === item && styles.chipTextOn,
                    ]}
                  >
                    {item}
                  </Text>
                </Pressable>
              ))}
              <TextInput
                value={quantity}
                onChangeText={setQuantity}
                keyboardType="number-pad"
                placeholder="Qté"
                placeholderTextColor={c.textMuted}
                style={[styles.input, styles.qtyField]}
              />
            </View>

            <Pressable
              onPress={() => setCategoryOpen((value) => !value)}
              style={[styles.more, category ? styles.moreOn : null]}
            >
              <View style={styles.moreIcon}>
                <Ionicons name="grid" size={18} color={c.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.moreTitle}>
                  Catégorie{category ? ` · ${categoryLabel(category)}` : ""}
                </Text>
                <Text style={styles.moreSub}>
                  {category ? "Obligatoire" : "Obligatoire · aucune sélection"}
                </Text>
              </View>
              <Ionicons
                name={categoryOpen ? "chevron-up" : "chevron-down"}
                size={18}
                color={c.textMuted}
              />
            </Pressable>

            {categoryOpen ? (
              <View style={styles.catGrid}>
                {categoryOptions.map((item) => {
                  const look =
                    item in categoryLooks
                      ? categoryLooks[item as (typeof categories)[number]]
                      : {
                          icon: "pricetag" as const,
                          colors: ["#8E8E93", "#8E8E93"] as [string, string],
                        };
                  const on = category === item;
                  return (
                    <Pressable
                      key={item}
                      onPress={() => {
                        categoryTouched.current = true;
                        setCategory(item);
                      }}
                      style={[styles.cat, on && styles.catOn]}
                    >
                      <View
                        style={[
                          styles.catIcon,
                          { backgroundColor: look.colors[0] },
                        ]}
                      >
                        <Ionicons name={look.icon} size={18} color="#fff" />
                      </View>
                      <Text style={styles.catText}>{categoryLabel(item)}</Text>
                      {on ? <View style={styles.catDot} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            <Pressable
              onPress={() => setOptionsOpen((value) => !value)}
              style={[
                styles.more,
                (pickedColors.length > 0 || pickedSizes.length > 0) &&
                  styles.moreOn,
              ]}
            >
              <View style={styles.moreIcon}>
                <Ionicons name="color-palette" size={18} color="#FFB067" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.moreTitle}>
                  Plus d’options
                  {pickedColors.length + pickedSizes.length > 0
                    ? ` · ${pickedColors.length + pickedSizes.length}`
                    : ""}
                </Text>
                <Text style={styles.moreSub}>Couleurs, tailles</Text>
              </View>
              <Ionicons
                name={optionsOpen ? "chevron-up" : "chevron-down"}
                size={18}
                color={c.textMuted}
              />
            </Pressable>

            {optionsOpen ? (
              <View style={styles.options}>
                <Text style={styles.label}>Couleurs</Text>
                <View style={styles.rowWrap}>
                  {PRESET_COLORS.map((item) => {
                    const on = pickedColors.includes(item.name);
                    return (
                      <Pressable
                        key={item.name}
                        onPress={() =>
                          toggle(pickedColors, item.name, setPickedColors)
                        }
                        style={[styles.swatchWrap, on && styles.swatchWrapOn]}
                      >
                        <ColorSwatch name={item.hex} size={28} />
                        <Text style={styles.swatchName}>{item.name}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={styles.label}>Tailles vêtements</Text>
                <View style={styles.rowWrap}>
                  {CLOTHING_SIZES.map((item) => (
                    <Pressable
                      key={item}
                      onPress={() => toggle(pickedSizes, item, setPickedSizes)}
                      style={[
                        styles.chip,
                        pickedSizes.includes(item) && styles.chipOn,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          pickedSizes.includes(item) && styles.chipTextOn,
                        ]}
                      >
                        {item}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.label}>Pointures</Text>
                <View style={styles.rowWrap}>
                  {SHOE_SIZES.map((item) => (
                    <Pressable
                      key={item}
                      onPress={() => toggle(pickedSizes, item, setPickedSizes)}
                      style={[
                        styles.chip,
                        pickedSizes.includes(item) && styles.chipOn,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          pickedSizes.includes(item) && styles.chipTextOn,
                        ]}
                      >
                        {item}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.location}>
                  Localisation boutique · {shopCity}
                </Text>
              </View>
            ) : null}

            <View style={styles.measures}>
              <ProductMeasuresFields
                value={measures}
                onChange={(changed) =>
                  setMeasures((prev) => ({ ...prev, ...changed }))
                }
              />
            </View>

            <Text style={styles.label}>Description</Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Confort, style et élégance"
              placeholderTextColor={c.textMuted}
              style={[styles.input, styles.area]}
              multiline
              textAlignVertical="top"
            />

            <ShipButton
              label="Suivant"
              variant="orange"
              icon="arrow-forward"
              disabled={!price || title.trim().length < 2}
              onPress={() => {
                if (!category) {
                  setCategoryOpen(true);
                  showToast("Choisis une catégorie", "error");
                  return;
                }
                const invalid = measuresError(measures);
                if (invalid) {
                  showToast(invalid, "error");
                  return;
                }
                setStep(3);
              }}
              style={styles.step3Publish}
            />
          </Animated.View>
        ) : null}

        {step === 3 ? (
          <Animated.View
            entering={FadeInRight.springify()}
            style={styles.block}
          >
            <View style={styles.preview}>
              <Text style={styles.previewShop}>{shop?.name}</Text>
              <Text style={styles.previewTitle}>
                {title.trim() || "Sans titre"}
              </Text>
              <Text style={styles.previewPrice}>
                {formatMoney(priceToCents(price), currency)} · stock {quantity}
              </Text>
              <Text style={styles.previewMeta}>
                {category ? categoryLabel(category) : "Catégorie requise"} · {shopCity} · {images.length}{" "}
                média
                {images.length > 1 ? "s" : ""}
                {soundtrackId ? " · son" : ""}
              </Text>
              {pickedColors.length > 0 ? (
                <View style={styles.rowWrap}>
                  {pickedColors.map((name) => (
                    <ColorSwatch
                      key={name}
                      name={
                        PRESET_COLORS.find((item) => item.name === name)?.hex ??
                        name
                      }
                      size={18}
                    />
                  ))}
                </View>
              ) : null}
              {pickedSizes.length > 0 ? (
                <Text style={styles.previewMeta}>
                  Tailles : {pickedSizes.join(", ")}
                </Text>
              ) : null}
              {formatMeasures(measures) ? (
                <Text style={styles.previewMeta}>
                  Poids et dimensions : {formatMeasures(measures)}
                </Text>
              ) : null}
              {description.trim() ? (
                <Text style={styles.previewDesc}>{description.trim()}</Text>
              ) : null}
            </View>
            <View style={styles.escrow}>
              <Text style={styles.escrowText}>
                Tu vends en vidéo. L’argent de l’acheteur est bloqué jusqu’à la
                réception.
              </Text>
            </View>
            <View style={styles.step3Actions}>
              <ShipButton
                label="Retour"
                variant="ghost"
                icon="chevron-back"
                disabled={busy}
                onPress={() => setStep(2)}
                style={styles.step3Side}
                accessibilityLabel="Retour"
              />
              <ShipButton
                label="Brouillon"
                variant="ghost"
                icon="document-outline"
                disabled={busy}
                onPress={() => void save("DRAFT")}
                style={styles.step3Side}
              />
            </View>
            <ShipButton
              label={busy ? "Publication…" : "Publier maintenant"}
              variant="orange"
              icon="rocket-outline"
              busy={busy}
              disabled={busy}
              onPress={() => void save("ACTIVE")}
              style={styles.step3Publish}
            />
          </Animated.View>
        ) : null}

        <ArticleProcessingSheet
          visible={busy}
          progress={publishProgress}
          title="Traitement..."
          subtitle="Reste sur cet écran pour terminer le traitement"
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function makeSellStyles(c: ThemeColors = colors) {
  return StyleSheet.create({
    wrap: { gap: 12, paddingBottom: 28 },
    back: {
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingRight: 16,
      overflow: "visible",
    },
    backText: {
      color: c.text,
      fontWeight: "700",
      includeFontPadding: false,
      paddingRight: 12,
      flexShrink: 0,
    },
    bars: { flexDirection: "row", gap: 6 },
    bar: {
      flex: 1,
      height: 4,
      borderRadius: 999,
      backgroundColor: HAIRLINE,
    },
    barDone: { backgroundColor: c.primary },
    barNow: { backgroundColor: c.primary },
    kicker: {
      color: c.textMuted,
      fontSize: 10,
      fontWeight: "800",
      letterSpacing: 1.4,
      textTransform: "uppercase",
    },
    title: { color: c.text, fontSize: 26, fontWeight: "800" },
    block: { gap: 10 },
    label: { color: c.textMuted, fontWeight: "700", fontSize: 12 },
    input: {
      backgroundColor: c.card,
      borderRadius: 14,
      color: c.text,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: HAIRLINE,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    area: { minHeight: 90, textAlignVertical: "top" },
    priceLine: {
      flexDirection: "row",
      alignItems: "stretch",
      gap: 6,
      height: 48,
    },
    priceInput: { fontSize: 16, fontWeight: "800" },
    priceField: {
      flex: 1,
      minWidth: 72,
      height: 48,
      paddingVertical: 0,
      textAlignVertical: "center",
    },
    qtyField: {
      width: 64,
      height: 48,
      paddingHorizontal: 8,
      paddingVertical: 0,
      textAlign: "center",
      textAlignVertical: "center",
    },
    rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: {
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 999,
      backgroundColor: c.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: HAIRLINE,
    },
    curChip: {
      height: 48,
      minWidth: 48,
      paddingHorizontal: 8,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: c.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: HAIRLINE,
    },
    chipOn: { backgroundColor: c.primary, borderColor: c.primary },
    chipText: { color: c.text, fontWeight: "800", fontSize: 12 },
    chipTextOn: { color: c.primaryForeground },
    catGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    cat: {
      width: "48%",
      flexGrow: 1,
      flexBasis: "46%",
      borderRadius: 18,
      padding: 12,
      gap: 8,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: HAIRLINE,
    },
    catOn: {
      borderColor: `${c.primary}88`,
      backgroundColor: `${c.primary}22`,
    },
    catIcon: {
      width: 36,
      height: 36,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
    },
    catText: { color: c.text, fontWeight: "800", fontSize: 13 },
    catDot: {
      position: "absolute",
      top: 10,
      right: 10,
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: c.primary,
    },
    more: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      borderRadius: 18,
      padding: 12,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: HAIRLINE,
    },
    moreOn: {
      borderColor: `${c.primary}66`,
      backgroundColor: `${c.primary}14`,
    },
    moreIcon: {
      width: 42,
      height: 42,
      borderRadius: 14,
      backgroundColor: `${c.primary}22`,
      alignItems: "center",
      justifyContent: "center",
    },
    moreTitle: { color: c.text, fontWeight: "800" },
    moreSub: { color: c.textMuted, fontSize: 12, marginTop: 2 },
    options: { gap: 10 },
    measures: {
      borderRadius: 18,
      padding: 14,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: HAIRLINE,
    },
    swatchWrap: {
      width: 72,
      alignItems: "center",
      gap: 6,
      padding: 8,
      borderRadius: 16,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: "transparent",
    },
    swatchWrapOn: {
      borderColor: c.primary,
      backgroundColor: `${c.primary}22`,
    },
    swatchName: { color: c.text, fontSize: 10, fontWeight: "700" },
    location: { color: c.textMuted, fontSize: 12 },
    preview: {
      backgroundColor: c.card,
      borderRadius: 20,
      padding: 16,
      gap: 6,
    },
    previewShop: { color: c.emerald, fontWeight: "700", fontSize: 12 },
    previewTitle: { color: c.text, fontWeight: "800", fontSize: 20 },
    previewPrice: { color: c.emerald, fontWeight: "800", fontSize: 22 },
    previewMeta: { color: c.textMuted },
    previewDesc: { color: c.text, marginTop: 4 },
    escrow: {
      borderRadius: 14,
      padding: 12,
      backgroundColor: `${c.emerald}22`,
      borderWidth: 1,
      borderColor: `${c.emerald}44`,
    },
    escrowText: { color: c.emerald, fontSize: 12, lineHeight: 18 },
    step3Actions: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      marginTop: 4,
    },
    step3Side: {
      flex: 1,
      height: 48,
      minHeight: 48,
      maxHeight: 48,
      paddingVertical: 0,
    },
    step3Publish: {
      height: 48,
      minHeight: 48,
      maxHeight: 48,
      paddingVertical: 0,
      marginTop: 2,
    },
  });
}
