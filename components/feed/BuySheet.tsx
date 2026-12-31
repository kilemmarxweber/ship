import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, useIsFocused, type Href } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ReelVideo } from "@/components/feed/ReelVideo";
import { ProductWallImage } from "@/components/media/ProductWallImage";
import { ToastHost } from "@/components/Toast";
import { ProductOptionsPicker } from "@/components/product/ProductOptionsPicker";
import { FavoriteButton } from "@/components/motion/FavoriteButton";
import { PressableScale } from "@/components/motion/PressableScale";
import { ColorSwatch } from "@/components/ui/ColorSwatch";
import { Modal } from "@/components/ui/Modal";
import { ShipButton } from "@/components/ui/ShipButton";
import { haptic } from "@/src/animations/haptics";
import { SCALE } from "@/src/animations/motion.tokens";
import { api, apiOrigin, isVideoUrl } from "@/src/api";
import { parseCart } from "@/src/cart";
import { cartQueryKey } from "@/src/cart-store";
import { useSheetDwell } from "@/src/feed-dwell";
import { compactCount, formatMoney } from "@/src/format";
import { mediaList, videoPoster, withoutVideoPosters } from "@/src/media";
import { useGuardedClose } from "@/src/nav/back";
import { saveCartLine } from "@/src/offline/writes";
import { usePrefs } from "@/src/prefs";
import { toggleProductFavorite } from "@/src/product-like";
import { useSession } from "@/src/session";
import { productInStock, productStock, stockLabel } from "@/src/stock";
import { expiryLabel } from "@/src/lots";
import { showToast } from "@/src/toast";
import type { Product } from "@/src/types";
import { useColors } from "@/src/use-colors";
import {
  findVariant,
  firstVariant,
  optionInStock,
  variantKey,
  type ProductVariant,
} from "@/src/variants";
import { friendlyError } from "@/src/errors";
import { optionsState, parseOptionGroups, type ProductOptionGroup } from "@/src/options";
import { translate } from "@/src/i18n";
import { usePartnerAccount } from "@/src/work-account";

/**
 * Photos et vidéos de l'article, dans l'ordre (la vignette .jpg d'une
 * vidéo n'est pas une photo de plus : la vidéo elle-même est montrée).
 */
function productMediaGallery(images: string[] | null | undefined) {
  return withoutVideoPosters(mediaList(images));
}

function mediaPagerLabel(current: number, total: number) {
  if (total <= 0) return "0 / 0";
  const safe = Math.min(Math.max(1, current), total);
  return `${safe} / ${total}`;
}

type BuySheetProps = {
  product: Product | null;
  onClose: () => void;
  onAdded: () => void;
};

export function BuySheet(props: BuySheetProps) {
  // Partenaire de livraison : il consulte, il n'achète pas.
  if (usePartnerAccount()) return null;
  return <BuySheetContent key={props.product?.id ?? "closed"} {...props} />;
}

