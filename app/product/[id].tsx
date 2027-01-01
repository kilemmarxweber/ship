import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import {
  router,
  useFocusEffect,
  useIsFocused,
  useLocalSearchParams,
  type Href,
} from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ShareEarnSheet } from "@/components/creator/ShareEarnSheet";
import { CommentsSheet } from "@/components/feed/Sheets";
import { ProductWallImage } from "@/components/media/ProductWallImage";
import { AddToCartButton } from "@/components/motion/AddToCartButton";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import { FavoriteButton } from "@/components/motion/FavoriteButton";
import {
  ProductToolsSheet,
  type ProductToolsTab,
} from "@/components/seller/ProductToolsSheet";
import { LongVideoCard } from "@/components/product/LongVideoCard";
import { ProductLongVideo } from "@/components/product/LongVideoPlayer";
import { ProductVideo } from "@/components/product/ProductVideo";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { ColorSwatch } from "@/components/ui/ColorSwatch";
import { ShipButton } from "@/components/ui/ShipButton";
import { api, isVideoUrl, mediaUrl } from "@/src/api";
import { parseCart } from "@/src/cart";
import { cartQueryKey } from "@/src/cart-store";
import { percentLabel, type ShareableProduct } from "@/src/creator";
import { openedCreatorLink, shareProductLink } from "@/src/creator-link";
import { friendlyError } from "@/src/errors";
import { useSheetDwell } from "@/src/feed-dwell";
import { translate } from "@/src/i18n";
import { compactCount, formatMoney } from "@/src/format";
import { coverOf, mediaList, videoPoster } from "@/src/media";
import { saveCartLine } from "@/src/offline/writes";
import { formatMeasures } from "@/src/product-measures";
import { openReport } from "@/src/report";
import {
  bumpComments,
  cachedViews,
  toggleProductFavorite,
  toggleProductLike,
} from "@/src/product-like";
import { useSession } from "@/src/session";
import { openShopPage } from "@/src/shop-nav";
import {
  productInStock,
  productStock,
  stockLabel,
  stockOriginal,
  stockSold,
} from "@/src/stock";
import { showToast } from "@/src/toast";
import type { Product } from "@/src/types";
import { findVariant, firstVariant, optionInStock, variantKey } from "@/src/variants";
import { expiryLabel } from "@/src/lots";
import { optionsState, parseOptionGroups } from "@/src/options";
import { ProductOptionsPicker } from "@/components/product/ProductOptionsPicker";
import { usePartnerAccount } from "@/src/work-account";
import { ofShop, shopNoun, theShop } from "@/src/shop-words";
import { usePrefs } from "@/src/prefs";
import { DeuxVolets } from "@/components/layout/DeuxVolets";
import {
  CONTENT_MAX,
  LARGE_BACKGROUND,
  LARGE_RADIUS,
  useEcran,
} from "@/src/useEcran";

/** Fiche article : blanc, vert confiance, touches dorées. */
const LIGHT_SHEET = {
  green: "#137A3D",
  greenDark: "#0D5F2F",
  greenBright: "#18A957",
  greenSoft: "#E8F5EC",
  greenLine: "#CFE8D7",
  bg: "#F4FAF6",
  white: "#FFFFFF",
  ink: "#0F2A1C",
  onGold: "#0F2A1C",
  body: "#2E4437",
  muted: "#5F7468",
  gold: "#F5B800",
  orange: "#E8890C",
  red: "#D92D20",
};
type Sheet = typeof LIGHT_SHEET;

/** Grand écran en thème sombre : même fond que l'accueil à deux cartes. */
const DARK_SHEET: Sheet = {
  ...LIGHT_SHEET,
  green: "#00C853",
  greenDark: "#00855A",
  greenSoft: "rgba(0,200,83,0.16)",
  greenLine: "rgba(255,255,255,0.12)",
  bg: LARGE_BACKGROUND,
  white: "#16161C",
  ink: "#FFFFFF",
  body: "rgba(255,255,255,0.82)",
  muted: "#A0A0B0",
  red: "#FF5A4F",
};

/** Un article publié il y a moins de 14 jours est « Nouveau ». */
const NEW_DAYS = 14;
const DESC_PREVIEW = 220;

type ProductWithDate = Product & {
  createdAt?: string | null;
  /** Propriétaire ou équipe de la boutique (renvoyé par le serveur). */
  canManage?: boolean;
  /** Équipier : ShopBoost (solde du propriétaire) et Réduction selon le rôle. */
  canBoost?: boolean;
  canPromo?: boolean;
  /** Article de sa propre boutique : le serveur en refuse l'achat. */
  own?: boolean;
  /** Part reversée à la personne qui fait vendre ; 0 = article non ouvert. */
  creatorCommissionBps?: number | null;
};

function isNew(product: ProductWithDate | undefined, now: number) {
  const created = product?.createdAt ? Date.parse(product.createdAt) : NaN;
  return Number.isFinite(created) && now - created < NEW_DAYS * 86_400_000;
}

function stockTone(remaining: number, original: number) {
  if (remaining <= 0) return LIGHT_SHEET.red;
  if (remaining <= Math.max(2, Math.ceil(original * 0.2))) return LIGHT_SHEET.orange;
  return LIGHT_SHEET.greenBright;
}

