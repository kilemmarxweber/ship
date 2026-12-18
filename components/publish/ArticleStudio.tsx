import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import type { ImagePickerAsset } from "expo-image-picker";
import { useVideoPlayer, VideoView } from "expo-video";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  interpolateColor,
  runOnJS,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ShopPicker } from "@/components/profile/ShopPicker";
import { ArticleProcessingSheet } from "@/components/publish/ArticleProcessingSheet";
import { ArticleTemplatePanel } from "@/components/publish/ArticleTemplateSheet";
import {
  MusicStudio,
  type MusicStudioHandle,
} from "@/components/publish/MusicStudio";
import { ImageCropSheet } from "@/components/publish/ImageCropSheet";
import {
  canFilterPhoto,
  PhotoFilterSheet,
} from "@/components/publish/PhotoFilterSheet";
import { ProductFiltersScreen } from "@/components/publish/ProductFiltersScreen";
import {
  ProductImageEditorSheet,
  type MontageFocus,
  type MontageMedia,
  type MontageSave,
} from "@/components/publish/ProductImageEditorSheet";
import {
  PublishCameraScreen,
  type PublishCameraModeId,
} from "@/components/publish/PublishCameraScreen";
import { ShipButton } from "@/components/ui/ShipButton";
import { api, apiUpload, isVideoUrl, mediaUrl } from "@/src/api";
import { VIDEO_STYLE_MODELS, type VideoStyleModel } from "@/src/image-style";
import { pickFromCamera, pickMediaLibrary } from "@/src/pick-media";
import type { ProductFilterSelection } from "@/src/product-filters";
import {
  encodeSlideMotion,
  LOCAL_SOUNDTRACK_ID,
  type LocalSoundtrackClip,
} from "@/src/soundtrack";
import { BRAND, HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { appendUploadFile } from "@/src/upload-file";
import { friendlyError } from "@/src/errors";

type StudioShop = {
  id: string;
  name: string;
  currency?: string;
  logoUrl?: string | null;
};

type EmptyCaptureMode =
  "video-15" | "video-30" | "video-60" | "upload" | "photo";

const EMPTY_CAPTURE_MODES: {
  id: EmptyCaptureMode;
  label: string;
}[] = [
  { id: "video-60", label: "60s" },
  { id: "video-30", label: "30s" },
  { id: "video-15", label: "15s" },
  { id: "upload", label: "+" },
  { id: "photo", label: "camera" },
];

const EMPTY_MODE_W = 78;
/** Départ centré sur + upload (60s → 30s → 15s → + → photo). */
const EMPTY_START_INDEX = EMPTY_CAPTURE_MODES.findIndex(
  (m) => m.id === "upload",
);

const CHIP_CAPTION: Record<EmptyCaptureMode, string> = {
  "video-60": "Vidéo 60 s",
  "video-30": "Vidéo 30 s",
  "video-15": "Vidéo 15 s",
  upload: "Galerie",
  photo: "Photo",
};

/** Taille au centre ; les autres reviennent à ~58 px (même pour le +). */
const CHIP_SIZE = 74;
const CHIP_IDLE_SCALE = 58 / CHIP_SIZE;
const CHIP_IDLE_BG = "rgba(255,255,255,0.1)";
const CHIP_IDLE_BORDER = "rgba(255,255,255,0.28)";

/** 0 = au centre (choisi), 1 = sur le côté. */
function chipDistance(scrollX: number, index: number) {
  "worklet";
  return Math.min(
    1,
    Math.abs(scrollX - index * EMPTY_MODE_W) / (EMPTY_MODE_W * 0.6),
  );
}

function ChipContent({
  item,
  busy,
  color,
}: {
  item: (typeof EMPTY_CAPTURE_MODES)[number];
  busy: boolean;
  color: string;
}) {
  if (item.id === "upload") {
    return busy ? (
      <ActivityIndicator color={color} />
    ) : (
      <Ionicons name="add" size={40} color={color} />
    );
  }
  if (item.id === "photo") {
    return <Ionicons name="camera" size={28} color={color} />;
  }
  return (
    <View style={styles.modeChipCol}>
      <Text style={[styles.modeChipText, { color }]}>
        {item.label.replace("s", "")}
      </Text>
      <Text style={[styles.modeChipUnit, { color }]}>sec</Text>
    </View>
  );
}

function EmptyCaptureChip({
  item,
  index,
  scrollX,
  pulse,
  busy,
  onPress,
}: {
  item: (typeof EMPTY_CAPTURE_MODES)[number];
  index: number;
  scrollX: SharedValue<number>;
  pulse: SharedValue<number>;
  busy: boolean;
  onPress: () => void;
}) {
  // Choisi (au centre) : grand + orange. Sinon : petit, verre sombre.
  const disk = useAnimatedStyle(() => {
    const t = chipDistance(scrollX.get(), index);
    const far = Math.abs(scrollX.get() - index * EMPTY_MODE_W);
    return {
      transform: [
        {
          scale:
            interpolate(t, [0, 1], [1, CHIP_IDLE_SCALE]) *
            interpolate(
              far,
              [EMPTY_MODE_W, EMPTY_MODE_W * 2],
              [1, 0.9],
              Extrapolation.CLAMP,
            ),
        },
      ],
      backgroundColor: interpolateColor(
        t,
        [0, 1],
        [BRAND.orange, CHIP_IDLE_BG],
      ),
      borderColor: interpolateColor(
        t,
        [0, 1],
        [BRAND.orangeHot, CHIP_IDLE_BORDER],
      ),
      shadowOpacity: interpolate(t, [0, 1], [0.55, 0]),
      opacity: interpolate(
        far,
        [0, EMPTY_MODE_W, EMPTY_MODE_W * 2],
        [1, 0.9, 0.6],
        Extrapolation.CLAMP,
      ),
    };
  });
  const activeInk = useAnimatedStyle(() => ({
    opacity: 1 - chipDistance(scrollX.get(), index),
  }));
  const idleInk = useAnimatedStyle(() => ({
    opacity: chipDistance(scrollX.get(), index),
  }));
  const ring = useAnimatedStyle(() => {
    const on = 1 - chipDistance(scrollX.get(), index);
    return {
      opacity: interpolate(pulse.get(), [0, 1], [0.55, 0]) * on,
      transform: [{ scale: interpolate(pulse.get(), [0, 1], [1, 1.45]) }],
    };
  });
  const caption = useAnimatedStyle(() => {
    const t = chipDistance(scrollX.get(), index);
    return {
      opacity: 1 - t,
      transform: [{ translateY: interpolate(t, [0, 1], [0, 6]) }],
    };
  });

  return (
    <Pressable
      onPress={onPress}
      style={styles.emptyModeItem}
      accessibilityRole="button"
      accessibilityLabel={
        item.id === "upload"
          ? "Ouvrir la galerie"
          : item.id === "photo"
            ? "Caméra photo"
            : `Caméra vidéo ${item.label}`
      }
    >
      <View style={styles.chipSlot}>
        <Animated.View pointerEvents="none" style={[styles.uploadRing, ring]} />
        <Animated.View style={[styles.chipDisk, disk]}>
          <Animated.View style={[styles.chipInk, activeInk]}>
            <ChipContent item={item} busy={busy} color="#000000" />
          </Animated.View>
          <Animated.View style={[styles.chipInk, idleInk]}>
            <ChipContent item={item} busy={busy} color="#FFFFFF" />
          </Animated.View>
        </Animated.View>
      </View>
      <Animated.Text style={[styles.chipCaption, caption]} numberOfLines={1}>
        {CHIP_CAPTION[item.id]}
      </Animated.Text>
    </Pressable>
  );
}

const PHOTO_INDEX = EMPTY_CAPTURE_MODES.findIndex((m) => m.id === "photo");
/** Arrêt du défilement : délai avant de considérer le choix posé. */
const SETTLE_MS = 160;

function EmptyCaptureStrip({
  busy,
  onSelect,
}: {
  busy: boolean;
  onSelect: (mode: EmptyCaptureMode) => void;
}) {
  const listRef =
    useRef<Animated.FlatList<(typeof EMPTY_CAPTURE_MODES)[number]>>(null);
  const scrollX = useSharedValue(EMPTY_START_INDEX * EMPTY_MODE_W);
  const pulse = useSharedValue(0);
  // Largeur réelle de la bande : l'élément choisi reste pile au centre.
  const [stripW, setStripW] = useState(Dimensions.get("window").width);
  const pad = Math.max(0, (stripW - EMPTY_MODE_W) / 2);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Pas d'ouverture auto juste après un tap ou un recentrage programmé. */
  const quietUntil = useRef(0);
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollX.set(e.contentOffset.x);
    },
  });

  useEffect(() => {
    pulse.set(
      withRepeat(
        withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }),
        -1,
        false,
      ),
    );
  }, [pulse]);

  function scrollToIndex(index: number, animated: boolean) {
    listRef.current?.scrollToOffset({ offset: index * EMPTY_MODE_W, animated });
  }

  useEffect(() => {
    quietUntil.current = Date.now() + 600;
    const t = setTimeout(() => {
      scrollToIndex(EMPTY_START_INDEX, false);
      scrollX.set(EMPTY_START_INDEX * EMPTY_MODE_W);
    }, 30);
    return () => clearTimeout(t);
  }, [scrollX, pad]);

  useEffect(
    () => () => {
      if (settleTimer.current) clearTimeout(settleTimer.current);
    },
    [],
  );

  /**
   * Défilement arrêté : aimante sur l'élément le plus proche.
   * Arrêt sur la caméra (à droite) = ouverture directe de l'appareil photo,
   * puis la bande revient sur le +.
   */
  function settle(x: number) {
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => {
      const index = Math.max(
        0,
        Math.min(EMPTY_CAPTURE_MODES.length - 1, Math.round(x / EMPTY_MODE_W)),
      );
      if (Math.abs(x - index * EMPTY_MODE_W) > 1) scrollToIndex(index, true);
      if (index !== PHOTO_INDEX || Date.now() < quietUntil.current) return;
      quietUntil.current = Date.now() + 1200;
      onSelectRef.current("photo");
      setTimeout(() => scrollToIndex(EMPTY_START_INDEX, true), 700);
    }, SETTLE_MS);
  }

  useAnimatedReaction(
    () => scrollX.get(),
    (x, previous) => {
      if (previous !== null && x !== previous) runOnJS(settle)(x);
    },
  );

  return (
    <View
      style={styles.stripWrap}
      onLayout={(e) => setStripW(e.nativeEvent.layout.width)}
    >
      <Animated.FlatList
        ref={listRef}
        horizontal
        data={EMPTY_CAPTURE_MODES}
        keyExtractor={(item) => item.id}
        showsHorizontalScrollIndicator={false}
        snapToInterval={EMPTY_MODE_W}
        decelerationRate="fast"
        disableIntervalMomentum
        bounces={false}
        style={styles.modeScroll}
        contentContainerStyle={{ paddingHorizontal: pad }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        getItemLayout={(_, index) => ({
          length: EMPTY_MODE_W,
          offset: EMPTY_MODE_W * index,
          index,
        })}
        renderItem={({ item, index }) => (
          <EmptyCaptureChip
            item={item}
            index={index}
            scrollX={scrollX}
            pulse={pulse}
            busy={busy}
            onPress={() => {
              quietUntil.current = Date.now() + 1200;
              scrollToIndex(index, true);
              onSelect(item.id);
              if (item.id === "photo") {
                setTimeout(() => scrollToIndex(EMPTY_START_INDEX, true), 700);
              }
            }}
          />
        )}
      />
      <View style={styles.stripDot} pointerEvents="none" />
      <Text style={styles.stripHint}>
        Glisse pour choisir · touche pour lancer
      </Text>
    </View>
  );
}