function BuySheetContent({ product, onClose, onAdded }: BuySheetProps) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const c = useColors();
  const theme = usePrefs((state) => state.theme);
  const isDark = theme !== "light";
  const mutedSurface = isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)";
  const queryClient = useQueryClient();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const galleryRef = useRef<FlatList<string>>(null);
  const zoomListRef = useRef<FlatList<string>>(null);

  const compact = windowHeight < 720;
  const panelRadius = compact ? 22 : 28;

  const gallery = useMemo(
    () => (product ? productMediaGallery(product.images) : []),
    [product],
  );
  /** Zoom (pince, double-tap) : photos seulement, jamais sur une vidéo. */
  const photos = useMemo(() => gallery.filter((url) => !isVideoUrl(url)), [gallery]);
  const focused = useIsFocused();
  /**
   * Départ vers le panier ou la messagerie : la fiche se retire tout de suite,
   * mais elle n'est « fermée » qu'une fois l'écran quitté. Fermée avant, le mur
   * relançait son son le temps de la navigation.
   */
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (!leaving) return;
    if (!focused) {
      onClose();
      return;
    }
    // Navigation restée sans effet : ne pas laisser le mur figé.
    const stuck = setTimeout(onClose, 1500);
    return () => clearTimeout(stuck);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving, focused]);
  function leaveFor(href: Href) {
    setLeaving(true);
    router.push(href);
  }
  const imageTotal = gallery.length;
  const [imageIndex, setImageIndex] = useState(0);
  const imageCurrent =
    imageTotal > 0 ? Math.min(imageIndex + 1, imageTotal) : 0;
  const pagerLabel = mediaPagerLabel(imageCurrent, imageTotal);

  const initialStock = product ? productStock(product) : 0;
  const [size, setSize] = useState<string | null>(product?.sizes[0] ?? null);
  const [color, setColor] = useState<string | null>(product?.colors[0] ?? null);
  const [qty, setQty] = useState(initialStock > 0 ? 1 : 0);
  const [stock, setStock] = useState(initialStock);
  /** Variantes lues sur la fiche (le fil ne les envoie pas). */
  const [variants, setVariants] = useState<ProductVariant[]>(product?.variants ?? []);
  const variant = findVariant(variants, color, size);
  // Article à variantes : prix et stock de la variante choisie.
  const left = variants.length ? Math.max(0, stock > 0 ? (variant?.quantity ?? 0) : 0) : stock;
  // Suivi par lot : péremption de l'unité qui sera remise.
  const [expiries, setExpiries] = useState<Record<string, string>>({});
  const expiry = expiryLabel(expiries[variants.length ? (variant?.variantKey ?? "-") : ""]);
  /** Options lues sur la fiche (le fil ne les envoie pas) et choix du client. */
  const [optionGroups, setOptionGroups] = useState<ProductOptionGroup[]>([]);
  const [optionIds, setOptionIds] = useState<string[]>([]);
  const [buyerNote, setBuyerNote] = useState("");
  const options = optionsState(optionGroups, optionIds);
  // Le supplément des options s'ajoute au prix de l'article (ou de la variante).
  const basePrice = variant?.priceCents ?? product?.priceCents ?? 0;
  const baseCompareAt = variant ? variant.compareAtCents : (product?.compareAtCents ?? null);
  const shownPrice = basePrice + options.optionsCents;
  const shownCompareAt = baseCompareAt != null && options.optionsCents ? baseCompareAt + options.optionsCents : baseCompareAt;
  const [soldCount, setSoldCount] = useState(product?.soldCount ?? 0);
  const [pending, setPending] = useState(false);
  const [added, setAdded] = useState(false);
  const [buying, setBuying] = useState(false);
  const [chatting, setChatting] = useState(false);
  const [reserving, setReserving] = useState(false);
  const [liked, setLiked] = useState(Boolean(product?.likedByMe));
  const [likesCount, setLikesCount] = useState(product?.likesCount ?? 0);
  const [saved, setSaved] = useState(Boolean(product?.favoritedByMe));
  /** Article de sa propre boutique : le serveur en refuse l'achat. */
  const [own, setOwn] = useState(false);
  const [heroH, setHeroH] = useState(Math.round(windowHeight * 0.55));
  const [zoomOpen, setZoomOpen] = useState(false);
  const [zoomIndex, setZoomIndex] = useState(0);
  const messagingLock = useRef(false);

  // Temps passé sur la fiche (compté par le serveur, à part du fil).
  useSheetDwell(product?.id ?? null, Boolean(product));

  useEffect(() => {
    if (!product) return;
    void api<{
      product?: {
        quantity?: number;
        status?: string;
        soldCount?: number;
        likedByMe?: boolean;
        likesCount?: number;
        favoritedByMe?: boolean;
        own?: boolean;
        variants?: ProductVariant[];
        optionGroups?: unknown;
        expiries?: Record<string, string>;
      };
    }>(`/api/products/${product.id}`)
      .then((data) => {
        if (!data.product) return;
        const next = productStock(data.product);
        setStock(next);
        const list = data.product.variants ?? [];
        setVariants(list);
        setOptionGroups(parseOptionGroups(data.product.optionGroups));
        setExpiries(data.product.expiries ?? {});
        // La première variante en stock est proposée.
        const pick = firstVariant(list);
        if (pick) {
          setColor(pick.optionColor);
          setSize(pick.optionSize);
        }
        setSoldCount(data.product.soldCount ?? 0);
        setOwn(data.product.own === true);
        if (typeof data.product.likedByMe === "boolean") {
          setLiked(data.product.likedByMe);
        }
        if (typeof data.product.likesCount === "number") {
          setLikesCount(data.product.likesCount);
        }
        if (typeof data.product.favoritedByMe === "boolean") {
          setSaved(data.product.favoritedByMe);
        }
        setQty((current) => {
          if (next <= 0) return 0;
          return Math.min(Math.max(1, current), next);
        });
      })
      .catch(() => undefined);
  }, [product]);

  async function addToBag(): Promise<boolean> {
    if (!product) return false;
    if (!token) {
      openAuth();
      return false;
    }
    if (!productInStock({ ...product, quantity: left }) || qty < 1) {
      showToast(translate("productOutOfStock"), "error");
      return false;
    }
    if (options.problem) {
      showToast(options.problem, "warning");
      return false;
    }
    try {
      const cached = parseCart(
        queryClient.getQueryData(cartQueryKey(token)) ?? {},
      );
      // Sans variantes : un seul stock ; sinon, celui de la variante choisie.
      const lineKey = variantKey(color, size);
      const already = cached.items
        .filter(
          (item) =>
            item.productId === product.id &&
            (!variants.length || variantKey(item.optionColor, item.optionSize) === lineKey),
        )
        .reduce((sum, item) => sum + item.quantity, 0);
      const room = Math.max(0, left - already);
      const addQty = Math.min(qty, room);
      if (addQty < 1) {
        showToast(
          already > 0
            ? translate("maxQtyInBag")
            : translate("productOutOfStock"),
          "error",
        );
        return false;
      }
      await saveCartLine(queryClient, token, {
        productId: product.id,
        quantity: addQty,
        increment: true,
        product: variant
          ? { ...product, priceCents: variant.priceCents, compareAtCents: variant.compareAtCents, quantity: variant.quantity }
          : product,
        optionColor: color,
        optionSize: size,
        optionIds,
        optionsCents: options.optionsCents,
        ...(buyerNote.trim() ? { buyerNote: buyerNote.trim() } : {}),
      });
      onAdded();
      return true;
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : translate("addFailed"),
        "error",
      );
      return false;
    }
  }

  async function onAddToBag() {
    setAdded(false);
    setPending(true);
    try {
      const ok = await addToBag();
      if (ok) {
        haptic("success");
        setAdded(true);
        showToast(translate("addedToBag"), "cart");
        setTimeout(onClose, 700);
      }
    } finally {
      setPending(false);
    }
  }

  async function onBuyNow() {
    setBuying(true);
    try {
      const ok = await addToBag();
      if (ok) leaveFor("/(tabs)/cart" as Href);
    } finally {
      setBuying(false);
    }
  }

  async function openShopChat(message: string) {
    if (!product) return null;
    if (!token) {
      openAuth();
      return null;
    }
    if (messagingLock.current) return null;
    messagingLock.current = true;
    try {
      const data = await api<{ conversation?: { id: string } }>(
        "/api/conversations",
        {
          method: "POST",
          body: JSON.stringify({
            shopId: product.shop.id,
            productId: product.id,
            message,
          }),
        },
      );
      if (!data.conversation?.id) {
        throw new Error("Conversation introuvable.");
      }
      return data.conversation.id;
    } finally {
      messagingLock.current = false;
    }
  }

  async function onDiscuss() {
    if (!product) return;
    setChatting(true);
    try {
      const id = await openShopChat(
        `Bonjour, je souhaite discuter de « ${product.title} ».`,
      );
      if (!id) return;
      leaveFor({
        pathname: "/(tabs)/messages/[id]",
        params: { id },
      });
    } catch (cause) {
      showToast(
        cause instanceof Error
          ? friendlyError(cause)
          : "Impossible d'ouvrir la discussion.",
        "error",
      );
    } finally {
      setChatting(false);
    }
  }

  async function onReserve() {
    if (!product) return;
    setReserving(true);
    try {
      const ok = await addToBag();
      if (!ok) return;
      const id = await openShopChat(
        `Bonjour, je souhaite réserver « ${product.title} » (qté ${qty}${
          size ? `, taille ${size}` : ""
        }${color ? `, couleur ${color}` : ""}).`,
      ).catch(() => null);
      showToast("Réservation demandée — le vendeur confirmera", "success");
      if (id) {
        leaveFor({
          pathname: "/(tabs)/messages/[id]",
          params: { id },
        });
      } else {
        onClose();
      }
    } catch (cause) {
      showToast(
        cause instanceof Error
          ? friendlyError(cause)
          : "Réservation impossible",
        "error",
      );
    } finally {
      setReserving(false);
    }
  }

  async function toggleLike() {
    if (!product) return;
    if (!token) {
      openAuth();
      return;
    }
    const wasLiked = liked;
    setLiked(!wasLiked);
    setLikesCount((n) => Math.max(0, n + (wasLiked ? -1 : 1)));
    try {
      const data = await api<{ liked?: boolean; likesCount?: number }>(
        `/api/products/${product.id}/like`,
        { method: wasLiked ? "DELETE" : "POST" },
      );
      if (typeof data.liked === "boolean") setLiked(data.liked);
      if (typeof data.likesCount === "number") setLikesCount(data.likesCount);
    } catch {
      setLiked(wasLiked);
      setLikesCount(product.likesCount);
      showToast("Impossible de liker", "error");
    }
  }

  async function toggleSaved() {
    if (!product) return;
    if (!token) {
      openAuth();
      return;
    }
    const before = saved;
    setSaved(!before);
    const ok = await toggleProductFavorite(queryClient, {
      id: product.id,
      favoritedByMe: before,
    });
    if (!ok) {
      setSaved(before);
      showToast("Favori non enregistré. Réessaie.", "error");
    }
  }

  async function shareProduct() {
    if (!product) return;
    const link = `${apiOrigin()}/product/${product.id}`;
    await Share.share({ message: `${product.title}\n${link}` });
    try {
      await api(`/api/products/${product.id}/share`, { method: "POST" });
    } catch {
      /* local share still ok */
    }
  }

  function cycleImage() {
    if (gallery.length < 2) return;
    const next = (imageIndex + 1) % gallery.length;
    setImageIndex(next);
    galleryRef.current?.scrollToIndex({ index: next, animated: true });
  }

  function openZoom(at = imageIndex) {
    const uri = gallery[at];
    if (!uri || isVideoUrl(uri)) return;
    const photoAt = Math.max(0, photos.indexOf(uri));
    setZoomIndex(photoAt);
    setZoomOpen(true);
    requestAnimationFrame(() => {
      zoomListRef.current?.scrollToIndex({ index: photoAt, animated: false });
    });
  }

  function pageFromOffset(x: number) {
    if (imageTotal <= 0) return 0;
    return Math.max(
      0,
      Math.min(imageTotal - 1, Math.round(x / Math.max(1, windowWidth))),
    );
  }

  function onGalleryScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const next = pageFromOffset(e.nativeEvent.contentOffset.x);
    if (next !== imageIndex) setImageIndex(next);
  }

  function onZoomScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const x = e.nativeEvent.contentOffset.x;
    const next = Math.max(0, Math.min(photos.length - 1, Math.round(x / Math.max(1, windowWidth))));
    if (next === zoomIndex) return;
    setZoomIndex(next);
    // Même photo dans la carte, derrière le zoom.
    const at = gallery.indexOf(photos[next] ?? "");
    if (at >= 0) {
      setImageIndex(at);
      galleryRef.current?.scrollToIndex({ index: at, animated: false });
    }
  }

  const ratingLabel = useMemo(() => {
    if (!product) return "";
    const reviews = Math.max(soldCount, likesCount, product.commentsCount ?? 0);
    const score =
      likesCount <= 0
        ? 4.5
        : Math.min(5, 3.9 + Math.min(likesCount, 180) / 180).toFixed(1);
    return `${score} (${compactCount(Math.max(1, reviews))} avis)`;
  }, [product, soldCount, likesCount]);

  const busy = pending || buying || chatting || reserving;
  const close = useGuardedClose(onClose, { busy: pending || buying || reserving });
  const outOfStock = left <= 0;
  const hasColors = Boolean(product?.colors?.length);
  const hasSizes = Boolean(product?.sizes?.length);

  return (
    <Modal
      visible={Boolean(product) && !leaving}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={close}
    >
      <View style={[styles.root, { backgroundColor: c.background }]}>
        <ToastHost />

        <View
          style={styles.hero}
          onLayout={(e) => {
            const h = Math.round(e.nativeEvent.layout.height);
            if (h > 0 && h !== heroH) setHeroH(h);
          }}
        >
          {imageTotal > 0 ? (
            <FlatList
              ref={galleryRef}
              data={gallery}
              keyExtractor={(uri, i) => `${uri}-${i}`}
              horizontal
              pagingEnabled
              style={StyleSheet.absoluteFill}
              showsHorizontalScrollIndicator={false}
              onScroll={onGalleryScroll}
              onMomentumScrollEnd={onGalleryScroll}
              scrollEventThrottle={16}
              getItemLayout={(_, index) => ({
                length: windowWidth,
                offset: windowWidth * index,
                index,
              })}
              renderItem={({ item, index }) =>
                isVideoUrl(item) ? (
                  <BuyVideo
                    uri={item}
                    active={focused && !zoomOpen && index === imageIndex}
                    width={windowWidth}
                    height={heroH}
                  />
                ) : (
                  <Pressable
                    onPress={() => openZoom(index)}
                    accessibilityLabel={`Image ${index + 1} sur ${imageTotal}`}
                    style={{ width: windowWidth, height: heroH }}
                  >
                    <ProductWallImage
                      uri={item}
                      style={{ width: windowWidth, height: heroH }}
                      recyclingKey={`buy-${item}`}
                    />
                  </Pressable>
                )
              }
            />
          ) : (
            <View
              style={{
                width: windowWidth,
                height: heroH,
                backgroundColor: c.card,
              }}
            />
          )}

          <View
            pointerEvents="box-none"
            style={[
              styles.heroChrome,
              { paddingTop: insets.top + 6, paddingHorizontal: 14 },
            ]}
          >
            <Pressable
              onPress={close}
              hitSlop={10}
              accessibilityLabel="Retour"
              style={styles.backHit}
            >
              <Ionicons name="chevron-back" size={26} color="#fff" />
            </Pressable>

            <View style={styles.heroActions}>
              {gallery[imageIndex] && !isVideoUrl(gallery[imageIndex]) ? (
                <ChromeIcon
                  icon="expand-outline"
                  label="Zoom"
                  onPress={() => openZoom(imageIndex)}
                />
              ) : null}
              <ChromeIcon
                icon="sync-outline"
                label="Image suivante"
                onPress={cycleImage}
              />
              <FavoriteButton
                liked={liked}
                onToggle={toggleLike}
                size={16}
                diameter={34}
                likedColor={c.buyStart}
                background="rgba(0,0,0,0.4)"
                particles={false}
              />
              <FavoriteButton
                kind="favorite"
                liked={saved}
                onToggle={toggleSaved}
                size={16}
                diameter={34}
                background="rgba(0,0,0,0.4)"
                particles={false}
              />
              <ChromeIcon
                icon="share-outline"
                label="Partager"
                onPress={() => void shareProduct()}
              />
            </View>
          </View>

          {imageTotal > 0 ? (
            <View style={styles.pagerWrap} pointerEvents="none">
              {imageTotal > 1 ? (
                <View style={styles.segments}>
                  {gallery.map((_, i) => (
                    <View
                      key={`seg-${i}`}
                      style={[
                        styles.segment,
                        i === imageIndex ? styles.segmentOn : styles.segmentOff,
                        { flex: 1 },
                      ]}
                    />
                  ))}
                </View>
              ) : null}
              <View style={styles.pagerPill}>
                <Text
                  style={styles.pagerText}
                  numberOfLines={1}
                  accessibilityLabel={`Image ${pagerLabel}`}
                >
                  {pagerLabel}
                </Text>
              </View>
            </View>
          ) : null}
        </View>

        <View
          style={[
            styles.panel,
            compact && styles.panelCompact,
            {
              backgroundColor: c.sheet,
              borderTopLeftRadius: panelRadius,
              borderTopRightRadius: panelRadius,
              marginTop: -panelRadius,
              paddingBottom: Math.max(8, insets.bottom + 4),
            },
          ]}
        >
          <Text
            style={[styles.title, compact && styles.titleSm, { color: c.text }]}
            numberOfLines={1}
          >
            {product?.title ?? ""}
          </Text>

          <View style={styles.metaRow}>
            <View style={styles.ratingRow}>
              <Ionicons name="star" size={12} color="#F5C518" />
              <Text style={[styles.ratingText, { color: c.textMuted }]}>
                {ratingLabel}
              </Text>
            </View>
            <Text
              style={[
                styles.price,
                compact && styles.priceSm,
                { color: c.emerald },
              ]}
            >
              {product ? formatMoney(shownPrice, product.currency) : ""}
            </Text>
          </View>

          {product && shownCompareAt && shownCompareAt > shownPrice ? (
            <Text style={[styles.compare, { color: c.textMuted }]}>
              {formatMoney(shownCompareAt, product.currency)}
            </Text>
          ) : null}

          {hasColors || hasSizes ? (
            <View style={styles.optionsRow}>
              {hasColors ? (
                <View
                  style={[styles.optionCol, hasSizes && styles.optionColHalf]}
                >
                  <Text style={[styles.optionLabel, { color: c.textMuted }]}>
                    Couleur{color ? ` · ${color}` : ""}
                  </Text>
                  <View style={styles.swatches}>
                    {product!.colors.map((item) => {
                      const selected = color === item;
                      const soldOut = !optionInStock(variants, item, null);
                      return (
                        <Pressable
                          key={item}
                          onPress={() => {
                            setColor(item);
                            // Taille épuisée dans cette couleur : la première encore en stock.
                            if (variants.length && !optionInStock(variants, item, size)) {
                              const next = product!.sizes.find((s) => optionInStock(variants, item, s));
                              if (next) setSize(next);
                            }
                          }}
                          disabled={soldOut}
                          accessibilityLabel={soldOut ? `${item}, épuisé` : item}
                          accessibilityRole="button"
                          accessibilityState={{ selected, disabled: soldOut }}
                          style={[
                            styles.swatchWrap,
                            selected && {
                              borderColor: isDark ? "#FFFFFF" : c.ink,
                            },
                            soldOut && styles.soldOut,
                          ]}
                        >
                          <ColorSwatch name={item} size={20} />
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              {hasSizes ? (
                <View
                  style={[styles.optionCol, hasColors && styles.optionColHalf]}
                >
                  <Text style={[styles.optionLabel, { color: c.textMuted }]}>
                    Taille{size ? ` · ${size}` : ""}
                  </Text>
                  <View style={styles.chips}>
                    {product!.sizes.map((item) => {
                      const on = size === item;
                      const soldOut = !optionInStock(variants, color, item);
                      return (
                        <Pressable
                          key={item}
                          onPress={() => setSize(item)}
                          disabled={soldOut}
                          accessibilityRole="button"
                          accessibilityLabel={soldOut ? `${item}, épuisé` : item}
                          accessibilityState={{ selected: on, disabled: soldOut }}
                          style={[
                            styles.chip,
                            {
                              backgroundColor: on ? c.emerald : mutedSurface,
                            },
                            soldOut && styles.soldOut,
                          ]}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              { color: on ? "#FFFFFF" : c.text },
                              soldOut && styles.soldOutText,
                            ]}
                          >
                            {item}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}

          {optionGroups.length && !own && !outOfStock ? (
            <ProductOptionsPicker
              groups={optionGroups}
              value={optionIds}
              onChange={setOptionIds}
              note={buyerNote}
              onNoteChange={setBuyerNote}
              currency={product?.currency}
            />
          ) : null}

          {outOfStock ? (
            <Text style={[styles.stockHint, { color: "#ff8a8a" }]}>
              {stockLabel(0)}
            </Text>
          ) : expiry ? (
            <Text style={[styles.stockHint, { color: c.textMuted }]}>Péremption : {expiry}</Text>
          ) : null}

          {own ? (
            <Text style={[styles.ownNote, { color: c.textMuted }]}>{translate("ownProduct")}</Text>
          ) : (
          <View style={styles.ctaStack}>
            <View style={styles.ctaRow}>
              <ShipButton
                label="Discuter"
                icon="chatbubble-ellipses-outline"
                variant="ghost"
                onPress={() => void onDiscuss()}
                busy={chatting}
                disabled={busy}
                style={styles.ctaThird}
                accessibilityLabel="Discuter avec le vendeur"
              />
              <ShipButton
                label="Réserver"
                icon="time-outline"
                variant="green"
                onPress={() => void onReserve()}
                busy={reserving}
                disabled={busy || outOfStock}
                style={styles.ctaThird}
                accessibilityLabel="Réserver le produit"
              />
            </View>
            <ShipButton
              label={outOfStock ? "Rupture de stock" : "Acheter"}
              icon="flash"
              variant="orange"
              onPress={() => void onBuyNow()}
              busy={buying}
              disabled={busy || outOfStock}
              style={styles.buyNow}
              accessibilityLabel="Acheter maintenant"
            />
            <ShipButton
              label="Ajouter au sac seulement"
              icon="bag-handle"
              variant="white"
              onPress={() => void onAddToBag()}
              busy={pending}
              success={added}
              disabled={busy || outOfStock}
              style={styles.bagOnly}
              accessibilityLabel="Ajouter au sac seulement"
            />
          </View>
          )}
        </View>
      </View>

      <Modal
        visible={zoomOpen}
        animationType="fade"
        presentationStyle="fullScreen"
        statusBarTranslucent
        onRequestClose={() => setZoomOpen(false)}
      >
        <View style={[styles.zoomRoot, { paddingTop: insets.top }]}>
          <View style={styles.zoomBar}>
            <Pressable
              onPress={() => setZoomOpen(false)}
              hitSlop={10}
              accessibilityLabel="Fermer le zoom"
              style={styles.zoomClose}
            >
              <Ionicons name="close" size={22} color="#fff" />
            </Pressable>
            <Text style={styles.zoomCount}>
              {mediaPagerLabel(
                photos.length > 0 ? Math.min(zoomIndex + 1, photos.length) : 0,
                photos.length,
              )}
            </Text>
            <Text style={styles.zoomHint}>Pince ou double-tap</Text>
          </View>

          <FlatList
            ref={zoomListRef}
            data={photos}
            keyExtractor={(uri, i) => `zoom-${uri}-${i}`}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={onZoomScroll}
            getItemLayout={(_, index) => ({
              length: windowWidth,
              offset: windowWidth * index,
              index,
            })}
            renderItem={({ item }) => (
              <View style={{ width: windowWidth, height: windowHeight - 80 }}>
                {item ? (
                  <ZoomableImage uri={item} width={windowWidth} />
                ) : (
                  <View style={{ flex: 1, backgroundColor: "#111" }} />
                )}
              </View>
            )}
          />
        </View>
      </Modal>
    </Modal>
  );
}

/**
 * Vidéo de l'article dans la carte : elle la remplit (pas de bandes sur les
 * côtés ; une vidéo bien plus large que la carte reste entière), sans zoom,
 * et repart du début à la fin (en boucle). Toucher = pause / reprise.
 */
function BuyVideo({
  uri,
  active,
  width,
  height,
}: {
  uri: string;
  active: boolean;
  width: number;
  height: number;
}) {
  const [paused, setPaused] = useState(false);
  const poster = videoPoster(uri);
  return (
    <Pressable
      style={{ width, height }}
      onPress={() => setPaused((value) => !value)}
      accessibilityRole="button"
      accessibilityLabel={paused ? "Lire la vidéo" : "Mettre la vidéo en pause"}
    >
      <ProductWallImage
        uri={poster}
        style={{ width, height }}
        contentFit="cover"
        blurBackdrop={false}
        recyclingKey={`buy-${poster}`}
      />
      {/* Sans le son : acheter se fait au calme, le fil reprend à la fermeture. */}
      <ReelVideo uri={uri} playing={active && !paused} muted loop fitWide backdrop={poster} />
      {paused ? (
        <View pointerEvents="none" style={styles.videoPaused}>
          <View style={styles.videoPlay}>
            <Ionicons name="play" size={30} color="#FFFFFF" />
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}

function ZoomableImage({ uri, width }: { uri: string; width: number }) {
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const savedTx = useSharedValue(0);
  const savedTy = useSharedValue(0);

  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      scale.value = Math.min(4, Math.max(1, savedScale.value * e.scale));
    })
    .onEnd(() => {
      savedScale.value = scale.value;
      if (scale.value < 1.05) {
        scale.value = withTiming(1);
        savedScale.value = 1;
        tx.value = withTiming(0);
        ty.value = withTiming(0);
        savedTx.value = 0;
        savedTy.value = 0;
      }
    });

  const pan = Gesture.Pan()
    .onUpdate((e) => {
      if (scale.value <= 1) return;
      tx.value = savedTx.value + e.translationX;
      ty.value = savedTy.value + e.translationY;
    })
    .onEnd(() => {
      savedTx.value = tx.value;
      savedTy.value = ty.value;
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      if (scale.value > 1.2) {
        scale.value = withTiming(1);
        savedScale.value = 1;
        tx.value = withTiming(0);
        ty.value = withTiming(0);
        savedTx.value = 0;
        savedTy.value = 0;
      } else {
        scale.value = withTiming(2.4);
        savedScale.value = 2.4;
      }
    });

  const gesture = Gesture.Simultaneous(pinch, pan, doubleTap);

  const animStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.value },
      { translateY: ty.value },
      { scale: scale.value },
    ],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[{ flex: 1, width }, animStyle]}>
        <Image
          source={{ uri }}
          style={{ width, flex: 1 }}
          contentFit="contain"
        />
      </Animated.View>
    </GestureDetector>
  );
}

function ChromeIcon({
  icon,
  label,
  onPress,
  color = "#fff",
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  color?: string;
}) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      scaleTo={SCALE.icon}
      style={styles.chromeBtn}
    >
      <Ionicons name={icon} size={16} color={color} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: "hidden" },
  videoPaused: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  videoPlay: {
    width: 64,
    height: 64,
    borderRadius: 32,
    paddingLeft: 4,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  hero: {
    flex: 1,
    width: "100%",
    minHeight: 200,
    backgroundColor: "#0E0E14",
    overflow: "hidden",
  },
  heroChrome: {
    ...StyleSheet.absoluteFill,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  backHit: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  heroActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  chromeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(0,0,0,0.4)",
    alignItems: "center",
    justifyContent: "center",
  },
  pagerWrap: {
    position: "absolute",
    left: 18,
    right: 18,
    bottom: 36,
    alignItems: "center",
    gap: 6,
  },
  segments: {
    flexDirection: "row",
    width: "100%",
    gap: 3,
    alignItems: "center",
  },
  segment: { height: 2.5, borderRadius: 2 },
  segmentOn: { backgroundColor: "#fff", height: 3.5 },
  segmentOff: { backgroundColor: "rgba(255,255,255,0.35)" },
  pagerPill: {
    backgroundColor: "rgba(0,0,0,0.72)",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    minWidth: 64,
    alignItems: "center",
    justifyContent: "center",
  },
  pagerText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 0.8,
    includeFontPadding: false,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  panel: {
    flexGrow: 0,
    flexShrink: 0,
    paddingHorizontal: 18,
    paddingTop: 14,
    gap: 8,
    borderCurve: "continuous",
    zIndex: 2,
  },
  panelCompact: {
    paddingTop: 10,
    gap: 6,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  title: {
    fontSize: 20,
    fontWeight: "800",
    letterSpacing: -0.3,
    lineHeight: 24,
  },
  titleSm: { fontSize: 17, lineHeight: 20 },
  ratingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 1,
  },
  ratingText: { fontSize: 11, fontWeight: "500" },
  price: {
    fontSize: 20,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  priceSm: { fontSize: 17 },
  compare: {
    fontSize: 12,
    fontWeight: "600",
    textDecorationLine: "line-through",
    marginTop: -4,
  },
  optionsRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 14,
    marginTop: 2,
  },
  optionCol: { gap: 6, flexShrink: 1 },
  optionColHalf: { flex: 1 },
  optionLabel: { fontSize: 11, fontWeight: "500" },
  swatches: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  swatchWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "transparent",
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    minWidth: 36,
    minHeight: 32,
    borderRadius: 10,
    borderCurve: "continuous",
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  chipText: { fontWeight: "700", fontSize: 12 },
  soldOut: { opacity: 0.35 },
  soldOutText: { textDecorationLine: "line-through" },
  stockHint: { fontSize: 11, fontWeight: "600" },
  ownNote: { fontSize: 13, lineHeight: 18, textAlign: "center", paddingVertical: 14 },
  ctaStack: { gap: 8, paddingTop: 4 },
  ctaRow: { flexDirection: "row", gap: 8 },
  ctaThird: { flex: 1, minHeight: 48 },
  buyNow: { minHeight: 52 },
  bagOnly: { minHeight: 48 },
  zoomRoot: {
    flex: 1,
    backgroundColor: "#000",
  },
  zoomBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 12,
  },
  zoomClose: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  zoomCount: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 15,
    letterSpacing: 0.8,
    includeFontPadding: false,
    fontVariant: ["tabular-nums"],
  },
  zoomHint: {
    marginLeft: "auto",
    color: "rgba(255,255,255,0.55)",
    fontSize: 12,
    fontWeight: "500",
  },
});
