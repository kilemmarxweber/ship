import { Ionicons } from "@expo/vector-icons";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import {
  router,
  useIsFocused,
  useLocalSearchParams,
  type Href,
} from "expo-router";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type RefObject,
} from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  FadeOut,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  ZoomIn,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MyLivesChip } from "@/components/events/MyLives";
import { NearbyShopsCard } from "@/components/feed/NearbyShopsCard";
import { ChallengesBoardCard } from "@/components/growth/ChallengesBoardCard";
import {
  HEART_FLIGHT_MS,
  launchHearts,
  LikeHearts,
  pulseLike,
  WallLikeButton,
} from "@/components/feed/LikeHearts";
import { ReelGallery, type GallerySwipe } from "@/components/feed/ReelGallery";
import { MontagePlayer, playableMontage } from "@/components/montage/MontagePlayer";
import { useFeedDwell } from "@/src/feed-dwell";
import { trackBoost, useBoostImpression } from "@/src/boost-track";
import { useBackLevel } from "@/src/nav/back";
import { toggleProductFavorite } from "@/src/product-like";
import {
  useNearbyAlert,
  useNearbyShops,
  type NearbyShop,
} from "@/src/feed-nearby";
import { feedSkipIds, markFeedSeen, renewFeedSkip } from "@/src/feed-seen";
import {
  appendFeedZone,
  feedSeed,
  refreshFeedZone,
  renewFeedSeed,
} from "@/src/feed-zone";
import {
  ReelCover,
  ReelSafeArea,
  ReelSoundtrack,
} from "@/components/feed/ReelVideo";
import { ShopStoryViewer } from "@/components/discover/ShopStoryViewer";
import { BuySheet, CommentsSheet } from "@/components/feed/Sheets";
import { ShopLiveAvatar } from "@/components/feed/ShopLiveAvatar";
import { NotificationsSheet } from "@/components/inbox/NotificationsSheet";
import { ProductWallImage } from "@/components/media/ProductWallImage";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import { FavoriteButton } from "@/components/motion/FavoriteButton";
import { PressableScale } from "@/components/motion/PressableScale";
import { ScrollReveal } from "@/components/motion/ScrollReveal";
import { ColorSwatch } from "@/components/ui/ColorSwatch";
import { WantedHomePane } from "@/components/wanted/WantedHomePane";
import { api, ApiError, isVideoUrl, mediaUrl } from "@/src/api";
import { shareProductLink } from "@/src/creator-link";
import { allVideosMixed } from "@/src/video-mix";
import { SoundCreditText } from "@/components/feed/SoundCreditText";
import { haptic } from "@/src/animations/haptics";
import {
  REVEAL_VIEWABILITY,
  useScrollReveal,
} from "@/src/animations/useScrollReveal";
import { prefetchEvent } from "@/src/public-events";
import {
  emptyWeaveMemory,
  weaveChallenges,
  type MixedRow,
} from "@/src/challenge-place";
import { trackCisEvent } from "@/src/cis/events";
import { openShopPage } from "@/src/shop-nav";
import { compactCount, formatMoney } from "@/src/format";
import { useInbox } from "@/src/inbox";
import { matchOpenLive } from "@/src/live";
import { isSellerOfShop, useMe } from "@/src/me";
import {
  coverOf,
  mediaList,
  productHasAudio,
  stillOf,
} from "@/src/media";
import { aheadIndexes, prefetchImages } from "@/src/media-prefetch";
import { kvGet, kvSet } from "@/src/offline/db";
import { feedQueryKey } from "@/src/offline/keys";
import { useOnline } from "@/src/offline/network";
import { persistFeed } from "@/src/offline/persist";
import {
  flattenUniqueProducts,
  isLocalFeedCursor,
  normalizeFeedPage,
  productRowKey,
  safeNextCursor,
} from "@/src/product-normalize";
import { useMediaHold } from "@/src/media-hold";
import { useSession } from "@/src/session";
import { useStoryShops } from "@/src/shop-stories";
import { useResetOnTabLeave } from "@/src/use-reset-on-tab-leave";
import { useWheelPaging } from "@/src/use-wheel-paging";
import { stockAlertColor, stockFraction } from "@/src/stock";
import { useTabBarMetrics } from "@/src/tab-bar-metrics";
import { colors, lightColors } from "@/src/theme";
import { showToast } from "@/src/toast";
import type { FeedPage, GrowthSurface, LiveTeaser, Product } from "@/src/types";
import { useColors } from "@/src/use-colors";
import { usePrefs } from "@/src/prefs";
import {
  CONTENT_MAX,
  LARGE_BACKGROUND,
  LARGE_GAP,
  LARGE_MARGIN,
  LARGE_ORANGE,
  LARGE_RADIUS,
  useEcran,
} from "@/src/useEcran";
import {
  fetchWantedFeed,
  useWantedOfferSync,
  WANTED_FEED_KEY,
} from "@/src/wanted";
import { friendlyError } from "@/src/errors";

type FeedTab = "foryou" | "following" | "search";

/** Lignes du mur : produits, challenges, carte « Boutiques près de toi ». */
type FeedRow =
  | MixedRow<Product>
  | { kind: "nearby"; key: string; shops: NearbyShop[] };

/** Carte boutiques proches : après le 5e produit, puis tous les 30. */
const NEARBY_FIRST = 5;
const NEARBY_EVERY = 30;
/** Tirer vers le bas sur le 1er produit : distance du geste (px). */
const PULL_REFRESH_PX = 90;
/**
 * Android : la liste native prend le geste dès que le doigt glisse et JS ne
 * reçoit qu'un onTouchCancel (jamais onTouchEnd) → tirer-vers-le-bas natif
 * (RefreshControl). Web / iOS : geste mesuré au toucher + molette.
 */
const NATIVE_PULL = Platform.OS === "android";
/** Double appui « J'aime » : temps laissé pour le 2e appui (souple). */
const DOUBLE_TAP_MS = 350;
/** Après un double appui, chaque appui rapproché relance des cœurs. */
const LIKE_COMBO_MS = 600;

/** Grand écran : hauteur de l'en-tête, posé au-dessus des cartes. */
const LARGE_HEAD_H = 58;
/** Grand écran : colonne des boutons ronds, à droite de chaque carte. */
const LARGE_RAIL_W = 64;
/** Rond sombre derrière les boutons : lisibles sur une photo claire. */
const LARGE_DISC = "rgba(12,12,16,0.5)";
/** Colonne au-dessus de la carte d'achat : bas normal, puis au plus serré. */
const LARGE_RAIL_BOTTOM = 122;
const LARGE_RAIL_BOTTOM_MIN = 104;
/** Hauteur de la colonne : complète, serrée, serrée sans IA ni favori. */
const LARGE_RAIL_H = 410;
const LARGE_RAIL_DENSE_H = 342;
const LARGE_RAIL_SHORT_H = 238;
/** Bouton cadeau d'un live, en plus dans la colonne. */
const LARGE_RAIL_GIFT_H = 34;

/**
 * Grand écran : où vont les boutons et ce que garde la carte d'achat, selon la
 * taille de la carte (277 dp de large sur un écran de 600, 489 au plus).
 */
function largeCardLayout(cardW: number, cardH: number) {
  // Carte trop basse pour les boutons au-dessus de la carte d'achat : à côté.
  const beside = cardH < LARGE_RAIL_BOTTOM_MIN + LARGE_RAIL_SHORT_H;
  const buyW = cardW - 12 - (beside ? LARGE_RAIL_W : 12);
  const thumb = buyW >= 330;
  // Place du texte : sans les marges, le bouton Acheter et la photo.
  const textW = buyW - 131 - (thumb ? 64 : 0);
  return {
    beside,
    thumb,
    compare: textW >= 135,
    /** Réduction : à côté du prix barré, à sa place, ou pas du tout. */
    promo: textW >= 185 || (textW >= 115 && textW < 135),
    /** Texte très étroit : bouton sans icône, le prix reste entier. */
    bare: textW < 115,
    /** Carte basse (écran partagé) : couleurs et tailles restent à la fiche. */
    options: cardH >= 430,
  };
}

/**
 * Grand écran : colonne des boutons d'une carte. Elle reste au-dessus de la
 * carte d'achat ; quand la hauteur manque, elle se resserre, puis retire IA et
 * favori. `goLive` : la pastille LIVE du vendeur occupe le haut à droite.
 */
function largeRailLayout(cardH: number, beside: boolean, goLive: boolean, gift: boolean) {
  const room =
    cardH -
    (beside ? 12 : LARGE_RAIL_BOTTOM_MIN) -
    (goLive ? 48 : 12) -
    (gift ? LARGE_RAIL_GIFT_H : 0);
  const dense = room < LARGE_RAIL_H;
  const short = room < LARGE_RAIL_DENSE_H;
  const need = short ? LARGE_RAIL_SHORT_H : dense ? LARGE_RAIL_DENSE_H : LARGE_RAIL_H;
  const lift = Math.max(
    0,
    Math.min(LARGE_RAIL_BOTTOM - LARGE_RAIL_BOTTOM_MIN, room - need),
  );
  return {
    bottom: beside ? 12 : LARGE_RAIL_BOTTOM_MIN + lift,
    dense,
    short,
    disc: dense ? 38 : 44,
  };
}

type Box = { x: number; y: number; width: number; height: number };
type ViewNode = ComponentRef<typeof View>;

/** Heure d'un appui (lue seulement dans les gestionnaires d'appui). */
function tapTime() {
  return Date.now();
}

/** Place d'une vue à l'écran ; null si absente ou pas encore posée. */
function measureNode(
  node: ViewNode | undefined,
  done: (box: Box | null) => void,
) {
  if (!node) {
    done(null);
    return;
  }
  node.measureInWindow((x, y, width, height) =>
    done(width > 0 && height > 0 ? { x, y, width, height } : null),
  );
}

/** Ref qui range la vue (ou la galerie) par article : cases recyclées par la liste. */
function keepNode<T>(nodes: RefObject<Map<string, T>>, id: string) {
  return (node: T | null) => {
    if (node) nodes.current.set(id, node);
    else nodes.current.delete(id);
  };
}

/**
 * Glissement gauche-droite parti du texte ou de la carte, posés par-dessus les
 * images : sans lui, la galerie ne le reçoit pas. Le haut-bas reste au fil.
 */
function gallerySwipe(galleries: RefObject<Map<string, GallerySwipe>>, id: string) {
  return Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-16, 16])
    .failOffsetY([-12, 12])
    .onUpdate((event) => galleries.current.get(id)?.drag(event.translationX))
    .onEnd((event, success) =>
      galleries.current
        .get(id)
        ?.release(success ? event.translationX : 0, success ? event.velocityX : 0),
    );
}

