import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useLargeurPage } from "@/components/layout/Colonne";
import { BuySheet } from "@/components/feed/BuySheet";
import { ShopQrButton } from "@/components/shop/ShopQrButton";
import { ShopReel } from "@/components/shop/ShopReel";
import {
  shopTrust,
  UNVERIFIED,
  VERIFIED,
  VerifiedShopHero,
} from "@/components/shop/VerifiedShopHero";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { SearchField } from "@/components/ui/SearchField";
import { ScrollReveal } from "@/components/motion/ScrollReveal";
import { ProductGridSkeleton } from "@/components/motion/SkeletonShimmer";
import {
  REVEAL_VIEWABILITY,
  useScrollReveal,
} from "@/src/animations/useScrollReveal";
import { api, apiOrigin, mediaUrl } from "@/src/api";
import type { ShopBusiness } from "@/src/business";
import { trackCisEvent } from "@/src/cis/events";
import { compactCount, formatMoney } from "@/src/format";
import { matchOpenLive } from "@/src/live";
import { coverOf } from "@/src/media";
import { thumbUrl } from "@/src/media-thumb";
import { useBackLevel } from "@/src/nav/back";
import { useOnline } from "@/src/offline/network";
import { openReport } from "@/src/report";
import { useSession } from "@/src/session";
import { isMyShop, rememberShop, shopKindOf } from "@/src/shop-kind";
import { syncShopFollowInFeed, whatsAppUrl } from "@/src/shop-nav";
import { loadingMyShop, loadingShop, thisShop } from "@/src/shop-words";
import { HAIRLINE, lightColors, type ThemeColors } from "@/src/theme";
import { showToast } from "@/src/toast";
import type { LiveTeaser, Product, ShopCard } from "@/src/types";
import { useColors } from "@/src/use-colors";
import { useWallPrefetch } from "@/src/use-wall-prefetch";
import { usePartnerAccount } from "@/src/work-account";

type ShopDetail = ShopCard &
  Pick<ShopBusiness, "coverUrl" | "businessType" | "businessInfo"> & {
  description?: string | null;
  productsCount?: number;
  followersCount?: number;
  contactPhone?: string | null;
  contactEmail?: string | null;
  addressHint?: string | null;
  alwaysOpen?: boolean | null;
  hoursStart?: string | null;
  hoursEnd?: string | null;
  lat?: number | null;
  lng?: number | null;
  categories?: { id: string; count: number }[];
  tiktokUrl?: string | null;
  facebookUrl?: string | null;
  instagramUrl?: string | null;
  xUrl?: string | null;
  /** Propriétaire ou équipe : pas de « Signaler » sur sa propre boutique. */
  canManage?: boolean;
};

/** Boutique vérifiée : fond blanc, vert confiance, accents jaunes. */
const verifiedColors: ThemeColors = {
  ...lightColors,
  background: VERIFIED.white,
  emerald: VERIFIED.green,
  primary: VERIFIED.gold,
  primaryForeground: "#14301F",
};

function hoursLabel(shop: ShopDetail) {
  if (shop.alwaysOpen) return "Toujours disponible";
  const start = shop.hoursStart?.trim();
  const end = shop.hoursEnd?.trim();
  if (start && end) return `Ouvert ${start} – ${end}`;
  return null;
}