export default function PublishedProductScreen() {
  const insets = useSafeAreaInsets();
  /** Tablette, Fold ouvert : photo à gauche, achat à droite. */
  const { large } = useEcran();
  const darkTheme = usePrefs((state) => state.theme) !== "light";
  const look = large && darkTheme ? DARK_LOOK : LIGHT_LOOK;
  const { G, ui } = look;
  const queryClient = useQueryClient();
  const token = useSession((s) => s.token);
  const openAuth = useSession((s) => s.openAuth);
  const { id, via } = useLocalSearchParams<{
    id: string;
    via?: string;
  }>();
  // Lien d'un promoteur (ShopCreator) : le serveur lui attribuera la vente.
  useEffect(() => {
    if (id) openedCreatorLink(id, via);
  }, [via, id]);
  const [sharing, setSharing] = useState<ShareableProduct | null>(null);
  // Stock toujours relu à l'ouverture de la fiche.
  const query = useQuery({
    // Compte dans la clé : « j’aime » et outils vendeur dépendent de la session.
    queryKey: ["product", id, token ?? "guest"],
    enabled: Boolean(id),
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: () => api<{ product?: ProductWithDate }>(`/api/products/${id}`),
  });
  const product = query.data?.product;
  // Ancien serveur (sans ces champs) : rien de caché, comme avant les équipes.
  const hiddenTools: ProductToolsTab[] = [
    ...(product?.canPromo === false ? (["promo"] as const) : []),
    ...(product?.canBoost === false ? (["boost"] as const) : []),
  ];
  const shopId = product?.shop?.id;
  // Temps passé sur la fiche, tant qu'elle est l'écran affiché.
  useSheetDwell(product?.id ?? null, useIsFocused());

  // Même cache que la page boutique : les nouveautés sont souvent déjà là.
  const shopProducts = useQuery({
    queryKey: ["shop-products", shopId, "", null],
    enabled: Boolean(shopId),
    queryFn: () =>
      api<{ products: ProductWithDate[] }>(
        `/api/products?${new URLSearchParams({ shopId: shopId!, limit: "48", status: "ACTIVE" })}`,
      ),
  });

  const [now] = useState(() => Date.now());
  const [tools, setTools] = useState<ProductToolsTab | null>(null);
  // La vignette d'une vidéo n'est pas une photo en plus : la vidéo la montre.
  const gallery = useMemo(() => {
    const list = product ? mediaList(product.images) : [];
    const posters = new Set(list.filter((url) => isVideoUrl(url)).map(videoPoster));
    return list.filter((url) => !posters.has(url));
  }, [product]);
  const [picked, setPicked] = useState<{ id: string; uri: string } | null>(
    null,
  );
  const activeUri =
    picked?.id === product?.id ? picked?.uri : (gallery[0] ?? null);
  const cover = activeUri ?? (product ? coverOf(product.images) : null);
  const hasVideo = Boolean(product?.images.some((url) => isVideoUrl(url)));

  // Choix de l'acheteur, propres à l'article affiché.
  const [choice, setChoice] = useState<{
    id: string;
    size: string | null;
    color: string | null;
    qty: number;
  } | null>(null);
  const mine = choice && choice.id === product?.id ? choice : null;
  // Article à variantes : la première en stock est proposée, puis son prix et son stock.
  const variants = product?.variants;
  const hasVariants = Boolean(variants?.length);
  const first = firstVariant(variants);
  const size = mine ? mine.size : first ? first.optionSize : (product?.sizes[0] ?? null);
  const color = mine ? mine.color : first ? first.optionColor : (product?.colors[0] ?? null);
  const variant = findVariant(variants, color, size);
  const stock = !product
    ? 0
    : hasVariants
      ? productStock({ status: product.status, quantity: variant?.quantity ?? 0 })
      : productStock(product);
  // Suivi par lot : péremption de l'unité qui sera remise.
  const expiry = expiryLabel(product?.expiries?.[hasVariants ? (variant?.variantKey ?? "-") : ""]);
  // Options (accompagnements, suppléments) : propres à l'article affiché.
  const optionGroups = useMemo(() => parseOptionGroups(product?.optionGroups), [product?.optionGroups]);
  const [optionChoice, setOptionChoice] = useState<{ id: string; ids: string[]; note: string } | null>(null);
  const myOptions = optionChoice && optionChoice.id === product?.id ? optionChoice : null;
  const optionIds = myOptions?.ids ?? [];
  const buyerNote = myOptions?.note ?? "";
  const setOptions = (patch: Partial<{ ids: string[]; note: string }>) => {
    if (!product) return;
    setOptionChoice({ id: product.id, ids: optionIds, note: buyerNote, ...patch });
  };
  const options = optionsState(optionGroups, optionIds);
  const basePrice = variant?.priceCents ?? product?.priceCents ?? 0;
  const baseCompareAt = variant ? variant.compareAtCents : product?.compareAtCents;
  const shownPrice = basePrice + options.optionsCents;
  const shownCompareAt =
    baseCompareAt != null && options.optionsCents ? baseCompareAt + options.optionsCents : baseCompareAt;
  const qty =
    stock <= 0 ? 0 : Math.min(Math.max(1, mine ? mine.qty : 1), stock);
  const choose = (
    patch: Partial<{ size: string | null; color: string | null; qty: number }>,
  ) => {
    if (!product) return;
    setChoice({ id: product.id, size, color, qty, ...patch });
  };

  const [pending, setPending] = useState(false);
  const [buying, setBuying] = useState(false);
  /** « Acheter » coupe le son ; il reprend au retour sur la fiche. */
  const [held, setHeld] = useState(false);
  useFocusEffect(useCallback(() => setHeld(false), [setHeld]));
  const [showComments, setShowComments] = useState(false);
  /** Partenaire de livraison : il consulte l'article, sans acheter. */
  const partner = usePartnerAccount();
  const [expanded, setExpanded] = useState(false);

  const novelties = useMemo(() => {
    const rows = (shopProducts.data?.products ?? []).filter(
      (row) => row.id !== product?.id,
    );
    return [...rows]
      .sort(
        (a, b) =>
          (Date.parse(b.createdAt ?? "") || 0) -
          (Date.parse(a.createdAt ?? "") || 0),
      )
      .slice(0, 10);
  }, [shopProducts.data?.products, product?.id]);

  /** true seulement si l'article est vraiment dans le sac. */
  async function addToBag(): Promise<boolean> {
    if (!product) return false;
    if (!token) {
      openAuth();
      return false;
    }
    if (!productInStock({ ...product, quantity: stock }) || qty < 1) {
      showToast(translate("productOutOfStock"), "error");
      return false;
    }
    if (options.problem) {
      showToast(options.problem, "warning");
      return false;
    }
    setPending(true);
    try {
      const cached = parseCart(
        queryClient.getQueryData(cartQueryKey(token)) ?? {},
      );
      // Sans variantes : un seul stock pour tout l'article ; sinon, celui de la variante.
      const lineKey = variantKey(color, size);
      const already = cached.items
        .filter(
          (item) =>
            item.productId === product.id &&
            (!hasVariants || variantKey(item.optionColor, item.optionSize) === lineKey),
        )
        .reduce((sum, item) => sum + item.quantity, 0);
      const room = Math.max(0, stock - already);
      const addQty = Math.min(qty, room);
      if (addQty < 1) {
        showToast(
          already > 0
            ? translate("maxQtyInBag")
            : translate("productOutOfStock"),
          already > 0 ? "warning" : "error",
        );
        return false;
      }
      await saveCartLine(queryClient, token, {
        productId: product.id,
        quantity: addQty,
        increment: true,
        // Ligne affichée tout de suite : prix et stock de la variante.
        product: variant
          ? { ...product, priceCents: variant.priceCents, compareAtCents: variant.compareAtCents, quantity: variant.quantity }
          : product,
        optionColor: color,
        optionSize: size,
        optionIds,
        optionsCents: options.optionsCents,
        ...(buyerNote.trim() ? { buyerNote: buyerNote.trim() } : {}),
      });
      showToast(translate("addedToBag"), "cart");
      return true;
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : translate("addFailed"),
        "error",
      );
      return false;
    } finally {
      setPending(false);
    }
  }

  /** Achat direct : met l'article au sac puis ouvre le paiement. */
  async function buyNow() {
    if (buying || pending) return;
    setBuying(true);
    setHeld(true);
    try {
      if (await addToBag()) router.push("/(tabs)/cart" as Href);
      else setHeld(false);
    } finally {
      setBuying(false);
    }
  }

  async function like() {
    if (!product) return;
    if (!token) {
      openAuth();
      return;
    }
    const ok = await toggleProductLike(queryClient, product, "product_page");
    if (!ok) showToast("J'aime non enregistré. Réessaie.", "error");
  }

  async function favorite() {
    if (!product) return;
    if (!token) {
      openAuth();
      return;
    }
    const ok = await toggleProductFavorite(queryClient, product);
    if (!ok) showToast("Favori non enregistré. Réessaie.", "error");
  }

  function openComments() {
    if (!token) {
      openAuth();
      return;
    }
    setShowComments(true);
  }

  async function share() {
    if (!product) return;
    try {
      // Mon propre produit : lien sans code (pas de commission sur soi).
      await shareProductLink({ ...product, own: Boolean(product.canManage) });
    } catch {
      // Partage annulé.
    }
  }

  const inStock =
    stock > 0 && (!product?.status || product.status === "ACTIVE");
  const original = product ? stockOriginal(product) : 1;
  const sold = product ? stockSold(product) : 0;
  const tone = stockTone(inStock ? stock : 0, original);
  const fill = Math.max(0, Math.min(1, (inStock ? stock : 0) / original));
  const compare =
    shownCompareAt && shownCompareAt > shownPrice
      ? shownCompareAt
      : null;
  const promo =
    product?.promoPercent && product.promoPercent > 0
      ? product.promoPercent
      : compare && product
        ? Math.round((1 - shownPrice / compare) * 100)
        : null;
  const views = product
    ? (product.viewsCount ?? cachedViews(queryClient, product.id) ?? 0)
    : 0;
  const description = product?.description?.trim() ?? "";
  const longDescription = description.length > DESC_PREVIEW;
  const measures = product ? formatMeasures(product) : null;
  const shopLogo = mediaUrl(product?.shop?.logoUrl ?? undefined);

  /** Photo ou vidéo, et ses vignettes. */
  const visual = product ? (
    <>
      {/* Visuel */}
      <View style={[ui.hero, large && ui.heroLarge]}>
        {cover && isVideoUrl(cover) ? (
          <ProductVideo
            key={cover}
            uri={mediaUrl(cover) ?? cover}
            style={large ? ui.coverLarge : ui.cover}
            held={held}
          />
        ) : cover ? (
          <ProductWallImage
            uri={mediaUrl(cover) ?? cover}
            style={large ? ui.coverLarge : ui.cover}
            contentFit={large ? "cover" : undefined}
            recyclingKey={`product-hero-${cover}`}
          />
        ) : (
          <View
            style={[
              large ? ui.coverLarge : ui.cover,
              { backgroundColor: G.greenSoft },
            ]}
          />
        )}
        <View style={ui.heroBadges} pointerEvents="none">
          {isNew(product, now) ? (
            <View style={[ui.heroBadge, { backgroundColor: G.green }]}>
              <Ionicons name="sparkles" size={12} color="#fff" />
              <Text style={ui.heroBadgeText}>Nouveau</Text>
            </View>
          ) : null}
          {promo ? (
            <View style={[ui.heroBadge, { backgroundColor: G.gold }]}>
              <Text style={[ui.heroBadgeText, { color: G.onGold }]}>
                -{promo}%
              </Text>
            </View>
          ) : null}
          {hasVideo ? (
            <View
              style={[
                ui.heroBadge,
                { backgroundColor: "rgba(0,0,0,0.6)" },
              ]}
            >
              <Ionicons name="play" size={12} color="#fff" />
              <Text style={ui.heroBadgeText}>Vidéo</Text>
            </View>
          ) : null}
        </View>
        <FavoriteButton
          liked={product.likedByMe}
          onToggle={like}
          size={22}
          diameter={42}
          color={G.ink}
          likedColor={G.red}
          background={G.white}
          style={ui.heroLike}
        />
        {partner ? null : (
          <FavoriteButton
            kind="favorite"
            liked={Boolean(product.favoritedByMe)}
            onToggle={favorite}
            size={20}
            diameter={42}
            color={G.ink}
            likedColor={G.gold}
            background={G.white}
            style={[ui.heroLike, ui.heroSave]}
          />
        )}
      </View>

      {gallery.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={large ? ui.galleryLarge : undefined}
          contentContainerStyle={ui.gallery}
        >
          {gallery.map((uri) => {
            const on = (activeUri ?? gallery[0]) === uri;
            return (
              <Pressable
                key={uri}
                onPress={() => setPicked({ id: product.id, uri })}
              >
                <ProductWallImage
                  uri={isVideoUrl(uri) ? videoPoster(uri) : uri}
                  style={[ui.galleryThumb, on && ui.galleryThumbOn]}
                  blurBackdrop={false}
                  recyclingKey={`product-thumb-${uri}`}
                />
                {isVideoUrl(uri) ? (
                  <View style={ui.thumbPlay} pointerEvents="none">
                    <Ionicons name="play-circle" size={26} color="#FFFFFF" />
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </>
  ) : null;

  /** Titre, prix et statistiques. */
  const heading = product ? (
    <>
      {/* Titre, prix, statistiques */}
      <View style={ui.card}>
        {product.category ? (
          <View style={ui.catChip}>
            <Text style={ui.catText}>{product.category}</Text>
          </View>
        ) : null}
        <Text style={ui.title}>{product.title}</Text>
        <View style={ui.priceRow}>
          <Text style={ui.price}>
            {formatMoney(shownPrice, product.currency)}
          </Text>
          {compare ? (
            <Text style={ui.compare}>
              {formatMoney(compare, product.currency)}
            </Text>
          ) : null}
          {promo ? (
            <View style={ui.promoPill}>
              <Text style={ui.promoText}>-{promo}%</Text>
            </View>
          ) : null}
        </View>
        <View style={ui.stats}>
          <Stat
            look={look}
            icon="eye-outline"
            value={compactCount(views)}
            label="vues"
          />
          <Stat
            look={look}
            icon={product.likedByMe ? "heart" : "heart-outline"}
            iconColor={product.likedByMe ? G.red : G.green}
            value={compactCount(product.likesCount)}
            label="j’aime"
            onPress={like}
          />
          <Stat
            look={look}
            icon="chatbubble-ellipses-outline"
            value={compactCount(product.commentsCount)}
            label="avis"
            onPress={openComments}
          />
          <Stat
            look={look}
            icon="bag-check-outline"
            value={compactCount(sold)}
            label="vendus"
          />
        </View>
      </View>
    </>
  ) : null;

  /** Stock, Business, description. */
  const details = product ? (
    <>
      {/* Vidéo longue de l'article (prête et servie) */}
      <ProductLongVideo productId={product.id} held={held} />

      {/* Vendeur : vidéo longue (cachée tant que le serveur ne l'active pas) */}
      {product.canManage ? <LongVideoCard productId={product.id} /> : null}

      {/* Stock */}
      <View style={ui.card}>
        <View style={ui.rowBetween}>
          <View style={ui.row}>
            <View style={[ui.dot, { backgroundColor: tone }]} />
            <Text style={[ui.stockTitle, { color: tone }]}>
              {inStock ? "En stock" : "Rupture de stock"}
            </Text>
          </View>
          <Text style={ui.stockCount}>
            {stockLabel(inStock ? stock : 0)}
          </Text>
        </View>
        <View style={ui.bar}>
          <View
            style={[
              ui.barFill,
              { width: `${fill * 100}%`, backgroundColor: tone },
            ]}
          />
        </View>
        <Text style={ui.hint}>
          {sold > 0
            ? `${sold} déjà vendu${sold > 1 ? "s" : ""} · paiement protégé par Kuetu Shop`
            : "Paiement protégé par Kuetu Shop jusqu’à la réception"}
        </Text>
      </View>

      {/* Boutique */}
      {product.shop?.name ? (
        <Pressable
          style={[ui.card, ui.shopCard]}
          accessibilityRole="link"
          accessibilityLabel={`${shopNoun(product.shop.businessType).one} ${product.shop.name}`}
          onPress={() => {
            if (!product.shop?.slug) return;
            openShopPage(product.shop, product.id);
          }}
        >
          {shopLogo ? (
            <Image
              source={{ uri: shopLogo }}
              style={ui.shopLogo}
              contentFit="cover"
            />
          ) : (
            <View style={[ui.shopLogo, ui.shopLogoEmpty]}>
              <Ionicons name="storefront" size={18} color={G.green} />
            </View>
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={ui.row}>
              <Text style={ui.shopName} numberOfLines={1}>
                {product.shop.name}
              </Text>
              {product.shop.verified !== false ? (
                <Ionicons
                  name="checkmark-circle"
                  size={15}
                  color={G.green}
                />
              ) : null}
            </View>
            <Text style={ui.hint}>Voir {theShop(product.shop.businessType)} et son catalogue</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={G.green} />
        </Pressable>
      ) : null}

      {expiry && stock > 0 ? (
        <View style={[ui.card, ui.attrRow]}>
          <Ionicons name="calendar-outline" size={18} color={G.green} />
          <Text style={ui.attrText}>Péremption : {expiry}</Text>
        </View>
      ) : null}

      {product.attributeLines?.length ? (
        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Caractéristiques</Text>
          {product.attributeLines.map((line) => (
            <View key={line.key} style={ui.attrRow}>
              <Text style={ui.attrLabel}>{line.label}</Text>
              <Text style={ui.attrText}>{line.text}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {measures ? (
        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Poids et dimensions</Text>
          <Text style={ui.body}>{measures}</Text>
        </View>
      ) : null}

      {/* Description */}
      <View style={ui.card}>
        <Text style={ui.sectionTitle}>Description</Text>
        <Text
          style={ui.body}
          numberOfLines={expanded || !longDescription ? undefined : 5}
        >
          {description ||
            "Le vendeur n’a pas encore ajouté de description."}
        </Text>
        {longDescription ? (
          <Pressable onPress={() => setExpanded((v) => !v)} hitSlop={6}>
            <Text style={ui.more}>
              {expanded ? "Voir moins" : "Lire la suite"}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </>
  ) : null;

  /** Taille, couleur, quantité, options. */
  const choices = product ? (
    <>
      {/* Options */}
      {product.sizes.length > 0 ||
      product.colors.length > 0 ||
      (inStock && !partner && !product.own) ? (
        <>
        <View style={ui.card}>
          {product.sizes.length > 0 ? (
            <View style={ui.optionBlock}>
              <Text style={ui.sectionTitle}>
                {product.sizeLabel || "Taille"}
                {size ? ` · ${size}` : ""}
              </Text>
              <View style={ui.chips}>
                {product.sizes.map((s) => {
                  const on = size === s;
                  // Épuisée dans la couleur choisie : visible, pas choisissable.
                  const soldOut = !optionInStock(variants, color, s);
                  return (
                    <Pressable
                      key={s}
                      onPress={() => choose({ size: s })}
                      disabled={soldOut}
                      style={[ui.chip, on && ui.chipOn, soldOut && ui.chipSoldOut]}
                      accessibilityRole="button"
                      accessibilityLabel={soldOut ? `${s}, épuisé` : s}
                      accessibilityState={{ selected: on, disabled: soldOut }}
                    >
                      <Text style={[ui.chipText, on && ui.chipTextOn, soldOut && ui.chipTextSoldOut]}>
                        {s}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          {product.colors.length > 0 ? (
            <View style={ui.optionBlock}>
              <Text style={ui.sectionTitle}>Couleur{color ? ` · ${color}` : ""}</Text>
              <View style={ui.chips}>
                {product.colors.map((col) => {
                  const on = color === col;
                  const soldOut = !optionInStock(variants, col, null);
                  return (
                    <Pressable
                      key={col}
                      onPress={() => {
                        // Taille épuisée dans cette couleur : la première encore en stock.
                        const keep = !hasVariants || optionInStock(variants, col, size);
                        const nextSize = keep
                          ? size
                          : (product.sizes.find((s) => optionInStock(variants, col, s)) ?? size);
                        choose({ color: col, size: nextSize });
                      }}
                      disabled={soldOut}
                      style={[ui.chip, on && ui.chipOn, soldOut && ui.chipSoldOut]}
                      accessibilityRole="button"
                      accessibilityLabel={soldOut ? `${col}, épuisé` : col}
                      accessibilityState={{ selected: on, disabled: soldOut }}
                    >
                      <ColorSwatch name={col} />
                      <Text style={[ui.chipText, on && ui.chipTextOn]}>
                        {col}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          {inStock && !partner && !product.own ? (
            <View style={ui.optionBlock}>
              <Text style={ui.sectionTitle}>Quantité</Text>
              <View style={ui.qtyRow}>
                <Pressable
                  accessibilityLabel="Diminuer la quantité"
                  disabled={pending || qty <= 1}
                  onPress={() => choose({ qty: Math.max(1, qty - 1) })}
                  style={[ui.qtyBtn, (pending || qty <= 1) && ui.qtyOff]}
                >
                  <Ionicons name="remove" size={18} color={G.green} />
                </Pressable>
                <AnimatedCounter value={qty} style={ui.qtyValue} />
                <Pressable
                  accessibilityLabel="Augmenter la quantité"
                  disabled={pending || qty >= stock}
                  onPress={() =>
                    choose({ qty: Math.min(stock, qty + 1) })
                  }
                  style={[
                    ui.qtyBtn,
                    (pending || qty >= stock) && ui.qtyOff,
                  ]}
                >
                  <Ionicons name="add" size={18} color={G.green} />
                </Pressable>
                <Text style={ui.hint}>max {stock}</Text>
              </View>
            </View>
          ) : null}
        </View>
        {optionGroups.length && inStock && !partner && !product.own ? (
          <View style={ui.card}>
            <ProductOptionsPicker
              groups={optionGroups}
              value={optionIds}
              onChange={(ids) => setOptions({ ids })}
              note={buyerNote}
              onNoteChange={(note) => setOptions({ note })}
              currency={product.currency}
            />
          </View>
        ) : null}
        </>
      ) : null}
    </>
  ) : null;

  /** Partage, outils du vendeur, nouveautés. */
  const extras = product ? (
    <>
      {/* Gagne sans stock : partager l'article et toucher la part offerte. */}
      {!product.canManage && !product.own && !partner && inStock && (product.creatorCommissionBps ?? 0) > 0 ? (
        <Pressable
          onPress={() => {
            if (!token) return openAuth();
            const priceCents = product.priceCents;
            const bps = product.creatorCommissionBps ?? 0;
            setHeld(true);
            setSharing({
              id: product.id,
              title: product.title,
              priceCents,
              currency: product.currency ?? "USD",
              bps,
              gainCents: Math.floor((priceCents * bps) / 10_000),
              shopName: product.shop?.name ?? "le Business",
              shopId: product.shop?.id,
            });
          }}
          style={ui.card}
          accessibilityRole="button"
        >
          <Text style={ui.toolsTitle}>
            Gagne {formatMoney(Math.floor((product.priceCents * (product.creatorCommissionBps ?? 0)) / 10_000), product.currency)} en partageant
          </Text>
          <Text style={ui.hint}>
            {percentLabel(product.creatorCommissionBps ?? 0)} par vente venue de ton lien, sans stock.
          </Text>
        </Pressable>
      ) : null}

      {/* Vendeur : réduction, ShipBoost, ShipCreator ; après la fiche, pas au milieu. */}
      {product.canManage ? (
        <View style={ui.card}>
          <Text style={ui.toolsTitle}>Promo et visibilité</Text>
          <View style={ui.toolsRow}>
            {(
              [
                ["promo", "Réduction", "pricetag-outline"],
                ["boost", "ShopBoost", "flash-outline"],
                ["creator", "ShopCreator", "people-outline"],
              ] as const
            )
              .filter(([key]) => !hiddenTools.includes(key))
              .map(([key, label, icon]) => (
              <Pressable
                key={key}
                // La commission a son propre écran.
                onPress={() => (key === "creator" ? router.push(`/commission/${product.id}` as Href) : setTools(key))}
                style={ui.toolBtn}
                accessibilityRole="button"
              >
                <Ionicons name={icon} size={18} color={G.green} />
                <Text style={ui.toolText} numberOfLines={1}>
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {/* Nouveautés de la boutique */}
      {novelties.length > 0 ? (
        <View style={{ gap: 10 }}>
          <View style={ui.rowBetween}>
            <Text style={ui.sectionTitle}>Nouveautés {ofShop(product.shop?.businessType)}</Text>
            {product.shop?.slug ? (
              <Pressable
                hitSlop={8}
                onPress={() => openShopPage(product.shop)}
              >
                <Text style={ui.more}>Tout voir</Text>
              </Pressable>
            ) : null}
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 10 }}
          >
            {novelties.map((row) => {
              const thumb = coverOf(row.images);
              return (
                <Pressable
                  key={row.id}
                  style={ui.novelty}
                  onPress={() =>
                    router.push({
                      pathname: "/product/[id]",
                      params: { id: row.id },
                    })
                  }
                >
                  {thumb ? (
                    <ProductWallImage
                      uri={mediaUrl(thumb) ?? thumb}
                      style={ui.noveltyImg}
                      blurBackdrop={false}
                      recyclingKey={`novelty-${row.id}`}
                    />
                  ) : (
                    <View
                      style={[
                        ui.noveltyImg,
                        { backgroundColor: G.greenSoft },
                      ]}
                    />
                  )}
                  {isNew(row, now) ? (
                    <View style={ui.noveltyNew}>
                      <Text style={ui.noveltyNewText}>Nouveau</Text>
                    </View>
                  ) : null}
                  <Text style={ui.noveltyTitle} numberOfLines={1}>
                    {row.title}
                  </Text>
                  <Text style={ui.noveltyPrice}>
                    {formatMoney(row.priceCents, row.currency)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </>
  ) : null;

  /** Total et boutons d'achat. */
  const footer =
    !product || partner ? null : product.own ? (
  <View style={[
          ui.footer,
          large
            ? ui.footerLarge
            : { paddingBottom: Math.max(14, insets.bottom + 8) },
        ]}>
    <Text style={ui.ownNote}>{translate("ownProduct")}</Text>
  </View>
  ) : (
  <View
    style={[
      ui.footer,
      large
        ? ui.footerLarge
        : { paddingBottom: Math.max(14, insets.bottom + 8) },
    ]}
  >
    <View style={[ui.footTotal, large && ui.footTotalLarge]}>
      <Text style={ui.footLabel}>Total</Text>
      <Text style={ui.footPrice} numberOfLines={1}>
        {formatMoney(
          shownPrice * Math.max(1, qty),
          product.currency,
        )}
      </Text>
    </View>
    <View style={[ui.ctaRow, large && ui.ctaRowLarge]}>
      <AddToCartButton
        onAdd={addToBag}
        label="Au sac"
        outOfStock={!inStock}
        disabled={buying}
        gradient={[G.greenBright, G.green]}
        style={ui.ctaWrap}
        fillStyle={ui.cta}
        textStyle={ui.ctaText}
      />
      {inStock ? (
        <ShipButton
          label="Acheter"
          icon="flash"
          variant="orange"
          onPress={() => void buyNow()}
          busy={buying}
          disabled={pending}
          style={ui.buyNow}
          accessibilityLabel="Acheter maintenant"
        />
      ) : null}
    </View>
  </View>
  );

  return (
    <View style={[ui.root, { backgroundColor: G.bg }]}>
      <View
        style={[
          ui.head,
          large && ui.headLarge,
          { paddingTop: insets.top + 8 },
        ]}
      >
        <IconBackButton color={G.ink} />
        <Text style={ui.headTitle} numberOfLines={1}>
          Détails de l’article
        </Text>
        <View style={ui.headActions}>
          <Pressable
            onPress={() => void share()}
            hitSlop={8}
            style={ui.headBtn}
            accessibilityLabel="Partager l’article"
          >
            <Ionicons name="share-outline" size={21} color={G.ink} />
          </Pressable>
          {product && !product.canManage ? (
            <Pressable
              onPress={() =>
                openReport({ type: "PRODUCT", id: product.id, label: product.title })
              }
              hitSlop={8}
              style={ui.headBtn}
              accessibilityRole="button"
              accessibilityLabel="Signaler cet article"
            >
              <Ionicons name="flag-outline" size={20} color={G.ink} />
            </Pressable>
          ) : null}
          {partner ? null : (
            <Pressable
              onPress={() => router.push("/(tabs)/cart" as Href)}
              hitSlop={8}
              style={ui.headBtn}
              accessibilityLabel="Ouvrir le sac"
            >
              <Ionicons name="bag-handle-outline" size={21} color={G.ink} />
            </Pressable>
          )}
        </View>
      </View>

      {query.isLoading ? (
        <ActivityIndicator color={G.green} style={{ marginTop: 40 }} />
      ) : !product ? (
        <Text style={ui.empty}>Publication introuvable</Text>
      ) : (
        <>
          {large ? (
            <DeuxVolets left={visual} footer={footer}>
              {heading}
              {choices}
              {details}
              {extras}
            </DeuxVolets>
          ) : (
            <>
              <ScrollView
                contentContainerStyle={{
                  paddingHorizontal: 16,
                  paddingTop: 4,
                  paddingBottom: insets.bottom + 120,
                  gap: 12,
                }}
                showsVerticalScrollIndicator={false}
              >
                {visual}
                {heading}
                {details}
                {choices}
                {extras}
              </ScrollView>
              {footer}
            </>
          )}

          <ShareEarnSheet
            product={sharing}
            onClose={() => {
              setSharing(null);
              setHeld(false);
            }}
          />
          <CommentsSheet
            product={showComments ? product : null}
            onClose={() => setShowComments(false)}
            onPosted={(pid) => bumpComments(queryClient, pid, 1)}
            onDeleted={(pid) => bumpComments(queryClient, pid, -1)}
          />
          {product.canManage ? (
            <ProductToolsSheet
              productId={tools ? product.id : null}
              initialTab={tools ?? "promo"}
              onClose={() => setTools(null)}
              onChanged={() => void query.refetch()}
              hide={hiddenTools}
            />
          ) : null}
        </>
      )}
    </View>
  );
}

function Stat({
  icon,
  value,
  label,
  onPress,
  look: { G, ui },
  iconColor = G.green,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  value: string;
  label: string;
  onPress?: () => void;
  look: Look;
  iconColor?: string;
}) {
  return (
    <Pressable
      style={ui.stat}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : "text"}
      accessibilityLabel={`${value} ${label}`}
    >
      <Ionicons name={icon} size={18} color={iconColor} />
      <Text style={ui.statValue}>{value}</Text>
      <Text style={ui.statLabel}>{label}</Text>
    </Pressable>
  );
}

const makeUi = (G: Sheet) => StyleSheet.create({
  root: { flex: 1 },
  head: {
    paddingHorizontal: 12,
    paddingBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: G.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: G.greenLine,
  },
  headTitle: { flex: 1, color: G.ink, fontSize: 16, fontWeight: "800" },
  headActions: { flexDirection: "row", alignItems: "center" },
  headBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: { textAlign: "center", marginTop: 40, color: G.muted },
  hero: {
    borderRadius: 22,
    overflow: "hidden",
    backgroundColor: G.white,
    borderWidth: 1,
    borderColor: G.greenLine,
  },
  cover: {
    width: "100%",
    minHeight: 280,
    aspectRatio: 4 / 5,
    backgroundColor: "#0E0E14",
  },
  heroBadges: {
    position: "absolute",
    top: 12,
    left: 12,
    flexDirection: "row",
    gap: 6,
  },
  heroBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  heroBadgeText: { color: "#fff", fontSize: 12, fontWeight: "800" },
  heroSave: { top: 60 },
  heroLike: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: G.white,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  gallery: { gap: 10, paddingVertical: 2 },
  galleryThumb: {
    width: 64,
    height: 80,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "transparent",
  },
  galleryThumbOn: { borderColor: G.green },
  thumbPlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  card: {
    backgroundColor: G.white,
    borderRadius: 18,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: G.greenLine,
  },
  catChip: {
    alignSelf: "flex-start",
    backgroundColor: G.greenSoft,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  catText: { color: G.green, fontSize: 12, fontWeight: "800" },
  title: { color: G.ink, fontSize: 22, fontWeight: "900", lineHeight: 28 },
  priceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
  },
  price: { color: G.green, fontSize: 26, fontWeight: "900" },
  compare: { color: G.muted, fontSize: 15, textDecorationLine: "line-through" },
  promoPill: {
    backgroundColor: G.gold,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  promoText: { color: G.onGold, fontSize: 13, fontWeight: "900" },
  stats: {
    flexDirection: "row",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: G.greenLine,
    paddingTop: 12,
    marginTop: 2,
  },
  stat: { flex: 1, alignItems: "center", gap: 2 },
  statValue: { color: G.ink, fontSize: 15, fontWeight: "900" },
  statLabel: { color: G.muted, fontSize: 11, fontWeight: "600" },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  stockTitle: { fontSize: 15, fontWeight: "900" },
  stockCount: { color: G.ink, fontSize: 13, fontWeight: "700" },
  bar: {
    height: 8,
    borderRadius: 4,
    backgroundColor: G.greenSoft,
    overflow: "hidden",
  },
  barFill: { height: "100%", borderRadius: 4 },
  hint: { color: G.muted, fontSize: 12, lineHeight: 17 },
  toolsTitle: { color: G.ink, fontSize: 15, fontWeight: "900" },
  toolsRow: { flexDirection: "row", gap: 8 },
  toolBtn: {
    flex: 1,
    alignItems: "center",
    gap: 4,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: G.greenSoft,
  },
  // Texte étiré : jamais ajusté à son contenu (gras coupé sur OnePlus/OPPO).
  toolText: {
    alignSelf: "stretch",
    textAlign: "center",
    color: G.ink,
    fontSize: 12,
    fontWeight: "800",
  },
  shopCard: { flexDirection: "row", alignItems: "center", gap: 12 },
  shopLogo: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 2,
    borderColor: G.green,
  },
  shopLogoEmpty: {
    backgroundColor: G.greenSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  shopName: { color: G.ink, fontSize: 15, fontWeight: "800", flexShrink: 1 },
  sectionTitle: { color: G.ink, fontSize: 15, fontWeight: "900" },
  body: { color: G.body, fontSize: 14, lineHeight: 21 },
  attrRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  attrLabel: { width: 130, color: G.muted, fontSize: 13, lineHeight: 19 },
  attrText: { flex: 1, minWidth: 0, color: G.ink, fontSize: 14, lineHeight: 19, fontWeight: "700" },
  more: { color: G.green, fontSize: 13, fontWeight: "800" },
  optionBlock: { gap: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: G.greenLine,
    backgroundColor: G.white,
    borderRadius: 999,
    paddingHorizontal: 14,
    minHeight: 42,
  },
  chipOn: { borderColor: G.green, backgroundColor: G.greenSoft },
  chipText: { color: G.ink, fontWeight: "700", fontSize: 13 },
  chipTextOn: { color: G.green, fontWeight: "900" },
  chipSoldOut: { opacity: 0.4 },
  chipTextSoldOut: { textDecorationLine: "line-through" },
  qtyRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  qtyBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: G.greenSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  qtyOff: { opacity: 0.35 },
  qtyValue: {
    color: G.ink,
    fontSize: 18,
    fontWeight: "900",
    minWidth: 24,
    textAlign: "center",
  },
  novelty: {
    width: 140,
    backgroundColor: G.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: G.greenLine,
    overflow: "hidden",
    paddingBottom: 10,
  },
  noveltyImg: { width: "100%", height: 150 },
  noveltyNew: {
    position: "absolute",
    top: 8,
    left: 8,
    backgroundColor: G.green,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  noveltyNewText: { color: "#fff", fontSize: 10, fontWeight: "800" },
  noveltyTitle: {
    color: G.ink,
    fontSize: 13,
    fontWeight: "700",
    paddingHorizontal: 10,
    paddingTop: 8,
  },
  noveltyPrice: {
    color: G.green,
    fontSize: 14,
    fontWeight: "900",
    paddingHorizontal: 10,
    paddingTop: 2,
  },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: G.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: G.greenLine,
  },
  ownNote: { flex: 1, color: G.muted, fontSize: 13, lineHeight: 18, textAlign: "center" },
  footLabel: { color: G.muted, fontSize: 11, fontWeight: "700" },
  footPrice: { color: G.ink, fontSize: 18, fontWeight: "900" },
  footTotal: { flexShrink: 1, maxWidth: "34%" },
  ctaRow: { flex: 1, flexDirection: "row", gap: 8 },
  ctaWrap: { flex: 1, borderRadius: 16, overflow: "hidden" },
  buyNow: { flex: 1, minHeight: 52, borderRadius: 16 },
  cta: {
    minHeight: 52,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  ctaText: { color: "#fff", fontWeight: "900", fontSize: 15 },
  // Grand écran : la photo remplit son volet, l'achat est au bas de l'autre.
  headLarge: {
    width: "100%",
    maxWidth: CONTENT_MAX,
    alignSelf: "center",
    backgroundColor: "transparent",
    borderBottomWidth: 0,
  },
  heroLarge: { flex: 1, borderRadius: LARGE_RADIUS },
  coverLarge: { width: "100%", height: "100%", backgroundColor: "#0E0E14" },
  galleryLarge: { flexGrow: 0, flexShrink: 0 },
  footerLarge: {
    position: "relative",
    flexDirection: "column",
    alignItems: "stretch",
    gap: 10,
    padding: 14,
    borderWidth: 1,
    borderTopWidth: 1,
    borderColor: G.greenLine,
    borderRadius: 18,
  },
  footTotalLarge: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
  },
  ctaRowLarge: { flexGrow: 0, flexShrink: 0, flexBasis: "auto" },
});

type Look = { G: Sheet; ui: ReturnType<typeof makeUi> };
const LIGHT_LOOK: Look = { G: LIGHT_SHEET, ui: makeUi(LIGHT_SHEET) };
const DARK_LOOK: Look = { G: DARK_SHEET, ui: makeUi(DARK_SHEET) };