async function optimizeStill(uri: string): Promise<string> {
  const { normalizeProductWallStill } =
    await import("@/src/product-wall-image");
  return normalizeProductWallStill(uri);
}

async function uploadAsset(asset: {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
  file?: Blob | null;
}) {
  const form = new FormData();
  await appendUploadFile(form, asset);
  form.append("variant", "product");
  const uploaded = await apiUpload<{ url?: string; posterUrl?: string }>(
    "/api/upload",
    form,
  );
  const url = uploaded.url;
  if (!url) throw new Error("Média non reçu");
  return uploaded.posterUrl ? [uploaded.posterUrl, url] : [url];
}

function StudioVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (next) => {
    next.loop = true;
    next.muted = true;
    next.volume = 0;
    next.audioMixingMode = "mixWithOthers";
    void next.play();
  });
  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="contain"
      nativeControls={false}
    />
  );
}

const TOOLS: {
  id: string;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
}[] = [
  { id: "layout", icon: "logo-instagram", label: "Modèles" },
  { id: "share", icon: "arrow-redo-outline", label: "Partager" },
  { id: "frames", icon: "copy-outline", label: "Cadres" },
  { id: "video", icon: "play-circle-outline", label: "Vidéo" },
  { id: "text", icon: "text", label: "Texte" },
  { id: "sticker", icon: "happy-outline", label: "Stickers" },
  { id: "filters", icon: "color-filter-outline", label: "Filtres" },
  { id: "crop", icon: "crop-outline", label: "Recadrer" },
  { id: "enhance", icon: "sparkles-outline", label: "Améliorer" },
];

