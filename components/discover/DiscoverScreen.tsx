import { Ionicons } from "@expo/vector-icons";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router, useIsFocused, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  DiscoverCard,
  discoverCardCover,
} from "@/components/discover/DiscoverCard";
import {
  DiscoverEventCarousel,
  DiscoverEventCarouselSkeleton,
} from "@/components/discover/DiscoverEventCarousel";
import { StoryViewer } from "@/components/discover/StoryViewer";
import { BusinessEntriesRow } from "@/components/discover/BusinessEntriesRow";
import { TodayLives } from "@/components/events/TodayLives";
import { BuySheet } from "@/components/feed/Sheets";
import { ProductWallImage } from "@/components/media/ProductWallImage";
import { ScrollReveal } from "@/components/motion/ScrollReveal";
import { ProductGridSkeleton } from "@/components/motion/SkeletonShimmer";
import { SearchField } from "@/components/ui/SearchField";
import { STAGGER } from "@/src/animations/motion.tokens";
import { useScrollReveal } from "@/src/animations/useScrollReveal";
import { api, mediaUrl } from "@/src/api";
import { compactCount, formatMoney } from "@/src/format";
import { convertCents, eventFxRates } from "@/src/fx";
import { coverOf, mediaList, productHasAudio } from "@/src/media";
import { useOnline } from "@/src/offline/network";
import { persistDiscover } from "@/src/offline/persist";
import { haptic } from "@/src/animations/haptics";
import { EventSearchResults } from "@/components/events/EventSearchResults";
import { eventSearchQuery, prefetchEvent, publicEventsQuery, upcomingEvents } from "@/src/public-events";
import {
  flattenUniqueProducts,
  isLocalFeedCursor,
  normalizeFeedPage,
  productRowKey,
  safeNextCursor,
} from "@/src/product-normalize";
import { useSession } from "@/src/session";
import { useResetOnTabLeave } from "@/src/use-reset-on-tab-leave";
import { useWallPrefetch } from "@/src/use-wall-prefetch";
import { usePrefs } from "@/src/prefs";
import {
  categories,
  categoryLabel,
  categoryLooks,
  inCategory,
  palettes,
  type ThemeColors,
} from "@/src/theme";
import { useColors } from "@/src/use-colors";
import {
  LARGE_BACKGROUND,
  LARGE_GAP,
  LARGE_MARGIN,
  useEcran,
} from "@/src/useEcran";
import { openShopPage } from "@/src/shop-nav";
import type { PublicEvent } from "@/src/tickets";
import { showToast } from "@/src/toast";
import type {
  FeedPage,
  GrowthChallenge,
  GrowthSurface,
  Product,
} from "@/src/types";
import { parseWalletCurrency } from "@/src/wallet";
import { usePartnerAccount } from "@/src/work-account";

/** Marge autour de chaque case de la grille. */
const GRID_PADDING = 6;

const GRID_VIEWABILITY = {
  itemVisiblePercentThreshold: 55,
  waitForInteraction: false,
} as const;

function challengeCoverUris(challenge: GrowthChallenge) {
  const raw = [
    challenge.event?.imageUrl,
    challenge.coverUrl,
    challenge.spotlight?.kind === "image" ? challenge.spotlight.url : null,
    challenge.spotlight?.posterUrl,
    challenge.product?.image,
    ...(challenge.coverCandidates ?? []),
  ];
  return raw
    .filter((value): value is string => Boolean(value))
    .map((value) => mediaUrl(value) ?? value);
}

/**
 * Grand écran : chaque case porte la moitié de l'espace entre les cartes. La
 * liste perd donc ce qui manque pour que les bords soient à 16.
 */
const LARGE_INSET = LARGE_MARGIN - LARGE_GAP / 2;

