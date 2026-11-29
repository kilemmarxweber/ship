import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router, type Href } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
    ActivityIndicator,
    FlatList,
    Modal,
    Pressable,
    StyleSheet,
    Text,
    useWindowDimensions,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ProductWallImage } from "@/components/media/ProductWallImage";
import { ProfileSettingsPane } from "@/components/profile/ProfileSettingsPane";
import {
    ShopPicker,
    type ShopPickerShop,
} from "@/components/profile/ShopPicker";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { api, mediaUrl } from "@/src/api";
import { compactCount, formatMoney } from "@/src/format";
import { coverOf } from "@/src/media";
import { kvGet, kvSet } from "@/src/offline/db";
import { useRequireSession } from "@/src/require-session";
import { useSession } from "@/src/session";
import { BRAND, HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import type { Product } from "@/src/types";
import { useColors } from "@/src/use-colors";
import {
    parseWalletCurrency,
    walletCents,
    type WalletBalances,
} from "@/src/wallet";

type ProfileUser = {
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
};

type CatalogProduct = Product & {
  location?: string | null;
};

const PROFILE_SHOP_KEY = "profile.catalogShopId";

function handleOf(user?: ProfileUser | null) {
  const phone = user?.phone?.replace(/\D/g, "") ?? "";
  if (phone.length >= 4) return `@user${phone.slice(-6)}`;
  const mail = user?.email?.split("@")[0]?.replace(/[^a-zA-Z0-9]/g, "") ?? "";
  if (mail) return `@${mail.slice(0, 16).toLowerCase()}`;
  return "@shipshop";
}

/**
 * Profil catalogue (type TikTok) — catalogues boutique / membre connecté.
 * ⚙ sous logout ouvre les paramètres existants.
 */
export function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const { width } = useWindowDimensions();
  const queryClient = useQueryClient();
  const { token, allowed } = useRequireSession();
  const logout = useSession((state) => state.logout);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [shopId, setShopId] = useState(() => kvGet(PROFILE_SHOP_KEY) ?? "");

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
      const mine = await api<{
        shops?: ShopRow[];
        isPlatformOwner?: boolean;
      }>("/api/shops?mine=1");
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

  const catalogQ = useQuery({
    queryKey: ["profile-catalog", token ?? "guest", shopId || "all"],
    enabled: Boolean(token),
    queryFn: () => {
      const params = new URLSearchParams({ mine: "1" });
      if (shopId) params.set("shopId", shopId);
      return api<{ products?: CatalogProduct[] }>(
        `/api/products?${params.toString()}`,
      );
    },
  });

  /** Followers réels via détail boutique (1 shop ou toutes si owner). */
  const followersQ = useQuery({
    queryKey: [
      "profile-followers",
      token ?? "guest",
      shopId || "all",
      shops.map((s) => s.slug).join("|"),
    ],
    enabled: Boolean(token && shops.length),
    staleTime: 30_000,
    queryFn: async () => {
      const targets = shopId
        ? shops.filter((shop) => shop.id === shopId)
        : isOwner
          ? shops
          : shops.slice(0, 1);
      const counts = await Promise.all(
        targets.slice(0, 100).map(async (shop) => {
          try {
            const data = await api<{
              shop?: { followersCount?: number; description?: string | null };
            }>(`/api/shops/${encodeURIComponent(shop.slug)}`);
            return {
              id: shop.id,
              followers: data.shop?.followersCount ?? shop.followersCount ?? 0,
              description: data.shop?.description ?? shop.description ?? null,
            };
          } catch {
            return {
              id: shop.id,
              followers: shop.followersCount ?? 0,
              description: shop.description ?? null,
            };
          }
        }),
      );
      return {
        followers: counts.reduce((sum, row) => sum + row.followers, 0),
        descriptions: counts,
      };
    },
  });

  const user = profile.data?.user;
  const products = useMemo(
    () =>
      (catalogQ.data?.products ?? []).filter(
        (p) => p.status !== "HIDDEN" && p.status !== "DRAFT",
      ),
    [catalogQ.data?.products],
  );
  const displayName =
    selectedShop?.name || user?.name || shops[0]?.name || "Utilisateur";
  const displayImage =
    user?.image ?? selectedShop?.logoUrl ?? shops[0]?.logoUrl ?? null;
  const shopBio =
    followersQ.data?.descriptions
      ?.find((row) =>
        selectedShop ? row.id === selectedShop.id : Boolean(row.description),
      )
      ?.description?.trim() ||
    selectedShop?.description?.trim() ||
    shops.map((s) => s.description?.trim()).find(Boolean) ||
    null;
  const bio =
    shopBio ||
    (selectedShop
      ? `Boutique ${selectedShop.name}`
      : isOwner
        ? "Toutes les boutiques"
        : "Mon catalogue ShipShop");
  const handle = handleOf(user);
  const followers = followersQ.data?.followers ?? 0;
  const likes = products.reduce((sum, p) => sum + (p.likesCount ?? 0), 0);
  const boutiquesCount = shopId ? 1 : shops.length;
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

  function exitSelect() {
    setSelectMode(false);
    setSelectedIds(new Set());
  }

  function onShopChange(id: string) {
    setShopId(id);
    kvSet(PROFILE_SHOP_KEY, id);
    exitSelect();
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
      if (soft) parts.push(`${soft} retiré(s) de la boutique`);
      showToast(parts.join(" · ") || "Catalogue mis à jour", "success");
      exitSelect();
      await refreshCatalog();
    } catch (cause) {
      showToast(
        cause instanceof Error ? cause.message : "Suppression impossible",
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
                accessibilityLabel="Se déconnecter"
                hitSlop={6}
                style={[
                  styles.railBtn,
                  {
                    borderColor: `${c.primary}73`,
                    backgroundColor: `${c.primary}26`,
                  },
                ]}
                onPress={() => setLogoutOpen(true)}
              >
                <Ionicons name="log-out-outline" size={20} color={c.primary} />
              </Pressable>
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
          data={products}
          keyExtractor={(item) => item.id}
          numColumns={cols}
          columnWrapperStyle={{ gap }}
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
                  <View style={styles.stats}>
                    <View style={styles.stat}>
                      <Text style={[styles.statN, { color: c.text }]}>
                        {compactCount(boutiquesCount)}
                      </Text>
                      <Text style={[styles.statL, { color: c.textMuted }]}>
                        Boutique{boutiquesCount > 1 ? "s" : ""}
                      </Text>
                    </View>
                    <View style={styles.stat}>
                      <Text style={[styles.statN, { color: c.text }]}>
                        {followersQ.isFetching && followers === 0
                          ? "…"
                          : compactCount(followers)}
                      </Text>
                      <Text style={[styles.statL, { color: c.textMuted }]}>
                        Followers
                      </Text>
                    </View>
                    <View style={styles.stat}>
                      <Text style={[styles.statN, { color: c.text }]}>
                        {catalogQ.isFetching && likes === 0
                          ? "…"
                          : compactCount(likes)}
                      </Text>
                      <Text style={[styles.statL, { color: c.textMuted }]}>
                        J{"'"}aime
                      </Text>
                    </View>
                  </View>
                </View>
                <Pressable
                  onPress={() => setSettingsOpen(true)}
                  accessibilityLabel="Photo de profil"
                >
                  {displayImage ? (
                    <Image
                      source={{ uri: mediaUrl(displayImage) ?? displayImage }}
                      style={styles.avatar}
                      contentFit="cover"
                    />
                  ) : (
                    <LinearGradient
                      colors={[BRAND.orange, BRAND.green]}
                      style={styles.avatar}
                    >
                      <Text style={styles.letter}>
                        {displayName.slice(0, 1).toUpperCase()}
                      </Text>
                    </LinearGradient>
                  )}
                </Pressable>
              </View>

              <Text style={[styles.bio, { color: c.text }]}>{bio}</Text>

              {shops.length > 0 ? (
                <ShopPicker
                  shops={shops}
                  value={shopId}
                  onChange={onShopChange}
                  placeholder="Boutique connectée"
                  allLabel={isOwner ? "Toutes les boutiques" : undefined}
                />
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

              <View style={styles.tabs}>
                <View style={[styles.tabOn, { borderBottomColor: c.text }]}>
                  <Ionicons name="grid-outline" size={20} color={c.text} />
                </View>
                <Pressable
                  style={styles.tab}
                  onPress={() =>
                    router.push(
                      selectedShop?.slug || shops[0]?.slug
                        ? (`/shop/${selectedShop?.slug || shops[0]?.slug}` as Href)
                        : ("/shops" as Href),
                    )
                  }
                  accessibilityLabel="Voir la boutique"
                >
                  <Ionicons
                    name="storefront-outline"
                    size={20}
                    color={c.textMuted}
                  />
                </Pressable>
              </View>
            </View>
          }
          ListEmptyComponent={
            catalogQ.isLoading ? (
              <ActivityIndicator color={c.emerald} style={{ marginTop: 32 }} />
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
          renderItem={({ item, index }) => {
            const cover = coverOf(item.images ?? []);
            const selected = selectedIds.has(item.id);
            const views = item.viewsCount ?? item.likesCount ?? 0;
            return (
              <Pressable
                onPress={() => {
                  if (selectMode) {
                    toggleSelect(item.id);
                    return;
                  }
                  router.push({
                    pathname: "/product/[id]",
                    params: { id: item.id },
                  });
                }}
                onLongPress={() => {
                  setSelectMode(true);
                  setSelectedIds(new Set([item.id]));
                }}
                style={[
                  styles.cell,
                  {
                    width: cell,
                    height: cellH,
                    marginBottom: gap,
                    marginRight: index % cols === cols - 1 ? 0 : 0,
                  },
                ]}
              >
                {cover ? (
                  <ProductWallImage
                    uri={cover}
                    style={StyleSheet.absoluteFill}
                  />
                ) : (
                  <View
                    style={[
                      StyleSheet.absoluteFill,
                      { backgroundColor: "#1a1a1a" },
                    ]}
                  />
                )}
                <LinearGradient
                  colors={["transparent", "rgba(0,0,0,0.65)"]}
                  style={styles.cellShade}
                />
                <View style={styles.views}>
                  <Ionicons name="play" size={11} color="#fff" />
                  <Text style={styles.viewsText}>{compactCount(views)}</Text>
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
      ) : products.length > 0 ? (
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
        message="Sans paiement : suppression définitive. Avec paiement : retrait de la boutique uniquement (traces conservées)."
        confirmLabel={busy ? "…" : "Confirmer"}
        cancelLabel="Annuler"
        destructive
        busy={busy}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void removeSelected()}
      />

      <Modal
        visible={logoutOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setLogoutOpen(false)}
      >
        <View style={styles.logoutOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setLogoutOpen(false)}
          />
          <View
            style={[
              styles.logoutCard,
              { backgroundColor: c.sheet, borderColor: HAIRLINE },
            ]}
          >
            <Text style={[styles.logoutTitle, { color: c.text }]}>
              Se déconnecter ?
            </Text>
            <Text style={[styles.logoutBody, { color: c.textMuted }]}>
              Tes achats et ton portefeuille restent liés à ce compte.
            </Text>
            <View style={styles.logoutActions}>
              <Pressable
                onPress={() => setLogoutOpen(false)}
                style={[styles.logoutCancel, { borderColor: HAIRLINE }]}
              >
                <Text style={{ color: c.text, fontWeight: "700" }}>
                  Annuler
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setLogoutOpen(false);
                  void logout();
                }}
                style={[styles.logoutConfirm, { backgroundColor: c.primary }]}
              >
                <Text style={{ color: c.primaryForeground, fontWeight: "800" }}>
                  Se déconnecter
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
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
  letter: { color: "#fff", fontSize: 32, fontWeight: "800" },
  bio: { fontSize: 14, lineHeight: 20 },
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
  cell: { overflow: "hidden", backgroundColor: "#111" },
  cellShade: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 48,
  },
  views: {
    position: "absolute",
    left: 6,
    bottom: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  viewsText: { color: "#fff", fontSize: 12, fontWeight: "800" },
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
  logoutOverlay: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    backgroundColor: "rgba(10,10,15,0.55)",
  },
  logoutCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    gap: 12,
  },
  logoutTitle: { fontSize: 20, fontWeight: "800" },
  logoutBody: { fontSize: 14, lineHeight: 20 },
  logoutActions: { gap: 8, marginTop: 4 },
  logoutCancel: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  logoutConfirm: {
    minHeight: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
});