export function ShopPublicScreen() {
  const insets = useSafeAreaInsets();
  const themeColors = useColors();
  const online = useOnline();
  const token = useSession((state) => state.token);
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{
    slug?: string;
    product?: string;
    "#": string;
  }>();
  const slug = String(params.slug ?? "");
  const focusId = params.product ? String(params.product) : "";
  const hash = String(params["#"] ?? "");
  const scrollRef = useRef<FlatList<Product> | null>(null);
  const productsY = useRef(0);
  const rowHeight = useRef(0);
  const lastScrollY = useRef(0);
  const screenW = useLargeurPage();
  const { height: screenH } = useWindowDimensions();
  /** null = présentation + grille ; sinon index de la carte du mur. */
  const [reelIndex, setReelIndex] = useState<number | null>(null);
  const [buyProduct, setBuyProduct] = useState<Product | null>(null);
  const partner = usePartnerAccount();

  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [showAddress, setShowAddress] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q.trim()), 200);
    return () => clearTimeout(t);
  }, [q]);

  const shopQ = useQuery({
    queryKey: ["shop", slug],
    enabled: Boolean(slug),
    queryFn: () => api<{ shop: ShopDetail }>(`/api/shops/${slug}`),
  });

  const shop = shopQ.data?.shop;
  useEffect(() => rememberShop(shop), [shop]);
  // Même règle que le feed : une boutique est vérifiée sauf refus explicite.
  const verified = Boolean(shop) && shop?.verified !== false;
  const c = verified ? verifiedColors : themeColors;

  const fetchShopProducts = (q: string, cat: string | null) => {
    const params = new URLSearchParams({
      shopId: shop!.id,
      limit: "48",
      status: "ACTIVE",
    });
    if (q) params.set("q", q);
    if (cat) params.set("category", cat);
    return api<{ products: Product[] }>(`/api/products?${params}`);
  };

  const productsQ = useQuery({
    queryKey: ["shop-products", shop?.id, debouncedQ, category],
    enabled: Boolean(shop?.id),
    queryFn: () => fetchShopProducts(debouncedQ, category),
  });

  // Catalogue complet (même clé de cache que la liste sans filtre) :
  // sert au calcul des étoiles, indépendamment de la recherche en cours.
  const allProductsQ = useQuery({
    queryKey: ["shop-products", shop?.id, "", null],
    enabled: Boolean(shop?.id),
    queryFn: () => fetchShopProducts("", null),
  });
  const trust = useMemo(
    () => shopTrust(verified, allProductsQ.data?.products ?? []),
    [verified, allProductsQ.data?.products],
  );
  const headBg = verified ? VERIFIED.green : UNVERIFIED.slate;
  const headBorder = verified ? VERIFIED.greenDark : UNVERIFIED.slateDark;

  const livesQ = useQuery({
    queryKey: ["lives"],
    queryFn: () => api<{ lives: LiveTeaser[] }>("/api/growth/lives"),
    staleTime: 0,
    refetchInterval: (query) => {
      const open = (query.state.data?.lives ?? []).some(
        (row) => row.status !== "ENDED",
      );
      return open ? 2000 : 8000;
    },
  });

  // L'article tapé dans Découvrir passe en tête du catalogue.
  const focusQ = useQuery({
    queryKey: ["product", focusId],
    enabled: Boolean(focusId),
    queryFn: () => api<{ product?: Product }>(`/api/products/${focusId}`),
  });
  const focusProduct = focusQ.data?.product;
  const filtering = Boolean(debouncedQ || category);

  const products = useMemo(() => {
    const rows = productsQ.data?.products ?? [];
    if (!focusId || filtering) return rows;
    const inList = rows.find((row) => row.id === focusId);
    const first =
      inList ??
      (focusProduct && (!shop || focusProduct.shop?.id === shop.id)
        ? focusProduct
        : null);
    if (!first) return rows;
    return [first, ...rows.filter((row) => row.id !== focusId)];
  }, [productsQ.data?.products, focusId, focusProduct, filtering, shop]);
  // Case du mur (2 colonnes, marges 16 + écart 10) : miniature à sa taille,
  // et les 8 suivantes préchargées dans le sens du défilement.
  const cardW = (screenW - 32 - 10) / 2;
  const cardCover = (product: Product) =>
    thumbUrl(coverOf(product.images ?? []), cardW);
  const prefetchVisible = useWallPrefetch(products, cardCover);
  const reveal = useScrollReveal();
  // Doit rester la même fonction (FlatList refuse un changement à la volée).
  const onViewableItems = useCallback(
    ({
      viewableItems,
    }: {
      viewableItems: {
        key: string;
        index?: number | null;
        isViewable: boolean;
      }[];
    }) => {
      reveal.onViewable({ viewableItems });
      prefetchVisible(viewableItems);
    },
    [prefetchVisible, reveal],
  );
  const liveMatch = shop
    ? matchOpenLive(livesQ.data?.lives, { ownerUserId: shop.ownerUserId })
    : null;
  const liveOn = Boolean(liveMatch);
  const shopUrl = `${apiOrigin()}/shop/${slug}`;
  const refCode = slug.toUpperCase().slice(0, 12);
  const hours = shop ? hoursLabel(shop) : null;
  const mapsUrl =
    shop?.lat != null && shop?.lng != null
      ? `https://www.google.com/maps/search/?api=1&query=${shop.lat},${shop.lng}`
      : null;

  const derivedCats = useMemo(() => {
    if ((shop?.categories?.length ?? 0) > 0 || debouncedQ || category) {
      return [];
    }
    const counts = new Map<string, number>();
    for (const product of products) {
      const id = product.category?.trim();
      if (!id) continue;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return [...counts.entries()].map(([id, count]) => ({
      id,
      count,
      label: id,
    }));
  }, [shop?.categories, products, debouncedQ, category]);

  const categoryChips = useMemo(() => {
    const rows = shop?.categories ?? [];
    if (rows.length) {
      return rows.map((row) => ({
        id: row.id,
        count: row.count,
        label: row.id,
      }));
    }
    return derivedCats;
  }, [shop?.categories, derivedCats]);

  useEffect(() => {
    if (hash !== "produits" || !shop || productsQ.isLoading) return;
    const t = setTimeout(() => {
      scrollRef.current?.scrollToOffset({
        offset: Math.max(0, productsY.current - 12),
        animated: true,
      });
    }, 280);
    return () => clearTimeout(t);
  }, [hash, shop, productsQ.isLoading, products.length]);

  async function toggleFollow() {
    if (!shop) return;
    if (!token) {
      showToast(`Connectez-vous pour suivre ${thisShop(shop.businessType)}.`, "info");
      return;
    }
    if (followBusy) return;
    const was = Boolean(shop.followedByMe);
    setFollowBusy(true);
    queryClient.setQueryData(
      ["shop", slug],
      (prev: { shop: ShopDetail } | undefined) =>
        prev
          ? {
              shop: {
                ...prev.shop,
                followedByMe: !was,
                followersCount: Math.max(
                  0,
                  (prev.shop.followersCount ?? 0) + (was ? -1 : 1),
                ),
              },
            }
          : prev,
    );
    try {
      const data = await api<{
        followedByMe?: boolean;
        followersCount?: number;
      }>(`/api/shops/${shop.slug}/follow`, {
        method: was ? "DELETE" : "POST",
      });
      if (!was) {
        trackCisEvent({
          type: "shop_follow",
          shopId: shop.id,
          payload: { source: "shop_public", slug: shop.slug },
        });
      }
      // Le fil Pour toi affiche le même état d'abonnement au retour.
      syncShopFollowInFeed(
        queryClient,
        shop.id,
        typeof data.followedByMe === "boolean" ? data.followedByMe : !was,
        typeof data.followersCount === "number"
          ? data.followersCount
          : undefined,
      );
      queryClient.setQueryData(
        ["shop", slug],
        (prev: { shop: ShopDetail } | undefined) =>
          prev
            ? {
                shop: {
                  ...prev.shop,
                  followedByMe:
                    typeof data.followedByMe === "boolean"
                      ? data.followedByMe
                      : !was,
                  followersCount:
                    typeof data.followersCount === "number"
                      ? data.followersCount
                      : prev.shop.followersCount,
                },
              }
            : prev,
      );
    } catch {
      queryClient.setQueryData(
        ["shop", slug],
        (prev: { shop: ShopDetail } | undefined) =>
          prev
            ? {
                shop: {
                  ...prev.shop,
                  followedByMe: was,
                  followersCount: Math.max(
                    0,
                    (prev.shop.followersCount ?? 0) + (was ? 1 : -1),
                  ),
                },
              }
            : prev,
      );
      showToast("Impossible de mettre à jour l'abonnement.", "error");
    } finally {
      setFollowBusy(false);
    }
  }

  async function openUrl(url: string) {
    try {
      await Linking.openURL(url);
    } catch {
      showToast("Application introuvable sur cet appareil.", "error");
    }
  }

  /** Canal par défaut : WhatsApp sur le numéro de la boutique. */
  async function openWhatsApp(phone: string) {
    const about = focusProduct?.title
      ? `l’article « ${focusProduct.title} »`
      : (shop?.name ?? "votre Business");
    const url = whatsAppUrl(
      phone,
      `Bonjour, je vous contacte depuis Kuetu Shop à propos de ${about}.
${shopUrl}`,
    );
    if (!url) {
      showToast("Numéro WhatsApp invalide.", "info");
      return;
    }
    await openUrl(url);
  }

  async function shareShop() {
    if (!shop) return;
    try {
      await Share.share({
        message: `Découvre ${shop.name} sur Kuetu Shop\n${shopUrl}`,
        url: shopUrl,
      });
    } catch {
      showToast("Partage impossible pour le moment.", "error");
    }
  }

  async function copyShopLink() {
    try {
      await Share.share({ message: shopUrl, url: shopUrl });
    } catch {
      showToast("Lien impossible à partager.", "error");
    }
  }

  async function messageSeller() {
    if (!shop) return;
    if (!token) {
      showToast("Connectez-vous pour écrire au vendeur.", "info");
      return;
    }
    try {
      const data = await api<{ conversation?: { id: string } }>(
        "/api/conversations",
        {
          method: "POST",
          body: JSON.stringify({
            shopId: shop.id,
            message: `Bonjour, je suis intéressé(e) par ${shop.name}.`,
          }),
        },
      );
      if (!data.conversation?.id) throw new Error("Conversation introuvable");
      router.push({
        pathname: "/(tabs)/messages/[id]",
        params: { id: data.conversation.id },
      });
    } catch {
      showToast("Impossible d'ouvrir la conversation.", "error");
    }
  }

  function openAvatar() {
    if (liveMatch) {
      router.push(`/live/${liveMatch.id}` as Href);
      return;
    }
  }

  const reelOpen = reelIndex !== null && products.length > 0;

  // Retour quitte d'abord le mur pour revenir à la présentation.
  useBackLevel(reelOpen, exitReel);

  /** Descendre dans le catalogue bascule en mur (une carte par geste). */
  function onGridScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const y = contentOffset.y;
    const goingDown = y > lastScrollY.current;
    lastScrollY.current = y;
    if (reelIndex !== null || !goingDown || products.length === 0) return;
    const catalogTop = productsY.current;
    if (catalogTop <= 0) return;
    // Catalogue arrivé en haut… ou petit catalogue : bas de page atteint.
    const reachedCatalog = y >= catalogTop + 8;
    const reachedEnd =
      y > 24 && y + layoutMeasurement.height >= contentSize.height - 4;
    if (!reachedCatalog && !reachedEnd) return;
    // Carte la plus haute encore visible dans la grille (2 par rangée).
    const gridTop = catalogTop + 38;
    const row =
      rowHeight.current > 0
        ? Math.max(0, Math.floor((y - gridTop) / rowHeight.current + 0.5))
        : 0;
    setReelIndex(Math.min(products.length - 1, row * 2));
  }

  /** Remonter au-dessus de la 1re carte : en-tête + grille comme au début. */
  function exitReel() {
    lastScrollY.current = 0;
    scrollRef.current?.scrollToOffset({ offset: 0, animated: false });
    setReelIndex(null);
  }

  const followed = Boolean(shop?.followedByMe);
  const productsCount = shop?.productsCount ?? products.length;
  const followers = shop?.followersCount ?? 0;

  return (
    <View style={[ui.root, { backgroundColor: c.background }]}>
      <View
        style={[
          ui.head,
          {
            paddingTop: insets.top + 8,
            borderBottomColor: shop ? headBorder : HAIRLINE,
            backgroundColor: shop ? headBg : c.background,
          },
        ]}
      >
        <IconBackButton color={shop ? VERIFIED.white : c.text} />
        {shop ? (
          <View style={ui.headTitleRow}>
            <Text
              style={[ui.headTitle, { color: VERIFIED.white }]}
              numberOfLines={1}
            >
              {shop.name}
            </Text>
            <Ionicons
              name={verified ? "checkmark-circle" : "alert-circle"}
              size={16}
              color={verified ? VERIFIED.gold : UNVERIFIED.orange}
            />
          </View>
        ) : null}
        <View style={ui.headSpacer} />
      </View>

      {shopQ.isPending && slug ? (
        online ? (
          <View style={{ marginTop: 40, alignItems: "center", gap: 10 }}>
            <ActivityIndicator color={c.emerald} />
            <Text style={[ui.emptyHint, { color: c.textMuted }]}>
              {isMyShop(token, slug) ? loadingMyShop([shopKindOf(slug)]) : loadingShop(shopKindOf(slug))}
            </Text>
          </View>
        ) : (
          <View style={ui.offlineState}>
            <Text style={[ui.emptyHint, { color: c.textMuted }]}>
              Connexion indisponible
            </Text>
            <Pressable onPress={() => void shopQ.refetch()} style={ui.retryBtn}>
              <Text style={[ui.retryText, { color: c.primary }]}>
                Réessayer
              </Text>
            </Pressable>
          </View>
        )
      ) : !shop ? (
        <View style={ui.offlineState}>
          <Text style={[ui.empty, { color: c.textMuted }]}>
            {shopQ.isError
              ? "Business indisponible"
              : online
                ? "Business introuvable"
                : "Connexion indisponible"}
          </Text>
          {shopQ.isError || !online ? (
            <Pressable onPress={() => void shopQ.refetch()} style={ui.retryBtn}>
              <Text style={[ui.retryText, { color: c.primary }]}>
                Réessayer
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <FlatList
          ref={scrollRef}
          data={products}
          keyExtractor={(product) => product.id}
          numColumns={2}
          columnWrapperStyle={ui.gridRow}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          onViewableItemsChanged={onViewableItems}
          viewabilityConfig={REVEAL_VIEWABILITY}
          contentContainerStyle={{ paddingBottom: insets.bottom + 28 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          onScroll={onGridScroll}
          scrollEventThrottle={32}
          renderItem={({ item: product, index: productIndex }) => {
            const cover = cardCover(product);
            const focused = product.id === focusId && !filtering;
            return (
              <ScrollReveal
                scope={reveal}
                id={product.id}
                from="grow"
                style={ui.cell}
              >
                <Pressable
                  onLayout={
                    productIndex === 0
                      ? (event) => {
                          rowHeight.current = event.nativeEvent.layout.height;
                        }
                      : undefined
                  }
                  style={[
                    ui.card,
                    { backgroundColor: c.card, borderColor: HAIRLINE },
                    focused && {
                      borderColor: c.emerald,
                      borderWidth: 2,
                    },
                  ]}
                  onPress={() =>
                    router.push({
                      pathname: "/product/[id]",
                      params: { id: product.id },
                    })
                  }
                >
                  {focused ? (
                    <View
                      style={[
                        ui.focusBadge,
                        { backgroundColor: verified ? VERIFIED.gold : c.emerald },
                      ]}
                    >
                      <Text style={ui.focusBadgeText}>Article choisi</Text>
                    </View>
                  ) : product.category ? (
                    <View style={ui.catBadge}>
                      <Text style={ui.catBadgeText}>{product.category}</Text>
                    </View>
                  ) : null}
                  <Image
                    source={{ uri: cover ?? undefined }}
                    style={ui.cover}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                    recyclingKey={product.id}
                    transition={0}
                  />
                  <Text style={[ui.title, { color: c.text }]} numberOfLines={2}>
                    {product.title}
                  </Text>
                  <Text style={[ui.price, { color: c.emerald }]}>
                    {formatMoney(product.priceCents, product.currency)}
                  </Text>
                </Pressable>
              </ScrollReveal>
            );
          }}
          ListEmptyComponent={
            productsQ.isPending ? (
              online ? (
                <ProductGridSkeleton
                  columns={3}
                  rows={2}
                  gap={4}
                  aspect={1.3}
                  style={{ marginTop: 12 }}
                />
              ) : (
                <View style={ui.emptyProducts}>
                  <Text style={[ui.emptyHint, { color: c.textMuted }]}>
                    {productsQ.isError
                      ? "Impossible de charger les produits."
                      : "Connexion indisponible"}
                  </Text>
                  <Pressable
                    onPress={() => void productsQ.refetch()}
                    style={ui.retryBtn}
                  >
                    <Text style={[ui.retryText, { color: c.primary }]}>
                      Réessayer
                    </Text>
                  </Pressable>
                </View>
              )
            ) : productsQ.isError ? (
              <View style={ui.emptyProducts}>
                <Text style={[ui.emptyHint, { color: c.textMuted }]}>
                  Impossible de charger les produits.
                </Text>
                <Pressable
                  onPress={() => void productsQ.refetch()}
                  style={ui.retryBtn}
                >
                  <Text style={[ui.retryText, { color: c.primary }]}>
                    Réessayer
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View style={ui.emptyProducts}>
                <Ionicons
                  name="storefront-outline"
                  size={36}
                  color={c.textMuted}
                />
                <Text style={[ui.emptyTitle, { color: c.text }]}>
                  Aucun produit
                </Text>
                <Text style={[ui.emptyHint, { color: c.textMuted }]}>
                  {debouncedQ || category
                    ? "Aucun résultat pour ce filtre."
                    : `${thisShop(shop.businessType).replace(/^c/, "C")} n’a pas encore de produits.`}
                </Text>
              </View>
            )
          }
          ListHeaderComponent={
            <>
              {shop.coverUrl ? (
                <Image
                  source={{ uri: mediaUrl(shop.coverUrl) ?? undefined }}
                  style={ui.shopCover}
                  contentFit="cover"
                  accessibilityLabel={`Couverture de ${shop.name}`}
                />
              ) : null}
              <VerifiedShopHero
                name={shop.name}
                logoUrl={shop.logoUrl}
                live={liveOn}
                trust={trust}
                kind={shop.businessType}
                onAvatarPress={openAvatar}
              />
              <View style={[ui.headerBlock, { borderBottomColor: HAIRLINE }]}>
                <View style={ui.brandRow}>
                  <View style={ui.brandCopy}>
                    {shop.businessType ? (
                      <Text style={[ui.businessType, { color: c.text }]} numberOfLines={2}>
                        {[
                          shop.businessType.label,
                          Array.isArray(shop.businessInfo?.service) ? shop.businessInfo.service.join(", ") : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </Text>
                    ) : null}
                    <Text
                      style={[ui.meta, { color: c.textMuted }]}
                      numberOfLines={2}
                    >
                      @{shop.slug} · réf. {refCode} ·{" "}
                      {compactCount(productsCount)}{" "}
                      {productsCount > 1 ? "produits" : "produit"} ·{" "}
                      {compactCount(followers)}{" "}
                      {followers > 1 ? "abonnés" : "abonné"}
                    </Text>
                    {shop.description ? (
                      <Text
                        style={[ui.desc, { color: c.textMuted }]}
                        numberOfLines={2}
                      >
                        {shop.description}
                      </Text>
                    ) : null}
                    {hours ? (
                      <Text style={[ui.hours, { color: c.emerald }]}>
                        {hours}
                      </Text>
                    ) : null}
                  </View>
                </View>

                <View style={ui.actions}>
                  {partner ? null : (
                    <Pressable
                      style={[
                        ui.followBtn,
                        {
                          backgroundColor: followed ? c.card : c.primary,
                          borderColor: followed ? HAIRLINE : c.primary,
                        },
                      ]}
                      onPress={() => void toggleFollow()}
                      disabled={followBusy}
                    >
                      <Text
                        style={[
                          ui.followText,
                          { color: followed ? c.text : c.primaryForeground },
                        ]}
                      >
                        {followed ? "Abonné" : "S'abonner"}
                      </Text>
                    </Pressable>
                  )}

                  {shop.contactPhone ? (
                    <Pressable
                      style={[
                        ui.phoneBtn,
                        { borderColor: HAIRLINE, backgroundColor: c.card },
                      ]}
                      onPress={() => void openUrl(`tel:${shop.contactPhone}`)}
                    >
                      <Ionicons name="call" size={14} color={c.emerald} />
                      <Text
                        style={[ui.phoneText, { color: c.text }]}
                        numberOfLines={1}
                      >
                        {shop.contactPhone}
                      </Text>
                    </Pressable>
                  ) : null}

                  {shop.contactEmail ? (
                    <Pressable
                      style={[
                        ui.iconBtn,
                        { borderColor: HAIRLINE, backgroundColor: c.card },
                      ]}
                      onPress={() =>
                        void openUrl(`mailto:${shop.contactEmail}`)
                      }
                      accessibilityLabel={`Écrire à ${shop.contactEmail}`}
                    >
                      <Ionicons name="mail-outline" size={18} color={c.text} />
                    </Pressable>
                  ) : null}
                  <Pressable
                    style={[
                      ui.iconBtn,
                      { borderColor: HAIRLINE, backgroundColor: c.card },
                    ]}
                    onPress={() => setShowAddress((v) => !v)}
                    accessibilityLabel="Voir l'adresse"
                  >
                    <Ionicons
                      name="location-outline"
                      size={18}
                      color={c.text}
                    />
                  </Pressable>
                  <Pressable
                    style={[
                      ui.iconBtn,
                      { borderColor: HAIRLINE, backgroundColor: c.card },
                    ]}
                    onPress={() => void copyShopLink()}
                    accessibilityLabel="Copier le lien"
                  >
                    <Ionicons name="link-outline" size={18} color={c.text} />
                  </Pressable>
                  <Pressable
                    style={[
                      ui.iconBtn,
                      { borderColor: HAIRLINE, backgroundColor: c.card },
                    ]}
                    onPress={() => void shareShop()}
                    accessibilityLabel="Partager"
                  >
                    <Ionicons name="share-outline" size={18} color={c.text} />
                  </Pressable>
                  <ShopQrButton
                    shopUrl={shopUrl}
                    shopName={shop.name}
                    logoUrl={shop.logoUrl}
                    verified={shop.verified === true}
                    kind={shop.businessType}
                    description={shop.description}
                    location={shop.addressHint}
                    style={ui.iconBtn}
                  />
                  {!shop.canManage ? (
                    <Pressable
                      style={[
                        ui.iconBtn,
                        { borderColor: HAIRLINE, backgroundColor: c.card },
                      ]}
                      onPress={() =>
                        openReport({ type: "SHOP", id: shop.id, label: shop.name })
                      }
                      accessibilityRole="button"
                      accessibilityLabel={`Signaler ${thisShop(shop?.businessType)}`}
                    >
                      <Ionicons name="flag-outline" size={18} color={c.text} />
                    </Pressable>
                  ) : null}
                </View>

                <View style={ui.contactRow}>
                  {shop.contactPhone ? (
                    <Pressable
                      style={[ui.contactBtn, ui.whatsAppBtn]}
                      onPress={() => void openWhatsApp(shop.contactPhone!)}
                      accessibilityRole="button"
                      accessibilityLabel="Écrire sur WhatsApp"
                    >
                      <Ionicons name="logo-whatsapp" size={20} color="#fff" />
                      <Text style={[ui.contactText, { color: "#fff" }]}>
                        WhatsApp
                      </Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    style={[
                      ui.contactBtn,
                      shop.contactPhone
                        ? { backgroundColor: c.card, borderColor: HAIRLINE }
                        : {
                            backgroundColor: c.primary,
                            borderColor: c.primary,
                          },
                    ]}
                    onPress={() => void messageSeller()}
                    accessibilityRole="button"
                    accessibilityLabel="Message dans Kuetu Shop"
                  >
                    <Ionicons
                      name="chatbubble-ellipses"
                      size={18}
                      color={shop.contactPhone ? c.text : c.primaryForeground}
                    />
                    <Text
                      style={[
                        ui.contactText,
                        {
                          color: shop.contactPhone
                            ? c.text
                            : c.primaryForeground,
                        },
                      ]}
                    >
                      Message
                    </Text>
                  </Pressable>
                </View>

                {shop.tiktokUrl ||
                shop.instagramUrl ||
                shop.facebookUrl ||
                shop.xUrl ? (
                  <View style={ui.socialRow}>
                    {shop.tiktokUrl ? (
                      <Pressable
                        style={[ui.socialBtn, { backgroundColor: "#111" }]}
                        onPress={() => void openUrl(shop.tiktokUrl!)}
                        accessibilityLabel="TikTok"
                      >
                        <Ionicons name="logo-tiktok" size={20} color="#fff" />
                      </Pressable>
                    ) : null}
                    {shop.instagramUrl ? (
                      <Pressable
                        style={[ui.socialBtn, { backgroundColor: "#E1306C" }]}
                        onPress={() => void openUrl(shop.instagramUrl!)}
                        accessibilityLabel="Instagram"
                      >
                        <Ionicons
                          name="logo-instagram"
                          size={22}
                          color="#fff"
                        />
                      </Pressable>
                    ) : null}
                    {shop.facebookUrl ? (
                      <Pressable
                        style={[ui.socialBtn, { backgroundColor: "#1877F2" }]}
                        onPress={() => void openUrl(shop.facebookUrl!)}
                        accessibilityLabel="Facebook"
                      >
                        <Ionicons name="logo-facebook" size={22} color="#fff" />
                      </Pressable>
                    ) : null}
                    {shop.xUrl ? (
                      <Pressable
                        style={[ui.socialBtn, { backgroundColor: "#000" }]}
                        onPress={() => void openUrl(shop.xUrl!)}
                        accessibilityLabel="X"
                      >
                        <Ionicons name="logo-twitter" size={20} color="#fff" />
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}

                {showAddress ? (
                  <View
                    style={[
                      ui.addressCard,
                      { backgroundColor: c.card, borderColor: HAIRLINE },
                    ]}
                  >
                    <View style={ui.addressRow}>
                      <Ionicons name="location" size={16} color={c.primary} />
                      <Text style={[ui.addressText, { color: c.text }]}>
                        {shop.addressHint?.trim() || "Adresse non publiée"}
                      </Text>
                    </View>
                    {mapsUrl ? (
                      <Pressable onPress={() => void openUrl(mapsUrl)}>
                        <Text style={[ui.mapsLink, { color: c.primary }]}>
                          Ouvrir dans Maps
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}

                <SearchField
                  value={q}
                  onChangeText={setQ}
                  placeholder="Rechercher un produit..."
                  tone={verified ? "light" : undefined}
                />

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={ui.chips}
                >
                  <Pressable
                    style={[
                      ui.chip,
                      !category
                        ? { backgroundColor: c.primary, borderColor: c.primary }
                        : { backgroundColor: c.card, borderColor: HAIRLINE },
                    ]}
                    onPress={() => setCategory(null)}
                  >
                    <Text
                      style={[
                        ui.chipText,
                        { color: !category ? c.primaryForeground : c.text },
                      ]}
                    >
                      Tout ({productsCount})
                    </Text>
                  </Pressable>
                  {categoryChips.map((chip) => {
                    const on = category === chip.id;
                    return (
                      <Pressable
                        key={chip.id}
                        style={[
                          ui.chip,
                          on
                            ? {
                                backgroundColor: c.primary,
                                borderColor: c.primary,
                              }
                            : {
                                backgroundColor: c.card,
                                borderColor: HAIRLINE,
                              },
                        ]}
                        onPress={() =>
                          setCategory((prev) =>
                            prev === chip.id ? null : chip.id,
                          )
                        }
                      >
                        <Text
                          style={[
                            ui.chipText,
                            { color: on ? c.primaryForeground : c.text },
                          ]}
                        >
                          {chip.label} ({chip.count})
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>

              <View
                onLayout={(event) => {
                  productsY.current = event.nativeEvent.layout.y;
                }}
                style={ui.productsBlock}
              >
                <Text style={[ui.catalogTitle, { color: c.text }]}>
                  Catalogue
                </Text>
              </View>
            </>
          }
        />
      )}

      {reelOpen && shop ? (
        <View style={StyleSheet.absoluteFill}>
          <ShopReel
            products={products}
            index={reelIndex ?? 0}
            onIndexChange={setReelIndex}
            onExit={exitReel}
            onBuy={setBuyProduct}
            buying={Boolean(buyProduct)}
            shop={{ name: shop.name, logoUrl: shop.logoUrl, verified, businessType: shop.businessType }}
            focusId={filtering ? undefined : focusId}
            width={screenW}
            height={screenH}
          />
        </View>
      ) : null}
      <BuySheet
        product={buyProduct}
        onClose={() => setBuyProduct(null)}
        onAdded={() => undefined}
      />
    </View>
  );
}

const ui = StyleSheet.create({
  root: { flex: 1 },
  shopCover: { alignSelf: "stretch", aspectRatio: 16 / 9, backgroundColor: "rgba(127,127,140,0.14)" },
  businessType: { alignSelf: "stretch", fontSize: 13, fontWeight: "800", marginBottom: 2 },
  head: {
    paddingHorizontal: 12,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headTitleRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  headTitle: { fontSize: 17, fontWeight: "800", flexShrink: 1 },
  headSpacer: { width: 36 },
  catalogTitle: { fontSize: 18, fontWeight: "800", marginBottom: 10 },
  focusBadge: {
    position: "absolute",
    top: 8,
    left: 8,
    zIndex: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  focusBadgeText: { color: "#14301F", fontSize: 10, fontWeight: "800" },
  empty: { textAlign: "center", marginTop: 40 },
  offlineState: { alignItems: "center", padding: 24, gap: 8 },
  retryBtn: { paddingHorizontal: 12, paddingVertical: 8 },
  retryText: { fontSize: 13, fontWeight: "800" },
  headerBlock: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  brandRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  brandCopy: { flex: 1, minWidth: 0, gap: 4 },
  name: { fontSize: 18, fontWeight: "800" },
  meta: { fontSize: 11, lineHeight: 15 },
  desc: { fontSize: 12, lineHeight: 16, marginTop: 2 },
  hours: { fontSize: 11, fontWeight: "700", marginTop: 2 },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
  },
  followBtn: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
    minWidth: 96,
  },
  followText: { fontSize: 13, fontWeight: "800" },
  phoneBtn: {
    height: 36,
    maxWidth: 160,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  phoneText: { fontSize: 12, fontWeight: "700", flexShrink: 1 },
  contactRow: { flexDirection: "row", gap: 8 },
  contactBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  whatsAppBtn: { backgroundColor: "#25D366", borderColor: "#1EBE5A" },
  contactText: { fontSize: 14, fontWeight: "800" },
  socialRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 10,
  },
  socialBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  addressCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 8,
  },
  addressRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  addressText: { flex: 1, fontSize: 13, fontWeight: "600", lineHeight: 18 },
  mapsLink: { fontSize: 12, fontWeight: "800" },
  chips: { gap: 8, paddingRight: 8 },
  chip: {
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipText: { fontSize: 12, fontWeight: "700" },
  productsBlock: { paddingHorizontal: 16, paddingTop: 16 },
  emptyProducts: {
    alignItems: "center",
    paddingVertical: 48,
    gap: 8,
  },
  emptyTitle: { fontSize: 16, fontWeight: "800" },
  emptyHint: { fontSize: 13, textAlign: "center" },
  gridRow: { gap: 10, paddingHorizontal: 16 },
  cell: {
    flex: 1,
    minWidth: 0,
    // Une carte seule sur sa ligne garde la largeur d'une colonne.
    maxWidth: "48.6%",
  },
  card: {
    // Même hauteur que sa voisine de ligne.
    flexGrow: 1,
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
  },
  catBadge: {
    position: "absolute",
    top: 8,
    left: 8,
    zIndex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  catBadgeText: { color: "#fff", fontSize: 10, fontWeight: "700" },
  cover: { width: "100%", aspectRatio: 1, backgroundColor: "#1a1a22" },
  title: {
    fontSize: 12,
    fontWeight: "600",
    paddingHorizontal: 8,
    paddingTop: 8,
  },
  price: {
    fontSize: 12,
    fontWeight: "800",
    paddingHorizontal: 8,
    paddingBottom: 10,
    paddingTop: 4,
  },
});
