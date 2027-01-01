import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import type { ImagePickerAsset } from "expo-image-picker";
import { useIsFocused } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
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

import { ProductWallImage } from "@/components/media/ProductWallImage";
import { MontagePlayer } from "@/components/montage/MontagePlayer";
import { ArticleProcessingSheet } from "@/components/publish/ArticleProcessingSheet";
import { ArticleTemplatePanel } from "@/components/publish/ArticleTemplateSheet";
import {
  MusicStudio,
  type MusicStudioHandle,
} from "@/components/publish/MusicStudio";
import { MixPreview } from "@/components/publish/MusicMixPanel";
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
import { useBackLevel } from "@/src/nav/back";
import { askConfirm } from "@/src/confirm";
import { DEFAULT_VIDEO_MIX, isVideoOnlyMedia, type VideoMixSettings } from "@/src/video-mix";
import { useVideoFill } from "@/components/media/useVideoFill";
import { SellSteps } from "@/components/publish/SellKit";
import { useWantedTheme } from "@/components/wanted/wanted-theme";
import { buildMontage } from "@/src/montage/build";
import type { VideoChoice, VideoPlan } from "@/src/montage/choice";
import { defaultDurationMs } from "@/src/montage/templates";
import { pickFromCamera, pickMediaLibrary } from "@/src/pick-media";
import type { ProductFilterSelection } from "@/src/product-filters";
import { libraryTrackById } from "@/src/sound-library";
import {
  LOCAL_SOUNDTRACK_ID,
  type LocalSoundtrackClip,
} from "@/src/soundtrack";
import { BRAND, HAIRLINE, lightColors } from "@/src/theme";
import { useColors } from "@/src/use-colors";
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
  { id: "upload", label: "+" },
  { id: "video-15", label: "15s" },
  { id: "photo", label: "camera" },
];

const EMPTY_MODE_W = 78;
/** Départ centré sur + upload, deux choix de chaque côté (60s → 30s → + → 15s → photo). */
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
/** Éléments du bord : encore un peu plus petits. */
const CHIP_EDGE_SCALE = 0.9;
const CHIP_IDLE_BG = "rgba(255,255,255,0.1)";
const CHIP_IDLE_BORDER = "rgba(255,255,255,0.28)";

/** Petit écran : on resserre la bande pour voir les cinq choix en entier. */
function chipWidth(stripW: number) {
  const edge =
    EMPTY_MODE_W * 2 + (CHIP_SIZE * CHIP_IDLE_SCALE * CHIP_EDGE_SCALE) / 2;
  const fit = Math.min(1, (stripW / 2 - 6) / edge);
  return Math.max(48, Math.floor(EMPTY_MODE_W * fit));
}