/** Position d'un doigt (natif : pageX/Y ; web : changedTouches). */
function touchPoint(event: GestureResponderEvent) {
  const native = event.nativeEvent as GestureResponderEvent["nativeEvent"] & {
    changedTouches?: { pageX: number; pageY: number }[];
  };
  const touch = native.changedTouches?.[0];
  const x = touch?.pageX ?? native.pageX;
  const y = touch?.pageY ?? native.pageY;
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

/**
 * 1re page rechargée automatiquement (ouverture, retour réseau, publication) :
 * les cartes déjà montrées restent en tête, telles qu'affichées, puis la
 * nouvelle sélection. Le produit à l'écran ne change jamais sous les yeux.
 */
function keepFeedHead(
  fresh: FeedPage,
  current: { pages?: FeedPage[] } | undefined,
  headIds: string[] | undefined,
): FeedPage {
  if (!headIds?.length || !current?.pages?.length) return fresh;
  const shown = new Map<string, Product>();
  for (const page of current.pages) {
    for (const product of page.products ?? []) shown.set(product.id, product);
  }
  const freshById = new Map(fresh.products.map((item) => [item.id, item]));
  const head: Product[] = [];
  for (const id of headIds) {
    const product = shown.get(id) ?? freshById.get(id);
    if (product) head.push(product);
  }
  if (!head.length) return fresh;
  const inHead = new Set(head.map((item) => item.id));
  return {
    ...fresh,
    products: [
      ...head,
      ...fresh.products.filter((item) => !inHead.has(item.id)),
    ],
  };
}

function readLastTab(): FeedTab {
  const value = kvGet("lastTab");
  if (value === "foryou" || value === "following" || value === "search") {
    return value;
  }
  return "foryou";
}

function OfflineConnLoader() {
  const spin = useSharedValue(0);
  useEffect(() => {
    spin.value = withRepeat(
      withTiming(1, { duration: 1100, easing: Easing.linear }),
      -1,
      false,
    );
  }, [spin]);
  const style = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin.value * 360}deg` }],
  }));
  return (
    <View style={styles.offlinePill} accessibilityLabel="Connexion">
      <Animated.View style={style}>
        <Ionicons name="sync-outline" size={14} color="#FBBF24" />
      </Animated.View>
    </View>
  );
}

function AiChatRailButton({
  dense,
  onPress,
}: {
  dense?: boolean;
  onPress: () => void;
}) {
  const pulse = useSharedValue(0);
  useEffect(() => {
    pulse.value = withRepeat(
      withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    );
  }, [pulse]);
  const ringStyle = useAnimatedStyle(() => ({
    opacity: interpolate(pulse.value, [0, 1], [0.55, 0]),
    transform: [{ scale: interpolate(pulse.value, [0, 1], [1, 1.55]) }],
  }));
  const btnStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(pulse.value, [0, 1], [1, 1.08]) }],
  }));
  return (
    <Pressable
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="IA Chat"
      onPress={onPress}
      style={[styles.aiRailHit, dense && styles.aiRailHitDense]}
    >
      <Animated.View style={[styles.aiRailRing, dense && styles.aiRailDense, ringStyle]} />
      <Animated.View style={[styles.aiRailBtn, dense && styles.aiRailDense, btnStyle]}>
        <Ionicons name="sparkles" size={18} color="#fff" />
      </Animated.View>
    </Pressable>
  );
}

/** Couleurs de stock assez foncées pour la fiche blanche. */
const LIGHT_STOCK: Record<string, string> = {
  "#00D68F": lightColors.emerald,
  "#FF7A00": "#B84D00",
  "#ff8a8a": "#C62828",
};

export function FeedScreen() {
  const c = useColors();
  const darkTheme = usePrefs((state) => state.theme) !== "light";
  const insets = useSafeAreaInsets();
  const ecran = useEcran();
  const { height, width, large } = ecran;
  const { barBody } = useTabBarMetrics();
  /**
   * Tablette, Fold ouvert : une page = deux cartes côte à côte, sous l'en-tête
   * et au-dessus de la barre. Téléphone : une page = une carte plein écran.
   */
  const cols = large ? 2 : 1;
  const headH = insets.top + LARGE_HEAD_H;
  const pageH = large
    ? Math.max(1, height - headH - barBody - insets.bottom)
    : height;
  const cardW = large
    ? Math.floor((ecran.content - LARGE_MARGIN * 2 - LARGE_GAP) / 2)
    : width;
  const cardH = large ? pageH - LARGE_GAP : height;
  const cardLayout = large ? largeCardLayout(cardW, cardH) : null;
  /** Place d'une carte dans le fil : celle de sa page. */
  const pageOffset = useCallback(
    (index: number) => Math.floor(index / cols) * pageH,
    [cols, pageH],
  );
  // Petits téléphones : en-tête et carte produit plus compacts.
  const compact = width < 400;
  const tiny = width < 350;
  const tabSize = compact ? { fontSize: tiny ? 11.5 : 12 } : null;
  const tabCenterSize = compact ? { fontSize: tiny ? 14 : 15 } : null;
  const focused = useIsFocused();
  const params = useLocalSearchParams<{
    focus?: string | string[];
    feed?: string | string[];
  }>();
  const focusRaw = params.focus;
  const focusId = Array.isArray(focusRaw) ? focusRaw[0] : focusRaw;
  const feedRaw = params.feed;
  const feedParam = Array.isArray(feedRaw) ? feedRaw[0] : feedRaw;
  const token = useSession((state) => state.token);
  // Session relue (jeton) : évite un 1er chargement « invité » puis un 2e
  // une fois connecté, qui remplaçait le produit déjà affiché.
  const sessionReady = useSession((state) => state.ready);
  const openAuth = useSession((state) => state.openAuth);
  /** Connexion ou « Compte créé ! » par-dessus : le regard ne compte pas. */
  const mediaHeld = useMediaHold();
  const queryClient = useQueryClient();
  const me = useMe();
  const [tab, setTab] = useState<FeedTab>(readLastTab);
  const focusHandled = useRef<string | null>(null);
  const profileAvatar = useQuery({
    queryKey: ["profile", token ?? "guest"],
    enabled: Boolean(token),
    staleTime: 60_000,
    queryFn: () => api<{ user?: { image?: string | null } }>("/api/profile"),
  });
  const avatarUri = mediaUrl(profileAvatar.data?.user?.image ?? undefined);
  const online = useOnline();
  const [activeState, setActiveState] = useState({ rowCount: 0, index: 0 });
  const listRef = useRef<FlashListRef<FeedRow>>(null);
  // Textes et boutons de la carte qui arrive ; la photo, elle, ne bouge pas.
  const reveal = useScrollReveal();
  const [refreshing, setRefreshing] = useState(false);
  const lastRefreshAt = useRef(0);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const reelRef = useRef<ComponentRef<typeof View>>(null);
  const weaveMemory = useMemo(() => emptyWeaveMemory(), []);
  // Placement des challenges : suit la graine du fil (nouvelle à l'ouverture
  // et à chaque refresh), appliquée une fois la nouvelle sélection chargée.
  const [weaveSeed, setWeaveSeed] = useState(() => feedSeed());
  // Ouverture sans flash : un rechargement automatique de la 1re page garde
  // en tête les cartes déjà montrées (jusqu'à la suivante). Seul le « tirer
  // vers le bas » remplace toute la sélection.
  const feedHeadIds = useRef(new Map<string, string[]>());
  const replaceFeedHead = useRef(false);
  const syncedFeedKeys = useRef(new Set<string>());
  const fetchingNextPage = useRef(false);
  const pendingFollowShopIds = useRef(new Set<string>());
  const messagingShopId = useRef<string | null>(null);
  const [busyChallengeId, setBusyChallengeId] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const lastTap = useRef<{
    id: string;
    at: number;
    timer: ReturnType<typeof setTimeout> | null;
    comboUntil: number;
  } | null>(null);
  const pageNodes = useRef(new Map<string, ViewNode>());
  const likeNodes = useRef(new Map<string, ViewNode>());
  const galleries = useRef(new Map<string, GallerySwipe>());
  const [commentProduct, setCommentProduct] = useState<Product | null>(null);
  const [buyProduct, setBuyProduct] = useState<Product | null>(null);
  /** Boutique dont on regarde les stories (avatar du mur). */
  const [storyShop, setStoryShop] = useState<Product["shop"] | null>(null);
  const [expandedCaptionId, setExpandedCaptionId] = useState<string | null>(
    null,
  );
  const [startingLiveId, setStartingLiveId] = useState<string | null>(null);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [railEpoch, setRailEpoch] = useState(0);
  const inbox = useInbox();
  const inboxBadge = inbox.data?.badge ?? 0;
  const inboxUrgent = (inbox.data?.urgentCount ?? 0) > 0;

  const wanted = useQuery({
    queryKey: WANTED_FEED_KEY,
    enabled: tab === "search",
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: fetchWantedFeed,
  });
  const wantedItems = wanted.data?.requests ?? [];
  useWantedOfferSync(Boolean(token) && focused);

  const feedTab = tab === "following" ? "following" : "foryou";
  const feedKeyId = feedQueryKey(token, feedTab).join("|");
  const feed = useInfiniteQuery({
    queryKey: feedQueryKey(token, feedTab),
    enabled:
      sessionReady &&
      tab !== "search" &&
      (tab !== "following" || Boolean(token)),
    initialPageParam: "",
    staleTime: 45_000,
    gcTime: 24 * 60 * 60 * 1000,
    networkMode: "offlineFirst",
    queryFn: async ({ pageParam, queryKey }) => {
      if (isLocalFeedCursor(pageParam)) {
        return { products: [], nextCursor: null };
      }
      const params = new URLSearchParams({ status: "ACTIVE", limit: "16" });
      if (pageParam) params.set("cursor", String(pageParam));
      if (tab === "following") {
        params.set("following", "1");
      } else {
        // Pour toi : zone (proximité, boosts locaux) + graine de session.
        if (!pageParam) {
          await Promise.race([
            refreshFeedZone(),
            new Promise((resolve) => setTimeout(resolve, 1500)),
          ]);
          params.set("seed", feedSeed());
        }
        appendFeedZone(params);
        // Déjà vus sur ce téléphone : même liste pour toutes les pages.
        const skip = feedSkipIds();
        if (skip.length) params.set("skip", skip.join(","));
      }
      try {
        const page = await api<FeedPage>(`/api/products?${params.toString()}`);
        const fresh = normalizeFeedPage(page);
        if (pageParam) return fresh;
        const keyId = queryKey.join("|");
        syncedFeedKeys.current.add(keyId);
        if (replaceFeedHead.current) return fresh;
        return keepFeedHead(
          fresh,
          queryClient.getQueryData<{ pages?: FeedPage[] }>(queryKey),
          feedHeadIds.current.get(keyId),
        );
      } catch (error) {
        // Offline / flaky network: keep prior pages; don't hard-crash the reel.
        if (!pageParam) throw error;
        return { products: [], nextCursor: null };
      }
    },
    getNextPageParam: (last, _pages, _lastPageParam, pageParams) =>
      safeNextCursor(last, pageParams),
    retry: 1,
  });

  useEffect(() => {
    kvSet("lastTab", tab);
  }, [tab]);

  useEffect(() => {
    if (tab === "search" || !feed.data?.pages) return;
    persistFeed(token, feed.data.pages, feedTab);
  }, [tab, feedTab, token, feed.data]);

  const surface = useQuery({
    queryKey: ["growth-surface"],
    queryFn: () => api<GrowthSurface>("/api/growth/surface"),
    staleTime: 20_000,
  });

  const lives = useQuery({
    queryKey: ["lives"],
    queryFn: () => api<{ lives: LiveTeaser[] }>("/api/growth/lives"),
    staleTime: 0,
    refetchInterval: (query) => {
      const open = (query.state.data?.lives ?? []).some(
        (row) => row.status !== "ENDED",
      );
      return open ? 5000 : 30000;
    },
  });

  const products = useMemo(
    () => flattenUniqueProducts(feed.data?.pages),
    [feed.data],
  );
  const isReelTab = tab === "foryou" || tab === "following";
  const storyShops = useStoryShops(
    isReelTab ? products.map((item) => item.shop.id) : [],
  );
  const storyShopIds = storyShops.data;
  const storyOpen = storyShop !== null;
  // Boutiques proches (position déjà autorisée) : relu après chaque 1re page,
  // quand la zone vient d'être rafraîchie.
  const nearby = useNearbyShops(tab === "foryou", feed.dataUpdatedAt);
  const nearbyShops = nearby.data?.shops;
  useNearbyAlert(
    tab === "foryou" && focused ? nearby.data?.alerts?.[0] : undefined,
  );
  const feedRows = useMemo(() => {
    const challenges = tab === "foryou" ? (surface.data?.challenges ?? []) : [];
    const seed = `${me.data?.id ?? "anon"}:${weaveSeed}`;
    const woven: FeedRow[] = weaveChallenges(
      products,
      challenges,
      // Un article boosté revenu plus loin garde une ligne distincte.
      (item) => productRowKey(item),
      seed,
      weaveMemory,
      "feed",
    );
    if (tab !== "foryou" || !nearbyShops || nearbyShops.length < 2) {
      return woven;
    }
    // Carte « Boutiques près de toi » : chaque fois avec d'autres en tête.
    const out: FeedRow[] = [];
    let items = 0;
    let shown = 0;
    for (const row of woven) {
      out.push(row);
      if (row.kind !== "item") continue;
      items += 1;
      if (
        items === NEARBY_FIRST ||
        (items > NEARBY_FIRST && (items - NEARBY_FIRST) % NEARBY_EVERY === 0)
      ) {
        const shift = (shown * 3) % nearbyShops.length;
        out.push({
          kind: "nearby",
          key: `nearby:${items}`,
          shops: [...nearbyShops.slice(shift), ...nearbyShops.slice(0, shift)],
        });
        shown += 1;
      }
    }
    return out;
  }, [
    products,
    tab,
    surface.data?.challenges,
    me.data?.id,
    weaveSeed,
    weaveMemory,
    nearbyShops,
  ]);
  /** Carte regardée. Grand écran : celle des deux qui a le son. */
  const active = Math.min(activeState.index, Math.max(0, feedRows.length - 1));
  const activePage = Math.floor(active / cols);
  /** Cartes de la page affichée, de la première à la dernière. */
  const pageStart = activePage * cols;
  const pageEnd = Math.min(pageStart + cols, feedRows.length) - 1;
  // Autre page ou autre onglet : l'appui en attente ne vaut plus.
  useEffect(() => {
    const pending = lastTap.current;
    if (pending?.timer) clearTimeout(pending.timer);
    lastTap.current = null;
  }, [active, tab]);
  const setActive = useCallback(
    (next: number | ((current: number) => number)) => {
      setActiveState((current) => {
        // Une page de plus (en ligne) ne doit pas ramener le fil au 1er produit.
        const index = Math.min(current.index, Math.max(0, feedRows.length - 1));
        return {
          rowCount: feedRows.length,
          index: typeof next === "function" ? next(index) : next,
        };
      });
    },
    [feedRows.length],
  );

  // Une carte arrivée après l'ouverture au-dessus de celle qu'on regarde
  // (challenges, boutiques proches) ne doit pas la remplacer à l'écran : on
  // reste sur la même carte, la nouvelle est simplement au-dessus. Pas
  // d'ancrage sur un changement d'onglet ou une nouvelle sélection (refresh).
  const [rowsSeen, setRowsSeen] = useState({
    rows: feedRows,
    context: `${tab}:${weaveSeed}`,
    anchorOffset: null as number | null,
  });
  if (rowsSeen.rows !== feedRows) {
    const context = `${tab}:${weaveSeed}`;
    const before = rowsSeen.rows;
    const watched =
      rowsSeen.context === context && !refreshing && isReelTab
        ? before[Math.min(activeState.index, Math.max(0, before.length - 1))]
            ?.key
        : undefined;
    const moved =
      watched && feedRows[active]?.key !== watched
        ? feedRows.findIndex((row) => row.key === watched)
        : -1;
    setRowsSeen({
      rows: feedRows,
      context,
      anchorOffset: moved >= 0 && height > 0 ? pageOffset(moved) : null,
    });
    if (moved >= 0) setActiveState({ rowCount: feedRows.length, index: moved });
  }
  useLayoutEffect(() => {
    if (rowsSeen.anchorOffset === null) return;
    listRef.current?.scrollToOffset({
      offset: rowsSeen.anchorOffset,
      animated: false,
    });
  }, [rowsSeen]);

  // Appareil plié, déplié, tourné ou écran partagé : le même produit reste à
  // l'écran. Téléphone : rien à replacer, la page garde sa taille.
  const placed = useRef({ cols, pageH });
  useEffect(() => {
    const before = placed.current;
    placed.current = { cols, pageH };
    if (before.cols === cols && (before.pageH === pageH || cols === 1)) return;
    const offset = pageOffset(active);
    const place = () =>
      listRef.current?.scrollToOffset({ offset, animated: false });
    place();
    // La liste mesure ses cartes à leur nouvelle taille, puis on recale.
    const timers = [60, 240].map((wait) => setTimeout(place, wait));
    return () => timers.forEach(clearTimeout);
  }, [active, cols, pageH, pageOffset]);

  // Cartes déjà montrées (jusqu'à la suivante) : gardées en tête si la 1re
  // page est rechargée automatiquement.
  useEffect(() => {
    if (!isReelTab) return;
    const ids: string[] = [];
    const last = Math.min(pageEnd + 1, feedRows.length - 1);
    for (let index = 0; index <= last; index += 1) {
      const row = feedRows[index];
      if (row?.kind === "item") ids.push(row.item.id);
    }
    feedHeadIds.current.set(feedKeyId, ids);
  }, [pageEnd, feedRows, feedKeyId, isReelTab]);

  // Ouverture sur le cache hors ligne (1 page) : un seul recalage silencieux
  // par fil, qui garde la carte visible en tête — plus de « flash ».
  const feedPageCount = feed.data?.pages?.length ?? 0;
  const { isFetching: feedFetching, refetch: refetchFeed } = feed;
  useEffect(() => {
    if (!sessionReady || !online || !focused || !isReelTab) return;
    if (!products.length || feedFetching) return;
    if (syncedFeedKeys.current.has(feedKeyId)) return;
    syncedFeedKeys.current.add(feedKeyId);
    // Plusieurs pages = déjà chargées du réseau pendant cette session.
    if (feedPageCount === 1) void refetchFeed();
  }, [
    sessionReady,
    online,
    focused,
    isReelTab,
    products.length,
    feedFetching,
    feedKeyId,
    feedPageCount,
    refetchFeed,
  ]);

  // Temps de regard (≥ 30 s = vrai intérêt) → classement « Pour toi ».
  const dwellRow = feedRows[active];
  useFeedDwell(
    isReelTab && dwellRow?.kind === "item" ? dwellRow.item.id : null,
    focused && !paused && !storyOpen && !commentProduct && !mediaHeld && !buyProduct,
  );
  // ShipBoost : impression visible = carte affichée ≥ 1 s (même en pause,
  // elle reste à l'écran) ; rien n'est compté à la simple réception.
  useBoostImpression(
    isReelTab && dwellRow?.kind === "item" ? dwellRow.item.boost : null,
    focused && !storyOpen && !buyProduct,
  );
  // Grand écran : la carte d'à côté, muette, est aussi entièrement visible.
  const besideRow = large
    ? feedRows[active === pageStart ? pageStart + 1 : pageStart]
    : undefined;
  useBoostImpression(
    isReelTab && besideRow?.kind === "item" ? besideRow.item.boost : null,
    focused && !storyOpen && !buyProduct,
  );

  const remainingProductsByRow = useMemo(() => {
    const remaining = new Array<number>(feedRows.length);
    let productCount = 0;
    for (let index = feedRows.length - 1; index >= 0; index -= 1) {
      if (feedRows[index]?.kind === "item") productCount += 1;
      remaining[index] = productCount;
    }
    return remaining;
  }, [feedRows]);

  useEffect(() => {
    const row = feedRows[active];
    if (row?.kind === "item") kvSet("lastProductId", row.item.id);
    // Vu ici → passe derrière à la prochaine ouverture (Pour toi).
    if (tab !== "foryou") return;
    for (const shown of feedRows.slice(pageStart, pageEnd + 1)) {
      if (shown.kind === "item") markFeedSeen(shown.item.id);
    }
  }, [active, pageStart, pageEnd, feedRows, tab]);

  /** Après publication : ouvrir Pour toi et scroller jusqu’à l’article. */
  useEffect(() => {
    if (!focusId || !focused) return;
    if (focusHandled.current === focusId) return;
    if (tab !== "foryou") {
      const switchTab = setTimeout(() => setTab("foryou"), 0);
      return () => clearTimeout(switchTab);
    }
    const index = feedRows.findIndex(
      (row) => row.kind === "item" && row.item.id === focusId,
    );
    if (index < 0) return;
    focusHandled.current = focusId;
    const offset = pageOffset(index);
    const timer = setTimeout(() => {
      setActive(index);
      listRef.current?.scrollToOffset({ offset, animated: true });
      router.setParams({ focus: "" });
    }, 60);
    return () => clearTimeout(timer);
  }, [focusId, focused, tab, feedRows, pageOffset, setActive]);

  /**
   * « Découvrir ShipFeed » (page « Compte créé ! ») : ouvrir sur Pour toi.
   * Retour du formulaire « Je cherche » : ouvrir sur les demandes.
   */
  useEffect(() => {
    if ((feedParam !== "foryou" && feedParam !== "search") || !focused) return;
    const timer = setTimeout(() => {
      setTab(feedParam);
      setActive(0);
      router.setParams({ feed: "" });
    }, 0);
    return () => clearTimeout(timer);
  }, [feedParam, focused, setActive]);

  useEffect(() => {
    for (const row of feedRows.slice(pageStart, pageEnd + 1)) {
      if (row.kind !== "item") continue;
      const item = row.item;
      trackCisEvent({
        type: "product_view",
        productId: item.id,
        shopId: item.shop?.id,
        category: item.category,
        payload: { source: "feed", tab },
      });
    }
  }, [pageStart, pageEnd, feedRows, tab]);

  // Comme TikTok : les 4 prochains produits dans le sens du geste (le plus
  // proche d'abord) + le précédent sont déjà en mémoire avant le swipe.
  // Vidéo : son affiche .jpg, pour ne jamais voir d'écran noir.
  const lastStart = useRef(pageStart);
  useEffect(() => {
    const direction: 1 | -1 = pageStart < lastStart.current ? -1 : 1;
    lastStart.current = pageStart;
    const order = [
      ...aheadIndexes(pageStart, pageEnd, direction, 4, feedRows.length),
      ...aheadIndexes(
        pageStart,
        pageEnd,
        direction === 1 ? -1 : 1,
        cols,
        feedRows.length,
      ),
    ];
    prefetchImages(
      order.map((index) => {
        const row = feedRows[index];
        return row?.kind === "item" ? stillOf(row.item.images) : null;
      }),
    );
  }, [pageStart, pageEnd, cols, feedRows]);

  function selectTab(next: FeedTab) {
    setTab(next);
    setActive(0);
    setPaused(false);
    setMuted(false);
  }
  useBackLevel(tab === "search", () => selectTab("foryou"));

  /**
   * Tirer vers le bas sur le 1er produit : nouvelle sélection (nouvel ordre,
   * les produits déjà vus passent derrière).
   */
  const refreshFeed = useCallback(async () => {
    if (!isReelTab || refreshing) return;
    if (Date.now() - lastRefreshAt.current < 2500) return;
    lastRefreshAt.current = Date.now();
    setRefreshing(true);
    try {
      if (feedTab === "foryou") {
        renewFeedSeed();
        renewFeedSkip();
      }
      // On garde la liste affichée pendant le chargement : seule la 1re page
      // est rechargée (nouvelle graine), les suivantes viendront après.
      const key = feedQueryKey(token, feedTab);
      queryClient.setQueryData<{ pages: FeedPage[]; pageParams: unknown[] }>(
        key,
        (current) =>
          current
            ? {
                pages: current.pages.slice(0, 1),
                pageParams: current.pageParams.slice(0, 1),
              }
            : current,
      );
      // Geste volontaire : toute la sélection est remplacée (pas de tête gardée).
      replaceFeedHead.current = true;
      try {
        await queryClient.refetchQueries({ queryKey: key, exact: true });
      } finally {
        replaceFeedHead.current = false;
      }
      // Nouvelle sélection affichée : les challenges prennent une autre place.
      setWeaveSeed(feedSeed());
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
      setActiveState((current) => ({ ...current, index: 0 }));
      setPaused(false);
      // Rechargement silencieux : pas de toast, la nouvelle sélection suffit.
      if (feedTab === "foryou") {
        void queryClient.invalidateQueries({ queryKey: ["feed-nearby"] });
      }
    } catch {
      showToast("Pas de connexion : réessaie dans un instant", "error");
    } finally {
      setRefreshing(false);
    }
  }, [feedTab, isReelTab, queryClient, refreshing, token]);

  const settleCard = useCallback(
    (offsetY: number) => {
      if (!isReelTab || pageH <= 0) return;
      const last = Math.max(0, Math.ceil(feedRows.length / cols) - 1);
      const page = Math.max(0, Math.min(last, Math.round(offsetY / pageH)));
      // Même page : le son reste à la carte qui l'a. Nouvelle : à gauche.
      setActive((current) =>
        Math.floor(current / cols) === page ? current : page * cols,
      );
      setPaused(false);
    },
    [cols, pageH, isReelTab, feedRows.length, setActive],
  );

  const onMomentumScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      settleCard(event.nativeEvent.contentOffset.y);
    },
    [settleCard],
  );
  // Web : molette / trackpad → exactement une carte par geste.
  const stepReel = useCallback(
    (direction: 1 | -1) => {
      const last = Math.max(0, Math.ceil(feedRows.length / cols) - 1);
      const next = Math.max(0, Math.min(last, activePage + direction));
      if (direction === -1 && activePage === 0) {
        void refreshFeed();
        return;
      }
      if (next === activePage) return;
      setActive(next * cols);
      setPaused(false);
      listRef.current?.scrollToOffset({
        offset: next * pageH,
        animated: true,
      });
    },
    [activePage, cols, feedRows.length, pageH, setActive, refreshFeed],
  );

  // Abonnements : chaque entrée (depuis un autre onglet) démarre au premier
  // produit, remis hors écran. Une page ouverte par-dessus (boutique,
  // produit) ne remonte rien : au retour, Pour toi comme Abonnements sont
  // remis exactement sur le produit d'où l'on est parti.
  useResetOnTabLeave(
    () => {
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
      setActiveState((current) => ({ ...current, index: 0 }));
    },
    {
      enabled: tab === "following",
      onReturn: () => {
        if (!isReelTab || height <= 0) return;
        listRef.current?.scrollToOffset({
          offset: pageOffset(active),
          animated: false,
        });
      },
    },
  );
  useWheelPaging(reelRef, stepReel, isReelTab && feedRows.length > 0);

  const { fetchNextPage, hasNextPage, isFetchingNextPage, isError } = feed;
  const fetchNextPageSilently = useCallback(() => {
    if (
      !online ||
      !focused ||
      !hasNextPage ||
      isFetchingNextPage ||
      isError ||
      fetchingNextPage.current
    ) {
      return;
    }
    fetchingNextPage.current = true;
    void fetchNextPage({ cancelRefetch: false })
      .catch(() => undefined)
      .finally(() => {
        fetchingNextPage.current = false;
      });
  }, [
    fetchNextPage,
    focused,
    hasNextPage,
    isError,
    isFetchingNextPage,
    online,
  ]);

  useEffect(() => {
    if (
      isReelTab &&
      remainingProductsByRow[active] !== undefined &&
      remainingProductsByRow[active] <= 6
    ) {
      fetchNextPageSilently();
    }
  }, [active, fetchNextPageSilently, isReelTab, remainingProductsByRow]);

  const feedExtraData = useMemo(
    () => ({
      active,
      cols,
      cardW,
      cardH,
      paused,
      muted,
      focused,
      expandedCaptionId,
      startingLiveId,
      liveStamp: lives.dataUpdatedAt,
      meId: me.data?.id,
      railEpoch,
      busyChallengeId,
      storyShopIds,
      storyOpen,
      buying: Boolean(buyProduct),
      inboxOpen,
    }),
    [
      active,
      busyChallengeId,
      buyProduct,
      cardH,
      cardW,
      cols,
      expandedCaptionId,
      focused,
      inboxOpen,
      lives.dataUpdatedAt,
      me.data?.id,
      muted,
      paused,
      railEpoch,
      startingLiveId,
      storyOpen,
      storyShopIds,
    ],
  );

  const closeStory = useCallback(() => setStoryShop(null), []);

  const requireAuth = useCallback(() => {
    if (token) return true;
    openAuth();
    return false;
  }, [openAuth, token]);

  async function joinChallenge(id: string, eventId?: string | null) {
    if (!requireAuth()) return;
    // Événement lié : on ouvre la fiche tout de suite (préchargée), la
    // participation est enregistrée en arrière-plan.
    if (eventId) {
      haptic("tap");
      void prefetchEvent(queryClient, eventId);
      router.push(`/events/${eventId}` as Href);
    }
    setBusyChallengeId(id);
    try {
      const data = await api<{
        eventId?: string | null;
        event?: { id: string } | null;
      }>("/api/growth/challenge", {
        method: "POST",
        body: JSON.stringify({ challengeId: id }),
      });
      queryClient.setQueryData<GrowthSurface>(["growth-surface"], (current) =>
        current
          ? {
              ...current,
              challenges: (current.challenges ?? []).map((row) =>
                row.id === id ? { ...row, done: true } : row,
              ),
            }
          : current,
      );
      showToast("Challenge relevé.", "success");
      const nextEventId = data.eventId ?? data.event?.id;
      if (nextEventId && !eventId) {
        router.push(`/events/${nextEventId}` as Href);
      }
    } catch {
      showToast("Connecte-toi pour relever le challenge.", "info");
    } finally {
      setBusyChallengeId(null);
    }
  }

  function patchFeed(recipe: (product: Product) => Product) {
    queryClient.setQueriesData<{ pages: FeedPage[]; pageParams: unknown[] }>(
      { queryKey: ["feed"] },
      (current) => {
        if (!current) return current;
        return {
          ...current,
          pages: current.pages.map((page) => ({
            ...page,
            products: page.products.map(recipe),
          })),
        };
      },
    );
    setRailEpoch((value) => value + 1);
  }

  function liveProduct(id: string, fallback: Product) {
    const cached = queryClient.getQueryData<{ pages: FeedPage[] }>([
      "feed",
      tab,
      token ?? "guest",
    ]);
    return (
      cached?.pages
        .flatMap((page) => page.products)
        .find((row) => row.id === id) ?? fallback
    );
  }

  async function toggleLike(product: Product, opts?: { forceLike?: boolean }) {
    if (!requireAuth()) return false;
    const current = liveProduct(product.id, product);
    if (opts?.forceLike && current.likedByMe) return true;
    const liked = current.likedByMe;
    patchFeed((item) =>
      item.id === current.id
        ? {
            ...item,
            likedByMe: !liked,
            likesCount: Math.max(0, item.likesCount + (liked ? -1 : 1)),
          }
        : item,
    );
    try {
      const data = await api<{ liked?: boolean; likesCount?: number }>(
        `/api/products/${current.id}/like`,
        { method: liked ? "DELETE" : "POST" },
      );
      if (!liked) {
        trackCisEvent({
          type: "product_like",
          productId: current.id,
          shopId: current.shop?.id,
          category: current.category,
          payload: { source: "feed" },
        });
      }
      patchFeed((item) =>
        item.id === current.id
          ? {
              ...item,
              likedByMe: typeof data.liked === "boolean" ? data.liked : !liked,
              likesCount:
                typeof data.likesCount === "number"
                  ? data.likesCount
                  : item.likesCount,
            }
          : item,
      );
    } catch (cause) {
      patchFeed((item) =>
        item.id === current.id
          ? {
              ...item,
              likedByMe: liked,
              likesCount: current.likesCount,
            }
          : item,
      );
      if (cause instanceof ApiError && cause.status === 401) openAuth();
      else showToast("J'aime non enregistré. Réessaie.", "error");
      return false;
    }
    return true;
  }

  async function toggleFavorite(product: Product) {
    if (!requireAuth()) return;
    const ok = await toggleProductFavorite(
      queryClient,
      liveProduct(product.id, product),
    );
    if (!ok) showToast("Favori non enregistré. Réessaie.", "error");
  }

  function toggleMediaPlay() {
    setPaused((value) => !value);
    setMuted(false);
  }

  /** Grand écran : la carte muette d'à côté prend le son, sans défiler. */
  function giveSound(index: number) {
    setActive(index);
    setPaused(false);
    setMuted(false);
  }

  function tapMedia(index: number) {
    if (large && index !== active) giveSound(index);
    else toggleMediaPlay();
  }

  function toggleSound(index: number) {
    if (large && index !== active) giveSound(index);
    else setMuted((value) => !value);
  }

  /**
   * Appui sur le mur : image, nom de la boutique, couleurs, tailles,
   * description ou son. Un appui seul fait `single` après un court délai ;
   * deux appuis rapprochés sur le même article l'aiment, où que tombe le
   * doigt, même d'une zone à l'autre. Les appuis qui suivent relancent des
   * cœurs, sans mettre en pause.
   */
  function onWallTap(
    product: Product,
    event?: GestureResponderEvent,
    single?: () => void,
  ) {
    const now = tapTime();
    const last = lastTap.current;
    if (
      last?.id === product.id &&
      (now < last.comboUntil || (last.timer && now - last.at <= DOUBLE_TAP_MS))
    ) {
      if (last.timer) clearTimeout(last.timer);
      lastTap.current = {
        id: product.id,
        at: now,
        timer: null,
        comboUntil: now + LIKE_COMBO_MS,
      };
      likeFromWall(product, event ? touchPoint(event) : null);
      return;
    }
    if (last?.timer) clearTimeout(last.timer);
    const timer = setTimeout(() => {
      if (lastTap.current?.timer === timer) lastTap.current = null;
      single?.();
    }, DOUBLE_TAP_MS);
    lastTap.current = { id: product.id, at: now, timer, comboUntil: 0 };
  }

  /** Double appui : cœurs du doigt jusqu'au bouton J'aime, qui se remplit. */
  function likeFromWall(
    product: Product,
    point: { x: number; y: number } | null,
  ) {
    setMuted(false);
    if (!requireAuth()) return;
    haptic("toggleOn");
    measureNode(pageNodes.current.get(product.id), (page) => {
      const frame = page ?? { x: 0, y: 0, width: cardW, height: cardH };
      measureNode(likeNodes.current.get(product.id), (button) => {
        launchHearts({
          productId: product.id,
          x: point ? point.x - frame.x : frame.width / 2,
          y: point ? point.y - frame.y : frame.height / 2,
          tx: button
            ? button.x - frame.x + button.width / 2
            : frame.width - 30,
          ty: button
            ? button.y - frame.y + button.height / 2
            : frame.height * 0.55,
        });
      });
    });
    // « J'aime » quand les petits cœurs arrivent sur le bouton.
    setTimeout(() => {
      if (liveProduct(product.id, product).likedByMe) {
        pulseLike(product.id);
      } else {
        void toggleLike(product, { forceLike: true });
      }
    }, HEART_FLIGHT_MS);
  }

  async function messageShop(product: Product) {
    if (!requireAuth()) return;
    const shopId = product.shop.id;
    if (messagingShopId.current === shopId) return;
    messagingShopId.current = shopId;
    try {
      const data = await api<{ conversation?: { id: string } }>(
        "/api/conversations",
        {
          method: "POST",
          body: JSON.stringify({
            shopId,
            productId: product.id,
            message: `Bonjour, je suis intéressé(e) par ${product.title}.`,
          }),
        },
      );
      if (!data.conversation?.id) {
        throw new Error("Conversation introuvable.");
      }
      router.push({
        pathname: "/(tabs)/messages/[id]",
        params: { id: data.conversation.id },
      });
    } catch (cause) {
      showToast(
        cause instanceof Error
          ? friendlyError(cause)
          : "Impossible d'ouvrir la conversation.",
        "error",
      );
    } finally {
      messagingShopId.current = null;
    }
  }

  async function toggleFollow(product: Product) {
    if (!requireAuth()) return;
    const current = liveProduct(product.id, product);
    const followed = Boolean(current.shop.followedByMe);
    const shopId = current.shop.id;
    if (pendingFollowShopIds.current.has(shopId)) return;
    pendingFollowShopIds.current.add(shopId);
    patchFeed((item) => {
      if (item.shop.id !== shopId) return item;
      const was = Boolean(item.shop.followedByMe);
      return {
        ...item,
        shop: {
          ...item.shop,
          followedByMe: !followed,
          followersCount: Math.max(
            0,
            (item.shop.followersCount ?? 0) +
              (followed === was ? 0 : followed ? -1 : 1),
          ),
        },
      };
    });
    try {
      const data = await api<{
        followedByMe?: boolean;
        followersCount?: number;
      }>(`/api/shops/${current.shop.slug}/follow`, {
        method: followed ? "DELETE" : "POST",
      });
      if (!followed) {
        trackCisEvent({
          type: "shop_follow",
          shopId,
          payload: { source: "feed", slug: current.shop.slug },
        });
      }
      patchFeed((item) => {
        if (item.shop.id !== shopId) return item;
        return {
          ...item,
          shop: {
            ...item.shop,
            followedByMe:
              typeof data.followedByMe === "boolean"
                ? data.followedByMe
                : !followed,
            followersCount:
              typeof data.followersCount === "number"
                ? data.followersCount
                : item.shop.followersCount,
          },
        };
      });
    } catch (cause) {
      patchFeed((item) => {
        if (item.shop.id !== shopId) return item;
        return {
          ...item,
          shop: {
            ...item.shop,
            followedByMe: followed,
            followersCount: current.shop.followersCount,
          },
        };
      });
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Abonnement impossible",
        "error",
      );
    } finally {
      pendingFollowShopIds.current.delete(shopId);
    }
  }

  async function shareProduct(product: Product) {
    if (!(await shareProductLink(product))) return;
    if (!token) return;
    try {
      await api(`/api/products/${product.id}/share`, { method: "POST" });
      patchFeed((item) =>
        item.id === product.id
          ? { ...item, sharesCount: (item.sharesCount ?? 0) + 1 }
          : item,
      );
    } catch {
      showToast("Partage enregistré sur l'appareil seulement.", "info");
    }
  }

  function openLive(id: string) {
    router.push({ pathname: "/live/[id]", params: { id } });
  }

  async function onLivePress(
    product: Product,
    live: LiveTeaser | null | undefined,
  ) {
    if (live) {
      openLive(live.id);
      return;
    }
    if (!requireAuth()) return;
    const seller = isSellerOfShop(me.data, product.shop);
    if (!seller) {
      showToast(
        "Seul le vendeur de ce Business peut lancer le live.",
        "info",
      );
      return;
    }
    if (startingLiveId) return;
    setStartingLiveId(product.id);
    try {
      const created = await api<{ live?: { id: string } }>(
        "/api/growth/lives",
        {
          method: "POST",
          body: JSON.stringify({
            productId: product.id,
            shopId: product.shop.id,
            title: product.title,
          }),
        },
      );
      await lives.refetch();
      if (created.live?.id) {
        openLive(created.live.id);
        return;
      }
      showToast("Live lancé.", "success");
    } catch (cause) {
      showToast(
        cause instanceof Error
          ? friendlyError(cause)
          : "Impossible de lancer le live.",
        "error",
      );
    } finally {
      setStartingLiveId(null);
    }
  }

  // Grand écran : la barre et l'en-tête sont hors des cartes.
  const bottom = large ? 4 : 72 + insets.bottom;
  // Zone libre du mur : sous l’en-tête, au-dessus de la carte produit.
  const reelSafe = useMemo(
    () =>
      large
        ? { top: 4, bottom: bottom + 100 }
        : { top: insets.top + 52, bottom: bottom + 100 },
    [insets.top, bottom, large],
  );
  const chipTop = large ? 12 : insets.top + 58;
  const pageSize = large
    ? [styles.page, styles.pageLarge, { height: cardH, width: cardW }]
    : [styles.page, { height, width }];

  const wantedHeaderPad = insets.top + 58;
  // En-tête posé sur une vidéo : texte blanc. Sinon (connexion, chargement,
  // erreur, liste vide, « Je cherche ») il suit le thème choisi.
  const reelsShown =
    tab !== "search" &&
    !(tab === "following" && !token) &&
    !((feed.isLoading || !sessionReady) && products.length === 0) &&
    !(feed.isError && products.length === 0) &&
    feedRows.length > 0;
  // Grand écran : l'en-tête est sur le fond de la page, il suit le thème.
  const headOnVideo = reelsShown && !large;
  const headTint = headOnVideo ? "#fff" : c.text;
  const plainTab = headOnVideo
    ? null
    : { color: c.textMuted, textShadowColor: "transparent" };

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: large && darkTheme ? LARGE_BACKGROUND : c.background,
        },
      ]}
    >
      {tab === "search" ? (
        <View style={large ? [styles.wantedLarge, { width: ecran.content }] : styles.wanted}>
          <WantedHomePane
            items={wantedItems}
            loading={wanted.isLoading}
            error={wanted.isError}
            onRetry={() => void wanted.refetch()}
            paddingTop={wantedHeaderPad}
          />
        </View>
      ) : tab === "following" && !token ? (
        <View style={styles.center}>
          <Text style={[styles.emptyTitle, { color: c.text }]}>Abonnements</Text>
          <Text style={[styles.emptyText, { color: c.textMuted }]}>
            Connecte-toi pour voir le fil des Business que tu suis, comme Pour
            toi.
          </Text>
          <Pressable style={styles.retry} onPress={openAuth}>
            <Text style={styles.retryText}>Se connecter</Text>
          </Pressable>
        </View>
      ) : (feed.isLoading || !sessionReady) && products.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator color={c.emerald} />
        </View>
      ) : feed.isError && products.length === 0 ? (
        <View style={styles.center}>
          <Text style={[styles.emptyTitle, { color: c.text }]}>
            Fil indisponible
          </Text>
          <Text style={[styles.emptyText, { color: c.textMuted }]}>
            {feed.error instanceof Error ? feed.error.message : "Erreur réseau"}
          </Text>
          <Pressable style={styles.retry} onPress={() => void feed.refetch()}>
            <Text style={styles.retryText}>Réessayer</Text>
          </Pressable>
        </View>
      ) : (
        <ReelSafeArea.Provider value={reelSafe}>
          <View
            ref={reelRef}
            style={[styles.reel, { height }]}
            onTouchStart={(event) => {
              touchStart.current = activePage === 0 ? touchPoint(event) : null;
            }}
            onTouchEnd={(event) => {
              const start = touchStart.current;
              touchStart.current = null;
              const end = touchPoint(event);
              if (!start || !end || activePage !== 0) return;
              const dy = end.y - start.y;
              const dx = Math.abs(end.x - start.x);
              if (dy > PULL_REFRESH_PX && dx < dy / 2) void refreshFeed();
            }}
          >
            <FlashList
              ref={listRef}
              key={`${tab}:${token ?? "guest"}`}
              // Mêmes propriétés flex dans les deux cas : FlashList pose `flex: 1`
              // dessous, et en retirer une au redimensionnement efface le reste.
              style={
                large
                  ? {
                      // La liste s'étire d'office : hauteur d'une page, pas plus.
                      flexGrow: 0,
                      flexShrink: 0,
                      flexBasis: pageH,
                      height: pageH,
                      width: (cardW + LARGE_GAP) * 2,
                      marginTop: headH,
                      alignSelf: "center",
                    }
                  : { flexGrow: 1, flexShrink: 1, flexBasis: 0, height, width }
              }
              numColumns={cols}
              // Nombre impair d'articles : le dernier, seul, est au milieu.
              overrideItemLayout={(layout, _row, index, columns) => {
                if (columns > 1 && index % columns === 0 && index === feedRows.length - 1) {
                  layout.span = columns;
                }
              }}
              refreshControl={
                NATIVE_PULL && isReelTab ? (
                  <RefreshControl
                    refreshing={refreshing}
                    onRefresh={() => void refreshFeed()}
                    progressViewOffset={large ? 20 : reelSafe.top + 40}
                    colors={[colors.emerald]}
                    progressBackgroundColor="#11161C"
                  />
                ) : undefined
              }
              data={feedRows}
              pagingEnabled={false}
              snapToInterval={isReelTab ? pageH : undefined}
              snapToAlignment="start"
              // Un geste = un produit : pas d'inertie qui saute une carte.
              disableIntervalMomentum={isReelTab}
              decelerationRate={isReelTab ? "fast" : "normal"}
              drawDistance={isReelTab ? pageH : 280}
              maxItemsInRecyclePool={2 * cols}
              bounces={false}
              overScrollMode="never"
              showsVerticalScrollIndicator={false}
              keyExtractor={(item) => item.key}
              getItemType={(item) => item.kind}
              onViewableItemsChanged={reveal.onViewable}
              viewabilityConfig={REVEAL_VIEWABILITY}
              onScrollEndDrag={onMomentumScrollEnd}
              onMomentumScrollEnd={onMomentumScrollEnd}
              extraData={feedExtraData}
              ListEmptyComponent={
                <View style={[styles.center, { paddingTop: 180 }]}>
                  <Text style={[styles.emptyTitle, { color: c.text }]}>
                    Vide
                  </Text>
                  <Text style={[styles.emptyText, { color: c.textMuted }]}>
                    La liste est vide.
                  </Text>
                </View>
              }
              renderItem={({ item: row, index }) => {
                if (row.kind === "nearby") {
                  return (
                    <View style={pageSize}>
                      <NearbyShopsCard
                        shops={row.shops}
                        top={reelSafe.top}
                        bottom={large ? 12 : bottom}
                      />
                    </View>
                  );
                }
                if (row.kind === "challenge") {
                  // Tableau « Challenges du moment » : celui de cet
                  // emplacement en avant, puis les autres encore ouverts.
                  const all = surface.data?.challenges ?? [];
                  const board = [
                    row.challenge,
                    ...all.filter(
                      (other) => other.id !== row.challenge.id && !other.done,
                    ),
                  ];
                  return (
                    <View style={pageSize}>
                      <ChallengesBoardCard
                        challenges={board}
                        top={reelSafe.top}
                        bottom={large ? 12 : bottom}
                        busyId={busyChallengeId}
                        onJoin={(challenge) =>
                          void joinChallenge(challenge.id, challenge.event?.id)
                        }
                      />
                    </View>
                  );
                }
                const item = row.item;
                const live = matchOpenLive(lives.data?.lives, {
                  productId: item.id,
                  ownerUserId: item.shop.ownerUserId,
                });
                const shopSeller = isSellerOfShop(me.data, item.shop);
                const canSeeGoLive = Boolean(
                  shopSeller ||
                  me.data?.roles.includes("ADMIN") ||
                  me.data?.roles.includes("OWNER"),
                );
                const liveOn = Boolean(live);
                const showGoLive = canSeeGoLive && !liveOn;
                const rail = cardLayout
                  ? largeRailLayout(cardH, cardLayout.beside, showGoLive, liveOn)
                  : null;
                const viewers = live
                  ? (live.viewerCount ?? live.viewerPeak ?? 0)
                  : (item.shop.followersCount ?? item.viewsCount ?? 0);
                const slides = mediaList(item.images);
                const still = stillOf(item.images);
                // Vidéo produit faite à partir des photos : jouée en direct.
                const montage = playableMontage(item.montage, slides, isVideoUrl);
                const promo =
                  item.promoPercent && item.promoPercent > 0
                    ? item.promoPercent
                    : item.compareAtCents &&
                        item.compareAtCents > item.priceCents
                      ? Math.round(
                          (1 - item.priceCents / item.compareAtCents) * 100,
                        )
                      : null;
                const tendance =
                  item.promoTier === "FLASH" ||
                  item.promoTier === "FORTE" ||
                  Boolean(promo);
                const followed = Boolean(item.shop.followedByMe);
                const hasStory = Boolean(storyShopIds?.has(item.shop.id));
                // Avatar : stories de cette boutique seulement, sinon sa page.
                const openShop = () => {
                  trackBoost(item.boost, "shop_visit");
                  openShopPage(item.shop, item.id);
                };
                const onAvatar = () =>
                  hasStory ? setStoryShop(item.shop) : openShop();
                // Carte affichée + suivante (préchargée en pause) : la lecture
                // démarre dès l'arrivée à l'écran, sans attendre le réseau.
                // Grand écran : les deux cartes de la page jouent, une a le son.
                const cardPage = Math.floor(index / cols);
                const isCurrent = cardPage === activePage;
                const hasSound = index === active;
                // Page suivante : seule sa 1re carte (celle qui aura le son) est
                // préparée, pour ne pas occuper quatre décodeurs vidéo.
                const mountMedia =
                  isCurrent ||
                  (cardPage === activePage + 1 && index % cols === 0);
                // Fiche d'achat ou cloche ouverte : le son du fil s'arrête, puis reprend au même endroit.
                const mediaPlaying =
                  isCurrent &&
                  !(paused && hasSound) &&
                  !storyOpen &&
                  !buyProduct &&
                  !inboxOpen &&
                  (focused || commentProduct?.id === item.id);
                return (
                  <View
                    ref={keepNode(pageNodes, item.id)}
                    collapsable={false}
                    style={pageSize}
                  >
                    {still ? (
                      <View
                        style={StyleSheet.absoluteFill}
                        pointerEvents="none"
                      >
                        <ReelCover uri={still} fill={large} />
                      </View>
                    ) : null}
                    {mountMedia && montage ? (
                      <Pressable
                        style={StyleSheet.absoluteFill}
                        onPress={(event) =>
                          onWallTap(item, event, () => tapMedia(index))
                        }
                        accessibilityLabel={`Vidéo de ${item.title}`}
                      >
                        <MontagePlayer
                          spec={montage}
                          images={slides.map((url) => mediaUrl(url) ?? url)}
                          playing={mediaPlaying}
                          showTexts={false}
                          framing={large ? "fill" : "reel"}
                          logoUri={
                            item.shop.logoUrl
                              ? (mediaUrl(item.shop.logoUrl) ?? item.shop.logoUrl)
                              : null
                          }
                          style={StyleSheet.absoluteFill}
                        />
                      </Pressable>
                    ) : mountMedia && slides.length > 0 ? (
                      <ReelGallery
                        swipeRef={keepNode(galleries, item.id)}
                        urls={slides}
                        playing={mediaPlaying}
                        // Vidéo mixée : la musique est dans le fichier, le son reste actif.
                        muted={
                          muted ||
                          (large && !hasSound) ||
                          (Boolean(item.soundtrack?.audioUrl) && !allVideosMixed(item.images))
                        }
                        fill={large}
                        width={cardW}
                        height={cardH}
                        onTap={(event) =>
                          onWallTap(item, event, () => tapMedia(index))
                        }
                        dotsBottom={bottom + 100}
                        restartToken={item.id}
                        poster={still}
                      />
                    ) : (
                      <Pressable
                        style={StyleSheet.absoluteFill}
                        onPress={(event) =>
                          onWallTap(item, event, () => tapMedia(index))
                        }
                      />
                    )}
                    {item.soundtrack?.audioUrl && !allVideosMixed(item.images) && mountMedia ? (
                      <ReelSoundtrack
                        uri={
                          mediaUrl(item.soundtrack.audioUrl) ??
                          item.soundtrack.audioUrl
                        }
                        // Deux cartes à l'écran : une seule musique à la fois.
                        playing={mediaPlaying && (!large || hasSound)}
                        muted={muted}
                        startMs={item.soundtrackStartMs ?? 0}
                      />
                    ) : null}
                    <LinearGradient
                      colors={[
                        "rgba(0,0,0,0.5)",
                        "transparent",
                        "transparent",
                        "rgba(0,0,0,0.55)",
                        "rgba(0,0,0,0.85)",
                      ]}
                      locations={[0, 0.16, 0.5, 0.75, 1]}
                      style={StyleSheet.absoluteFill}
                      pointerEvents="none"
                    />
                    <View style={styles.playCatch} pointerEvents="none">
                      {paused && index === active ? (
                        <Animated.View
                          entering={ZoomIn.springify()
                            .damping(14)
                            .stiffness(180)}
                          exiting={FadeOut.duration(140)}
                          style={styles.play}
                        >
                          <Ionicons name="play" size={34} color="#fff" />
                        </Animated.View>
                      ) : null}
                    </View>
                    {large && productHasAudio(item) ? (
                      <Pressable
                        onPress={() => toggleSound(index)}
                        style={styles.soundChip}
                        accessibilityRole="button"
                        accessibilityLabel={
                          hasSound && !muted
                            ? "Son activé, couper le son"
                            : "Muet, activer le son"
                        }
                      >
                        <Ionicons
                          name={
                            hasSound && !muted
                              ? "volume-high-outline"
                              : "volume-mute-outline"
                          }
                          size={17}
                          color="#fff"
                        />
                        <Text style={styles.soundChipText}>
                          {hasSound && !muted ? "Son activé" : "Muet"}
                        </Text>
                      </Pressable>
                    ) : null}
                    {tendance ? (
                      <View
                        style={[
                          styles.trend,
                          {
                            top:
                              large && productHasAudio(item)
                                ? chipTop + 52
                                : chipTop,
                          },
                        ]}
                      >
                        <Ionicons name="flame" size={14} color="#ffb020" />
                        <Text style={styles.trendText}>Tendance</Text>
                      </View>
                    ) : null}
                    {showGoLive ? (
                      <Pressable
                        onPress={() => void onLivePress(item, live)}
                        disabled={startingLiveId === item.id}
                        style={[
                          styles.liveCluster,
                          { top: chipTop },
                          startingLiveId === item.id && styles.liveBusy,
                        ]}
                      >
                        <View
                          style={[
                            styles.liveBadge,
                            { backgroundColor: colors.live },
                          ]}
                        >
                          <Ionicons name="radio" size={13} color="#fff" />
                          <Text style={styles.liveText}>LIVE</Text>
                        </View>
                        <View style={styles.viewerPill}>
                          <Ionicons name="eye" size={12} color="#fff" />
                          <Text style={styles.liveCount}>
                            {compactCount(viewers)}
                          </Text>
                        </View>
                      </Pressable>
                    ) : null}
                    <ScrollReveal
                      scope={reveal}
                      id={row.key}
                      visible={isCurrent}
                      from="right"
                      delay={120}
                      style={[
                        styles.rail,
                        large && styles.railLarge,
                        rail?.dense && styles.railDense,
                        { bottom: rail ? rail.bottom : bottom + 118 },
                      ]}
                    >
                      {rail?.short ? null : (
                        <AiChatRailButton
                          dense={rail?.dense}
                          onPress={() =>
                            token
                              ? router.push(
                                  `/ai-chat?product=${encodeURIComponent(item.id)}&shop=${encodeURIComponent(item.shop.slug)}` as Href,
                                )
                              : openAuth()
                          }
                        />
                      )}
                      <View style={[styles.avatarWrap, rail?.dense && styles.avatarWrapDense]}>
                        <ShopLiveAvatar
                          live={liveOn}
                          logoUrl={item.shop.logoUrl}
                          name={item.shop.name}
                          size={rail?.disc ?? 44}
                          story={hasStory}
                          accentColor={colors.buyEnd}
                          accessibilityLabel={
                            hasStory
                              ? `Voir les stories de ${item.shop.name}`
                              : `Ouvrir le Business ${item.shop.name}`
                          }
                          onPress={onAvatar}
                        />
                        <Pressable
                          style={[
                            styles.avatarAction,
                            followed
                              ? styles.avatarActionSend
                              : styles.avatarActionFollow,
                            rail?.dense && styles.avatarActionDense,
                          ]}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel={
                            followed
                              ? `Écrire à ${item.shop.name}`
                              : `Suivre ${item.shop.name}, ${compactCount(item.shop.followersCount ?? 0)} abonnés`
                          }
                          onPress={() => {
                            if (followed) void messageShop(item);
                            else void toggleFollow(item);
                          }}
                        >
                          <Ionicons
                            name={followed ? "paper-plane" : "add"}
                            size={followed ? 11 : 14}
                            color="#fff"
                          />
                        </Pressable>
                        <Text style={styles.railLabel}>
                          {compactCount(item.shop.followersCount ?? 0)}
                        </Text>
                      </View>
                      <View
                        ref={keepNode(likeNodes, item.id)}
                        collapsable={false}
                        style={styles.railBtn}
                      >
                        <WallLikeButton
                          productId={item.id}
                          liked={item.likedByMe}
                          onToggle={() => toggleLike(item)}
                          size={large ? 24 : 28}
                          diameter={rail?.disc ?? 40}
                          background={large ? LARGE_DISC : undefined}
                          likedColor={colors.buyStart}
                        />
                        <AnimatedCounter
                          value={item.likesCount}
                          format={compactCount}
                          style={styles.railLabel}
                        />
                      </View>
                      <RailButton
                        disc={rail?.disc}
                        icon="chatbubble"
                        label={compactCount(item.commentsCount)}
                        onPress={() =>
                          requireAuth() ? setCommentProduct(item) : undefined
                        }
                      />
                      {/* Petit écran avec cadeau de live : pas la place,
                          le favori reste dans la fiche. */}
                      {rail?.short || (liveOn && height < 700) ? null : (
                        <View style={styles.railBtn}>
                          <FavoriteButton
                            kind="favorite"
                            liked={Boolean(item.favoritedByMe)}
                            onToggle={() => toggleFavorite(item)}
                            size={large ? 22 : 26}
                            diameter={rail?.disc ?? 34}
                            background={large ? LARGE_DISC : undefined}
                          />
                          <AnimatedCounter
                            value={item.favoritesCount ?? 0}
                            format={compactCount}
                            style={styles.railLabel}
                          />
                        </View>
                      )}
                      <RailButton
                        disc={rail?.disc}
                        icon="arrow-redo"
                        label={compactCount(item.sharesCount ?? 0)}
                        onPress={() => void shareProduct(item)}
                      />
                      {liveOn && live ? (
                        <Pressable
                          style={styles.railBtn}
                          accessibilityRole="button"
                          accessibilityLabel="Envoyer un cadeau en live"
                          onPress={() => void onLivePress(item, live)}
                        >
                          <Ionicons name="gift" size={26} color="#ff8a3d" />
                        </Pressable>
                      ) : null}
                    </ScrollReveal>
                    <ScrollReveal
                      scope={reveal}
                      id={row.key}
                      visible={isCurrent}
                      delay={60}
                      style={[
                        styles.meta,
                        large && { right: LARGE_RAIL_W + 4 },
                        { bottom: bottom + 100 },
                      ]}
                    >
                      {/* Toute la zone de texte compte pour le double appui. */}
                      <GestureDetector
                        gesture={gallerySwipe(galleries, item.id)}
                        touchAction="pan-y"
                      >
                        <View collapsable={false}>
                          <Pressable
                            style={styles.shopCopy}
                            accessible={false}
                            focusable={false}
                            onPress={(event) => onWallTap(item, event)}
                          >
                            <View style={styles.sellerRow}>
                              <View style={styles.shopFaceWrap}>
                                <ShopLiveAvatar
                                  live={liveOn}
                                  logoUrl={item.shop.logoUrl}
                                  name={item.shop.name}
                                  size={28}
                                  story={hasStory}
                                  accentColor={colors.buyEnd}
                                  accessibilityLabel={
                                    hasStory
                                      ? `Voir les stories de ${item.shop.name}`
                                      : `Ouvrir le Business ${item.shop.name}`
                                  }
                                  onPress={onAvatar}
                                />
                              </View>
                              <Pressable
                                onPress={(event) =>
                                  onWallTap(item, event, openShop)
                                }
                                style={styles.sellerHit}
                              >
                                <Text
                                  style={styles.seller}
                                  numberOfLines={1}
                                  ellipsizeMode="tail"
                                >
                                  {item.shop.name.trim()}
                                </Text>
                                {item.shop.verified !== false ? (
                                  <Ionicons
                                    name="checkmark-circle"
                                    size={15}
                                    color={colors.emerald}
                                    style={styles.shadowIcon}
                                  />
                                ) : null}
                              </Pressable>
                            </View>
                            {item.sponsored ? (
                              <View style={styles.viewsRow}>
                                <View
                                  style={styles.sponsoredPill}
                                  accessibilityLabel="Article sponsorisé par le vendeur (ShopBoost)"
                                >
                                  <Text style={styles.sponsoredText} numberOfLines={1}>
                                    <Ionicons name="flash" size={10} color="#111" />
                                    {" Sponsorisé"}
                                  </Text>
                                </View>
                                <Text style={[styles.viewsLine, styles.viewsAfterPill]}>
                                  {compactCount(item.viewsCount ?? 0)} vues
                                </Text>
                              </View>
                            ) : (
                              <Text style={styles.viewsLine}>
                                {compactCount(item.viewsCount ?? 0)} vues
                              </Text>
                            )}
                            {(!cardLayout || cardLayout.options) &&
                            ((item.colors?.length ?? 0) > 0 ||
                              (item.sizes?.length ?? 0) > 0) ? (
                              <View style={styles.optionsBlock}>
                                {(item.colors?.length ?? 0) > 0 ? (
                                  <View style={styles.optionsRow}>
                                    {(item.colors ?? [])
                                      .slice(0, 5)
                                      .map((swatch) => (
                                        <ColorSwatch key={swatch} name={swatch} />
                                      ))}
                                  </View>
                                ) : null}
                                {(item.sizes?.length ?? 0) > 0 ? (
                                  <View style={styles.optionsRow}>
                                    {(item.sizes ?? []).slice(0, 4).map((size) => (
                                      <View key={size} style={styles.sizeChip}>
                                        <Text style={styles.sizeChipText}>
                                          {size}
                                        </Text>
                                      </View>
                                    ))}
                                  </View>
                                ) : null}
                              </View>
                            ) : null}
                            {item.description ? (
                              <Pressable
                                onPress={(event) =>
                                  onWallTap(item, event, () =>
                                    setExpandedCaptionId((current) =>
                                      current === item.id ? null : item.id,
                                    ),
                                  )
                                }
                              >
                                <Text
                                  style={styles.caption}
                                  numberOfLines={
                                    expandedCaptionId === item.id ? 6 : 2
                                  }
                                >
                                  {item.description.trim()}
                                  {item.description.trim().length > 52 &&
                                  expandedCaptionId !== item.id ? (
                                    <Text style={styles.captionMore}> Plus</Text>
                                  ) : null}
                                </Text>
                              </Pressable>
                            ) : null}
                            <Pressable
                              style={styles.soundRow}
                              onPress={(event) =>
                                onWallTap(item, event, () => toggleSound(index))
                              }
                            >
                              <SoundCreditText
                                style={styles.sound}
                                soundtrackId={item.soundtrack?.id}
                                title={item.soundtrack?.title}
                                fallback={`Son original - ${item.shop.name}`}
                              />
                            </Pressable>
                          </Pressable>
                        </View>
                      </GestureDetector>
                    </ScrollReveal>
                    <ScrollReveal
                      scope={reveal}
                      id={row.key}
                      visible={isCurrent}
                      style={[
                        styles.card,
                        !darkTheme && styles.cardLight,
                        cardLayout && {
                          left: 12,
                          right: cardLayout.beside ? LARGE_RAIL_W : 12,
                        },
                        { bottom: bottom + 8 },
                      ]}
                    >
                      {/* Photo : fiche de l'article, comme dans la boutique.
                          Carte étroite : pas la place, le titre y mène. */}
                      {cardLayout && !cardLayout.thumb ? null : <Pressable
                        onPress={() => {
                          trackBoost(item.boost, "click");
                          router.push({
                            pathname: "/product/[id]",
                            params: { id: item.id },
                          });
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Voir l’article ${item.title}`}
                        style={({ pressed }) => pressed && styles.buyPressed}
                      >
                        {coverOf(item.images) ? (
                          <ProductWallImage
                            uri={coverOf(item.images)!}
                            style={[styles.thumb, !darkTheme && styles.thumbLight]}
                            blurBackdrop={false}
                            recyclingKey={`feed-thumb-${item.id}`}
                          />
                        ) : (
                          <View
                            style={[
                              styles.thumb,
                              styles.thumbEmpty,
                              !darkTheme && styles.thumbLight,
                            ]}
                          >
                            <Ionicons
                              name="bag-handle-outline"
                              size={22}
                              color={darkTheme ? "rgba(255,255,255,0.5)" : c.textMuted}
                            />
                          </View>
                        )}
                      </Pressable>}
                      <GestureDetector
                        gesture={gallerySwipe(galleries, item.id)}
                        touchAction="pan-y"
                      >
                        <View style={styles.cardBody} collapsable={false}>
                          <Text
                            style={[styles.cardTitle, !darkTheme && styles.cardTitleLight]}
                            numberOfLines={1}
                          >
                            {item.title}
                          </Text>
                          <Text
                            style={[styles.reviews, !darkTheme && { color: c.textMuted }]}
                            numberOfLines={1}
                          >
                            {compactCount(item.commentsCount)} avis
                            {"  ·  "}
                            <Text
                              style={[
                                styles.cardStock,
                                {
                                  color: darkTheme
                                    ? stockAlertColor(item)
                                    : LIGHT_STOCK[stockAlertColor(item)],
                                },
                              ]}
                            >
                              Stock {stockFraction(item)}
                            </Text>
                          </Text>
                          <View style={styles.priceRow}>
                            <Text
                              style={[
                                styles.price,
                                !darkTheme && styles.priceLight,
                                tiny && { fontSize: 14 },
                              ]}
                              numberOfLines={1}
                            >
                              {formatMoney(item.priceCents, item.currency)}
                            </Text>
                            {(cardLayout ? cardLayout.compare : !compact) &&
                            item.compareAtCents &&
                            item.compareAtCents > item.priceCents ? (
                              <Text
                                style={[styles.compare, !darkTheme && { color: c.textMuted }]}
                                numberOfLines={1}
                              >
                                {formatMoney(item.compareAtCents, item.currency)}
                              </Text>
                            ) : null}
                            {promo &&
                            (!cardLayout || cardLayout.promo) ? (
                              <Text style={styles.badge} numberOfLines={1}>
                                -{promo}%
                              </Text>
                            ) : null}
                          </View>
                        </View>
                      </GestureDetector>
                      <Pressable
                        onPress={() => {
                          trackBoost(item.boost, "click");
                          setBuyProduct(item);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Acheter ${item.title}`}
                        style={({ pressed }) => [
                          styles.buyHit,
                          pressed && styles.buyPressed,
                        ]}
                      >
                        <LinearGradient
                          colors={
                            large
                              ? [LARGE_ORANGE, LARGE_ORANGE]
                              : [colors.buyStart, colors.buyEnd]
                          }
                          start={{ x: 0, y: 0.5 }}
                          end={{ x: 1, y: 0.5 }}
                          style={[
                            styles.buy,
                            large && styles.buyLarge,
                            compact && { paddingHorizontal: tiny ? 11 : 13 },
                          ]}
                        >
                          {cardLayout?.bare ? null : (
                            <Ionicons name="bag-handle" size={16} color="#000" />
                          )}
                          <Text
                            style={[styles.buyText, tiny && { fontSize: 13 }]}
                          >
                            Acheter
                          </Text>
                        </LinearGradient>
                      </Pressable>
                    </ScrollReveal>
                    <LikeHearts productId={item.id} color={colors.buyStart} />
                  </View>
                );
              }}
            />
            {refreshing && !NATIVE_PULL ? (
              <View
                pointerEvents="none"
                accessibilityLabel="Chargement"
                style={[
                  styles.refreshPill,
                  { top: large ? headH + 20 : reelSafe.top + 44 },
                ]}
              >
                <ActivityIndicator size="small" color="#fff" />
              </View>
            ) : null}
          </View>
        </ReelSafeArea.Provider>
      )}

      {tab !== "following" ? null : large ? (
        // À droite des cartes : à gauche et au milieu, il cacherait le son.
        <View
          pointerEvents="box-none"
          style={[styles.livesChip, { top: headH + 12, width: cardW * 2 }]}
        >
          <MyLivesChip />
        </View>
      ) : (
        <MyLivesChip top={insets.top + 54} />
      )}

      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top + (large ? 0 : 6),
            backgroundColor:
              tab === "search" ? (darkTheme ? "#05080D" : c.background) : "transparent",
          },
        ]}
        pointerEvents="box-none"
      >
        <View style={[styles.headerRow, large && styles.headerRowLarge]}>
          <View style={[styles.headerSide, large && styles.headerSideLarge]}>
            {tab === "search" ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Retour"
                onPress={() => selectTab("foryou")}
                hitSlop={8}
                style={styles.backHit}
              >
                <Ionicons
                  name="chevron-back"
                  size={22}
                  color={darkTheme ? "#F5F7FA" : c.text}
                />
              </Pressable>
            ) : (
              <>
                <Image
                  source={require("@/assets/images/kuetu-shop-logo.png")}
                  style={styles.logo}
                  contentFit="contain"
                />
                {!online ? <OfflineConnLoader /> : null}
              </>
            )}
          </View>
          <View
            style={[
              styles.headerTabs,
              compact && { gap: tiny ? 6 : 9 },
              large && styles.headerTabsLarge,
            ]}
          >
            {tab === "search" ? (
              <Text
                style={[
                  styles.wantedHeaderTitle,
                  !darkTheme && { color: c.text },
                ]}
              >
                Je cherche
              </Text>
            ) : (
              <>
                <Pressable
                  style={[styles.tabSlot, large && styles.tabSlotLarge]}
                  onPress={() => {
                    if (!token) {
                      openAuth();
                      return;
                    }
                    selectTab("following");
                  }}
                >
                  <Text
                    style={[
                      styles.tab,
                      tabSize,
                      plainTab,
                      large && styles.tabLarge,
                      tab === "following" && styles.tabOn,
                      large && tab === "following" && { color: c.text },
                    ]}
                    numberOfLines={1}
                  >
                    {tiny ? "Abonnés" : "Abonnements"}
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.tabSlot, large && styles.tabSlotLarge]}
                  onPress={() => selectTab("foryou")}
                >
                  <Text
                    style={[
                      styles.tab,
                      styles.tabCenter,
                      tabCenterSize,
                      plainTab,
                      large && styles.tabLarge,
                      tab === "foryou" && styles.tabOn,
                      large && tab === "foryou" && { color: c.text },
                    ]}
                    numberOfLines={1}
                  >
                    Pour toi
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.tabSlot, large && styles.tabSlotLarge]}
                  onPress={() => selectTab("search")}
                >
                  <Text
                    style={[
                      styles.tab,
                      tabSize,
                      plainTab,
                      large && styles.tabLarge,
                    ]}
                    numberOfLines={1}
                  >
                    Je cherche
                  </Text>
                </Pressable>
              </>
            )}
          </View>
          <View
            style={[styles.headerActions, large && styles.headerActionsLarge]}
          >
            {tab === "search" ? (
              <Pressable
                hitSlop={8}
                onPress={() => {
                  if (!token) {
                    openAuth();
                    return;
                  }
                  router.push({
                    pathname: "/(tabs)/publish",
                    params: { mode: "wanted" },
                  });
                }}
                style={[
                  styles.wantedPlus,
                  !darkTheme && { backgroundColor: c.card },
                ]}
                accessibilityLabel="Créer une demande"
              >
                <Ionicons
                  name="add"
                  size={22}
                  color={darkTheme ? "#fff" : "#FF5A1F"}
                />
              </Pressable>
            ) : (
              <>
                <Pressable
                  hitSlop={8}
                  onPress={() => (token ? setInboxOpen(true) : openAuth())}
                  style={[
                    styles.iconHit,
                    large && styles.iconHitLarge,
                    large && { backgroundColor: c.cardElevated, borderColor: c.cardBorder },
                  ]}
                >
                  <Ionicons
                    name="notifications-outline"
                    size={22}
                    color={headTint}
                    style={headOnVideo || !large ? styles.shadowIcon : null}
                  />
                  {token && inboxBadge > 0 ? (
                    <View
                      style={[
                        styles.bellBadge,
                        inboxUrgent && styles.bellBadgeUrgent,
                      ]}
                      accessibilityLabel={`${compactCount(inboxBadge)} notification${inboxBadge > 1 ? "s" : ""} en attente`}
                    >
                      <Text style={styles.bellBadgeText}>
                        {inboxBadge > 9 ? "9+" : compactCount(inboxBadge)}
                      </Text>
                    </View>
                  ) : null}
                </Pressable>
                <Pressable
                  hitSlop={8}
                  onPress={() =>
                    token ? router.push("/profile" as Href) : openAuth()
                  }
                  style={[
                    styles.iconHit,
                    large && styles.iconHitLarge,
                    large && { backgroundColor: c.cardElevated, borderColor: c.cardBorder },
                  ]}
                  accessibilityLabel="Profil"
                >
                  {avatarUri ? (
                    <Image
                      source={{ uri: avatarUri }}
                      style={styles.headerAvatar}
                      contentFit="cover"
                      recyclingKey={avatarUri}
                    />
                  ) : (
                    <Ionicons
                      name="person-circle-outline"
                      size={24}
                      color={headTint}
                      style={headOnVideo || !large ? styles.shadowIcon : null}
                    />
                  )}
                </Pressable>
              </>
            )}
          </View>
        </View>
      </View>

      <NotificationsSheet
        open={inboxOpen}
        onClose={() => setInboxOpen(false)}
      />
      <CommentsSheet
        product={commentProduct}
        onClose={() => setCommentProduct(null)}
        onPosted={(productId) => {
          patchFeed((item) =>
            item.id === productId
              ? { ...item, commentsCount: item.commentsCount + 1 }
              : item,
          );
        }}
        onDeleted={(productId) => {
          patchFeed((item) =>
            item.id === productId
              ? {
                  ...item,
                  commentsCount: Math.max(0, item.commentsCount - 1),
                }
              : item,
          );
        }}
      />
      <BuySheet
        product={buyProduct}
        onClose={() => setBuyProduct(null)}
        onAdded={() => undefined}
      />
      <ShopStoryViewer
        shopId={storyShop?.id ?? null}
        fallbackName={storyShop?.name}
        fallbackLogoUrl={storyShop?.logoUrl}
        onClose={closeStory}
      />
    </View>
  );
}

function RailButton({
  icon,
  label,
  filled,
  disc,
  color = "#fff",
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  filled?: boolean;
  /** Grand écran : icône dans un rond sombre de ce diamètre. */
  disc?: number;
  color?: string;
  onPress: () => void;
}) {
  const glyph = (
    <Ionicons
      name={filled ? icon : (`${icon}-outline` as typeof icon)}
      size={disc ? 22 : 28}
      color={color}
      style={styles.shadowIcon}
    />
  );
  return (
    <PressableScale
      style={styles.railBtn}
      onPress={onPress}
      scaleTo={0.88}
      pressedOpacity={1}
      accessibilityRole="button"
    >
      {disc ? (
        <View style={[styles.railDisc, { width: disc, height: disc }]}>{glyph}</View>
      ) : (
        glyph
      )}
      <Text style={styles.railLabel}>{label}</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  refreshPill: {
    position: "absolute",
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(0,0,0,0.65)",
    zIndex: 30,
  },
  shadowIcon: {
    textShadowColor: "rgba(0,0,0,0.6)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  reel: {
    overflow: "hidden",
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  page: {
    overflow: "hidden",
  },
  pageLarge: {
    alignSelf: "center",
    marginHorizontal: LARGE_GAP / 2,
    marginBottom: LARGE_GAP,
    borderRadius: LARGE_RADIUS,
    backgroundColor: "#16161C",
  },
  wanted: { flex: 1 },
  wantedLarge: { flex: 1, alignSelf: "center" },
  livesChip: {
    position: "absolute",
    alignSelf: "center",
    alignItems: "flex-end",
  },
  soundChip: {
    position: "absolute",
    left: 12,
    top: 12,
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: "rgba(12,12,16,0.62)",
  },
  soundChipText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  media: {
    ...StyleSheet.absoluteFill,
    width: "100%",
    height: "100%",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 8,
  },
  emptyTitle: { fontSize: 20, fontWeight: "700" },
  emptyText: { textAlign: "center" },
  wantedPane: { flex: 1 },
  wantedCard: {
    flexDirection: "row",
    gap: 12,
    borderRadius: 20,
    borderWidth: 1,
    padding: 12,
    marginBottom: 10,
  },
  wantedCover: {
    width: 88,
    height: 88,
    borderRadius: 16,
    backgroundColor: "rgba(127,127,140,0.16)",
  },
  wantedCoverEmpty: { alignItems: "center", justifyContent: "center" },
  wantedBody: { flex: 1, justifyContent: "center", gap: 4, minWidth: 0 },
  wantedTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  wantedTitle: {
    flex: 1,
    minWidth: 0,
    fontWeight: "800",
    fontSize: 16,
  },
  wantedMine: {
    flexShrink: 0,
    marginLeft: "auto",
    backgroundColor: "rgba(0,214,143,0.18)",
    borderColor: "rgba(0,214,143,0.55)",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  wantedMineText: {
    color: colors.emerald,
    fontSize: 12,
    fontWeight: "800",
    lineHeight: 16,
  },
  wantedBudget: { fontWeight: "700", fontSize: 13 },
  wantedMeta: { fontSize: 12 },
  wantedStats: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginTop: 4,
  },
  wantedStat: { flexDirection: "row", alignItems: "center", gap: 4 },
  wantedStatText: { fontSize: 12, fontWeight: "700" },
  retry: {
    marginTop: 8,
    backgroundColor: colors.emeraldDeep,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  retryText: { color: "#fff", fontWeight: "700" },
  header: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 20 },
  offlinePill: {
    marginTop: 4,
    alignSelf: "flex-start",
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
  },
  headerRowLarge: {
    width: "100%",
    maxWidth: CONTENT_MAX,
    height: LARGE_HEAD_H,
    alignSelf: "center",
    paddingHorizontal: LARGE_MARGIN,
  },
  // Même largeur des deux côtés : les onglets restent au milieu.
  headerSideLarge: { width: 96, paddingLeft: 0 },
  headerActionsLarge: { width: 96, gap: 8 },
  headerTabsLarge: { gap: 26, alignItems: "center" },
  headerSide: {
    width: 36,
    alignItems: "flex-start",
    justifyContent: "center",
    paddingLeft: 2,
  },
  headerActions: {
    width: 72,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 0,
    flexShrink: 0,
  },
  wantedHeaderTitle: {
    color: "#F5F7FA",
    fontSize: 18,
    fontWeight: "800",
    letterSpacing: 0.2,
    textAlign: "center",
  },
  wantedPlus: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#111722",
    borderWidth: 1.5,
    borderColor: "#FF5A1F",
    alignItems: "center",
    justifyContent: "center",
  },
  backHit: {
    width: 44,
    height: 44,
    marginLeft: -6,
    alignItems: "center",
    justifyContent: "center",
  },
  iconHit: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  iconHitLarge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
  },
  headerAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.85)",
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  bellBadge: {
    position: "absolute",
    top: 0,
    right: 0,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    backgroundColor: colors.buyStart,
    alignItems: "center",
    justifyContent: "center",
  },
  bellBadgeUrgent: { backgroundColor: "#f59e0b" },
  bellBadgeText: { color: "#fff", fontSize: 9, fontWeight: "800" },
  logo: { width: 34, height: 34 },
  headerTabs: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "center",
    gap: 12,
    paddingHorizontal: 2,
  },
  tabSlot: {
    flexShrink: 1,
    alignItems: "center",
    paddingVertical: 6,
  },
  tab: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
    textShadowColor: "rgba(0,0,0,0.6)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  tabCenter: {
    fontSize: 16,
  },
  tabSlotLarge: { minHeight: 44, justifyContent: "center", paddingVertical: 0 },
  tabLarge: {
    fontSize: 15,
    lineHeight: 24,
    paddingBottom: 3,
    textShadowColor: "transparent",
  },
  tabOn: {
    color: colors.primary,
    borderBottomWidth: 2,
    borderBottomColor: colors.primary,
  },
  trend: {
    position: "absolute",
    left: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.45)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  trendText: { color: "#fff", fontWeight: "700", fontSize: 12 },
  liveCluster: {
    position: "absolute",
    right: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  liveBusy: { opacity: 0.7 },
  liveBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  viewerPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(12,12,16,0.72)",
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  liveText: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 11,
    letterSpacing: 0.3,
  },
  liveCount: { color: "#fff", fontSize: 11, fontWeight: "700" },
  playCatch: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  play: {
    width: 74,
    height: 74,
    borderRadius: 37,
    backgroundColor: "rgba(0,0,0,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  rail: {
    position: "absolute",
    right: 4,
    alignItems: "center",
    gap: 8,
    width: 52,
  },
  railLarge: { right: 6, gap: 6 },
  railDense: { gap: 3 },
  railBtn: { alignItems: "center", width: 52, gap: 2 },
  railDisc: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: LARGE_DISC,
  },
  railLabel: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "800",
    textShadowColor: "rgba(0,0,0,0.6)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  aiRailHit: {
    width: 52,
    height: 52,
    marginBottom: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  aiRailHitDense: { height: 40, marginBottom: 2 },
  aiRailDense: { width: 38, height: 38 },
  aiRailRing: {
    position: "absolute",
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: `${colors.primary}33`,
  },
  aiRailBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: "#fff",
    shadowColor: colors.primary,
    shadowOpacity: 0.55,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  avatarWrap: {
    marginBottom: 2,
    alignItems: "center",
    paddingBottom: 14,
  },
  avatarWrapDense: { paddingBottom: 4 },
  avatarAction: {
    position: "absolute",
    bottom: 14,
    alignSelf: "center",
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#fff",
    zIndex: 2,
  },
  avatarActionDense: { bottom: 4 },
  avatarActionFollow: { backgroundColor: colors.buyStart },
  avatarActionSend: { backgroundColor: colors.emeraldDeep },
  meta: { position: "absolute", left: 12, right: 58 },
  shopCopy: { minWidth: 0, gap: 3 },
  sellerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    maxWidth: "100%",
  },
  shopFaceWrap: { flexShrink: 0 },
  shopFace: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#222",
    borderWidth: 1.5,
    borderColor: "#fff",
  },
  shopFaceFallback: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.emeraldDeep,
  },
  shopFaceLetter: { color: "#fff", fontWeight: "800", fontSize: 12 },
  sellerHit: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 1,
    maxWidth: "88%",
  },
  seller: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 15,
    flexShrink: 1,
    textShadowColor: "rgba(0,0,0,0.6)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  viewsRow: {
    flexDirection: "row",
    alignItems: "center",
    marginLeft: 34,
    marginTop: 3,
  },
  // Texte étiré (flex: 1) : jamais mesuré au contenu (polices OEM).
  viewsAfterPill: {
    flex: 1,
    marginLeft: 6,
    marginTop: 0,
  },
  // Largeur fixe : le texte n'est jamais mesuré au contenu (polices OEM).
  sponsoredPill: {
    width: 92,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "rgba(255,193,7,0.95)",
  },
  sponsoredText: {
    color: "#111",
    fontSize: 10,
    fontWeight: "800",
    textAlign: "center",
  },
  viewsLine: {
    textShadowColor: "rgba(0,0,0,0.6)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
    color: "rgba(255,255,255,0.85)",
    fontSize: 11,
    fontWeight: "600",
    marginLeft: 34,
    marginTop: 2,
  },
  optionsBlock: {
    marginLeft: 34,
    marginTop: 4,
    gap: 6,
  },
  optionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  sizeChip: {
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.3)",
    backgroundColor: "rgba(0,0,0,0.55)",
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  sizeChipText: {
    color: "#fff",
    fontSize: 10,
    fontWeight: "700",
  },
  caption: {
    textShadowColor: "rgba(0,0,0,0.6)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
    color: "#fff",
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
  },
  captionMore: { color: "#fff", fontWeight: "800" },
  soundRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 1,
  },
  sound: {
    color: "rgba(255,255,255,0.9)",
    fontSize: 12,
    fontWeight: "600",
    flex: 1,
    textShadowColor: "rgba(0,0,0,0.6)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  card: {
    position: "absolute",
    left: 10,
    right: 10,
    backgroundColor: "rgba(18,18,18,0.94)",
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.12)",
    padding: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  thumb: {
    width: 54,
    height: 54,
    borderRadius: 12,
    backgroundColor: "#262626",
    overflow: "hidden",
  },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  // Thème clair : fiche blanche posée sur la vidéo, texte foncé.
  cardLight: {
    backgroundColor: "#FFFFFF",
    borderColor: "rgba(20,20,24,0.10)",
    borderRadius: 22,
    padding: 9,
    gap: 11,
    shadowColor: "#000",
    shadowOpacity: 0.22,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  thumbLight: {
    width: 64,
    height: 64,
    borderRadius: 15,
    backgroundColor: "#EDEDF2",
  },
  cardBody: { flex: 1, minWidth: 0 },
  cardTitle: { color: "#fff", fontWeight: "800", fontSize: 14 },
  cardTitleLight: { color: lightColors.text, fontSize: 15 },
  cardStock: { fontWeight: "800" },
  reviews: { color: "rgba(255,255,255,0.75)", fontSize: 11, marginTop: 2 },
  priceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 2,
  },
  price: {
    color: colors.emerald,
    fontWeight: "900",
    fontSize: 15,
    flexShrink: 0,
  },
  priceLight: { color: lightColors.text, fontSize: 17 },
  compare: {
    color: "rgba(255,255,255,0.55)",
    textDecorationLine: "line-through",
    fontSize: 11,
    flexShrink: 1,
    minWidth: 0,
  },
  badge: {
    flexShrink: 0,
    color: "#000",
    backgroundColor: "#FFD600",
    overflow: "hidden",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "800",
    includeFontPadding: false,
  },
  buyHit: {
    borderRadius: 999,
    shadowColor: colors.buyStart,
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  buyPressed: { opacity: 0.8, transform: [{ scale: 0.97 }] },
  buy: {
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  buyLarge: { minHeight: 44 },
  buyText: { color: "#000", fontWeight: "900", fontSize: 14 },
});