export function ArticleStudio({
  shops,
  shopId,
  onShopId,
  images,
  onImages,
  soundtrackId,
  onSoundtrackId,
  soundtrackStartMs,
  onSoundtrackStartMs,
  localClip,
  onLocalClip,
  imageMotions,
  onImageMotions,
  mediaBusy,
  setMediaBusy,
  shopLogoUrl,
  onBack,
  onNext,
  onStory,
}: {
  shops: StudioShop[];
  shopId: string;
  onShopId: (id: string) => void;
  images: string[];
  onImages: (next: string[]) => void;
  soundtrackId: string | null;
  onSoundtrackId: (id: string | null) => void;
  soundtrackStartMs: number;
  onSoundtrackStartMs: (ms: number) => void;
  localClip: LocalSoundtrackClip | null;
  onLocalClip: (clip: LocalSoundtrackClip | null) => void;
  imageMotions: string[];
  onImageMotions: (next: string[]) => void;
  mediaBusy: boolean;
  setMediaBusy: (v: boolean) => void;
  shopLogoUrl?: string | null;
  onBack: () => void;
  onNext: () => void;
  onStory: () => void;
}) {
  const insets = useSafeAreaInsets();
  const musicRef = useRef<MusicStudioHandle>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [musicOpen, setMusicOpen] = useState(false);
  /** Tab bar masquée sur cet écran — padding safe-area uniquement. */
  const bottomPad = Math.max(insets.bottom, 12) + 12;
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  /** Filtres beauté sur le contenu réel de la photo. */
  const [beautyOpen, setBeautyOpen] = useState(false);
  const [filterSelection, setFilterSelection] =
    useState<ProductFilterSelection | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraMode, setCameraMode] = useState<PublishCameraModeId>("photo");
  const [shopOpen, setShopOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  /** Outil qui a ouvert l'éditeur de montage (texte ou stickers). */
  const [editFocus, setEditFocus] = useState<MontageFocus>("text");
  const [cropOpen, setCropOpen] = useState(false);
  /** « Améliorer » : filtres photo, « Studio net » présélectionné. */
  const [enhanceOpen, setEnhanceOpen] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [trackTitle, setTrackTitle] = useState<string | null>(null);
  /** URL dont l'image est chargée : prêt = c'est l'image affichée. */
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const urlsRef = useRef(images);

  useEffect(() => {
    urlsRef.current = images;
  }, [images]);

  const safeIndex =
    images.length === 0
      ? 0
      : Math.min(activeIndex, Math.max(0, images.length - 1));
  const activeUrl = images[safeIndex] ?? null;
  const activeUri = activeUrl ? (mediaUrl(activeUrl) ?? activeUrl) : null;
  const activeIsVideo = activeUrl ? isVideoUrl(activeUrl) : false;
  /** Autoplay son uniquement s’il n’y a que des images (pas de vidéo). */
  const stillsOnly =
    images.length > 0 && images.every((url) => !isVideoUrl(url));

  const imageReady = loadedUrl !== null && loadedUrl === activeUrl;

  const selectedModelId = useMemo(() => {
    if (!imageMotions.length) return null;
    const joined = imageMotions.join("|");
    for (const model of VIDEO_STYLE_MODELS) {
      const encoded = model.motions.map((m) => encodeSlideMotion(m)).join("|");
      if (joined.startsWith(encoded) || joined === encoded) return model.id;
    }
    return null;
  }, [imageMotions]);

  const montageMedias: MontageMedia[] = useMemo(
    () =>
      images.map((url) => ({
        url,
        uri: mediaUrl(url) ?? url,
        video: isVideoUrl(url),
        width: 0,
        ratio: isVideoUrl(url) ? 9 / 16 : 1,
      })),
    [images],
  );

  const ingest = useCallback(
    async (assets: ImagePickerAsset[]) => {
      if (!assets.length) return;
      setMediaBusy(true);
      setUploadPct(0);
      try {
        const next = [...urlsRef.current];
        let index = 0;
        for (const asset of assets) {
          if (next.length >= 12) break;
          index += 1;
          setUploadPct(Math.round((index / assets.length) * 100));
          const isVideo = (asset.type ?? "").includes("video");
          let uploadUri = asset.uri;
          if (!isVideo) uploadUri = await optimizeStill(asset.uri);
          const uploaded = await uploadAsset({ ...asset, uri: uploadUri });
          for (const url of uploaded) {
            if (!next.includes(url) && next.length < 12) next.push(url);
          }
        }
        urlsRef.current = next;
        onImages(next);
        if (next.length) setActiveIndex(next.length - 1);
      } catch (cause) {
        showToast(
          cause instanceof Error ? friendlyError(cause) : "Import impossible",
          "error",
        );
      } finally {
        setMediaBusy(false);
        setUploadPct(0);
      }
    },
    [onImages, setMediaBusy],
  );

  /** + = galerie · 15s/30s/60s/photo = ouvre la caméra */
  async function captureMedia(
    mode: "upload" | "video-60" | "video-30" | "video-15" | "photo",
  ) {
    if (mediaBusy) {
      showToast("Patiente, le média se charge encore.", "info");
      return;
    }
    if (images.length >= 12) return;

    if (mode === "upload") {
      const limit = Math.max(1, 12 - images.length);
      setMediaBusy(true);
      try {
        const picked = await pickMediaLibrary({ kind: "mixed", limit });
        if (!picked.length) {
          setMediaBusy(false);
          return;
        }
        await ingest(picked);
      } catch (cause) {
        setMediaBusy(false);
        showToast(
          cause instanceof Error ? friendlyError(cause) : "Galerie impossible",
          "error",
        );
      }
      return;
    }

    // Android : la caméra système se lance vraiment (CameraView embarquée échoue souvent).
    if (Platform.OS === "android") {
      const video =
        mode === "video-15" || mode === "video-30" || mode === "video-60";
      const maxDuration =
        mode === "video-15" ? 15 : mode === "video-30" ? 30 : 60;
      setMediaBusy(true);
      try {
        const picked = await pickFromCamera({
          kind: video ? "videos" : "images",
          facing: "front",
          videoMaxDuration: maxDuration,
        });
        if (!picked.length) {
          setMediaBusy(false);
          return;
        }
        await ingest(picked);
      } catch (cause) {
        setMediaBusy(false);
        showToast(
          cause instanceof Error ? friendlyError(cause) : "Caméra impossible",
          "error",
        );
      }
      return;
    }

    const nextMode: PublishCameraModeId =
      mode === "photo"
        ? "photo"
        : mode === "video-15"
          ? "15s"
          : mode === "video-30"
            ? "30s"
            : "60s";
    setCameraMode(nextMode);
    setCameraOpen(true);
  }

  async function addMedia(kind: "mixed" | "videos" = "mixed") {
    if (kind === "videos") {
      await captureMedia("video-60");
      return;
    }
    await captureMedia("upload");
  }

  async function onCameraCaptured(asset: {
    uri: string;
    fileName: string;
    mimeType: string;
  }) {
    setCameraOpen(false);
    if (images.length >= 12) return;
    const video = asset.mimeType.startsWith("video/");
    await ingest([
      {
        uri: asset.uri,
        width: 0,
        height: 0,
        fileName: asset.fileName,
        mimeType: asset.mimeType,
        type: video ? "video" : "image",
      } as ImagePickerAsset,
    ]);
  }

  function clearSound() {
    onLocalClip(null);
    onSoundtrackId(null);
    onSoundtrackStartMs(0);
    setTrackTitle(null);
  }

  function applyTemplate(model: VideoStyleModel) {
    const motions = model.motions.map((m) => encodeSlideMotion(m));
    const next = images.map((_, i) => motions[i % motions.length]!);
    onImageMotions(next);
    setTemplatesOpen(false);
    showToast(`Modèle « ${model.label} » appliqué`, "success");
  }

  /** Outil dont le panneau est ouvert (bouton en surbrillance). */
  const activeTool = templatesOpen
    ? "layout"
    : cropOpen
      ? "crop"
      : enhanceOpen
        ? "enhance"
        : beautyOpen || filtersOpen
          ? "filters"
          : editing
            ? editFocus
            : null;

  /** Photo seulement (recadrage, amélioration) : explique sinon. */
  function needPhoto(action: string) {
    if (!images.length) {
      showToast("Ajoute d’abord une photo ou vidéo", "info");
      return false;
    }
    if (activeIsVideo) {
      showToast(`${action} : choisis une photo en bas`, "info");
      return false;
    }
    return true;
  }

  function closePanels() {
    setTemplatesOpen(false);
    setBeautyOpen(false);
    setFiltersOpen(false);
    setCropOpen(false);
    setEnhanceOpen(false);
    setEditing(false);
  }

  // Chaque bouton du rail ouvre SON contenu (avant, texte / stickers /
  // recadrer / améliorer ouvraient tous le même éditeur de texte).
  function onTool(id: string) {
    if (id !== "share" && id !== "video") closePanels();
    switch (id) {
      case "layout":
      case "frames":
        setTemplatesOpen(true);
        break;
      case "filters":
        if (!images.length) {
          showToast("Ajoute d’abord une photo ou vidéo", "info");
          return;
        }
        if (activeIsVideo) {
          // Vidéo : looks / essayage (les filtres beauté sont pour les photos).
          setFiltersOpen(true);
          return;
        }
        setBeautyOpen(true);
        break;
      case "video":
        void addMedia("videos");
        break;
      case "text":
      case "sticker":
        if (!images.length) {
          showToast("Ajoute d’abord une photo ou vidéo", "info");
          return;
        }
        if (id === "sticker" && !shopLogoUrl) {
          showToast("Ajoute un logo à ta boutique pour le poser", "info");
        }
        setEditFocus(id);
        setEditing(true);
        break;
      case "crop":
        if (!needPhoto("Recadrer")) return;
        setCropOpen(true);
        break;
      case "enhance":
        if (!needPhoto("Améliorer")) return;
        if (activeUrl && !canFilterPhoto(activeUrl)) {
          showToast("Patiente, la photo s’envoie encore", "info");
          return;
        }
        setEnhanceOpen(true);
        break;
      case "share":
        showToast("Continue avec Suivant pour publier", "info");
        break;
      default:
        break;
    }
  }

  /** Remplace la photo affichée par sa version recadrée (envoyée d'abord). */
  async function handleCropped(localUri: string) {
    const target = activeUrl;
    if (!target) return false;
    setMediaBusy(true);
    try {
      const uploaded = await uploadAsset({
        uri: localUri,
        fileName: "cropped-product.jpg",
        mimeType: "image/jpeg",
      });
      const replacement = uploaded[0];
      if (!replacement) throw new Error("Photo recadrée non reçue");
      const next = urlsRef.current.map((url) =>
        url === target ? replacement : url,
      );
      urlsRef.current = next;
      onImages(next);
      showToast("Photo recadrée", "success");
      return true;
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Recadrage impossible",
        "error",
      );
      return false;
    } finally {
      setMediaBusy(false);
    }
  }

  function replaceActive(nextUrl: string) {
    const target = activeUrl;
    const next = urlsRef.current.map((url) => (url === target ? nextUrl : url));
    urlsRef.current = next;
    onImages(next);
  }

  function captureFilterVideo() {
    setFiltersOpen(false);
    void captureMedia("video-60");
  }

  async function handleMontageSave(result: MontageSave) {
    setMediaBusy(true);
    try {
      let replacement = "";
      if (result.kind === "video") {
        const captioned = await api<{ url?: string }>("/api/media/caption", {
          method: "POST",
          body: JSON.stringify({
            url: result.targetUrl,
            text: result.text,
            position: result.position,
            size: result.size,
          }),
        });
        replacement = captioned.url ?? "";
        if (!replacement) throw new Error("Vidéo retouchée non reçue");
      } else {
        const uploaded = await uploadAsset({
          uri: result.uri,
          fileName: "retouched-product.jpg",
          mimeType: "image/jpeg",
          file: result.file,
        });
        replacement = uploaded[0] ?? "";
      }
      if (!replacement) throw new Error("Média non reçu");
      const next = urlsRef.current.map((url) =>
        url === result.targetUrl ? replacement : url,
      );
      urlsRef.current = next;
      onImages(next);
      setEditing(false);
      return true;
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Retouche impossible",
        "error",
      );
      return false;
    } finally {
      setMediaBusy(false);
    }
  }

  const canContinue = Boolean(shopId && images.length && !mediaBusy);
  const musicLabel =
    trackTitle ||
    (soundtrackId === LOCAL_SOUNDTRACK_ID && localClip
      ? localClip.title
      : soundtrackId
        ? "Son sélectionné"
        : "Ajouter un son");

  return (
    <View style={styles.root}>
      <View style={styles.canvas}>
        {activeUri ? (
          activeIsVideo ? (
            <StudioVideo uri={activeUri} />
          ) : (
            <Image
              source={{ uri: activeUri }}
              style={StyleSheet.absoluteFill}
              contentFit="contain"
              onLoad={() => setLoadedUrl(activeUrl)}
              onError={() => setLoadedUrl(null)}
            />
          )
        ) : (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>Ajoute des photos ou vidéos</Text>
            <EmptyCaptureStrip
              busy={mediaBusy}
              onSelect={(mode) => void captureMedia(mode)}
            />
          </View>
        )}
      </View>

      <View
        pointerEvents="box-none"
        style={[styles.overlay, { paddingTop: insets.top + 4 }]}
      >
        <View style={styles.topBar}>
          <Pressable
            onPress={onBack}
            hitSlop={10}
            style={styles.iconHit}
            accessibilityLabel="Retour"
          >
            <Ionicons name="chevron-back" size={28} color="#FFFFFF" />
          </Pressable>

          <Pressable
            style={styles.musicPill}
            onPress={() => setMusicOpen(true)}
            accessibilityLabel="Choisir un son"
          >
            <Ionicons name="musical-notes" size={14} color="#FFFFFF" />
            <Text style={styles.musicText} numberOfLines={1}>
              {musicLabel}
            </Text>
            {soundtrackId ? (
              <Pressable
                onPress={() => clearSound()}
                hitSlop={8}
                accessibilityLabel="Retirer le son"
              >
                <Ionicons name="close" size={14} color="#FFFFFF" />
              </Pressable>
            ) : null}
          </Pressable>

          <Pressable
            onPress={() => setShopOpen((v) => !v)}
            hitSlop={10}
            style={styles.iconHit}
            accessibilityLabel="Boutique"
          >
            <Ionicons name="settings-outline" size={22} color="#FFFFFF" />
          </Pressable>
        </View>

        {shopOpen ? (
          <View style={styles.shopCard}>
            <Text style={styles.shopLabel}>Boutique</Text>
            <ShopPicker
              shops={shops}
              value={shopId}
              placeholder="Choisir une boutique"
              onChange={onShopId}
            />
          </View>
        ) : null}

        <View style={styles.rightRail}>
          {TOOLS.map((tool) => {
            const on =
              activeTool === tool.id ||
              (tool.id === "frames" && activeTool === "layout");
            return (
              <Pressable
                key={tool.id}
                onPress={() => onTool(tool.id)}
                style={({ pressed }) => [
                  styles.toolBtn,
                  on && styles.toolBtnOn,
                  pressed && styles.toolBtnPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={tool.label}
                accessibilityState={{ selected: on }}
                hitSlop={4}
              >
                <Ionicons name={tool.icon} size={20} color="#FFFFFF" />
              </Pressable>
            );
          })}
        </View>

        <View style={[styles.bottom, { paddingBottom: bottomPad }]}>
          {templatesOpen ? (
            <ArticleTemplatePanel
              visible
              selectedId={selectedModelId}
              previewUrl={activeUrl}
              onSelect={applyTemplate}
              onClose={() => setTemplatesOpen(false)}
            />
          ) : (
            <>
              <Pressable
                onPress={() => setTemplatesOpen(true)}
                style={styles.chevronDown}
                hitSlop={8}
                accessibilityLabel="Modèles"
              >
                <Ionicons name="chevron-down" size={18} color="#FFFFFF" />
              </Pressable>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.thumbs}
              >
                <Pressable
                  onPress={() => setTemplatesOpen(true)}
                  style={styles.thumbSlot}
                  accessibilityLabel="Grille modèles"
                >
                  <Ionicons
                    name="grid-outline"
                    size={22}
                    color="rgba(255,255,255,0.55)"
                  />
                </Pressable>

                {images.map((url, index) => {
                  const uri = mediaUrl(url) ?? url;
                  const on = index === safeIndex;
                  return (
                    <Pressable
                      key={`${url}-${index}`}
                      onPress={() => setActiveIndex(index)}
                      style={[styles.thumb, on && styles.thumbOn]}
                    >
                      <Image
                        source={{ uri }}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                      />
                      {isVideoUrl(url) ? (
                        <View style={styles.vidBadge}>
                          <Ionicons name="play" size={10} color="#fff" />
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}

                {images.length < 12 ? (
                  <Pressable
                    onPress={() => void captureMedia("upload")}
                    style={styles.thumbSlot}
                    accessibilityLabel="Ajouter un média"
                  >
                    {mediaBusy ? (
                      <ActivityIndicator color={BRAND.orange} />
                    ) : (
                      <Ionicons name="add" size={26} color={BRAND.orange} />
                    )}
                  </Pressable>
                ) : null}
              </ScrollView>
            </>
          )}

          <View style={styles.actions}>
            <ShipButton
              label="Ma story"
              variant="ghost"
              disabled={!shopId}
              onPress={onStory}
              style={[styles.storyBtn, styles.storyBtnSurface]}
              accessibilityLabel="Ma story"
            >
              {shopLogoUrl ? (
                <Image
                  source={{ uri: mediaUrl(shopLogoUrl) ?? shopLogoUrl }}
                  style={[styles.avatar, { borderColor: BRAND.orange }]}
                  contentFit="cover"
                />
              ) : (
                <View
                  style={[
                    styles.avatar,
                    styles.avatarFallback,
                    { borderColor: BRAND.orange },
                  ]}
                >
                  <Ionicons name="person" size={12} color="#FFFFFF" />
                </View>
              )}
              <Text
                style={styles.storyText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
              >
                Ma story
              </Text>
            </ShipButton>

            <ShipButton
              label={mediaBusy ? "Upload…" : "Suivant"}
              variant="orange"
              icon="flash"
              busy={mediaBusy}
              disabled={!canContinue}
              onPress={onNext}
              style={styles.nextBtn}
              accessibilityLabel="Suivant"
            />
          </View>
        </View>
      </View>

      <MusicStudio
        ref={musicRef}
        hideEntry
        open={musicOpen}
        onOpenChange={setMusicOpen}
        productTitle=""
        images={images}
        soundtrackId={soundtrackId}
        onSoundtrackId={(id) => {
          onSoundtrackId(id);
          if (!id) setTrackTitle(null);
        }}
        startMs={soundtrackStartMs}
        onStartMs={onSoundtrackStartMs}
        localClip={localClip}
        onLocalClip={(clip) => {
          onLocalClip(clip);
          if (clip) setTrackTitle(clip.title);
        }}
        imageMotions={imageMotions}
        onImageMotions={onImageMotions}
        storyChrome
        onTrackLabel={setTrackTitle}
        bedAutoPlay={stillsOnly && imageReady && !musicOpen}
      />

      {editing && images[0] ? (
        <ProductImageEditorSheet
          open={editing}
          medias={montageMedias}
          initialUrl={activeUrl ?? images[0]}
          logoUri={shopLogoUrl}
          focus={editFocus}
          onClose={() => setEditing(false)}
          onSave={handleMontageSave}
        />
      ) : null}

      <ArticleProcessingSheet
        visible={mediaBusy && uploadPct > 0}
        progress={uploadPct}
        title="Traitement..."
        subtitle="Reste sur cet écran pour terminer le traitement"
      />

      {cropOpen && activeUri && !activeIsVideo ? (
        <ImageCropSheet
          key={activeUri}
          open
          uri={activeUri}
          onClose={() => setCropOpen(false)}
          onApplied={handleCropped}
        />
      ) : null}

      {enhanceOpen && activeUrl && !activeIsVideo ? (
        <PhotoFilterSheet
          key={`enhance-${activeUrl}`}
          open
          url={activeUrl}
          title="Améliorer la photo"
          initialFilter="studio"
          onClose={() => setEnhanceOpen(false)}
          onApplied={replaceActive}
        />
      ) : null}

      {beautyOpen && activeUrl && !activeIsVideo ? (
        <PhotoFilterSheet
          key={activeUrl}
          open
          url={activeUrl}
          onClose={() => setBeautyOpen(false)}
          onApplied={(nextUrl) => {
            const target = activeUrl;
            const next = urlsRef.current.map((url) =>
              url === target ? nextUrl : url,
            );
            urlsRef.current = next;
            onImages(next);
          }}
          extraAction={{
            label: "Essayage mannequin & looks",
            onPress: () => {
              setBeautyOpen(false);
              setFiltersOpen(true);
            },
          }}
        />
      ) : null}

      {filtersOpen && activeUrl ? (
        <View style={styles.filtersOverlay}>
          <ProductFiltersScreen
            productImageUrl={activeUrl}
            productTitle={
              filterSelection?.category === "beaute"
                ? "Makeup look"
                : "T-shirt Oversize"
            }
            productCategory="mode haut"
            onClose={() => setFiltersOpen(false)}
            onApply={setFilterSelection}
            onNewVideo={captureFilterVideo}
          />
        </View>
      ) : null}

      {cameraOpen ? (
        <View style={styles.filtersOverlay}>
          <PublishCameraScreen
            key={cameraMode}
            initialMode={cameraMode}
            onClose={() => setCameraOpen(false)}
            onCaptured={(asset) => void onCameraCaptured(asset)}
            onOpenSound={() => {
              setCameraOpen(false);
              setMusicOpen(true);
            }}
            onTexte={() => {
              setCameraOpen(false);
              if (images.length) setEditing(true);
              else showToast("Capture d’abord une photo", "info");
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000000" },
  canvas: { ...StyleSheet.absoluteFill, backgroundColor: "#000000" },
  filtersOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 40,
    backgroundColor: "#000000",
  },
  overlay: { flex: 1, justifyContent: "space-between" },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    gap: 8,
  },
  iconHit: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  musicPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "center",
    maxWidth: 220,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "rgba(28,28,30,0.92)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: HAIRLINE,
  },
  musicText: {
    flex: 1,
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "600",
  },
  shopCard: {
    marginHorizontal: 16,
    marginTop: 8,
    padding: 12,
    borderRadius: 16,
    backgroundColor: "rgba(28,28,30,0.96)",
    gap: 8,
  },
  shopLabel: {
    color: "rgba(255,255,255,0.55)",
    fontWeight: "700",
    fontSize: 12,
  },
  rightRail: {
    position: "absolute",
    right: 6,
    top: 96,
    // Place pour miniatures + Ma story / Suivant (tab bar absente).
    bottom: 168,
    gap: 6,
    alignItems: "center",
    justifyContent: "flex-start",
  },
  // Fond sombre : icônes lisibles même sur une photo claire.
  toolBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.42)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.22)",
  },
  toolBtnOn: {
    backgroundColor: BRAND.orange,
    borderColor: BRAND.orange,
  },
  toolBtnPressed: { transform: [{ scale: 0.92 }], opacity: 0.85 },
  bottom: {
    gap: 8,
    paddingHorizontal: 12,
    zIndex: 2,
  },
  chevronDown: { alignSelf: "center", paddingVertical: 2 },
  thumbs: {
    gap: 8,
    alignItems: "center",
    paddingHorizontal: 4,
    minHeight: 64,
  },
  thumbSlot: {
    width: 56,
    height: 56,
    borderRadius: 10,
    borderCurve: "continuous",
    backgroundColor: BRAND.black,
    borderWidth: 1.5,
    borderColor: BRAND.orange,
    alignItems: "center",
    justifyContent: "center",
  },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: 10,
    borderCurve: "continuous",
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "transparent",
  },
  thumbOn: { borderColor: "#FFFFFF" },
  vidBadge: {
    position: "absolute",
    right: 4,
    bottom: 4,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  actions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  storyBtn: {
    flex: 0.92,
    height: 48,
    minHeight: 48,
    maxHeight: 48,
    paddingHorizontal: 10,
    paddingVertical: 0,
  },
  storyBtnSurface: {
    backgroundColor: "rgba(255,255,255,0.1)",
    borderColor: "rgba(255,255,255,0.28)",
  },
  storyText: {
    flexShrink: 1,
    fontWeight: "800",
    fontSize: 14,
    letterSpacing: 0.15,
    includeFontPadding: false,
    textAlign: "center",
    color: "#FFFFFF",
  },
  avatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    flexShrink: 0,
  },
  avatarFallback: {
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  nextBtn: {
    flex: 1,
    height: 48,
    minHeight: 48,
    maxHeight: 48,
    paddingVertical: 0,
  },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 16,
  },
  stripWrap: { width: "100%", alignItems: "center" },
  modeScroll: { flexGrow: 0, width: "100%", height: 124 },
  emptyModeItem: {
    width: EMPTY_MODE_W,
    height: 124,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  chipSlot: {
    width: 84,
    height: 84,
    alignItems: "center",
    justifyContent: "center",
  },
  uploadRing: {
    position: "absolute",
    width: CHIP_SIZE,
    height: CHIP_SIZE,
    borderRadius: CHIP_SIZE / 2,
    borderWidth: 2,
    borderColor: BRAND.orange,
  },
  chipDisk: {
    width: CHIP_SIZE,
    height: CHIP_SIZE,
    borderRadius: CHIP_SIZE / 2,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: BRAND.orange,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
  },
  chipInk: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  modeChipCol: { alignItems: "center" },
  modeChipText: {
    color: "#FFFFFF",
    fontSize: 18,
    lineHeight: 20,
    fontWeight: "900",
    includeFontPadding: false,
  },
  modeChipUnit: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 9,
    lineHeight: 11,
    fontWeight: "800",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  chipCaption: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "800",
    width: EMPTY_MODE_W + 30,
    textAlign: "center",
  },
  stripDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: BRAND.orange,
    marginTop: 2,
  },
  stripHint: {
    marginTop: 10,
    color: "rgba(255,255,255,0.55)",
    fontSize: 12,
    fontWeight: "600",
  },
  emptyTitle: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "800",
    textAlign: "center",
    marginBottom: 4,
  },
});
