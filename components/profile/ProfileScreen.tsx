import { Ionicons } from "@expo/vector-icons";
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useLargeurPage } from "@/components/layout/Colonne";
import { CourierScreen } from "@/components/courier/CourierScreen";
import { ProductWallImage } from "@/components/media/ProductWallImage";
import {
  CatalogListRow,
  LIST_THUMB,
} from "@/components/profile/CatalogListRow";
import { CatalogToolbar } from "@/components/profile/CatalogToolbar";
import { ProfileLiveButton } from "@/components/profile/ProfileLiveButton";
import { ProfileSettingsPane } from "@/components/profile/ProfileSettingsPane";
import {
  openOrderCount,
  ShopOrdersPanel,
  useShopOrders,
} from "@/components/profile/ShopOrdersPanel";
import {
  ShopPicker,
  type ShopPickerShop,
} from "@/components/profile/ShopPicker";
import { ScreenState } from "@/components/shop-users/DetailScroll";
import { PartnerSpaceScreen } from "@/components/shop-users/PartnerSpaceScreen";
import { Loading } from "@/components/shop-users/ui";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { ProductGridSkeleton } from "@/components/motion/SkeletonShimmer";
import { api, isVideoUrl, mediaUrl } from "@/src/api";
import { compactCount, formatMoney } from "@/src/format";
import { stillOf } from "@/src/media";
import { thumbUrl } from "@/src/media-thumb";
import { useBackLevel } from "@/src/nav/back";
import { kvGet, kvSet } from "@/src/offline/db";
import { useRequireSession } from "@/src/require-session";
import { BRAND, HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import {
  isLow,
  type CatalogFilter,
  type CatalogProduct,
  type CatalogSort,
  type CatalogView,
} from "@/src/profile-catalog";
import { useColors } from "@/src/use-colors";
import { useWallPrefetch } from "@/src/use-wall-prefetch";
import {
  parseWalletCurrency,
  walletCents,
  type WalletBalances,
} from "@/src/wallet";
import { friendlyError } from "@/src/errors";
import { useWorkAccount } from "@/src/work-account";
import { myShopsQuery } from "@/src/my-shops";

type ProfileUser = {
  id?: string;
  name: string;
  email: string;
  phone: string | null;
  image: string | null;
};

type ShopRow = ShopPickerShop & {
  slug: string;
  logoUrl?: string | null;
  description?: string | null;
  followersCount?: number;
  owner?: { id?: string; name?: string | null } | null;
};

const PROFILE_SHOP_KEY = "profile.catalogShopId";
const PROFILE_VIEW_KEY = "profile.catalogView";
const CATALOG_PAGE = 24;

function handleOf(user?: ProfileUser | null) {
  const phone = user?.phone?.replace(/\D/g, "") ?? "";
  if (phone.length >= 4) return `@user${phone.slice(-6)}`;
  const mail = user?.email?.split("@")[0]?.replace(/[^a-zA-Z0-9]/g, "") ?? "";
  if (mail) return `@${mail.slice(0, 16).toLowerCase()}`;
  return "@kuetushop";
}

/**
 * Profil du compte connecté. Livreur ou partenaire de livraison : seulement
 * son espace de travail. Les autres : le catalogue. `tab` : accueil d'un
 * partenaire, dans la barre du bas.
 */
export function ProfileScreen({ tab }: { tab?: boolean } = {}) {
  const { work, loading } = useWorkAccount();
  const [settingsOpen, setSettingsOpen] = useState(false);
  if (loading) {
    return (
      <ScreenState>
        <Loading />
      </ScreenState>
    );
  }
  if (!work?.role) return <CatalogProfile />;
  const openSettings = () => setSettingsOpen(true);
  return (
    <View style={styles.root}>
      {/* L'espace reste monté sous les réglages : le suivi GPS continue. */}
      <View
        style={styles.root}
        accessibilityElementsHidden={settingsOpen}
        importantForAccessibility={settingsOpen ? "no-hide-descendants" : "auto"}
      >
        {work.role === "courier" ? (
          <CourierScreen onSettings={openSettings} />
        ) : (
          <PartnerSpaceScreen onSettings={openSettings} tab={tab} />
        )}
      </View>
      {settingsOpen ? (
        <View style={StyleSheet.absoluteFill}>
          <ProfileSettingsPane onBack={() => setSettingsOpen(false)} tab={tab} />
        </View>
      ) : null}
    </View>
  );
}

/**
 * Profil catalogue (type TikTok) — catalogues boutique / membre connecté.
 * ⚙ en haut à droite ouvre les paramètres (dont la déconnexion).
 */
function CatalogProfile() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const width = useLargeurPage();
  const queryClient = useQueryClient();
  const { token, allowed } = useRequireSession();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [shopId, setShopId] = useState(() => kvGet(PROFILE_SHOP_KEY) ?? "");
  const [view, setView] = useState<CatalogView>(() =>
    kvGet(PROFILE_VIEW_KEY) === "list" ? "list" : "grid",
  );
  const [filter, setFilter] = useState<CatalogFilter>("all");
  const [sort, setSort] = useState<CatalogSort>("recent");
  const [refreshing, setRefreshing] = useState(false);
  /** Vendeur : le catalogue d'abord, les commandes à un toucher. */
  const [pane, setPane] = useState<"catalogue" | "orders">("catalogue");

  const gap = 2;
  const cols = 3;
  const cell = Math.floor((width - gap * (cols - 1)) / cols);
  const cellH = Math.round(cell * (16 / 9));

  const profile = useQuery({
    queryKey: ["profile", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<{ user?: ProfileUser }>("/api/profile"),
  });
  const wallet = useQuery({
    queryKey: ["wallet", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () =>
      api<{ wallet?: WalletBalances; displayCurrency?: string }>("/api/wallet"),
  });
  const shopsQ = useQuery({
    queryKey: ["seller-shops", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: async () => {
      const mine = await queryClient.fetchQuery(
        myShopsQuery<{ shops?: ShopRow[]; isPlatformOwner?: boolean }>(token),
      );
      let isOwner = Boolean(mine.isPlatformOwner);
      try {
        const org = await api<{ isOwner?: boolean }>("/api/org/members");
        isOwner = isOwner || Boolean(org.isOwner);
      } catch {
        /* pas d’org */
      }
      return { shops: mine.shops ?? [], isOwner };
    },
  });

  const shops = useMemo(() => shopsQ.data?.shops ?? [], [shopsQ.data?.shops]);
  const isOwner = Boolean(shopsQ.data?.isOwner);

  useEffect(() => {
    if (!shopsQ.isSuccess || !shops.length) return;
    const valid = shopId ? shops.some((shop) => shop.id === shopId) : false;
    if (valid) return;
    const next = isOwner ? "" : (shops[0]?.id ?? "");
    if (next === shopId) return;
    const timer = setTimeout(() => {
      setShopId(next);
      kvSet(PROFILE_SHOP_KEY, next);
    }, 0);
    return () => clearTimeout(timer);
  }, [shops, shopsQ.isSuccess, isOwner, shopId]);

  const selectedShop = useMemo(
    () => shops.find((shop) => shop.id === shopId) ?? null,
    [shops, shopId],
  );
  const seller = shops.length > 0;
  const showOrders = seller && pane === "orders";
  // Même cache que « Commandes boutique » : le compteur de l'onglet est à jour.
  const shopOrders = useShopOrders(shopId, seller);
  const openOrders = openOrderCount(shopOrders.data?.orders);

  // Tout le catalogue, page par page (avant : 24 articles max, le reste
  // n'apparaissait jamais).
  const catalogQ = useInfiniteQuery({
    queryKey: ["profile-catalog", token ?? "guest", shopId || "all", filter, sort],
    enabled: Boolean(token),
    placeholderData: keepPreviousData,
    initialPageParam: "",
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({
        mine: "1",
        limit: String(CATALOG_PAGE),
        filter,
        sort,
      });
      if (shopId) params.set("shopId", shopId);
      if (pageParam) params.set("cursor", pageParam);
      return api<{
        products?: CatalogProduct[];
        likesTotal?: number;
        stats?: { likes: number; shops: number; followers: number };
        counts?: Record<CatalogFilter, number>;
        nextCursor?: string | null;
      }>(`/api/products?${params.toString()}`);
    },
    getNextPageParam: (last) => last.nextCursor || undefined,
  });

  const user = profile.data?.user;
  const products = useMemo(() => {
    const seen = new Set<string>();
    const rows: CatalogProduct[] = [];
    for (const page of catalogQ.data?.pages ?? []) {
      for (const p of page.products ?? []) {
        if (p.status === "HIDDEN" || p.status === "DRAFT" || seen.has(p.id))
          continue;
        seen.add(p.id);
        rows.push(p);
      }
    }
    return rows;
  }, [catalogQ.data?.pages]);
  // Filtre et tri appliqués côté serveur : on ne charge que la page
  // visible, la suite arrive au défilement (onEndReached).
  const visible = products;
  const firstPage = catalogQ.data?.pages[0];
  const counts = firstPage?.counts ?? null;
  const switching = catalogQ.isPlaceholderData;
  // Live : réservé au propriétaire d'une boutique (même règle que le serveur).
  // L'admin Kuetu Shop voit toutes les boutiques, mais n'en a pas forcément une.
  const ownShops = user?.id
    ? shops.filter((shop) => shop.owner?.id === user.id)
    : [];
  const liveShop =
    ownShops.find((shop) => shop.id === shopId) ?? ownShops[0] ?? null;
  const displayName =
    selectedShop?.name || user?.name || shops[0]?.name || "Utilisateur";
  const displayImage =
    user?.image ?? selectedShop?.logoUrl ?? shops[0]?.logoUrl ?? null;
  const shopBio = selectedShop?.description?.trim() || null;
  // Seulement la vraie description de la boutique choisie (pas de texte
  // de remplissage ni la description d'une autre boutique).
  const bio = shopBio;
  // Miniature à la taille de la case (ou de la vignette en liste) + les
  // suivantes préchargées dans le sens du défilement.
  const cellCover = (item: CatalogProduct) =>
    thumbUrl(stillOf(item.images ?? []), view === "grid" ? cell : LIST_THUMB);
  const prefetchVisible = useWallPrefetch(
    visible,
    cellCover,
    view === "grid" ? 9 : 6,
  );
  const onViewableItems = useCallback(
    ({
      viewableItems,
    }: {
      viewableItems: { index?: number | null; isViewable: boolean }[];
    }) => prefetchVisible(viewableItems),
    [prefetchVisible],
  );
  const handle = handleOf(user);
  const followers = firstPage?.stats?.followers ?? 0;
  // Total serveur (tout le catalogue) ; repli sur la page chargée.
  const likes =
    firstPage?.stats?.likes ??
    firstPage?.likesTotal ??
    products.reduce((sum, p) => sum + (p.likesCount ?? 0), 0);
  const boutiquesCount =
    firstPage?.stats?.shops ?? (shopId ? 1 : shops.length);
  const currency = parseWalletCurrency(
    wallet.data?.displayCurrency ?? wallet.data?.wallet?.currency,
  );
  const budget = walletCents(wallet.data?.wallet, currency);

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  useBackLevel(selectMode, exitSelect);
  function exitSelect() {
    setSelectMode(false);
    setSelectedIds(new Set());
  }

  function onShopChange(id: string) {
    setShopId(id);
    kvSet(PROFILE_SHOP_KEY, id);
    exitSelect();
  }

  function changeView(next: CatalogView) {
    setView(next);
    kvSet(PROFILE_VIEW_KEY, next);
  }

  function openShop() {
    const slug = selectedShop?.slug || shops[0]?.slug;
    router.push(slug ? (`/shop/${slug}` as Href) : ("/shops" as Href));
  }

  function openProduct(id: string) {
    router.push({ pathname: "/product/[id]", params: { id } });
  }

  function startSelect(id: string) {
    setSelectMode(true);
    setSelectedIds(new Set([id]));
  }

  async function pullRefresh() {
    setRefreshing(true);
    try {
      await (showOrders ? shopOrders.refetch() : catalogQ.refetch());
    } finally {
      setRefreshing(false);
    }
  }

  async function refreshCatalog() {
    await queryClient.invalidateQueries({ queryKey: ["profile-catalog"] });
    await queryClient.invalidateQueries({ queryKey: ["seller-products"] });
  }

  async function removeSelected() {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    setBusy(true);
    try {
      let hard = 0;
      let soft = 0;
      for (const id of ids) {
        const item = products.find((p) => p.id === id);
        if (!item) continue;
        // canDelete=true → pas de paiement → suppression définitive.
        // sinon → retrait boutique (HIDDEN) pour garder les traces de paiement.
        if (item.canDelete) {
          await api(`/api/products/${id}`, { method: "DELETE" });
          hard += 1;
        } else {
          await api(`/api/products/${id}`, {
            method: "PATCH",
            body: JSON.stringify({ status: "HIDDEN" }),
          });
          soft += 1;
        }
      }
      const parts: string[] = [];
      if (hard) parts.push(`${hard} supprimé(s)`);
      if (soft) parts.push(`${soft} retiré(s) du Business`);
      showToast(parts.join(" · ") || "Catalogue mis à jour", "success");
      exitSelect();
      await refreshCatalog();
    } catch (cause) {
      showToast(
        cause instanceof Error
          ? friendlyError(cause)
          : "Suppression impossible",
        "error",
      );
    } finally {
      setBusy(false);
      setConfirmDelete(false);
    }
  }

  function editSelected() {
    const ids = Array.from(selectedIds);
    if (ids.length !== 1) {
      showToast("Sélectionne un seul article pour modifier", "info");
      return;
    }
    const id = ids[0]!;
    exitSelect();
    router.push({ pathname: "/seller/products", params: { edit: id } });
  }

  // Vendeur : sur toute la largeur, pour que LIVE reste à côté de « J'aime ».
  const stats = (
    <View style={[styles.stats, liveShop && styles.statsWide]}>
      <View style={styles.stat}>
        <Text style={[styles.statN, { color: c.text }]}>
          {compactCount(boutiquesCount)}
        </Text>
        <Text style={[styles.statL, { color: c.textMuted }]}>
          Business
        </Text>
      </View>
      <View style={styles.stat}>
        <Text style={[styles.statN, { color: c.text }]}>
          {catalogQ.isLoading
            ? "…"
            : compactCount(followers)}
        </Text>
        <Text style={[styles.statL, { color: c.textMuted }]}>
          Followers
        </Text>
      </View>
      <View style={styles.stat}>
        <Text style={[styles.statN, { color: c.text }]}>
          {catalogQ.isLoading
            ? "…"
            : compactCount(likes)}
        </Text>
        <Text style={[styles.statL, { color: c.textMuted }]}>
          J{"'"}aime
        </Text>
      </View>
      {liveShop && user?.id ? (
        <ProfileLiveButton userId={user.id} shop={liveShop} />
      ) : null}
    </View>
  );

  if (settingsOpen) {
    return <ProfileSettingsPane onBack={() => setSettingsOpen(false)} />;
  }

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <View
        style={[
          styles.topBar,
          { paddingTop: insets.top + 6, borderBottomColor: HAIRLINE },
        ]}
      >
        <IconBackButton color={c.text} />
        <View style={styles.topActions}>
          {token ? (
            <View style={styles.rail}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Paramètres"
                hitSlop={6}
                style={[
                  styles.railBtn,
                  {
                    borderColor: HAIRLINE,
                    backgroundColor: c.card,
                  },
                ]}
                onPress={() => setSettingsOpen(true)}
              >
                <Ionicons name="settings-outline" size={20} color={c.text} />
              </Pressable>
            </View>
          ) : null}
        </View>
      </View>

      {!allowed ? (
        <View style={styles.center}>
          <ActivityIndicator color={c.primary} />
        </View>
      ) : (
        <FlatList
          // numColumns ne peut pas changer à la volée : une liste par vue.
          key={view}
          data={showOrders ? [] : visible}
          keyExtractor={(item) => item.id}
          numColumns={view === "grid" ? cols : 1}
          onViewableItemsChanged={onViewableItems}
          windowSize={7}
          columnWrapperStyle={view === "grid" ? { gap } : undefined}
          onEndReachedThreshold={1.5}
          onEndReached={() => {
            if (!showOrders && catalogQ.hasNextPage && !catalogQ.isFetchingNextPage) {
              void catalogQ.fetchNextPage();
            }
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void pullRefresh()}
              tintColor={c.textMuted}
            />
          }
          ListFooterComponent={
            catalogQ.isFetchingNextPage ? (
              <ActivityIndicator
                color={c.emerald}
                style={{ marginVertical: 20 }}
              />
            ) : undefined
          }
          contentContainerStyle={{
            paddingBottom: insets.bottom + 88,
          }}
          ListHeaderComponent={
            <View style={styles.header}>
              <View style={styles.identity}>
                <View style={styles.identityText}>
                  <Text
                    style={[styles.name, { color: c.text }]}
                    numberOfLines={1}
                  >
                    {displayName}
                  </Text>
                  <Text style={[styles.handle, { color: c.textMuted }]}>
                    {handle}
                  </Text>
                  {liveShop ? null : stats}
                </View>
                <Pressable
                  onPress={() => setSettingsOpen(true)}
                  accessibilityLabel="Photo de profil"
                >
                  {displayImage ? (
                    <Image
                      source={{ uri: mediaUrl(displayImage) ?? displayImage }}
                      style={[styles.avatar, liveShop && styles.avatarSmall]}
                      contentFit="cover"
                    />
                  ) : (
                    <LinearGradient
                      colors={[BRAND.orange, BRAND.green]}
                      style={[styles.avatar, liveShop && styles.avatarSmall]}
                    >
                      <Text style={styles.letter}>
                        {displayName.slice(0, 1).toUpperCase()}
                      </Text>
                    </LinearGradient>
                  )}
                </Pressable>
              </View>
              {liveShop ? stats : null}

              {bio ? (
                <Text style={[styles.bio, { color: c.text }]} numberOfLines={3}>
                  {bio}
                </Text>
              ) : null}

              <Pressable
                onPress={() => router.push("/wallet" as Href)}
                style={[
                  styles.budget,
                  {
                    backgroundColor: `${c.emerald}18`,
                    borderColor: `${c.emerald}44`,
                  },
                ]}
              >
                <View>
                  <Text style={[styles.budgetLabel, { color: c.textMuted }]}>
                    Budget des achats
                  </Text>
                  <Text style={[styles.budgetValue, { color: c.emerald }]}>
                    {formatMoney(budget, currency)}
                  </Text>
                </View>
                <Ionicons name="wallet-outline" size={22} color={c.emerald} />
              </Pressable>

              {seller ? (
                <View style={styles.shopBlock}>
                  <ShopPicker
                    shops={shops}
                    value={shopId}
                    onChange={onShopChange}
                    placeholder="Business connecté"
                    allLabel={isOwner ? "Tous les Business" : undefined}
                  />
                  <Pressable
                    onPress={() => router.push("/shops/new" as Href)}
                    style={styles.shopAdd}
                    accessibilityRole="button"
                    hitSlop={6}
                  >
                    <Ionicons name="add-circle" size={18} color={c.primary} />
                    <Text style={[styles.shopAddText, { color: c.primary }]}>
                      Ajouter un autre Business
                    </Text>
                  </Pressable>
                  <View
                    style={[styles.paneTabs, { backgroundColor: c.card, borderColor: HAIRLINE }]}
                    accessibilityRole="tablist"
                  >
                    {(
                      [
                        { key: "catalogue", label: "Catalogue", icon: "grid-outline" },
                        {
                          key: "orders",
                          label: openOrders ? `Commandes · ${openOrders}` : "Commandes",
                          icon: "receipt-outline",
                        },
                      ] as const
                    ).map((tab) => {
                      const on = pane === tab.key;
                      return (
                        <Pressable
                          key={tab.key}
                          onPress={() => {
                            setPane(tab.key);
                            exitSelect();
                          }}
                          accessibilityRole="tab"
                          accessibilityState={{ selected: on }}
                          style={[styles.paneTab, on && { backgroundColor: c.primary }]}
                        >
                          <Ionicons
                            name={tab.icon}
                            size={16}
                            color={on ? c.primaryForeground : c.textMuted}
                          />
                          <Text
                            style={[
                              styles.paneTabText,
                              { color: on ? c.primaryForeground : c.textMuted },
                            ]}
                            numberOfLines={1}
                          >
                            {tab.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              {showOrders ? null : (
              <CatalogToolbar
                c={c}
                total={
                  catalogQ.isLoading
                    ? "Chargement…"
                    : counts
                      ? `${compactCount(counts.all)} article${counts.all > 1 ? "s" : ""}`
                      : `${products.length}${catalogQ.hasNextPage ? "+" : ""} articles`
                }
                counts={counts}
                filter={filter}
                onFilter={setFilter}
                sort={sort}
                onSort={setSort}
                view={view}
                onView={changeView}
                onOpenShop={openShop}
              />
              )}
            </View>
          }
          ListEmptyComponent={
            showOrders ? (
              <ShopOrdersPanel shopId={shopId} multiShop={!shopId && shops.length > 1} />
            ) : catalogQ.isLoading ? (
              <ProductGridSkeleton
                columns={3}
                rows={2}
                gap={4}
                aspect={1.3}
                style={{ marginTop: 12 }}
              />
            ) : switching ? (
              <View style={styles.empty}>
                <ActivityIndicator color={c.emerald} />
              </View>
            ) : filter !== "all" ? (
              <View style={styles.empty}>
                <Ionicons name="filter-outline" size={28} color={c.textMuted} />
                <Text style={[styles.emptyTitle, { color: c.text }]}>
                  Aucun article pour ce filtre
                </Text>
                <Pressable
                  style={[styles.publishCta, { backgroundColor: c.card }]}
                  onPress={() => setFilter("all")}
                >
                  <Text style={[styles.publishCtaText, { color: c.text }]}>
                    Voir tout le catalogue
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.empty}>
                <Text style={[styles.emptyTitle, { color: c.text }]}>
                  Aucun article
                </Text>
                <Text style={[styles.emptyText, { color: c.textMuted }]}>
                  Publie un article pour remplir ton catalogue.
                </Text>
                <Pressable
                  style={[styles.publishCta, { backgroundColor: c.primary }]}
                  onPress={() =>
                    router.push({
                      pathname: "/(tabs)/publish",
                      params: { mode: "sell" },
                    })
                  }
                >
                  <Text
                    style={[
                      styles.publishCtaText,
                      { color: c.primaryForeground },
                    ]}
                  >
                    Publier un article
                  </Text>
                </Pressable>
              </View>
            )
          }
          renderItem={({ item }) => {
            // stillOf : photo, sinon la vignette .jpg de la vidéo (coverOf
            // renvoyait le fichier vidéo → case noire).
            const cover = cellCover(item);
            if (view === "list") {
              return (
                <CatalogListRow
                  item={item}
                  cover={cover}
                  c={c}
                  selectMode={selectMode}
                  selected={selectedIds.has(item.id)}
                  onPress={() =>
                    selectMode ? toggleSelect(item.id) : openProduct(item.id)
                  }
                  onLongPress={() => startSelect(item.id)}
                  onEdit={() =>
                    router.push({
                      pathname: "/seller/products",
                      params: { edit: item.id },
                    })
                  }
                />
              );
            }
            const hasVideo = (item.images ?? []).some((url) => isVideoUrl(url));
            const selected = selectedIds.has(item.id);
            const soldOut =
              item.status === "SOLD" ||
              (typeof item.quantity === "number" && item.quantity <= 0);
            const promo =
              item.promoPercent && item.promoPercent > 0
                ? item.promoPercent
                : null;
            const flag = soldOut
              ? {
                  label: item.status === "SOLD" ? "Vendu" : "Rupture",
                  bg: "rgba(0,0,0,0.72)",
                }
              : promo
                ? { label: `-${promo}%`, bg: BRAND.orange }
                : isLow(item)
                  ? { label: `Plus que ${item.quantity}`, bg: "#B25E00" }
                  : null;
            return (
              <Pressable
                onPress={() =>
                  selectMode ? toggleSelect(item.id) : openProduct(item.id)
                }
                onLongPress={() => startSelect(item.id)}
                accessibilityLabel={`${item.title}, ${formatMoney(item.priceCents, item.currency)}, ${compactCount(item.likesCount ?? 0)} j'aime`}
                style={[
                  styles.cell,
                  { width: cell, height: cellH, marginBottom: gap },
                  selected && styles.cellSelected,
                ]}
              >
                {cover ? (
                  <ProductWallImage
                    uri={cover}
                    style={StyleSheet.absoluteFill}
                    recyclingKey={`profile-${item.id}`}
                  />
                ) : (
                  <View style={[StyleSheet.absoluteFill, styles.cellEmpty]}>
                    <Ionicons
                      name="image-outline"
                      size={26}
                      color="rgba(255,255,255,0.35)"
                    />
                  </View>
                )}
                {soldOut ? <View style={styles.cellDim} /> : null}
                <LinearGradient
                  colors={["rgba(0,0,0,0.35)", "transparent"]}
                  style={styles.cellShadeTop}
                />
                <LinearGradient
                  colors={["transparent", "rgba(0,0,0,0.82)"]}
                  style={styles.cellShade}
                />
                <View style={styles.cellTop}>
                  {flag ? (
                    <View style={[styles.flag, { backgroundColor: flag.bg }]}>
                      <Text style={styles.flagText}>{flag.label}</Text>
                    </View>
                  ) : (
                    <View />
                  )}
                  {hasVideo && !selectMode ? (
                    <Ionicons
                      name="videocam"
                      size={14}
                      color="#fff"
                      style={styles.cellIcon}
                    />
                  ) : null}
                </View>
                <View style={styles.cellFoot}>
                  <Text style={styles.price} numberOfLines={1}>
                    {formatMoney(item.priceCents, item.currency)}
                  </Text>
                  <View style={styles.metaRow}>
                    <View style={styles.meta}>
                      <Ionicons name="heart" size={11} color="#fff" />
                      <Text style={styles.metaText}>
                        {compactCount(item.likesCount ?? 0)}
                      </Text>
                    </View>
                    <View style={styles.meta}>
                      <Ionicons name="eye" size={11} color="#fff" />
                      <Text style={styles.metaText}>
                        {compactCount(item.viewsCount ?? 0)}
                      </Text>
                    </View>
                  </View>
                </View>
                {selectMode ? (
                  <View
                    style={[
                      styles.check,
                      selected && {
                        backgroundColor: BRAND.orange,
                        borderColor: BRAND.orange,
                      },
                    ]}
                  >
                    {selected ? (
                      <Ionicons name="checkmark" size={14} color="#000" />
                    ) : null}
                  </View>
                ) : null}
              </Pressable>
            );
          }}
        />
      )}

      {selectMode ? (
        <View
          style={[
            styles.selectBar,
            {
              paddingBottom: Math.max(insets.bottom, 12),
              backgroundColor: c.sheet,
              borderTopColor: HAIRLINE,
            },
          ]}
        >
          <Pressable onPress={exitSelect} hitSlop={8}>
            <Text style={{ color: c.textMuted, fontWeight: "700" }}>
              Annuler
            </Text>
          </Pressable>
          <Text style={{ color: c.text, fontWeight: "800" }}>
            {selectedIds.size} sélectionné{selectedIds.size > 1 ? "s" : ""}
          </Text>
          <View style={styles.selectActions}>
            <Pressable
              disabled={busy || selectedIds.size !== 1}
              onPress={editSelected}
              style={[
                styles.selectBtn,
                { opacity: selectedIds.size === 1 ? 1 : 0.4 },
              ]}
            >
              <Ionicons name="pencil" size={18} color={c.text} />
              <Text style={{ color: c.text, fontWeight: "700", fontSize: 12 }}>
                Modifier
              </Text>
            </Pressable>
            <Pressable
              disabled={busy || selectedIds.size === 0}
              onPress={() => setConfirmDelete(true)}
              style={[
                styles.selectBtn,
                { opacity: selectedIds.size ? 1 : 0.4 },
              ]}
            >
              <Ionicons name="trash-outline" size={18} color="#FF453A" />
              <Text
                style={{ color: "#FF453A", fontWeight: "700", fontSize: 12 }}
              >
                Supprimer
              </Text>
            </Pressable>
          </View>
        </View>
      ) : products.length > 0 && !showOrders ? (
        <Pressable
          style={[
            styles.fabSelect,
            {
              bottom: insets.bottom + 16,
              backgroundColor: c.card,
              borderColor: HAIRLINE,
            },
          ]}
          onPress={() => setSelectMode(true)}
          accessibilityLabel="Sélectionner des articles"
        >
          <Ionicons name="checkbox-outline" size={20} color={c.text} />
        </Pressable>
      ) : null}

      <ConfirmDialog
        open={confirmDelete}
        title="Supprimer la sélection ?"
        message="Sans paiement : suppression définitive. Avec paiement : retrait du Business uniquement (traces conservées)."
        confirmLabel={busy ? "…" : "Confirmer"}
        cancelLabel="Annuler"
        destructive
        busy={busy}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void removeSelected()}
      />

    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  topActions: { alignItems: "flex-end" },
  rail: { gap: 8, alignItems: "center" },
  railBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: { paddingHorizontal: 16, paddingBottom: 8, gap: 12 },
  identity: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    paddingTop: 4,
  },
  identityText: { flex: 1, gap: 4 },
  name: { fontSize: 22, fontWeight: "800" },
  handle: { fontSize: 14, fontWeight: "600" },
  stats: { flexDirection: "row", gap: 18, marginTop: 10 },
  /** Vendeur, sous l'avatar : passe à la ligne si le texte est agrandi. */
  statsWide: { marginTop: 0, rowGap: 8, flexWrap: "wrap" },
  stat: { gap: 2 },
  statN: { fontSize: 17, fontWeight: "800" },
  statL: { fontSize: 12, fontWeight: "600" },
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarSmall: { width: 72, height: 72, borderRadius: 36 },
  letter: { color: "#fff", fontSize: 32, fontWeight: "800" },
  bio: { fontSize: 14, lineHeight: 20 },
  shopBlock: { gap: 10 },
  shopAdd: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    minHeight: 32,
  },
  shopAddText: { fontSize: 14, fontWeight: "800" },
  paneTabs: {
    flexDirection: "row",
    borderRadius: 14,
    borderWidth: 1,
    padding: 3,
    gap: 3,
  },
  paneTab: {
    flex: 1,
    minHeight: 42,
    borderRadius: 11,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  paneTabText: { fontSize: 14, fontWeight: "800" },
  budget: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  budgetLabel: { fontSize: 12, fontWeight: "700" },
  budgetValue: { fontSize: 22, fontWeight: "800", marginTop: 2 },
  tabs: {
    flexDirection: "row",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: HAIRLINE,
    marginTop: 4,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 10,
  },
  tabOn: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 2,
  },
  cell: { overflow: "hidden", backgroundColor: "#111", borderRadius: 4 },
  cellSelected: { borderWidth: 2, borderColor: BRAND.orange },
  cellEmpty: {
    backgroundColor: "#1a1a1a",
    alignItems: "center",
    justifyContent: "center",
  },
  cellDim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  cellShadeTop: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    height: 40,
  },
  cellShade: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: "42%",
  },
  cellTop: {
    position: "absolute",
    top: 6,
    left: 6,
    right: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  cellIcon: {
    textShadowColor: "rgba(0,0,0,0.6)",
    textShadowRadius: 3,
  },
  flag: {
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  flagText: { color: "#fff", fontSize: 10, fontWeight: "900" },
  cellFoot: {
    position: "absolute",
    left: 6,
    right: 6,
    bottom: 6,
    gap: 3,
  },
  price: { color: "#fff", fontSize: 13, fontWeight: "900" },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  meta: { flexDirection: "row", alignItems: "center", gap: 3 },
  metaText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  check: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: "#fff",
    backgroundColor: "rgba(0,0,0,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  empty: {
    paddingHorizontal: 24,
    paddingTop: 40,
    alignItems: "center",
    gap: 10,
  },
  emptyTitle: { fontSize: 18, fontWeight: "800" },
  emptyText: { textAlign: "center", lineHeight: 20 },
  publishCta: {
    marginTop: 8,
    borderRadius: 999,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  publishCtaText: { fontWeight: "800" },
  selectBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  selectActions: { flexDirection: "row", gap: 14 },
  selectBtn: { alignItems: "center", gap: 2 },
  fabSelect: {
    position: "absolute",
    right: 16,
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
