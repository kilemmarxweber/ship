import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useEffect, useMemo, useRef, useState } from "react";
import {
    ActivityIndicator,
    FlatList,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
    type NativeScrollEvent,
    type NativeSyntheticEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { Modal } from "@/components/ui/Modal";
import { SheetReduce } from "@/components/ui/SheetReduce";
import { api, mediaUrl } from "@/src/api";
import { coverOf } from "@/src/media";
import { formatMoney } from "@/src/format";
import { showcaseRows } from "@/src/live-showcase";
import type { Product } from "@/src/types";

type CatalogRow = {
  id: string;
  title: string;
  description?: string | null;
  images: string[];
  priceCents: number;
  currency?: string;
  shop?: { id?: string; name?: string; slug?: string };
};

/**
 * Catalogue du live (produits de la boutique qui diffuse). Une seule requête
 * partagée entre la feuille et la carte « en présentation ».
 */
export function useLiveCatalog({
  liveId,
  shopId,
  seed,
  featured,
}: {
  liveId: string;
  shopId?: string;
  seed?: CatalogRow[];
  featured?: Product | null;
}) {
  const catalog = useQuery({
    queryKey: ["live-products", liveId, shopId ?? ""],
    enabled: Boolean(liveId),
    staleTime: 20_000,
    queryFn: async (): Promise<CatalogRow[]> => {
      try {
        const data = await api<{ products?: CatalogRow[] }>(
          `/api/growth/lives/${liveId}/products`,
        );
        return data.products ?? [];
      } catch {
        if (seed?.length) return seed;
        if (!shopId) return featured ? [toRow(featured)] : [];
        const params = new URLSearchParams({ shopId });
        const data = await api<{ products?: CatalogRow[] }>(
          `/api/products?${params}`,
        );
        return data.products ?? [];
      }
    },
    initialData: seed?.length ? seed : undefined,
  });

  const rows = useMemo(() => {
    const list =
      catalog.data && catalog.data.length > 0 ? catalog.data : (seed ?? []);
    if (featured && !list.some((row) => row.id === featured.id)) {
      return [toRow(featured), ...list];
    }
    return list;
  }, [catalog.data, featured, seed]);

  return { rows, loading: catalog.isLoading && rows.length === 0 };
}

export function LiveProductsSheet({
  open,
  liveId,
  shopId,
  isHost,
  featured,
  presentedProductId,
  scrollY = 0,
  seed,
  showcaseIds,
  follow = false,
  hostSharing = false,
  buyingId,
  onClose,
  onView,
  onClearView,
  onScroll,
  onBuy,
  onFollowChange,
}: {
  open: boolean;
  liveId: string;
  shopId?: string;
  isHost: boolean;
  featured?: Product | null;
  presentedProductId?: string | null;
  scrollY?: number;
  seed?: CatalogRow[];
  /** Articles choisis pour ce direct, dans l'ordre. */
  showcaseIds?: string[];
  /** Viewer : suit le défilement et le produit montrés par le vendeur. */
  follow?: boolean;
  /** Viewer : le vendeur montre sa liste en ce moment. */
  hostSharing?: boolean;
  /** Viewer : produit dont l'achat se prépare (bouton en attente). */
  buyingId?: string | null;
  onClose: () => void;
  onView: (product: Product) => void;
  onClearView?: () => void;
  onScroll?: (ratio: number) => void;
  onBuy?: (product: Product) => void;
  onFollowChange?: (follow: boolean) => void;
}) {
  const fenetre = useFenetre();
  const insets = useSafeAreaInsets();
  const [selectedDetail, setSelectedDetail] = useState<{
    id: string;
    product: Product;
  } | null>(null);
  const [fetchedDetail, setFetchedDetail] = useState<{
    id: string;
    product: Product;
  } | null>(null);
  const listRef = useRef<FlatList<CatalogRow>>(null);
  const viewH = useRef(1);
  const contentH = useRef(1);
  const { rows: catalogRows, loading } = useLiveCatalog({ liveId, shopId, seed, featured });
  // La sélection du direct d'abord, le reste du Business ensuite.
  const { rows, picks } = useMemo(() => {
    const chosen = (showcaseIds ?? []).flatMap((id) => catalogRows.find((row) => row.id === id) ?? []);
    if (!chosen.length) return { rows: catalogRows, picks: chosen };
    const ids = new Set(chosen.map((row) => row.id));
    return { rows: [...chosen, ...catalogRows.filter((row) => !ids.has(row.id))], picks: chosen };
  }, [catalogRows, showcaseIds]);
  // Ancien direct sans sélection au serveur : celle gardée sur l'appareil.
  const toShow = picks.length ? picks : showcaseRows(liveId, rows);

  const viewer = !isHost;
  const following = viewer && follow;

  const presentedRow = presentedProductId
    ? rows.find((row) => row.id === presentedProductId)
    : undefined;
  const remoteDetail = useMemo(
    () =>
      presentedRow
        ? asProduct(presentedRow, shopId)
        : presentedProductId && fetchedDetail?.id === presentedProductId
          ? fetchedDetail.product
          : null,
    [fetchedDetail, presentedProductId, presentedRow, shopId],
  );
  // Host : le produit présenté. Viewer : celui du vendeur s'il le suit,
  // sinon celui qu'il a ouvert lui-même.
  const showRemote = isHost ? Boolean(presentedProductId) : following && Boolean(presentedProductId);
  const detail = open
    ? showRemote
      ? remoteDetail
      : (selectedDetail?.product ?? null)
    : null;

  useEffect(() => {
    if (!open || !presentedProductId || presentedRow || remoteDetail) return;
    let cancel = false;
    void api<{ product?: Product }>(`/api/products/${presentedProductId}`)
      .then((data) => {
        if (!cancel && data.product) {
          setFetchedDetail({ id: presentedProductId, product: data.product });
        }
      })
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, [open, presentedProductId, presentedRow, remoteDetail]);

  // Viewer qui suit : la liste défile comme celle du vendeur.
  useEffect(() => {
    if (!following || detail) return;
    const max = Math.max(1, contentH.current - viewH.current);
    listRef.current?.scrollToOffset({
      offset: scrollY * max,
      animated: false,
    });
  }, [detail, following, scrollY, rows.length]);

  function openDetail(row: CatalogRow) {
    const product = asProduct(row, shopId);
    setSelectedDetail({ id: product.id, product });
    if (isHost) {
      onView(product);
      return;
    }
    // Choisir un produit soi-même = parcourir librement.
    if (following) onFollowChange?.(false);
  }

  function closeDetail() {
    if (isHost) {
      setSelectedDetail(null);
      onClearView?.();
      return;
    }
    if (showRemote) {
      // Quitte le produit du vendeur : retour à la liste, en libre.
      onFollowChange?.(false);
    }
    setSelectedDetail(null);
  }

  function closeSheet() {
    setSelectedDetail(null);
    onClose();
  }

  function onListScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    contentH.current = contentSize.height;
    viewH.current = layoutMeasurement.height;
    if (!isHost) return;
    const max = Math.max(1, contentSize.height - layoutMeasurement.height);
    onScroll?.(Math.min(1, Math.max(0, contentOffset.y / max)));
  }

  const presentedTitle =
    presentedRow?.title ??
    (fetchedDetail?.id === presentedProductId ? fetchedDetail?.product.title : null);

  return (
    <Modal
      visible={open}
      animationType="slide"
      transparent
      statusBarTranslucent
      onRequestClose={detail ? closeDetail : closeSheet}
    >
      <View style={styles.frame}>
        <Pressable
          style={styles.backdrop}
          onPress={isHost && detail ? closeDetail : closeSheet}
          accessibilityRole="button"
          accessibilityLabel="Fermer la liste des produits"
        />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }, fenetre.feuille]}>
          <SheetReduce onPress={detail ? closeDetail : closeSheet} />
          {detail ? (
            <ProductExplain
              product={detail}
              isHost={isHost}
              presented={Boolean(presentedProductId && detail.id === presentedProductId)}
              buying={buyingId === detail.id}
              onBack={closeDetail}
              onCloseSheet={closeSheet}
              onBuy={
                onBuy && viewer
                  ? () => {
                      onBuy(detail);
                    }
                  : undefined
              }
            />
          ) : (
            <>
              <View style={styles.head}>
                <Text style={styles.title}>Produits ({rows.length})</Text>
                {viewer ? (
                  <Pressable
                    onPress={closeSheet}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel="Fermer"
                  >
                    <Ionicons name="close" size={22} color="#fff" />
                  </Pressable>
                ) : null}
              </View>
              {viewer ? (
                <View style={styles.modes} accessibilityRole="tablist">
                  <Pressable
                    style={[
                      styles.mode,
                      following && styles.modeOn,
                      !hostSharing && styles.modeOff,
                    ]}
                    disabled={!hostSharing}
                    onPress={() => onFollowChange?.(true)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: following, disabled: !hostSharing }}
                  >
                    <Ionicons
                      name="radio"
                      size={13}
                      color={following ? "#05140F" : "#fff"}
                    />
                    <Text
                      style={[styles.modeText, following && styles.modeTextOn]}
                    >
                      Suivre le vendeur
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.mode, !following && styles.modeOn]}
                    onPress={() => onFollowChange?.(false)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: !following }}
                  >
                    <Ionicons
                      name="list"
                      size={13}
                      color={!following ? "#05140F" : "#fff"}
                    />
                    <Text
                      style={[styles.modeText, !following && styles.modeTextOn]}
                    >
                      Parcourir
                    </Text>
                  </Pressable>
                </View>
              ) : null}
              <Text style={styles.hint}>
                {isHost
                  ? "Tes spectateurs voient cette liste et peuvent aussi la parcourir. Touche Voir pour présenter un produit."
                  : following
                    ? "Tu vois ce que montre le vendeur. Fais défiler ou touche un produit pour choisir toi-même."
                    : hostSharing
                      ? "Fais défiler et choisis. Touche « Suivre le vendeur » pour revoir sa présentation."
                      : "Fais défiler le Business et achète quand tu veux."}
              </Text>
              {isHost && toShow.length ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.show} contentContainerStyle={styles.showRow}>
                  <Text style={[styles.hint, styles.showLabel]}>À montrer</Text>
                  {toShow.map((row) => (
                    <Pressable
                      key={row.id}
                      onPress={() => openDetail(row)}
                      style={[styles.showChip, row.id === presentedProductId && styles.rowPresented]}
                      accessibilityRole="button"
                      accessibilityLabel={`Présenter ${row.title}`}
                    >
                      <Text style={styles.showText} numberOfLines={1}>
                        {row.title}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}
              {viewer && !following && presentedProductId && presentedTitle ? (
                <Pressable
                  style={styles.banner}
                  onPress={() => onFollowChange?.(true)}
                  accessibilityRole="button"
                  accessibilityLabel={`Voir le produit présenté : ${presentedTitle}`}
                >
                  <View style={styles.liveDot} />
                  <Text style={styles.bannerText} numberOfLines={2}>
                    En présentation : {presentedTitle}
                  </Text>
                  <Text style={styles.bannerCta}>Voir</Text>
                </Pressable>
              ) : null}
              {loading ? (
                <ActivityIndicator color="#00D68F" style={{ marginTop: 24 }} />
              ) : (
                <FlatList
                  ref={listRef}
                  data={rows}
                  keyExtractor={(item) => item.id}
                  onScroll={onListScroll}
                  onScrollBeginDrag={() => {
                    if (following) onFollowChange?.(false);
                  }}
                  scrollEventThrottle={32}
                  onLayout={(event) => {
                    viewH.current = event.nativeEvent.layout.height;
                  }}
                  onContentSizeChange={(_w, h) => {
                    contentH.current = h;
                  }}
                  contentContainerStyle={{ gap: 10, paddingBottom: 8 }}
                  renderItem={({ item, index }) => {
                    const thumb = coverOf(item.images);
                    // Titre au-dessus du premier article de chaque partie.
                    const section = !picks.length
                      ? null
                      : index === 0
                        ? "Sélection du live"
                        : index === picks.length
                          ? "Autres articles du Business"
                          : null;
                    const isPresented = item.id === presentedProductId;
                    const buying = buyingId === item.id;
                    return (
                      <View style={styles.entry}>
                      {section ? <Text style={styles.section}>{section}</Text> : null}
                      <Pressable
                        style={[styles.row, isPresented && styles.rowPresented]}
                        onPress={() => openDetail(item)}
                        accessibilityRole="button"
                        accessibilityLabel={`${item.title}, ${formatMoney(item.priceCents, item.currency)}`}
                      >
                        {thumb ? (
                          <Image
                            source={{ uri: thumb }}
                            style={styles.thumb}
                            contentFit="cover"
                          />
                        ) : (
                          <View style={styles.thumb} />
                        )}
                        <View style={{ flex: 1, minWidth: 0 }}>
                          {isPresented ? (
                            <Text style={styles.presentedTag}>En présentation</Text>
                          ) : null}
                          <Text style={styles.rowTitle} numberOfLines={2}>
                            {item.title}
                          </Text>
                          <Text style={styles.price}>
                            {formatMoney(item.priceCents, item.currency)}
                          </Text>
                          {item.description ? (
                            <Text style={styles.rowDesc} numberOfLines={1}>
                              {item.description}
                            </Text>
                          ) : null}
                        </View>
                        {isHost ? (
                          <View style={styles.see}>
                            <Text style={styles.seeText}>Voir</Text>
                          </View>
                        ) : onBuy ? (
                          <Pressable
                            style={styles.see}
                            disabled={buying}
                            hitSlop={6}
                            onPress={() => onBuy(asProduct(item, shopId))}
                            accessibilityRole="button"
                            accessibilityLabel={`Acheter ${item.title}`}
                          >
                            {buying ? (
                              <ActivityIndicator size="small" color="#05140F" />
                            ) : (
                              <Text style={styles.seeText}>Acheter</Text>
                            )}
                          </Pressable>
                        ) : null}
                      </Pressable>
                      </View>
                    );
                  }}
                  ListEmptyComponent={
                    <Text style={styles.empty}>
                      Aucun produit pour ce live.
                    </Text>
                  }
                />
              )}
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

/**
 * Viewer, liste fermée : le produit que le vendeur présente, achetable tout
 * de suite sans ouvrir la liste.
 */
export function LivePresentedCard({
  liveId,
  shopId,
  seed,
  featured,
  productId,
  buying,
  onOpen,
  onBuy,
}: {
  liveId: string;
  shopId?: string;
  seed?: CatalogRow[];
  featured?: Product | null;
  productId: string;
  buying?: boolean;
  onOpen: () => void;
  onBuy?: (product: Product) => void;
}) {
  const { rows } = useLiveCatalog({ liveId, shopId, seed, featured });
  const row = rows.find((item) => item.id === productId);
  if (!row) return null;
  const thumb = coverOf(row.images);
  return (
    <Pressable
      style={styles.card}
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`Produit présenté : ${row.title}. Voir la liste`}
    >
      {thumb ? (
        <Image source={{ uri: thumb }} style={styles.cardThumb} contentFit="cover" />
      ) : (
        <View style={styles.cardThumb} />
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.presentedTag}>En présentation</Text>
        <Text style={styles.cardTitle} numberOfLines={1}>
          {row.title}
        </Text>
        <Text style={styles.cardPrice}>
          {formatMoney(row.priceCents, row.currency)}
        </Text>
      </View>
      {onBuy ? (
        <Pressable
          style={styles.see}
          disabled={buying}
          hitSlop={6}
          onPress={() => onBuy(asProduct(row, shopId))}
          accessibilityRole="button"
          accessibilityLabel={`Acheter ${row.title}`}
        >
          {buying ? (
            <ActivityIndicator size="small" color="#05140F" />
          ) : (
            <Text style={styles.seeText}>Acheter</Text>
          )}
        </Pressable>
      ) : null}
    </Pressable>
  );
}

function ProductExplain({
  product,
  isHost,
  presented,
  buying,
  onBack,
  onCloseSheet,
  onBuy,
}: {
  product: Product;
  isHost: boolean;
  presented: boolean;
  buying: boolean;
  onBack: () => void;
  onCloseSheet: () => void;
  onBuy?: () => void;
}) {
  const photos = product.images.filter((url) => !/\.(mp4|webm|mov)/i.test(url));
  const cover = coverOf(product.images);

  return (
    <View style={{ flexShrink: 1, minHeight: 280 }}>
      <View style={styles.head}>
        <Pressable
          onPress={onBack}
          hitSlop={8}
          style={styles.back}
          accessibilityRole="button"
          accessibilityLabel="Retour à la liste"
        >
          <Ionicons name="chevron-back" size={20} color="#fff" />
          <Text style={styles.backText}>Liste</Text>
        </Pressable>
        <Text style={[styles.title, styles.detailHead]} numberOfLines={1}>
          {isHost ? "Présenter" : presented ? "En présentation" : "Détail"}
        </Text>
        <Pressable
          onPress={isHost ? onBack : onCloseSheet}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Fermer"
        >
          <Ionicons name="close" size={22} color="#fff" />
        </Pressable>
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: 12, paddingBottom: 8 }}
      >
        {photos.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
          >
            {photos.map((url) => {
              const src = mediaUrl(url);
              if (!src) return null;
              return (
                <Image
                  key={url}
                  source={{ uri: src }}
                  style={styles.gallery}
                  contentFit="cover"
                />
              );
            })}
          </ScrollView>
        ) : cover ? (
          <Image
            source={{ uri: cover }}
            style={styles.hero}
            contentFit="cover"
          />
        ) : (
          <View style={styles.hero} />
        )}
        <Text style={styles.detailTitle}>{product.title}</Text>
        <Text style={styles.detailPrice}>
          {formatMoney(product.priceCents, product.currency)}
        </Text>
        {product.description ? (
          <Text style={styles.detailBody}>{product.description}</Text>
        ) : (
          <Text style={styles.detailMuted}>
            {isHost
              ? "Pas de description — explique le produit à l’oral."
              : presented
                ? "Le vendeur présente ce produit en direct."
                : "Pose ta question dans le chat du live."}
          </Text>
        )}
        {onBuy ? (
          <Pressable
            style={styles.buy}
            onPress={onBuy}
            disabled={buying}
            accessibilityRole="button"
            accessibilityLabel={`Acheter ${product.title}`}
          >
            {buying ? (
              <ActivityIndicator color="#05140F" />
            ) : (
              <Text style={styles.buyText}>Acheter</Text>
            )}
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}

function toRow(product: Product): CatalogRow {
  return {
    id: product.id,
    title: product.title,
    description: product.description,
    images: product.images,
    priceCents: product.priceCents,
    currency: product.currency,
    shop: product.shop,
  };
}

function asProduct(row: CatalogRow, shopId?: string): Product {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? null,
    priceCents: row.priceCents,
    currency: row.currency,
    images: row.images ?? [],
    colors: [],
    sizes: [],
    likesCount: 0,
    commentsCount: 0,
    likedByMe: false,
    shop: {
      id: row.shop?.id ?? shopId ?? "",
      name: row.shop?.name ?? "",
      slug: row.shop?.slug ?? "",
    },
  };
}

const styles = StyleSheet.create({
  frame: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: {
    maxHeight: "78%",
    backgroundColor: "#121218",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 10,
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  title: { color: "#fff", fontWeight: "800", fontSize: 16, flex: 1 },
  detailHead: { textAlign: "center" },
  hint: { color: "rgba(255,255,255,0.5)", fontSize: 12, lineHeight: 17 },
  modes: {
    flexDirection: "row",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: 14,
    padding: 4,
  },
  mode: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 38,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 10,
  },
  modeOn: { backgroundColor: "#00D68F" },
  modeOff: { opacity: 0.4 },
  modeText: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 12,
    flexShrink: 1,
    textAlign: "center",
  },
  modeTextOn: { color: "#05140F" },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(0,214,143,0.12)",
    borderColor: "rgba(0,214,143,0.45)",
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#FF3B5C",
  },
  bannerText: {
    flex: 1,
    color: "#fff",
    fontWeight: "700",
    fontSize: 13,
    lineHeight: 18,
  },
  bannerCta: { color: "#00D68F", fontWeight: "800", fontSize: 13 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "transparent",
    padding: 8,
  },
  rowPresented: { borderColor: "rgba(0,214,143,0.7)" },
  entry: { gap: 8 },
  section: { color: "#00D68F", fontSize: 12, fontWeight: "800", textTransform: "uppercase" },
  show: { flexGrow: 0 },
  showRow: { gap: 8 },
  showLabel: { alignSelf: "center" },
  showChip: { maxWidth: 180, minHeight: 36, justifyContent: "center", borderRadius: 999, borderWidth: 1, borderColor: "rgba(255,255,255,0.2)", paddingHorizontal: 14 },
  showText: { color: "#fff", fontSize: 12, fontWeight: "800" },
  presentedTag: {
    color: "#00D68F",
    fontWeight: "800",
    fontSize: 10,
    marginBottom: 2,
  },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: 12,
    backgroundColor: "#222",
  },
  rowTitle: { color: "#fff", fontWeight: "800", fontSize: 13, lineHeight: 18 },
  price: { color: "#00D68F", fontWeight: "800", marginTop: 4 },
  rowDesc: { color: "rgba(255,255,255,0.45)", fontSize: 11, marginTop: 2 },
  see: {
    backgroundColor: "#00D68F",
    borderRadius: 999,
    paddingHorizontal: 14,
    minHeight: 36,
    minWidth: 76,
    alignItems: "center",
    justifyContent: "center",
  },
  seeText: { color: "#05140F", fontWeight: "800", fontSize: 12 },
  empty: {
    color: "rgba(255,255,255,0.55)",
    textAlign: "center",
    marginTop: 24,
  },
  back: { flexDirection: "row", alignItems: "center", gap: 2 },
  backText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  hero: {
    width: "100%",
    height: 180,
    borderRadius: 16,
    backgroundColor: "#222",
  },
  gallery: {
    width: 160,
    height: 180,
    borderRadius: 16,
    backgroundColor: "#222",
  },
  detailTitle: { color: "#fff", fontWeight: "800", fontSize: 18, lineHeight: 24 },
  detailPrice: { color: "#00D68F", fontWeight: "800", fontSize: 16 },
  detailBody: { color: "rgba(255,255,255,0.78)", fontSize: 14, lineHeight: 20 },
  detailMuted: {
    color: "rgba(255,255,255,0.45)",
    fontSize: 13,
    lineHeight: 18,
  },
  buy: {
    backgroundColor: "#00D68F",
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    paddingVertical: 12,
  },
  buyText: { color: "#05140F", fontWeight: "800", fontSize: 15 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    // Pleine largeur sans passer sous le rail de boutons (droite).
    alignSelf: "stretch",
    maxWidth: 360,
    marginRight: 60,
    backgroundColor: "rgba(12,12,18,0.86)",
    borderColor: "rgba(0,214,143,0.55)",
    borderWidth: 1,
    borderRadius: 16,
    padding: 8,
  },
  cardThumb: {
    width: 46,
    height: 46,
    borderRadius: 10,
    backgroundColor: "#222",
  },
  cardTitle: { color: "#fff", fontWeight: "800", fontSize: 13 },
  cardPrice: { color: "#00D68F", fontWeight: "800", fontSize: 12, marginTop: 2 },
});
