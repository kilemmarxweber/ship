import { Ionicons } from "@expo/vector-icons";
import { useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { Image } from "expo-image";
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
import { AttributeFields, type AttributeLook } from "@/components/publish/AttributeFields";
import { CategoryPicker } from "@/components/publish/CategoryPicker";
import { uploadLocalSoundtrack } from "@/components/publish/MusicStudio";
import { MyStorySheet } from "@/components/publish/MyStorySheet";
import { ProductMeasuresFields } from "@/components/publish/ProductMeasuresFields";
import { SellCta, SellSteps } from "@/components/publish/SellKit";
import { SizeOptions } from "@/components/publish/SizeOptions";
import { VariantEditor } from "@/components/publish/VariantEditor";
import { OptionGroupsEditor } from "@/components/publish/OptionGroupsEditor";
import { optionDraftIssue, optionDraftPayload, type OptionGroupDraft } from "@/src/options";
import { ColorSwatch } from "@/components/ui/ColorSwatch";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { useWantedTheme } from "@/components/wanted/wanted-theme";
import { api, ApiError, isVideoUrl, mediaUrl } from "@/src/api";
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
import {
  variantIssue,
  variantPayload,
  variantRows,
  variantTotals,
  type VariantEdits,
} from "@/src/variants";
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
import {
  attributeIssue,
  attributePayload,
  carryDraft,
  draftLines,
  useCategorySchemas,
  type AttributeDraft,
  type SizeConfig,
} from "@/src/product-attributes";
import { useSession } from "@/src/session";
import {
  LOCAL_SOUNDTRACK_ID,
  normalizeMotions,
  type LocalSoundtrackClip,
} from "@/src/soundtrack";
import { categories, categoryLabel } from "@/src/theme";
import { useCities } from "@/src/cities";
import { showToast } from "@/src/toast";
import type { FeedPage, Product } from "@/src/types";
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
  const { T } = useWantedTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeSellStyles(T), [T]);
  const [focus, setFocus] = useState("");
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
  const [extraCategories, setExtraCategories] = useState<string[]>([]);
  const categoryTouched = useRef(false);
  const [description, setDescription] = useState("");
  const [pickedColors, setPickedColors] = useState<string[]>([]);
  const [pickedSizes, setPickedSizes] = useState<string[]>([]);
  const [measures, setMeasures] = useState<ProductMeasures>({});
  /** Prix, stock et référence par couleur × taille (interrupteur « selon la variante »). */
  const [variantsOn, setVariantsOn] = useState(false);
  const [variantEdits, setVariantEdits] = useState<VariantEdits>({});
  /** Accompagnements, suppléments… choisis par le client avant d'acheter. */
  const [optionDrafts, setOptionDrafts] = useState<OptionGroupDraft[]>([]);
  /** Caractéristiques selon la catégorie (marque, RAM…), saisies telles quelles. */
  const [attrDraft, setAttrDraft] = useState<AttributeDraft>({});
  const { byCategory } = useCategorySchemas();
  /** Attributs, tailles et couleurs de la catégorie ; null : ancien serveur ou hors ligne. */
  const schema = byCategory.get(category) ?? null;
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
  // Variantes : une ligne par couleur × taille ; nouvelle ligne = prix saisi plus haut.
  const vRows = variantRows(pickedColors, pickedSizes, variantEdits, { price });
  const useVariants = variantsOn && vRows.length > 0;
  const vTotals = variantTotals(vRows);
  const optionGroupCount = optionDraftPayload(optionDrafts).length;
  const priceCentsNow = useVariants ? vTotals.minCents : priceToCents(price);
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
    const rowsNow = useVariants ? vRows : [];
    const optionPayload = optionDraftPayload(optionDrafts);
    // Avec variantes : le serveur garde le plus petit prix et la somme des stocks.
    const priceCents = rowsNow.length ? variantTotals(rowsNow).minCents : priceToCents(price);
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
      showToast("Choisis une catégorie", "error");
      return;
    }
    if (priceCents < 100) {
      showToast(`Prix minimum 1 ${currency}`, "error");
      return;
    }
    const attrProblem = schema ? attributeIssue(schema.fields, attrDraft) : null;
    if (attrProblem) {
      setStep(2);
      showToast(attrProblem, "error");
      return;
    }
    const variantProblem = rowsNow.length ? variantIssue(rowsNow, currency) : null;
    if (variantProblem) {
      setStep(2);
      showToast(variantProblem, "error");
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
          quantity: rowsNow.length
            ? Math.max(1, variantTotals(rowsNow).stock)
            : Math.max(1, Number.parseInt(quantity, 10) || 1),
          ...(rowsNow.length ? { variants: variantPayload(rowsNow) } : {}),
          ...(optionPayload.length ? { optionGroups: optionPayload } : {}),
          category,
          images: [...new Set(images.map((url) => url.trim()).filter(Boolean))],
          colors: pickedColors,
          sizes: pickedSizes,
          ...pickMeasures(measures),
          // Sans schéma (ancien serveur, hors ligne) : rien n'est envoyé, rien n'est imposé.
          ...(schema ? { attributes: attributePayload(schema.fields, attrDraft) } : {}),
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
      setDescription("");
      setPickedColors([]);
      setPickedSizes([]);
      setVariantsOn(false);
      setVariantEdits({});
      setOptionDrafts([]);
      setMeasures({});
      setAttrDraft({});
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
      // Caractéristique refusée par le serveur : retour à l'étape où on la corrige.
      if (
        cause instanceof ApiError &&
        ["ATTRIBUTES_INVALID", "VARIANTS_INVALID", "VARIANT_STOCK"].includes(String(cause.body.code))
      ) {
        setStep(2);
      }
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

  const cover = images.find((url) => !isVideoUrl(url));
  const coverUri = cover ? (mediaUrl(cover) ?? cover) : null;
  const sizes = sizeGroups(category, pickedSizes);
  const picked = pickedColors.length + pickedSizes.length;
  // Avec le schéma de la catégorie : couleurs et tailles seulement si utiles
  // (une valeur déjà cochée reste visible pour pouvoir la retirer).
  const showColors = schema ? schema.colors || pickedColors.length > 0 : true;
  const sizeConfig: SizeConfig | null = schema
    ? (schema.sizes ?? (pickedSizes.length ? { label: "Tailles", one: "Taille", presets: [], custom: false } : null))
    : null;
  const optionsTitle = schema
    ? [showColors ? "Couleurs" : "", sizeConfig ? sizeConfig.label.toLowerCase() : ""].filter(Boolean).join(" et ")
    : sizes.clothing || sizes.shoes
      ? "Couleurs et tailles"
      : "Couleurs";
  const look: AttributeLook = {
    text: T.text,
    muted: T.muted,
    border: T.border,
    fieldBg: T.cardSoft,
    accent: T.orange,
    accentSoft: "rgba(255,90,31,0.16)",
    onAccent: "#fff",
  };
  const fields = schema?.fields ?? [];
  const attrProblem = fields.length ? attributeIssue(fields, attrDraft) : null;
  const requiredCount = fields.filter((field) => field.required).length;
  const attrLines = draftLines(fields, attrDraft);
  /** Contour orange sur le champ en cours de saisie. */
  const watch = (name: string) => ({
    onFocus: () => setFocus(name),
    onBlur: () => setFocus((current) => (current === name ? "" : current)),
  });

  function stepQuantity(delta: number) {
    const next = (Number.parseInt(quantity, 10) || 0) + delta;
    setQuantity(String(Math.max(1, Math.min(100_000, next))));
  }

  function continueToPublish() {
    if (title.trim().length < 2) {
      showToast("Indique un titre", "error");
      return;
    }
    if (!price && !useVariants) {
      showToast("Indique un prix", "error");
      return;
    }
    const variantProblem = useVariants ? variantIssue(vRows, currency) : null;
    if (variantProblem) {
      showToast(variantProblem, "error");
      return;
    }
    const optionProblem = optionDraftIssue(optionDrafts);
    if (optionProblem) {
      showToast(optionProblem, "error");
      return;
    }
    if (!category) {
      showToast("Choisis une catégorie", "error");
      return;
    }
    if (attrProblem) {
      showToast(attrProblem, "error");
      return;
    }
    const invalid = measuresError(measures);
    if (invalid) {
      showToast(invalid, "error");
      return;
    }
    setStep(3);
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? insets.top : 0}
    >
      <ScrollView
        key={step}
        style={styles.screen}
        contentContainerStyle={[
          styles.wrap,
          { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 112 },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <IconBackButton
            color={T.text}
            accessibilityLabel="Étape précédente"
            onPress={() => setStep((value) => value - 1)}
          />
          <Text style={styles.headerTitle}>Vendre un article</Text>
          <View style={styles.headerSpace} />
        </View>

        <SellSteps step={step === 3 ? 3 : 2} disabled={busy} onStep={setStep} />

        {step === 2 ? (
          <Animated.View entering={FadeInRight.springify()} style={styles.block}>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Ton article</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.thumbs}
              >
                {images.map((url, index) => (
                  <View key={`${url}-${index}`} style={styles.thumb}>
                    {isVideoUrl(url) ? (
                      <Ionicons name="play" size={18} color={T.orange} />
                    ) : (
                      <Image
                        source={{ uri: mediaUrl(url) ?? url }}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                      />
                    )}
                  </View>
                ))}
                <Pressable
                  onPress={() => setStep(1)}
                  style={[styles.thumb, styles.thumbEdit]}
                  accessibilityRole="button"
                  accessibilityLabel="Modifier les photos"
                >
                  <Ionicons name="create-outline" size={18} color={T.orange} />
                  <Text style={styles.thumbEditText}>Modifier</Text>
                </Pressable>
              </ScrollView>

              <Text style={styles.label}>Titre</Text>
              <View style={[styles.field, focus === "title" && styles.focused]}>
                <Ionicons name="pricetag-outline" size={18} color={T.orange} />
                <TextInput
                  value={title}
                  onChangeText={setTitle}
                  placeholder="Nom d’article ou produit"
                  placeholderTextColor={T.muted}
                  accessibilityLabel="Titre"
                  style={styles.fieldInput}
                  {...watch("title")}
                />
              </View>

              <Text style={styles.label}>{useVariants ? "Prix de départ des variantes" : "Prix"}</Text>
              <View style={[styles.field, styles.priceBox, focus === "price" && styles.focused]}>
                <TextInput
                  value={price}
                  onChangeText={(value) => setPrice(sanitizePriceInput(value))}
                  keyboardType="decimal-pad"
                  placeholder="Prix"
                  placeholderTextColor={T.muted}
                  accessibilityLabel="Prix"
                  style={[styles.fieldInput, styles.price]}
                  {...watch("price")}
                />
                {APP_CURRENCIES.map((item) => {
                  const on = currency === item;
                  return (
                    <Pressable
                      key={item}
                      onPress={() => {
                        if (on) return;
                        setCurrency(item);
                        setPrice("");
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      style={[styles.currency, on && styles.currencyOn]}
                    >
                      <Text style={[styles.currencyText, on && styles.currencyTextOn]}>{item}</Text>
                    </Pressable>
                  );
                })}
              </View>

              {useVariants ? (
                <Text style={styles.label}>
                  Stock total : {vTotals.stock} (réglé variante par variante)
                </Text>
              ) : (
              <View style={styles.quantityLine}>
                <Text style={[styles.label, styles.fill]}>Quantité en stock</Text>
                <Pressable
                  onPress={() => stepQuantity(-1)}
                  style={styles.round}
                  accessibilityRole="button"
                  accessibilityLabel="Retirer un exemplaire"
                >
                  <Ionicons name="remove" size={18} color={T.text} />
                </Pressable>
                <TextInput
                  value={quantity}
                  onChangeText={setQuantity}
                  keyboardType="number-pad"
                  placeholder="Qté"
                  placeholderTextColor={T.muted}
                  accessibilityLabel="Quantité"
                  style={[styles.quantity, focus === "quantity" && styles.focused]}
                  {...watch("quantity")}
                />
                <Pressable
                  onPress={() => stepQuantity(1)}
                  style={styles.round}
                  accessibilityRole="button"
                  accessibilityLabel="Ajouter un exemplaire"
                >
                  <Ionicons name="add" size={18} color={T.text} />
                </Pressable>
              </View>
              )}
            </View>

            <View style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={[styles.cardTitle, styles.fill]}>Catégorie</Text>
                <Text style={[styles.badge, category ? styles.badgeDone : null]}>
                  {category ? categoryLabel(category) : "Obligatoire"}
                </Text>
              </View>
              <CategoryPicker
                options={categoryOptions}
                value={category}
                onChange={(next) => {
                  categoryTouched.current = true;
                  setAttrDraft((prev) => carryDraft(prev, fields, byCategory.get(next)?.fields ?? []));
                  setCategory(next);
                }}
              />
            </View>

            {fields.length ? (
              <View style={styles.card}>
                <View style={styles.cardHead}>
                  <Text style={[styles.cardTitle, styles.fill]}>Caractéristiques</Text>
                  <Text style={[styles.badge, !attrProblem && styles.badgeDone]}>
                    {attrProblem && requiredCount ? "À compléter" : requiredCount ? "Complet" : "Facultatif"}
                  </Text>
                </View>
                <Text style={styles.label}>
                  Ce que l’acheteur veut savoir avant d’acheter. Rien n’est obligatoire sauf les champs marqués.
                </Text>
                <AttributeFields
                  fields={fields}
                  value={attrDraft}
                  onChange={(key, next) =>
                    setAttrDraft((prev) => {
                      const copy = { ...prev };
                      if (next === undefined) delete copy[key];
                      else copy[key] = next;
                      return copy;
                    })
                  }
                  look={look}
                />
              </View>
            ) : null}

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Détails (facultatif)</Text>
              <TextInput
                value={description}
                onChangeText={setDescription}
                placeholder="Confort, style et élégance"
                placeholderTextColor={T.muted}
                accessibilityLabel="Description"
                style={[styles.area, focus === "details" && styles.focused]}
                multiline
                textAlignVertical="top"
                {...watch("details")}
              />

              {optionsTitle ? (
                <Pressable
                  onPress={() => setOptionsOpen((value) => !value)}
                  style={[styles.more, picked > 0 && styles.moreOn]}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: optionsOpen }}
                >
                  <Ionicons name="color-palette" size={20} color={T.orange} />
                  <Text style={[styles.moreTitle, styles.fill]}>
                    {optionsTitle}
                    {picked > 0 ? ` · ${picked}` : ""}
                  </Text>
                  <Ionicons
                    name={optionsOpen ? "chevron-up" : "chevron-down"}
                    size={18}
                    color={T.muted}
                  />
                </Pressable>
              ) : null}

              {optionsOpen && optionsTitle ? (
                <View style={styles.options}>
                  {showColors && (schema ? sizeConfig : sizes.clothing || sizes.shoes) ? (
                    <Text style={styles.label}>Couleurs</Text>
                  ) : null}
                  {showColors ? (
                    <View style={styles.rowWrap}>
                      {PRESET_COLORS.map((item) => {
                        const on = pickedColors.includes(item.name);
                        return (
                          <Pressable
                            key={item.name}
                            onPress={() => toggle(pickedColors, item.name, setPickedColors)}
                            style={[styles.swatch, on && styles.selected]}
                            accessibilityRole="button"
                            accessibilityState={{ selected: on }}
                          >
                            <ColorSwatch name={item.hex} size={28} />
                            <Text style={styles.swatchName}>{item.name}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                  {sizeConfig ? (
                    <SizeOptions config={sizeConfig} value={pickedSizes} onChange={setPickedSizes} look={look} />
                  ) : null}
                  {schema ? null : [
                    { label: "Tailles vêtements", list: CLOTHING_SIZES, shown: sizes.clothing },
                    { label: "Pointures", list: SHOE_SIZES, shown: sizes.shoes },
                  ]
                    .filter((group) => group.shown)
                    .map((group) => (
                      <View key={group.label} style={styles.options}>
                        <Text style={styles.label}>{group.label}</Text>
                        <View style={styles.rowWrap}>
                          {group.list.map((item) => {
                            const on = pickedSizes.includes(item);
                            return (
                              <Pressable
                                key={item}
                                onPress={() => toggle(pickedSizes, item, setPickedSizes)}
                                style={[styles.chip, on && styles.selected]}
                                accessibilityRole="button"
                                accessibilityState={{ selected: on }}
                              >
                                <Text style={[styles.chipText, on && styles.chipTextOn]}>
                                  {item}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      </View>
                    ))}
                </View>
              ) : null}

              {vRows.length ? (
                <VariantEditor
                  enabled={variantsOn}
                  onToggle={setVariantsOn}
                  rows={vRows}
                  onChange={setVariantEdits}
                  currency={currency}
                  look={look}
                />
              ) : null}

              <OptionGroupsEditor value={optionDrafts} onChange={setOptionDrafts} currency={currency} look={look} />

              <ProductMeasuresFields
                value={measures}
                onChange={(changed) => setMeasures((prev) => ({ ...prev, ...changed }))}
              />
            </View>

            <SellCta label="Continuer" icon="arrow-forward" onPress={continueToPublish} />
          </Animated.View>
        ) : null}

        {step === 3 ? (
          <Animated.View entering={FadeInRight.springify()} style={styles.block}>
            <View style={[styles.card, styles.preview]}>
              {coverUri ? (
                <Image source={{ uri: coverUri }} style={styles.cover} contentFit="contain" />
              ) : null}
              <View style={styles.previewBody}>
                <Text style={styles.previewShop}>{shop?.name}</Text>
                <Text style={styles.previewTitle}>{title.trim() || "Sans titre"}</Text>
                <Text style={styles.previewPrice}>
                  {useVariants && vTotals.minCents !== vTotals.maxCents
                    ? `À partir de ${formatMoney(vTotals.minCents, currency)}`
                    : formatMoney(priceCentsNow, currency)}
                </Text>
                <View style={styles.rowWrap}>
                  {[
                    category ? categoryLabel(category) : "Catégorie requise",
                    `Stock ${useVariants ? vTotals.stock : quantity}`,
                    ...(useVariants ? [`${vRows.length} variantes`] : []),
                    ...(optionGroupCount
                      ? [`${optionGroupCount} groupe${optionGroupCount > 1 ? "s" : ""} d’options`]
                      : []),
                    shopCity,
                    `${images.length} média${images.length > 1 ? "s" : ""}`,
                    ...(soundtrackId ? ["Avec son"] : []),
                  ].map((tag) => (
                    <Text key={tag} style={styles.tag}>
                      {tag}
                    </Text>
                  ))}
                </View>
                {pickedColors.length > 0 ? (
                  <View style={styles.rowWrap}>
                    {pickedColors.map((name) => (
                      <ColorSwatch
                        key={name}
                        name={PRESET_COLORS.find((item) => item.name === name)?.hex ?? name}
                        size={18}
                      />
                    ))}
                  </View>
                ) : null}
                {pickedSizes.length > 0 ? (
                  <Text style={styles.previewMeta}>
                    {sizeConfig?.label ?? "Tailles"} : {pickedSizes.join(", ")}
                  </Text>
                ) : null}
                {attrLines.map((line) => (
                  <Text key={line.key} style={styles.previewMeta}>
                    {line.label} : {line.text}
                  </Text>
                ))}
                {formatMeasures(measures) ? (
                  <Text style={styles.previewMeta}>
                    Poids et dimensions : {formatMeasures(measures)}
                  </Text>
                ) : null}
                {description.trim() ? (
                  <Text style={styles.previewDesc}>{description.trim()}</Text>
                ) : null}
              </View>
            </View>
            <View style={styles.reassure}>
              <Ionicons name="shield-checkmark" size={16} color={T.activeFg} />
              <Text style={styles.reassureText}>
                Tu vends en vidéo. L’argent de l’acheteur est bloqué jusqu’à la réception.
              </Text>
            </View>
            <SellCta
              label={busy ? "Publication…" : "Publier maintenant"}
              icon="rocket-outline"
              busy={busy}
              onPress={() => void save("ACTIVE")}
            />
            <Pressable
              onPress={() => void save("DRAFT")}
              disabled={busy}
              style={[styles.draft, busy && styles.off]}
              accessibilityRole="button"
              accessibilityLabel="Enregistrer en brouillon"
            >
              <Ionicons name="document-outline" size={18} color={T.text} />
              <Text style={styles.draftText}>Enregistrer en brouillon</Text>
            </Pressable>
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

/** Tailles utiles à la catégorie ; une taille déjà cochée reste visible. */
function sizeGroups(category: string, picked: string[]) {
  const none = ["Tech", "Aliment", "Beauté", "Parfum", "Savon", "Lotion", "Coiffure", "Santé", "Livres", "Gaming"];
  const unsized = none.includes(category);
  return {
    clothing:
      (!unsized && category !== "Chaussures") || picked.some((s) => CLOTHING_SIZES.includes(s as never)),
    shoes:
      (!unsized && category !== "Vêtements") || picked.some((s) => SHOE_SIZES.includes(s as never)),
  };
}

const NO_OUTLINE = Platform.select({
  web: { outlineStyle: "solid" as const, outlineWidth: 0 },
  default: {},
});

function makeSellStyles(T: ReturnType<typeof useWantedTheme>["T"]) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: T.bg },
    wrap: { gap: 12, paddingHorizontal: 16 },
    fill: { flex: 1, minWidth: 0 },
    header: { flexDirection: "row", alignItems: "center" },
    headerTitle: {
      flex: 1,
      color: T.text,
      fontSize: 18,
      fontWeight: "800",
      textAlign: "center",
    },
    headerSpace: { width: 34 },
    block: { gap: 12 },
    card: {
      backgroundColor: T.card,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: T.border,
      padding: 14,
      gap: 10,
    },
    cardHead: { flexDirection: "row", alignItems: "center", gap: 8 },
    cardTitle: { color: T.text, fontSize: 17, fontWeight: "800" },
    badge: { color: T.orange, fontSize: 12, fontWeight: "800" },
    badgeDone: { color: T.activeFg },
    label: { color: T.muted, fontSize: 12, fontWeight: "700" },
    thumbs: { gap: 8 },
    thumb: {
      width: 64,
      height: 64,
      borderRadius: 14,
      overflow: "hidden",
      backgroundColor: T.cardSoft,
      alignItems: "center",
      justifyContent: "center",
    },
    thumbEdit: { borderWidth: 1, borderColor: T.orange, borderStyle: "dashed", gap: 2 },
    thumbEditText: { color: T.text, fontSize: 10, fontWeight: "800" },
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
    focused: { borderColor: T.orange },
    priceBox: { gap: 6, paddingRight: 8 },
    price: { fontSize: 22, fontWeight: "800" },
    currency: {
      minWidth: 48,
      height: 36,
      paddingHorizontal: 10,
      borderRadius: 999,
      alignItems: "center",
      justifyContent: "center",
    },
    currencyOn: { backgroundColor: T.orange },
    currencyText: { color: T.muted, fontSize: 12, fontWeight: "800" },
    currencyTextOn: { color: "#fff" },
    quantityLine: { flexDirection: "row", alignItems: "center", gap: 8 },
    round: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: T.cardSoft,
      borderWidth: 1,
      borderColor: T.border,
      alignItems: "center",
      justifyContent: "center",
    },
    quantity: {
      width: 64,
      height: 40,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: T.border,
      backgroundColor: T.cardSoft,
      color: T.text,
      fontSize: 16,
      fontWeight: "800",
      textAlign: "center",
      paddingVertical: 0,
      ...NO_OUTLINE,
    },
    area: {
      minHeight: 84,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: T.border,
      backgroundColor: T.cardSoft,
      color: T.text,
      paddingHorizontal: 14,
      paddingVertical: 12,
      ...NO_OUTLINE,
    },
    more: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 48,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: T.border,
      backgroundColor: T.cardSoft,
      paddingHorizontal: 14,
    },
    moreOn: { borderColor: T.orange },
    moreTitle: { color: T.text, fontSize: 13.5, fontWeight: "800" },
    options: { gap: 8 },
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
    swatch: {
      width: 72,
      alignItems: "center",
      gap: 6,
      padding: 8,
      borderRadius: 16,
      backgroundColor: T.cardSoft,
      borderWidth: 1,
      borderColor: T.border,
    },
    swatchName: { color: T.text, fontSize: 10, fontWeight: "700" },
    preview: { padding: 0, gap: 0, overflow: "hidden" },
    cover: { width: "100%", height: 300, backgroundColor: T.cardSoft },
    previewBody: { padding: 14, gap: 8 },
    previewShop: { color: T.activeFg, fontWeight: "700", fontSize: 12 },
    previewTitle: { color: T.text, fontWeight: "800", fontSize: 20 },
    previewPrice: { color: T.orange, fontWeight: "800", fontSize: 24 },
    tag: {
      color: T.text,
      fontSize: 11.5,
      fontWeight: "700",
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: T.cardSoft,
      overflow: "hidden",
    },
    previewMeta: { color: T.muted, fontSize: 12.5 },
    previewDesc: { color: T.text, lineHeight: 20 },
    reassure: {
      flexDirection: "row",
      gap: 8,
      alignItems: "flex-start",
      padding: 12,
      borderRadius: 14,
      backgroundColor: T.activeBg,
    },
    reassureText: { flex: 1, color: T.text, fontSize: 12, lineHeight: 17 },
    draft: {
      minHeight: 50,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: T.border,
      backgroundColor: T.card,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
    },
    draftText: { color: T.text, fontSize: 14, fontWeight: "800" },
    off: { opacity: 0.45 },
  });
}