function DiscoverChallengeBanner({
  challenge,
  onJoin,
}: {
  challenge: GrowthChallenge;
  onJoin: () => void;
}) {
  const styles = useStyles();
  const { large } = useEcran();
  const [coverIndex, setCoverIndex] = useState(0);
  const covers = useMemo(() => challengeCoverUris(challenge), [challenge]);
  const partner = usePartnerAccount();
  const cover = covers[coverIndex];

  return (
    <View style={[styles.challengeBanner, large && styles.challengeWide]}>
      <LinearGradient
        colors={["#102A33", "#101621", "#28150F"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {cover ? (
        <Image
          source={{ uri: cover }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          onError={() => setCoverIndex((value) => value + 1)}
        />
      ) : (
        <View style={styles.challengeFallback}>
          <Ionicons
            name="ticket-outline"
            size={70}
            color="rgba(255,255,255,0.12)"
          />
        </View>
      )}
      <LinearGradient
        colors={["rgba(4,7,12,0.08)", "rgba(4,7,12,0.35)", "rgba(4,7,12,0.96)"]}
        locations={[0, 0.48, 1]}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.challengeBadge}>
        <Text style={styles.challengeBadgeText}>CHALLENGE DU JOUR</Text>
      </View>

      <View style={styles.challengeBannerCopy}>
        <Text style={styles.challengeBannerTitle} numberOfLines={2}>
          {challenge.title}
        </Text>
        <Text style={styles.challengeBannerBody} numberOfLines={1}>
          {challenge.event?.organizerName
            ? `${challenge.event.organizerName} · ${challenge.body}`
            : challenge.body}
        </Text>
        <View style={styles.challengeBannerFooter}>
          <View style={styles.challengePeople}>
            <Ionicons name="people" size={15} color="#00D6A5" />
            <Text style={styles.challengePeopleText}>
              {challenge.completions
                ? `${compactCount(challenge.completions)} participants`
                : "Sois le premier"}
            </Text>
          </View>
          {partner ? null : (
            <Pressable
              accessibilityRole="button"
              disabled={challenge.done}
              onPress={onJoin}
              style={[
                styles.challengeJoin,
                challenge.done && styles.challengeJoinDone,
              ]}
            >
              <Text style={styles.challengeJoinText}>
                {challenge.done ? "Relevé" : "Participer"}
              </Text>
              {!challenge.done ? (
                <Ionicons name="arrow-forward" size={15} color="#fff" />
              ) : null}
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
}

function CategoryChip({
  name,
  selected,
  onPress,
}: {
  name: (typeof categories)[number];
  selected: boolean;
  onPress: () => void;
}) {
  const look = categoryLooks[name];
  const styles = useStyles();
  const c = useColors();
  return (
    <Pressable onPress={onPress} style={styles.catWrap}>
      <View style={styles.catInner}>
        <View
          style={[
            styles.catOrb,
            {
              backgroundColor: look.colors[0],
              opacity: selected ? 1 : 0.88,
            },
            selected && styles.catOrbOn,
          ]}
        >
          <Ionicons name={look.icon} size={22} color="#fff" />
        </View>
        <Text
          style={[
            styles.catLabel,
            selected && styles.catLabelOn,
            { color: selected ? c.text : c.muted },
          ]}
        >
          {categoryLabel(name)}
        </Text>
      </View>
    </Pressable>
  );
}

export function DiscoverScreen() {
  const styles = useStyles();
  const c = useColors();
  const insets = useSafeAreaInsets();
  /** Grand écran : 3 ou 4 colonnes, contenu centré. Téléphone : 2, inchangé. */
  const { width, height, large, columns, content } = useEcran();
  const darkTheme = usePrefs((state) => state.theme) !== "light";
  const focused = useIsFocused();
  const token = useSession((state) => state.token);
  const online = useOnline();
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [buyProduct, setBuyProduct] = useState<Product | null>(null);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  // Découvrir démarre en muet : le son ne s'active qu'au tap sur l'icône.
  const [muted, setMuted] = useState(true);
  const stripFocusLock = useRef(false);

  function openShop(item: Product) {
    openShopPage(item.shop, item.id);
  }
  const fetchingNextPage = useRef(false);
  const listRef = useRef<FlashListRef<Product>>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 220);
    return () => clearTimeout(timer);
  }, [query]);

  // Chaque entrée dans Découvrir (depuis un autre onglet) démarre en haut,
  // remis hors écran. Une page ouverte par-dessus (boutique, produit) ne
  // remonte rien : au retour on remet la liste exactement où elle était.
  const listOffset = useRef(0);
  // Vrai tant qu'une page couvre Découvrir : la liste masquée (web) émet
  // des positions parasites qui ne doivent pas écraser la position gardée.
  const covered = useRef(false);
  const rememberOffset = (y: number) => {
    if (!covered.current) listOffset.current = y;
  };
  useResetOnTabLeave(
    () => {
      listOffset.current = 0;
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
    },
    {
      onCover: () => {
        covered.current = true;
      },
      onReturn: () => {
        listRef.current?.scrollToOffset({
          offset: listOffset.current,
          animated: false,
        });
        covered.current = false;
      },
    },
  );

  // New query/category => the result set is different, jump back to the top.
  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [debounced, category]);

  const feed = useInfiniteQuery({
    queryKey: ["discover", debounced, category, token ?? "guest"],
    initialPageParam: "",
    staleTime: 45_000,
    gcTime: 24 * 60 * 60 * 1000,
    networkMode: "offlineFirst",
    queryFn: async ({ pageParam }) => {
      if (isLocalFeedCursor(pageParam)) {
        return { products: [], nextCursor: null };
      }
      const params = new URLSearchParams({ status: "ACTIVE", limit: "16" });
      if (pageParam) params.set("cursor", String(pageParam));
      if (debounced) params.set("q", debounced);
      if (category) params.set("category", category);
      try {
        return normalizeFeedPage(
          await api<FeedPage>(`/api/products?${params.toString()}`),
        );
      } catch (error) {
        if (!pageParam) throw error;
        return { products: [], nextCursor: null };
      }
    },
    getNextPageParam: (last, _pages, _lastPageParam, pageParams) =>
      safeNextCursor(last, pageParams),
    retry: 1,
  });
  // Cascade limitée au premier affichage de la grille.
  const reveal = useScrollReveal();

  useEffect(() => {
    if (debounced || category || !feed.data?.pages) return;
    persistDiscover(token, feed.data.pages);
  }, [debounced, category, token, feed.data]);

  const liveEvents = useQuery(publicEventsQuery);
  const eventRows = upcomingEvents(liveEvents.data?.events ?? []);

  const wallet = useQuery({
    queryKey: ["wallet", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () =>
      api<{ displayCurrency?: string; wallet?: { currency?: string } }>(
        "/api/wallet",
      ),
  });
  const displayCurrency = parseWalletCurrency(
    wallet.data?.displayCurrency ?? wallet.data?.wallet?.currency,
  );

  const deals = useInfiniteQuery({
    queryKey: ["discover-deals"],
    initialPageParam: "",
    staleTime: 60_000,
    networkMode: "offlineFirst",
    queryFn: async ({ pageParam }) => {
      if (isLocalFeedCursor(pageParam)) {
        return { products: [], nextCursor: null };
      }
      const params = new URLSearchParams({
        status: "ACTIVE",
        deals: "1",
        limit: "12",
      });
      if (pageParam) params.set("cursor", String(pageParam));
      try {
        return normalizeFeedPage(
          await api<FeedPage>(`/api/products?${params.toString()}`),
        );
      } catch (error) {
        if (!pageParam) throw error;
        return { products: [], nextCursor: null };
      }
    },
    getNextPageParam: (last, _pages, _lastPageParam, pageParams) =>
      safeNextCursor(last, pageParams),
    retry: 1,
  });

  const surface = useQuery({
    queryKey: ["growth-surface"],
    queryFn: () => api<GrowthSurface>("/api/growth/surface"),
    staleTime: 20_000,
  });

  const searching = Boolean(debounced);
  const eventSearch = useQuery(eventSearchQuery(debounced, token));
  const eventHits = searching ? (eventSearch.data?.events ?? []) : [];
  const products = useMemo(
    () => flattenUniqueProducts(feed.data?.pages),
    [feed.data],
  );
  const dealProducts = useMemo(
    () => flattenUniqueProducts(deals.data?.pages).slice(0, 12),
    [deals.data],
  );

  const featured = products.slice(0, 12);
  const videos = products.filter(productHasAudio).slice(0, 12);
  const budget = [...products]
    .sort((a, b) => a.priceCents - b.priceCents)
    .slice(0, 12);
  const popularCats = categories
    .map((id) => {
      const hit = products.find(
        (item) => inCategory(item.category ?? "", id) && coverOf(item.images),
      );
      return hit ? { id, image: coverOf(hit.images) } : null;
    })
    .filter((row): row is { id: (typeof categories)[number]; image: string } =>
      Boolean(row?.image),
    );

  const fallbackFocus = videos[0]?.id
    ? `video:${videos[0].id}`
    : featured[0]?.id
      ? `featured:${featured[0].id}`
      : null;
  const activeFocus = focusKey ?? fallbackFocus;

  const stripW = Math.min(270, Math.round(width * 0.67));
  const stripH = 330;
  const stripGap = 12;
  /** Cards concert/billet — même esprit que Challenge du jour (maquette). */
  const eventCardW = Math.min(440, Math.round(width - 32));
  const eventCardH = Math.round(eventCardW * (9 / 16));
  const colW = large
    ? (content - LARGE_MARGIN * 2 - LARGE_GAP * (columns - 1)) / columns
    : width / 2 - 12;
  const colH = colW * (large ? 1.5 : 1.42);
  /** Hauteur d'une rangée de la grille, espace compris. */
  const rowH = colH + (large ? LARGE_GAP : GRID_PADDING * 2);
  // 8 cases d'avance (4 rangées) dans le sens du défilement.
  const prefetchVisible = useWallPrefetch(products, (item) =>
    discoverCardCover(item, colW),
  );
  const playing = Boolean(focused);

  const cardExtraData = useMemo(
    () => ({ activeFocus, muted, playing, buying: Boolean(buyProduct) }),
    [activeFocus, muted, playing, buyProduct],
  );
  const challenge = surface.data?.challenges?.find((row) => !row.done) ?? null;
  const highlights = surface.data?.highlights ?? [];
  const stories = surface.data?.stories ?? [];
  /** Story ouverte en plein écran (null = fermé). */
  const [storyIndex, setStoryIndex] = useState<number | null>(null);

  const focusStrip = useCallback(
    (prefix: string, items: Product[], offsetX: number) => {
      if (!items.length) return;
      const index = Math.max(
        0,
        Math.min(items.length - 1, Math.round(offsetX / (stripW + stripGap))),
      );
      const item = items[index];
      if (!item) return;
      const key = `${prefix}:${item.id}`;
      stripFocusLock.current = true;
      setFocusKey((current) => (current === key ? current : key));
    },
    [stripW],
  );

  // Cartes à montrer : toutes celles au-dessus du bas de l'écran. Calculé ici
  // (cases de même taille) car FlashList garde l'ancienne position quand
  // l'en-tête change de hauteur : en recherche, rien ne serait signalé.
  const headerHeight = useRef(0);
  const revealTo = useCallback(
    (offset: number) => {
      reveal.scrolledTo(offset + height);
      if (!headerHeight.current) return;
      const below = offset + height - headerHeight.current;
      const rows = Math.ceil(below / rowH - 0.25);
      if (rows > 0) {
        reveal.show(products.slice(0, rows * columns).map((item) => item.id));
      }
    },
    [columns, height, products, reveal, rowH],
  );
  useEffect(() => revealTo(listOffset.current), [revealTo]);

  // Appareil plié ou déplié : le même article reste en haut de la grille.
  const gridBefore = useRef({ columns, rowH });
  useEffect(() => {
    const before = gridBefore.current;
    gridBefore.current = { columns, rowH };
    if (before.columns === columns) return;
    const row = Math.round((listOffset.current - headerHeight.current) / before.rowH);
    if (row < 0) return;
    const first = row * before.columns;
    // L'en-tête et les cases reprennent d'abord leur nouvelle taille.
    const timers = [80, 320].map((wait) =>
      setTimeout(() => {
        listRef.current?.scrollToOffset({
          offset: headerHeight.current + Math.floor(first / columns) * rowH,
          animated: false,
        });
      }, wait),
    );
    return () => timers.forEach(clearTimeout);
  }, [columns, rowH]);

  const onViewableItemsChanged = useCallback(
    ({
      viewableItems,
    }: {
      viewableItems: {
        isViewable: boolean;
        item?: Product;
        index: number | null;
      }[];
    }) => {
      prefetchVisible(viewableItems);
      if (stripFocusLock.current) return;
      const visible = viewableItems
        .filter((row) => row.isViewable && row.item)
        .map((row) => row.item as Product);
      if (!visible.length) return;
      const withSound = visible.find((item) => productHasAudio(item));
      const pick = withSound ?? visible[0];
      if (!pick) return;
      const key = `results:${pick.id}`;
      setFocusKey((current) => (current === key ? current : key));
    },
    [prefetchVisible],
  );

  async function joinChallenge(item: GrowthChallenge) {
    // Événement lié : ouverture immédiate de la fiche (préchargée), la
    // participation part en arrière-plan.
    const knownEventId = item.event?.id;
    if (knownEventId) {
      haptic("tap");
      void prefetchEvent(queryClient, knownEventId);
      router.push(`/events/${knownEventId}` as Href);
    }
    try {
      const data = await api<{
        eventId?: string | null;
        event?: { id: string } | null;
      }>("/api/growth/challenge", {
        method: "POST",
        body: JSON.stringify({ challengeId: item.id }),
      });
      showToast("Challenge relevé.", "success");
      void surface.refetch();
      const eventId = data.eventId ?? data.event?.id;
      if (eventId && !knownEventId) {
        router.push(`/events/${eventId}` as Href);
      }
    } catch {
      showToast("Connecte-toi pour relever le challenge.", "info");
    }
  }

  function eventPriceLabel(event: PublicEvent) {
    const cents =
      event.fromPriceCents ??
      (event.ticketTypes?.length
        ? Math.min(...event.ticketTypes.map((type) => type.priceCents))
        : null);
    if (cents == null) return null;
    const converted = convertCents(
      cents,
      event.currency,
      displayCurrency,
      eventFxRates(event),
    );
    return `dès ${formatMoney(converted, displayCurrency)}`;
  }

  function renderStrip(
    title: string,
    items: Product[],
    prefix: string,
    videoBadge = false,
  ) {
    if (!items.length) return null;
    const onStripScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      focusStrip(prefix, items, event.nativeEvent.contentOffset.x);
    };
    return (
      <View
        style={styles.section}
        onLayout={(event) =>
          reveal.place(`strip:${prefix}`, event.nativeEvent.layout.y)
        }
      >
        <Text style={styles.kicker}>{title}</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.strip}
          decelerationRate="fast"
          snapToInterval={stripW + stripGap}
          snapToAlignment="start"
          disableIntervalMomentum
          onMomentumScrollEnd={onStripScroll}
          onScrollEndDrag={onStripScroll}
        >
          {items.map((item, index) => {
            const key = `${prefix}:${item.id}`;
            return (
              <ScrollReveal
                key={key}
                scope={reveal}
                id={`strip:${prefix}`}
                from="grow"
                delay={Math.min(index, 3) * STAGGER.step * 2}
              >
                <DiscoverCard
                  product={item}
                  width={stripW}
                  height={stripH}
                  videoBadge={videoBadge}
                  playing={playing && activeFocus === key}
                  muted={muted || activeFocus !== key}
                  paused={Boolean(buyProduct)}
                  onFocus={() => setFocusKey(key)}
                  onMute={() => {
                    setFocusKey(key);
                    setMuted((value) => (activeFocus === key ? !value : false));
                  }}
                  onBuy={() => setBuyProduct(item)}
                  onOpen={() => openShop(item)}
                />
              </ScrollReveal>
            );
          })}
        </ScrollView>
      </View>
    );
  }

  const header = (
    <View
      style={[{ paddingTop: insets.top + 8 }, large && styles.headLarge]}
      onLayout={(event) => {
        headerHeight.current = event.nativeEvent.layout.height;
        revealTo(listOffset.current);
      }}
    >
      <View style={large ? styles.topLarge : null}>
        <Text style={[styles.hero, large && styles.heroLarge]}>Découvrir</Text>
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder="Rechercher un produit, vendeur…"
          style={[styles.search, large && styles.searchLarge]}
        />
      </View>

      {searching ? <EventSearchResults events={eventHits} /> : null}

      {!searching ? <TodayLives /> : null}

      {!searching && (eventRows.length > 0 || liveEvents.isPending) ? (
        <View style={styles.section}>
          <Text style={styles.kicker}>Événements à venir</Text>
          {eventRows.length ? (
            <DiscoverEventCarousel
              events={eventRows}
              cardWidth={eventCardW}
              cardHeight={eventCardH}
              active={focused && storyIndex === null && !buyProduct}
              priceLabel={eventPriceLabel}
              onOpen={(event) => router.push(`/events/${event.id}` as Href)}
            />
          ) : (
            <DiscoverEventCarouselSkeleton
              cardWidth={eventCardW}
              cardHeight={eventCardH}
            />
          )}
        </View>
      ) : null}

      {/* Boutiques, restaurants, pharmacies… : l'annuaire des Business. */}
      {!searching ? <BusinessEntriesRow /> : null}

      {!searching && challenge ? (
        <View style={styles.challengeCard}>
          <DiscoverChallengeBanner
            key={challenge.id}
            challenge={challenge}
            onJoin={() => void joinChallenge(challenge)}
          />
        </View>
      ) : null}

      {!searching && (surface.data?.lives?.length ?? 0) > 0 ? (
        <View style={styles.section}>
          <Text style={styles.kicker}>Lives shopping</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.strip}
          >
            {(surface.data?.lives ?? [])
              .filter((live) => live.status !== "ENDED")
              .slice(0, 12)
              .map((live) => {
                const cover =
                  coverOf(live.product?.images) ?? mediaUrl(live.user?.image);
                const host =
                  live.hostLabel ||
                  (live.shop?.name && live.user?.name
                    ? `${live.shop.name} · ${live.user.name}`
                    : live.shop?.name || live.user?.name || "Créateur");
                return (
                  <Pressable
                    key={live.id}
                    style={styles.eventCard}
                    onPress={() =>
                      router.push({
                        pathname: "/live/[id]",
                        params: { id: live.id },
                      })
                    }
                  >
                    {cover ? (
                      <Image
                        source={{ uri: cover }}
                        style={styles.eventCover}
                      />
                    ) : (
                      <View
                        style={[
                          styles.eventCover,
                          { backgroundColor: "#16161f" },
                        ]}
                      />
                    )}
                    <LinearGradient
                      colors={["transparent", "rgba(0,0,0,0.85)"]}
                      style={StyleSheet.absoluteFill}
                    />
                    <View style={styles.liveShopBadge}>
                      <Text style={styles.liveShopBadgeText}>LIVE</Text>
                    </View>
                    <View style={styles.eventMeta}>
                      <Text style={styles.eventTitle} numberOfLines={2}>
                        {live.title || "Live shopping"}
                      </Text>
                      <Text style={styles.eventOrg} numberOfLines={1}>
                        {host}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
          </ScrollView>
        </View>
      ) : null}

      {searching && (products.length > 0 || !eventHits.length) ? (
        <Text style={styles.sectionHead}>Résultats</Text>
      ) : null}

      {!searching && highlights.length ? (
        <View style={styles.section}>
          <Text style={styles.sectionHead}>À la une</Text>
          <View style={[styles.highlightGrid, large && styles.highlightRow]}>
            {highlights.slice(0, large ? columns : 4).map((item, index) => {
              const urls = mediaList(
                item.images?.length
                  ? item.images
                  : item.imageUrl
                    ? [item.imageUrl]
                    : [],
              );
              const cover = coverOf(urls);
              const creator = item.creator?.name?.trim() || "Kuetu Shop";
              const avatar = mediaUrl(item.creator?.image ?? undefined);
              return (
                <Pressable
                  key={item.id}
                  style={[
                    styles.highlight,
                    // Même largeur que les cartes de la grille, sur une seule rangée :
                    // s'il manque quelques points (barre de défilement de Chrome),
                    // elles rétrécissent, aucune ne passe à la ligne.
                    large && { width: colW, flexShrink: 1, minWidth: 0 },
                  ]}
                  onPress={() =>
                    router.push({
                      pathname: "/product/[id]",
                      params: { id: item.id },
                    })
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`${item.title}, ${compactCount(item.viewsCount)} vues. Voir les détails`}
                >
                  {cover ? (
                    <ProductWallImage
                      uri={cover}
                      style={StyleSheet.absoluteFill}
                      recyclingKey={`highlight-${item.id}`}
                      loader
                    />
                  ) : (
                    <LinearGradient
                      colors={[c.emerald, "#0B3D2A"]}
                      style={StyleSheet.absoluteFill}
                    />
                  )}
                  <LinearGradient
                    colors={[
                      "rgba(0,0,0,0.25)",
                      "transparent",
                      "rgba(0,0,0,0.88)",
                    ]}
                    locations={[0, 0.35, 1]}
                    style={styles.highlightShade}
                  />
                  <View style={styles.highlightTop}>
                    <View
                      style={[
                        styles.highlightTag,
                        item.hasVideo && index === 0 && styles.highlightTagHot,
                      ]}
                    >
                      {item.hasVideo ? (
                        <Ionicons name="play" size={10} color="#fff" />
                      ) : null}
                      <Text style={styles.highlightTagText} numberOfLines={1}>
                        {item.hasVideo && index === 0
                          ? "Vidéo du moment"
                          : item.category}
                      </Text>
                    </View>
                    {item.soundtrack?.audioUrl ? (
                      <View style={styles.highlightSound}>
                        <Ionicons name="musical-notes" size={11} color="#fff" />
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.highlightTitle} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <View style={styles.highlightCreator}>
                    {avatar ? (
                      <Image
                        source={{ uri: avatar }}
                        style={styles.highlightAvatar}
                        contentFit="cover"
                      />
                    ) : (
                      <View
                        style={[
                          styles.highlightAvatar,
                          styles.highlightAvatarEmpty,
                        ]}
                      >
                        <Text style={styles.highlightAvatarText}>
                          {creator.slice(0, 1).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <Text style={styles.highlightMeta} numberOfLines={1}>
                      {creator}
                    </Text>
                  </View>
                  <View style={styles.highlightFoot}>
                    <View style={styles.highlightStat}>
                      <Ionicons name="eye" size={12} color="#fff" />
                      <Text style={styles.highlightStatText}>
                        {compactCount(item.viewsCount)}
                      </Text>
                    </View>
                    <View style={styles.highlightStat}>
                      <Ionicons name="heart" size={12} color="#fff" />
                      <Text style={styles.highlightStatText}>
                        {compactCount(item.likesCount)}
                      </Text>
                    </View>
                    <View style={styles.highlightGo}>
                      <Text style={styles.highlightGoText}>Voir</Text>
                      <Ionicons
                        name="chevron-forward"
                        size={12}
                        color="#0B2A1E"
                      />
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      {!searching && stories.length ? (
        <View style={styles.section}>
          <Text style={styles.kicker}>Stories partenaires</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.strip}
          >
            {stories.map((story, storyIndex) => (
              <Pressable
                key={story.id}
                style={styles.storyRing}
                onPress={() => setStoryIndex(storyIndex)}
                accessibilityRole="button"
                accessibilityLabel={`Voir la story ${story.title}`}
              >
                <View style={styles.story}>
                  {story.mediaUrl ? (
                    <Image
                      source={{ uri: coverOf([story.mediaUrl]) ?? undefined }}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                    />
                  ) : (
                    <LinearGradient
                      colors={[c.emerald, "#0B3D2A"]}
                      style={StyleSheet.absoluteFill}
                    />
                  )}
                  <LinearGradient
                    colors={[
                      "rgba(0,0,0,0.35)",
                      "transparent",
                      "rgba(0,0,0,0.85)",
                    ]}
                    style={styles.storyShade}
                  />
                  <View style={styles.storyTop}>
                    <View style={styles.storyAvatar}>
                      <Ionicons name="megaphone" size={12} color="#fff" />
                    </View>
                    <Text style={styles.storySponsor}>Sponsorisé</Text>
                  </View>
                  <View style={styles.storyPlay}>
                    <Ionicons name="play" size={14} color="#fff" />
                  </View>
                  <Text style={styles.storyTitle} numberOfLines={2}>
                    {story.title}
                  </Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {!searching ? (
        <>
          <View style={styles.section}>
            <Text style={styles.sectionHead}>Catégories</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.cats}
            >
              {categories.map((item) => (
                <CategoryChip
                  key={item}
                  name={item}
                  selected={category === item}
                  onPress={() => {
                    setCategory((current) => (current === item ? null : item));
                    if (token) {
                      void api("/api/growth/activity", {
                        method: "POST",
                        body: JSON.stringify({ kind: "category" }),
                      }).catch(() => undefined);
                    }
                  }}
                />
              ))}
            </ScrollView>
          </View>

          <View style={styles.trendHead}>
            <Ionicons name="location" size={16} color={c.emerald} />
            <Text style={[styles.heading, { paddingHorizontal: 0 }]}>
              Tendances à Kinshasa
            </Text>
          </View>
          {renderStrip("À la une", featured, "featured")}
          {renderStrip("Vidéos et sons", videos, "video", true)}
          {renderStrip("Petits prix", budget, "budget")}
          {renderStrip("Meilleures offres", dealProducts, "deals")}

          {popularCats.length > 1 ? (
            <View style={styles.section}>
              <Text style={styles.sectionHead}>Catégories populaires</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.strip}
              >
                {popularCats.map((row) => (
                  <Pressable
                    key={row.id}
                    onPress={() =>
                      setCategory((current) =>
                        current === row.id ? null : row.id,
                      )
                    }
                    style={styles.popCat}
                  >
                    <Image
                      source={{ uri: row.image }}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                    />
                    <LinearGradient
                      colors={["transparent", "rgba(0,0,0,0.75)"]}
                      style={styles.popShade}
                    />
                    <Text style={styles.popLabel}>{categoryLabel(row.id)}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : null}

          <Text style={styles.sectionHead}>Tous les produits</Text>
        </>
      ) : null}
    </View>
  );

  return (
    <View
      style={[
        styles.root,
        large && darkTheme && { backgroundColor: LARGE_BACKGROUND },
      ]}
    >
      <FlashList
        ref={listRef}
        data={products}
        masonry
        numColumns={columns}
        // Grand écran : la barre de Chrome prendrait sur la largeur des cartes.
        showsVerticalScrollIndicator={!large}
        style={
          large
            ? { width: content - LARGE_INSET * 2, alignSelf: "center" }
            : undefined
        }
        // Un article sponsorisé revenu plus loin a sa propre clé : avec l'id seul,
        // l'une des deux cases restait vide.
        keyExtractor={productRowKey}
        ListHeaderComponent={header}
        contentContainerStyle={{
          paddingBottom: 96 + insets.bottom,
        }}
        // Page suivante demandée ~2 écrans avant la fin (pas au dernier moment).
        onEndReachedThreshold={2}
        // Cases rendues un écran à l'avance : leur image est déjà en place.
        drawDistance={height}
        onEndReached={() => {
          if (
            !online ||
            !focused ||
            !feed.hasNextPage ||
            feed.isFetchingNextPage ||
            feed.isError ||
            fetchingNextPage.current
          ) {
            return;
          }
          fetchingNextPage.current = true;
          void feed
            .fetchNextPage({ cancelRefetch: false })
            .catch(() => undefined)
            .finally(() => {
              fetchingNextPage.current = false;
            });
        }}
        onScroll={(event) => {
          rememberOffset(event.nativeEvent.contentOffset.y);
          revealTo(event.nativeEvent.contentOffset.y);
          if (event.nativeEvent.contentOffset.y > 80) {
            stripFocusLock.current = false;
          }
        }}
        onScrollEndDrag={(event) => {
          rememberOffset(event.nativeEvent.contentOffset.y);
        }}
        onMomentumScrollEnd={(event) => {
          rememberOffset(event.nativeEvent.contentOffset.y);
        }}
        scrollEventThrottle={32}
        // Page suivante en route : cases de chargement au lieu du vide.
        ListFooterComponent={
          feed.isFetchingNextPage ? (
            <ProductGridSkeleton columns={columns} rows={1} style={styles.skeleton} />
          ) : null
        }
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={GRID_VIEWABILITY}
        ListEmptyComponent={
          feed.isLoading ? (
            <ProductGridSkeleton columns={columns} rows={2} style={styles.skeleton} />
          ) : feed.isError ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>Découvrir indisponible</Text>
              <Pressable
                style={styles.retry}
                onPress={() => void feed.refetch()}
              >
                <Text style={styles.retryText}>Réessayer</Text>
              </Pressable>
            </View>
          ) : eventHits.length ? null : (
            <Text style={styles.emptyText}>Aucun résultat</Text>
          )
        }
        extraData={cardExtraData}
        renderItem={({ item }) => {
          const key = `results:${item.id}`;
          return (
            <ScrollReveal
              scope={reveal}
              id={item.id}
              from="grow"
              style={large ? styles.gridItemLarge : styles.gridItem}
            >
              <DiscoverCard
                product={item}
                width={colW}
                height={colH}
                playing={playing && activeFocus === key}
                muted={muted || activeFocus !== key}
                paused={Boolean(buyProduct)}
                onFocus={() => setFocusKey(key)}
                onMute={() => {
                  setFocusKey(key);
                  setMuted((value) => (activeFocus === key ? !value : false));
                }}
                onBuy={() => setBuyProduct(item)}
                onOpen={() => openShop(item)}
              />
            </ScrollReveal>
          );
        }}
      />
      <BuySheet
        product={buyProduct}
        onClose={() => setBuyProduct(null)}
        onAdded={() => undefined}
      />
      <StoryViewer
        stories={stories}
        startIndex={storyIndex}
        onClose={() => setStoryIndex(null)}
      />
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
  root: { flex: 1, backgroundColor: c.background },
  hero: {
    color: c.text,
    fontSize: 28,
    fontWeight: "800",
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  search: {
    marginHorizontal: 16,
    marginBottom: 16,
    minHeight: 44,
  },
  // La recherche passe sous le titre, comme sur téléphone.
  topLarge: {
    gap: 12,
    paddingHorizontal: LARGE_MARGIN,
    marginBottom: 16,
  },
  heroLarge: { paddingHorizontal: 0, marginBottom: 0 },
  searchLarge: { marginHorizontal: 0, marginBottom: 0 },
  challengeCard: {
    marginHorizontal: 16,
    marginBottom: 16,
    borderRadius: 24,
    overflow: "hidden",
  },
  challengeBanner: {
    width: "100%",
    aspectRatio: 16 / 9,
    minHeight: 190,
    overflow: "hidden",
    backgroundColor: "#111722",
  },
  // Grand écran : une bande, pas une image de la hauteur de l'écran.
  challengeWide: { aspectRatio: 3 },
  challengeFallback: {
    position: "absolute",
    inset: 0,
    alignItems: "flex-end",
    justifyContent: "flex-start",
    padding: 18,
  },
  challengeBadge: {
    position: "absolute",
    left: 14,
    top: 14,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
    backgroundColor: "rgba(0,214,165,0.94)",
  },
  challengeBadgeText: {
    color: "#03140F",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.7,
  },
  challengeBannerCopy: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  challengeBannerTitle: {
    color: "#fff",
    fontSize: 21,
    lineHeight: 25,
    fontWeight: "900",
    letterSpacing: -0.3,
  },
  challengeBannerBody: {
    color: "rgba(255,255,255,0.76)",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
  },
  challengeBannerFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginTop: 10,
  },
  challengePeople: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  challengePeopleText: {
    flex: 1,
    color: "rgba(255,255,255,0.84)",
    fontSize: 11,
    fontWeight: "700",
  },
  challengeJoin: {
    minHeight: 38,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 15,
    backgroundColor: "#FF5A1F",
  },
  challengeJoinDone: { backgroundColor: "rgba(255,255,255,0.18)" },
  challengeJoinText: { color: "#fff", fontSize: 12, fontWeight: "900" },
  challenge: {
    marginHorizontal: 16,
    marginBottom: 16,
    borderRadius: 22,
    overflow: "hidden",
    backgroundColor: c.card,
    flexDirection: "row",
    gap: 12,
    padding: 10,
  },
  challengeCover: { width: 86, height: 86, borderRadius: 16 },
  challengeKicker: {
    color: c.emerald,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  challengeTitle: { color: c.text, fontWeight: "800", fontSize: 15 },
  challengeBody: { color: c.textMuted, fontSize: 12 },
  challengeCta: {
    alignSelf: "flex-start",
    backgroundColor: c.emeraldDeep,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginTop: 4,
  },
  challengeCtaText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  section: { marginBottom: 18 },
  heading: { color: c.text, fontSize: 17, fontWeight: "800" },
  sectionHead: {
    color: c.text,
    fontSize: 17,
    fontWeight: "800",
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  kicker: {
    color: c.textMuted,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.4,
    textTransform: "uppercase",
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  strip: { paddingHorizontal: 16, gap: 12 },
  eventCard: { width: 168 },
  eventCover: {
    width: 168,
    height: 210,
    borderRadius: 18,
    backgroundColor: "#16161F",
    overflow: "hidden",
  },
  /* eventCardW/H utilisés via DiscoverEventCard */
  liveShopBadge: {
    position: "absolute",
    left: 10,
    top: 10,
    backgroundColor: "#E11D48",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  liveShopBadgeText: {
    color: "#fff",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  eventMeta: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    padding: 10,
  },
  eventTitle: { color: "#fff", fontSize: 13, fontWeight: "800" },
  eventOrg: { color: "rgba(255,255,255,0.7)", fontSize: 11, marginTop: 2 },
  highlightGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    paddingHorizontal: 16,
    marginTop: 10,
  },
  highlightRow: { flexWrap: "nowrap", gap: LARGE_GAP },
  highlight: {
    width: "47.5%",
    aspectRatio: 3 / 4,
    borderRadius: 20,
    overflow: "hidden",
    backgroundColor: "#16161F",
    justifyContent: "flex-end",
    padding: 10,
    gap: 5,
  },
  highlightShade: {
    ...StyleSheet.absoluteFill,
  },
  highlightTop: {
    position: "absolute",
    top: 10,
    left: 10,
    right: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  highlightTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  highlightTagHot: { backgroundColor: c.buyStart },
  highlightTagText: { color: "#fff", fontSize: 10, fontWeight: "800" },
  highlightSound: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  highlightTitle: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 14,
    lineHeight: 18,
  },
  highlightCreator: { flexDirection: "row", alignItems: "center", gap: 6 },
  highlightAvatar: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: "#fff",
  },
  highlightAvatarEmpty: {
    backgroundColor: c.emerald,
    alignItems: "center",
    justifyContent: "center",
  },
  highlightAvatarText: { color: "#fff", fontSize: 9, fontWeight: "900" },
  highlightMeta: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 11,
    fontWeight: "600",
    flexShrink: 1,
  },
  highlightFoot: { flexDirection: "row", alignItems: "center", gap: 8 },
  highlightStat: { flexDirection: "row", alignItems: "center", gap: 3 },
  highlightStatText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  highlightGo: {
    marginLeft: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: 1,
    backgroundColor: "#fff",
    borderRadius: 999,
    paddingLeft: 8,
    paddingRight: 5,
    paddingVertical: 3,
  },
  highlightGoText: { color: "#0B2A1E", fontSize: 11, fontWeight: "900" },
  storyRing: {
    padding: 2.5,
    borderRadius: 21,
    borderWidth: 2.5,
    borderColor: c.emerald,
  },
  story: {
    width: 124,
    height: 172,
    borderRadius: 16,
    overflow: "hidden",
    justifyContent: "flex-end",
    padding: 10,
  },
  storyShade: { ...StyleSheet.absoluteFill },
  storyTop: {
    position: "absolute",
    top: 8,
    left: 8,
    right: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  storyAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: c.emerald,
    borderWidth: 1.5,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  storySponsor: { color: "#fff", fontSize: 10, fontWeight: "800" },
  storyPlay: {
    position: "absolute",
    top: "42%",
    alignSelf: "center",
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(0,0,0,0.4)",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.8)",
    alignItems: "center",
    justifyContent: "center",
  },
  storyTitle: { color: "#fff", fontWeight: "800", fontSize: 13 },
  cats: { paddingHorizontal: 12, gap: 4, paddingTop: 10 },
  catWrap: {
    width: 64,
    minHeight: 44,
    alignItems: "center",
  },
  catInner: { alignItems: "center", gap: 6 },
  catOrb: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  catOrbOn: {
    borderWidth: 2,
    borderColor: c.text,
  },
  catLabel: {
    color: c.muted,
    fontSize: 11,
    fontWeight: "600",
    textAlign: "center",
  },
  catLabelOn: { color: c.text },
  trendHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  popCat: {
    width: 116,
    height: 88,
    borderRadius: 16,
    overflow: "hidden",
    justifyContent: "flex-end",
    padding: 8,
  },
  popShade: { ...StyleSheet.absoluteFill },
  popLabel: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 12,
    textAlign: "center",
  },
  gridItem: { padding: GRID_PADDING },
  gridItemLarge: { padding: LARGE_GAP / 2 },
  // L'en-tête garde la largeur du contenu, la liste est un peu plus étroite.
  headLarge: { marginHorizontal: -LARGE_INSET },
  skeleton: { paddingHorizontal: 12, paddingTop: 12 },
  emptyBox: {
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingVertical: 48,
  },
  emptyTitle: { color: c.text, fontSize: 18, fontWeight: "800" },
  emptyText: {
    color: c.muted,
    textAlign: "center",
    paddingVertical: 40,
  },
  retry: {
    backgroundColor: c.emeraldDeep,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  retryText: { color: "#fff", fontWeight: "700" },
});

const STYLES = {
  light: makeStyles(palettes.light),
  dark: makeStyles(palettes.dark),
};

function useStyles() {
  return STYLES[usePrefs((state) => state.theme)];
}