/** 0 = au centre (choisi), 1 = sur le côté. */
function chipDistance(scrollX: number, index: number, itemW: number) {
  "worklet";
  return Math.min(1, Math.abs(scrollX - index * itemW) / (itemW * 0.6));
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
  itemW,
  scrollX,
  pulse,
  busy,
  onPress,
}: {
  item: (typeof EMPTY_CAPTURE_MODES)[number];
  index: number;
  itemW: number;
  scrollX: SharedValue<number>;
  pulse: SharedValue<number>;
  busy: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  const light = c === lightColors;
  const idleBg = light ? "#FFFFFF" : CHIP_IDLE_BG;
  const idleBorder = light ? c.fieldBorder : CHIP_IDLE_BORDER;
  // Choisi (au centre) : grand + orange. Sinon : petit, verre sombre.
  const disk = useAnimatedStyle(() => {
    const t = chipDistance(scrollX.get(), index, itemW);
    const far = Math.abs(scrollX.get() - index * itemW);
    return {
      transform: [
        {
          scale:
            (itemW / EMPTY_MODE_W) *
            interpolate(t, [0, 1], [1, CHIP_IDLE_SCALE]) *
            interpolate(
              far,
              [itemW, itemW * 2],
              [1, CHIP_EDGE_SCALE],
              Extrapolation.CLAMP,
            ),
        },
      ],
      backgroundColor: interpolateColor(
        t,
        [0, 1],
        [BRAND.orange, idleBg],
      ),
      borderColor: interpolateColor(
        t,
        [0, 1],
        [BRAND.orangeHot, idleBorder],
      ),
      shadowOpacity: interpolate(t, [0, 1], [0.55, 0]),
      opacity: interpolate(
        far,
        [0, itemW, itemW * 2],
        [1, 0.9, 0.6],
        Extrapolation.CLAMP,
      ),
    };
  });
  const activeInk = useAnimatedStyle(() => ({
    opacity: 1 - chipDistance(scrollX.get(), index, itemW),
  }));
  const idleInk = useAnimatedStyle(() => ({
    opacity: chipDistance(scrollX.get(), index, itemW),
  }));
  const ring = useAnimatedStyle(() => {
    const on = 1 - chipDistance(scrollX.get(), index, itemW);
    return {
      opacity: interpolate(pulse.get(), [0, 1], [0.55, 0]) * on,
      transform: [
        {
          scale:
            (itemW / EMPTY_MODE_W) * interpolate(pulse.get(), [0, 1], [1, 1.45]),
        },
      ],
    };
  });
  const caption = useAnimatedStyle(() => {
    const t = chipDistance(scrollX.get(), index, itemW);
    return {
      opacity: 1 - t,
      transform: [{ translateY: interpolate(t, [0, 1], [0, 6]) }],
    };
  });

  return (
    <Pressable
      onPress={onPress}
      style={[styles.emptyModeItem, { width: itemW }]}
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
            <ChipContent item={item} busy={busy} color={light ? c.text : "#FFFFFF"} />
          </Animated.View>
        </Animated.View>
      </View>
      <Animated.Text
        style={[styles.chipCaption, light && { color: c.text }, caption]}
        numberOfLines={1}
      >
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
  const { width: windowW } = useWindowDimensions();
  const [stripW, setStripW] = useState(windowW);
  const itemW = chipWidth(stripW);
  const pad = Math.max(0, (stripW - itemW) / 2);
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
    listRef.current?.scrollToOffset({ offset: index * itemW, animated });
  }

  useEffect(() => {
    quietUntil.current = Date.now() + 600;
    const t = setTimeout(() => {
      const offset = EMPTY_START_INDEX * itemW;
      listRef.current?.scrollToOffset({ offset, animated: false });
      scrollX.set(offset);
    }, 30);
    return () => clearTimeout(t);
  }, [scrollX, pad, itemW]);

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
        Math.min(EMPTY_CAPTURE_MODES.length - 1, Math.round(x / itemW)),
      );
      if (Math.abs(x - index * itemW) > 1) scrollToIndex(index, true);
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
        snapToInterval={itemW}
        decelerationRate="fast"
        disableIntervalMomentum
        bounces={false}
        style={styles.modeScroll}
        contentContainerStyle={{ paddingHorizontal: pad }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        getItemLayout={(_, index) => ({
          length: itemW,
          offset: itemW * index,
          index,
        })}
        renderItem={({ item, index }) => (
          <EmptyCaptureChip
            item={item}
            index={index}
            itemW={itemW}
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

/** Le lecteur expose `muted` comme propriété : modifié hors composant (compilateur React). */
function setPlayerMuted(player: { muted: boolean }, muted: boolean) {
  player.muted = muted;
}

/**
 * Aperçu d'une vidéo importée, avec son son, en boucle : elle remplit le
 * cadre comme sur le mur (pas de bandes sur les côtés, pas de zoom) ; une
 * vidéo bien plus large que le cadre reste entière.
 */
function StudioVideo({ uri, playing }: { uri: string; playing: boolean }) {
  const [muted, setMuted] = useState(false);
  const player = useVideoPlayer(uri, (next) => {
    next.loop = true;
    next.muted = false;
    next.volume = 1;
  });
  const { contentFit, onLayout } = useVideoFill(player);
  // Lancée dès qu'elle est chargée (avant, `play()` est sans effet sur le web),
  // et mise en pause quand un autre panneau couvre le studio.
  useEffect(() => {
    let retry: ReturnType<typeof setTimeout> | null = null;
    const start = () => {
      player.play();
      if (Platform.OS !== "web") return;
      // Navigateur qui refuse le son sans geste : la vidéo part en muet.
      retry = setTimeout(() => {
        if (player.playing) return;
        player.muted = true;
        setMuted(true);
        player.play();
      }, 600);
    };
    if (!playing) player.pause();
    else if (player.status === "readyToPlay") start();
    const subscription = player.addListener("statusChange", ({ status }) => {
      if (status === "readyToPlay" && playing) start();
    });
    return () => {
      subscription.remove();
      if (retry) clearTimeout(retry);
    };
  }, [player, playing]);

  return (
    <View style={styles.videoStage} onLayout={onLayout}>
      <VideoView
        player={player}
        style={styles.videoFill}
        contentFit={contentFit}
        nativeControls={false}
      />
      <Pressable
        onPress={() => {
          setPlayerMuted(player, !muted);
          setMuted(!muted);
          if (playing) player.play();
        }}
        hitSlop={8}
        style={styles.soundBtn}
        accessibilityRole="button"
        accessibilityLabel={muted ? "Activer le son" : "Couper le son"}
      >
        <Ionicons name={muted ? "volume-mute" : "volume-high"} size={20} color="#FFFFFF" />
      </Pressable>
    </View>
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
  videoMix = null,
  onVideoMix,
  video,
  videoChoice,
  onVideoChoice,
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
  /** Musique mixée dans la vidéo (articles « vidéo seulement »). */
  videoMix?: VideoMixSettings | null;
  onVideoMix?: (next: VideoMixSettings) => void;
  /** Vidéo à partir des photos (modèle résolu), ou null. */
  video: VideoPlan | null;
  /** Choix de la personne (champs null = automatique ; null = sans modèle). */
  videoChoice: VideoChoice | null;
  onVideoChoice: (next: VideoChoice | null) => void;
  mediaBusy: boolean;
  setMediaBusy: (v: boolean) => void;
  shopLogoUrl?: string | null;
  onBack: () => void;
  onNext: () => void;
  onStory: () => void;
}) {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const focused = useIsFocused();
  // Clair : fond clair, boutons blancs et encre foncée (lisibles sur une photo).
  const light = c === lightColors;
  const ink = light ? c.text : "#FFFFFF";
  const { T } = useWantedTheme();
  /** Rien à retoucher : ni outils, ni son, ni modèles. */
  const empty = images.length === 0;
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
  useBackLevel(filtersOpen, () => setFiltersOpen(false));
  useBackLevel(cameraOpen, () => setCameraOpen(false));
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
  /** Dernier média retiré : « Annuler » possible quelques secondes. */
  const [removed, setRemoved] = useState<{
    url: string;
    index: number;
    motion: string | null;
  } | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    urlsRef.current = images;
  }, [images]);

  useEffect(
    () => () => {
      if (undoTimer.current) clearTimeout(undoTimer.current);
    },
    [],
  );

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
  /** Vidéo seulement : la musique choisie sera mixée dans la vidéo. */
  // (la vignette .jpg d'une vidéo envoyée n'est pas une photo)
  const videosOnly = isVideoOnlyMedia(images);
  const firstVideo = images.find((url) => isVideoUrl(url)) ?? null;
  const mixVideoUri = videosOnly && onVideoMix && firstVideo ? (mediaUrl(firstVideo) ?? firstVideo) : null;
  const [selectedMusic, setSelectedMusic] = useState<{ uri: string; durationMs: number } | null>(null);

  /** Aperçu vidéo en pause (toucher le canevas). */
  const [paused, setPaused] = useState(false);
  const shopName = shops.find((shop) => shop.id === shopId)?.name ?? null;
  // Tempo et crédit du son de la bibliothèque (coupes sur les temps).
  const libraryTrack = useMemo(
    () => (soundtrackId && soundtrackId !== LOCAL_SOUNDTRACK_ID ? libraryTrackById(soundtrackId) : null),
    [soundtrackId],
  );
  const imageUris = useMemo(() => images.map((url) => mediaUrl(url) ?? url), [images]);
  /** Extrait joué en direct dans le studio : la même recette que le MP4. */
  const previewSpec = useMemo(() => {
    if (!video || !stillsOnly) return null;
    return buildMontage({
      templateId: video.templateId,
      imageCount: images.length,
      durationMs: video.durationMs,
      bpm: libraryTrack?.bpm ?? null,
      trackMs: libraryTrack ? libraryTrack.durationMs - soundtrackStartMs : null,
      shopName,
    });
  }, [images.length, libraryTrack, shopName, soundtrackStartMs, stillsOnly, video]);

  const imageReady = previewSpec !== null || (loadedUrl !== null && loadedUrl === activeUrl);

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

  /** Retire un média importé (le suivant prend sa place à l'écran). */
  function removeMedia(index: number) {
    const current = urlsRef.current;
    const url = current[index];
    if (!url || mediaBusy) return;
    const next = current.filter((_, i) => i !== index);
    urlsRef.current = next;
    onImages(next);
    const motion = index < imageMotions.length ? imageMotions[index]! : null;
    if (motion !== null) {
      onImageMotions(imageMotions.filter((_, i) => i !== index));
    }
    setActiveIndex(
      index < safeIndex
        ? safeIndex - 1
        : Math.min(safeIndex, Math.max(0, next.length - 1)),
    );
    setRemoved({ url, index, motion });
    if (undoTimer.current) clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setRemoved(null), 5000);
  }

  function undoRemove() {
    if (undoTimer.current) clearTimeout(undoTimer.current);
    const last = removed;
    setRemoved(null);
    const current = urlsRef.current;
    if (!last || current.length >= 12 || current.includes(last.url)) return;
    const at = Math.min(last.index, current.length);
    const next = [...current.slice(0, at), last.url, ...current.slice(at)];
    urlsRef.current = next;
    onImages(next);
    if (last.motion !== null && at <= imageMotions.length) {
      onImageMotions([
        ...imageMotions.slice(0, at),
        last.motion,
        ...imageMotions.slice(at),
      ]);
    }
    setActiveIndex(at);
  }

  function clearSound() {
    onLocalClip(null);
    onSoundtrackId(null);
    onSoundtrackStartMs(0);
    setTrackTitle(null);
  }

  /** Le canevas joue tout de suite le modèle choisi (panneau laissé ouvert). */
  function pickTemplate(id: NonNullable<VideoChoice["templateId"]>) {
    if (!stillsOnly) {
      showToast("Les modèles vidéo se font avec des photos", "info");
      return;
    }
    onVideoChoice({ templateId: id, durationMs: videoChoice?.durationMs ?? null });
    setPaused(false);
  }

  function pickDuration(ms: number) {
    if (!videoChoice) return;
    onVideoChoice({ ...videoChoice, durationMs: ms });
    setPaused(false);
  }

  function noTemplate() {
    onVideoChoice(null);
    setTemplatesOpen(false);
    showToast("Sans modèle : photos fixes", "info");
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
          showToast("Ajoute un logo à ton Business pour le poser", "info");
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

  const undoPill = removed ? (
    <View style={[styles.undoPill, light && lightChrome.surface]}>
      <Text style={[styles.undoText, light && { color: c.text }]}>Média retiré</Text>
      <Pressable
        onPress={undoRemove}
        style={styles.undoBtn}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel="Annuler le retrait"
      >
        <Text style={styles.undoBtnText}>Annuler</Text>
      </Pressable>
    </View>
  ) : null;

  return (
    <View style={[styles.root, light && { backgroundColor: c.background }]}>
      <View
        style={[
          styles.canvas,
          light && { backgroundColor: c.background },
          empty && { backgroundColor: T.bg },
        ]}
      >
        {activeUri ? (
          previewSpec ? (
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setPaused((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel={paused ? "Lire l’aperçu vidéo" : "Mettre l’aperçu en pause"}
            >
              <MontagePlayer
                spec={previewSpec}
                images={imageUris}
                playing={!paused && !musicOpen && !editing}
                logoUri={shopLogoUrl ? (mediaUrl(shopLogoUrl) ?? shopLogoUrl) : null}
                credit={libraryTrack?.credit ?? null}
                seekImage={safeIndex}
                style={StyleSheet.absoluteFill}
              />
              {paused ? (
                <View pointerEvents="none" style={styles.pausedBadge}>
                  <Ionicons name="play" size={34} color="#FFFFFF" />
                </View>
              ) : null}
            </Pressable>
          ) : activeIsVideo && mixVideoUri && soundtrackId && selectedMusic ? (
            // Aperçu du résultat : son d'origine et musique aux volumes choisis.
            <MixPreview
              key={`mix-${activeUri}`}
              videoUri={activeUri}
              musicUri={selectedMusic.uri}
              startMs={soundtrackStartMs}
              settings={videoMix ?? DEFAULT_VIDEO_MIX}
              playing={
                focused && !musicOpen && !editing && !cameraOpen && !cropOpen &&
                !enhanceOpen && !beautyOpen && !filtersOpen
              }
            />
          ) : activeIsVideo ? (
            <StudioVideo
              key={activeUri}
              uri={activeUri}
              playing={
                focused && !musicOpen && !editing && !cameraOpen && !cropOpen &&
                !enhanceOpen && !beautyOpen && !filtersOpen
              }
            />
          ) : (
            // En hauteur ou carrée = plein écran, en largeur = entière sur fond
            // flou. L'aperçu animé (MontagePlayer) garde ce même cadrage.
            <ProductWallImage
              uri={activeUri}
              style={StyleSheet.absoluteFill}
              onLoad={() => setLoadedUrl(activeUrl)}
              onError={() => setLoadedUrl(null)}
            />
          )
        ) : null}
      </View>

      {empty ? (
        <ScrollView
          contentContainerStyle={[
            styles.startWrap,
            { paddingTop: insets.top + 4, paddingBottom: bottomPad },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.startHeader}>
            <Pressable
              onPress={onBack}
              hitSlop={10}
              style={styles.iconHit}
              accessibilityRole="button"
              accessibilityLabel="Retour"
            >
              <Ionicons name="chevron-back" size={24} color={T.text} />
            </Pressable>
            <Text style={[styles.startHeaderTitle, { color: T.text }]}>Vendre un article</Text>
            <Pressable
              onPress={() => setShopOpen((v) => !v)}
              hitSlop={10}
              style={styles.iconHit}
              accessibilityRole="button"
              accessibilityLabel="Business"
              accessibilityState={{ expanded: shopOpen }}
            >
              <Ionicons name="storefront-outline" size={20} color={T.text} />
            </Pressable>
          </View>

          <SellSteps step={1} />

          <View style={[styles.startCard, { backgroundColor: T.card, borderColor: T.border }]}>
            <View style={styles.startIcon}>
              <Ionicons name="images-outline" size={30} color={T.orange} />
            </View>
            <Text style={[styles.startTitle, { color: T.text }]}>Ajoute des photos ou vidéos</Text>
            <Text style={[styles.startHint, { color: T.muted }]}>
              Jusqu’à 12. Les filtres, le texte et le son arrivent ensuite.
            </Text>
            <EmptyCaptureStrip busy={mediaBusy} onSelect={(mode) => void captureMedia(mode)} />
          </View>

          {undoPill}
        </ScrollView>
      ) : (
        <View
          pointerEvents="box-none"
          style={[styles.overlay, { paddingTop: insets.top + 4 }]}
        >
          <View style={styles.topBar}>
            <Pressable
              onPress={onBack}
              hitSlop={10}
              style={[styles.iconHit, light && lightChrome.round]}
              accessibilityLabel="Retour"
            >
              <Ionicons name="chevron-back" size={28} color={ink} />
            </Pressable>

            <Pressable
              style={[styles.musicPill, light && lightChrome.surface]}
              onPress={() => setMusicOpen(true)}
              accessibilityLabel="Choisir un son"
            >
              <Ionicons name="musical-notes" size={14} color={ink} />
              <Text style={[styles.musicText, light && { color: c.text }]} numberOfLines={1}>
                {musicLabel}
              </Text>
              {soundtrackId ? (
                <Pressable
                  onPress={() =>
                    void askConfirm({ title: "Retirer le son ?", confirmLabel: "Retirer" }).then((sure) => {
                      if (sure) clearSound();
                    })
                  }
                  hitSlop={8}
                  accessibilityLabel="Retirer le son"
                >
                  <Ionicons name="close" size={14} color={ink} />
                </Pressable>
              ) : null}
            </Pressable>

            <Pressable
              onPress={() => setShopOpen((v) => !v)}
              hitSlop={10}
              style={[styles.iconHit, light && lightChrome.round]}
              accessibilityLabel="Business"
              accessibilityState={{ expanded: shopOpen }}
            >
              <Ionicons name="settings-outline" size={22} color={ink} />
            </Pressable>
          </View>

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
                    light && lightChrome.surface,
                    on && styles.toolBtnOn,
                    pressed && styles.toolBtnPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={tool.label}
                  accessibilityState={{ selected: on }}
                  hitSlop={4}
                >
                  <Ionicons name={tool.icon} size={20} color={on ? "#FFFFFF" : ink} />
                </Pressable>
              );
            })}
          </View>

          <View style={[styles.bottom, { paddingBottom: bottomPad }]}>
            {templatesOpen ? (
              <ArticleTemplatePanel
                visible
                selectedId={video?.templateId ?? null}
                durationMs={video?.durationMs ?? defaultDurationMs(images.length)}
                imageCount={images.length}
                previewUrl={activeUrl}
                onSelect={pickTemplate}
                onDuration={pickDuration}
                onNone={noTemplate}
                onClose={() => setTemplatesOpen(false)}
              />
            ) : (
              <>
                {undoPill}
                <Pressable
                  onPress={() => setTemplatesOpen(true)}
                  style={styles.chevronDown}
                  hitSlop={8}
                  accessibilityLabel="Modèles"
                >
                  <Ionicons name="chevron-down" size={18} color={ink} />
                </Pressable>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.thumbs}
                >
                  <Pressable
                    onPress={() => setTemplatesOpen(true)}
                    style={[styles.thumbSlot, light && { backgroundColor: "#FFFFFF" }]}
                    accessibilityLabel="Grille modèles"
                  >
                    <Ionicons
                      name="grid-outline"
                      size={22}
                      color={light ? c.textMuted : "rgba(255,255,255,0.55)"}
                    />
                  </Pressable>

                  {images.map((url, index) => {
                    const uri = mediaUrl(url) ?? url;
                    const on = index === safeIndex;
                    return (
                      <Pressable
                        key={`${url}-${index}`}
                        onPress={() => setActiveIndex(index)}
                        style={[styles.thumb, on && styles.thumbOn, on && light && { borderColor: c.text }]}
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
                        {!mediaBusy ? (
                          <Pressable
                            onPress={() =>
                              void askConfirm({ title: "Retirer ce média ?", confirmLabel: "Retirer" }).then(
                                (sure) => {
                                  if (sure) removeMedia(index);
                                },
                              )
                            }
                            hitSlop={6}
                            style={styles.thumbRemove}
                            accessibilityRole="button"
                            accessibilityLabel={`Retirer le média ${index + 1}`}
                          >
                            <Ionicons name="close" size={12} color="#FFFFFF" />
                          </Pressable>
                        ) : null}
                      </Pressable>
                    );
                  })}

                  {images.length < 12 ? (
                    <Pressable
                      onPress={() => void captureMedia("upload")}
                      style={[styles.thumbSlot, light && { backgroundColor: "#FFFFFF" }]}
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
                style={[
                  styles.storyBtn,
                  styles.storyBtnSurface,
                  light && lightChrome.surface,
                ]}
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
                    <Ionicons name="person" size={12} color={ink} />
                  </View>
                )}
                <Text
                  style={[styles.storyText, light && { color: c.text }]}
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
      )}

      {shopOpen ? (
        <>
          <Pressable
            style={styles.shopBackdrop}
            onPress={() => setShopOpen(false)}
            accessibilityLabel="Fermer le choix de Business"
          />
          <View
            style={[
              styles.shopMenu,
              {
                top: insets.top + 52,
                backgroundColor: c.sheet,
                borderColor: c.cardBorder,
              },
            ]}
          >
            <View style={styles.shopMenuHead}>
              <Text style={[styles.shopLabel, { color: c.textMuted }]}>
                Publier dans
              </Text>
              <Pressable
                onPress={() => setShopOpen(false)}
                hitSlop={10}
                accessibilityLabel="Fermer"
              >
                <Ionicons name="close" size={18} color={c.textMuted} />
              </Pressable>
            </View>
            <ScrollView style={styles.shopList} bounces={false}>
              {shops.map((shop) => {
                const on = shop.id === shopId;
                return (
                  <Pressable
                    key={shop.id}
                    onPress={() => {
                      onShopId(shop.id);
                      setShopOpen(false);
                    }}
                    style={({ pressed }) => [
                      styles.shopRow,
                      on && { backgroundColor: `${BRAND.orange}1F` },
                      pressed && { opacity: 0.75 },
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                  >
                    {shop.logoUrl ? (
                      <Image
                        source={{ uri: mediaUrl(shop.logoUrl) ?? shop.logoUrl }}
                        style={styles.shopLogo}
                        contentFit="cover"
                      />
                    ) : (
                      <View
                        style={[
                          styles.shopLogo,
                          { backgroundColor: "rgba(127,127,140,0.16)" },
                        ]}
                      >
                        <Ionicons
                          name="storefront-outline"
                          size={14}
                          color={c.textMuted}
                        />
                      </View>
                    )}
                    <Text
                      style={[styles.shopName, { color: c.text }]}
                      numberOfLines={1}
                    >
                      {shop.name}
                    </Text>
                    {on ? (
                      <Ionicons name="checkmark" size={18} color={BRAND.orange} />
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </>
      ) : null}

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
        mixVideoUri={mixVideoUri}
        videoMix={videoMix}
        onVideoMix={onVideoMix}
        onSelectedMusic={setSelectedMusic}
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

const lightChrome = StyleSheet.create({
  surface: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: lightColors.fieldBorder,
  },
  round: { backgroundColor: "#FFFFFF", borderRadius: 22 },
});

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000000" },
  videoStage: { ...StyleSheet.absoluteFill },
  videoFill: { width: "100%", height: "100%" },
  soundBtn: {
    position: "absolute",
    left: 12,
    top: 110,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  canvas: { ...StyleSheet.absoluteFill, backgroundColor: "#000000" },
  pausedBadge: {
    position: "absolute",
    alignSelf: "center",
    top: "45%",
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.45)",
  },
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
  shopBackdrop: { ...StyleSheet.absoluteFill, zIndex: 30 },
  shopMenu: {
    position: "absolute",
    right: 10,
    width: 260,
    maxWidth: "86%",
    borderRadius: 16,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 6,
    zIndex: 31,
    shadowColor: "#000000",
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  shopMenuHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingTop: 4,
    paddingBottom: 6,
  },
  shopLabel: {
    fontWeight: "700",
    fontSize: 12,
  },
  shopList: { maxHeight: 264 },
  shopRow: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginHorizontal: 6,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  shopLogo: {
    width: 28,
    height: 28,
    borderRadius: 14,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  shopName: { flex: 1, fontSize: 14, fontWeight: "700" },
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
  thumbRemove: {
    position: "absolute",
    top: 3,
    right: 3,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.7)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.55)",
  },
  undoPill: {
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 38,
    paddingLeft: 14,
    paddingRight: 5,
    borderRadius: 19,
    backgroundColor: "rgba(28,28,30,0.96)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: HAIRLINE,
  },
  undoText: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
  undoBtn: {
    height: 28,
    paddingHorizontal: 12,
    borderRadius: 14,
    justifyContent: "center",
    backgroundColor: BRAND.orange,
  },
  undoBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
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
  stripWrap: { width: "100%", alignItems: "center" },
  modeScroll: { flexGrow: 0, width: "100%", height: 124 },
  emptyModeItem: {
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
  startWrap: { flexGrow: 1, gap: 12, paddingHorizontal: 16 },
  startHeader: { flexDirection: "row", alignItems: "center" },
  startHeaderTitle: { flex: 1, fontSize: 18, fontWeight: "800", textAlign: "center" },
  startCard: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    borderRadius: 22,
    borderWidth: 1,
    paddingVertical: 24,
    overflow: "hidden",
  },
  startIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "rgba(255,90,31,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  startTitle: { fontSize: 18, fontWeight: "800", textAlign: "center", paddingHorizontal: 16 },
  startHint: { fontSize: 13, lineHeight: 18, textAlign: "center", paddingHorizontal: 24 },
});
