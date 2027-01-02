import { useFenetre } from "@/components/layout/Colonne";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ProductWallImage } from "@/components/media/ProductWallImage";
import {
  ShopPicker,
  type ShopPickerShop,
} from "@/components/profile/ShopPicker";
import { MediaStrip } from "@/components/publish/MediaStrip";
import {
  MusicStudio,
  uploadLocalSoundtrack,
} from "@/components/publish/MusicStudio";
import { AttributeFields, type AttributeLook } from "@/components/publish/AttributeFields";
import { ProductMeasuresFields } from "@/components/publish/ProductMeasuresFields";
import { ProductToolsSheet } from "@/components/seller/ProductToolsSheet";
import { StockOnlySheet } from "@/components/seller/StockOnlySheet";
import { ShipRewardsCard } from "@/components/seller/ShipRewardsCard";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";
import { PagedMore } from "@/components/ui/PagedMore";
import { SheetReduce } from "@/components/ui/SheetReduce";
import { api, mediaUrl } from "@/src/api";
import { askConfirm } from "@/src/confirm";
import { isCancel } from "@/src/export-doc";
import { formatMoney } from "@/src/format";
import { coverOf } from "@/src/media";
import { shareMontageVideo } from "@/src/montage/render";
import { useChanged, useGuardedClose } from "@/src/nav/back";
import {
  APP_CURRENCIES,
  priceToCents,
  sanitizePriceInput,
  type AppCurrency,
} from "@/src/product-options";
import {
  attributeIssue,
  attributePayload,
  initialDraft,
  useCategorySchemas,
  type AttributeDraft,
  type AttributeValue,
  type DraftValue,
} from "@/src/product-attributes";
import {
  editsFromVariants,
  variantIssue,
  variantPayload,
  variantRows,
  type VariantEdits,
} from "@/src/variants";
import { VariantEditor } from "@/components/publish/VariantEditor";
import { OptionGroupsEditor } from "@/components/publish/OptionGroupsEditor";
import {
  draftsFromGroups,
  optionDraftIssue,
  optionDraftPayload,
  type OptionGroupDraft,
} from "@/src/options";
import { measuresError, pickMeasures } from "@/src/product-measures";
import { useSession } from "@/src/session";
import { shopCan, type ShopPermission, type ShopTeamAccess } from "@/src/shop-roles";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import type { Product } from "@/src/types";
import { useColors } from "@/src/use-colors";
import { usePaged } from "@/src/use-paged";
import {
  LOCAL_SOUNDTRACK_ID,
  normalizeMotions,
  type LocalSoundtrackClip,
} from "@/src/soundtrack";
import { friendlyError } from "@/src/errors";
import { myShopsQuery } from "@/src/my-shops";
import { LOT_CATEGORIES, lotsHref } from "@/src/lots";

type Tab = "all" | "ACTIVE" | "DRAFT" | "HIDDEN" | "SOLD";

type SellerProduct = Product & {
  location?: string | null;
  imageMotions?: string[];
  attributes?: Record<string, AttributeValue> | null;
  attributesVersion?: number | null;
};

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: "Publié",
  DRAFT: "Brouillon",
  HIDDEN: "Archivé",
  SOLD: "Épuisé",
};

const TABS: { key: Tab; label: string }[] = [
  { key: "all", label: "Tous" },
  { key: "ACTIVE", label: "Publiés" },
  { key: "DRAFT", label: "Brouillons" },
  { key: "HIDDEN", label: "Archivés" },
  { key: "SOLD", label: "Épuisés" },
];

function parseCurrency(value?: string): AppCurrency {
  return APP_CURRENCIES.includes(value as AppCurrency)
    ? (value as AppCurrency)
    : "USD";
}

export function SellerProductsScreen() {
  const fenetre = useFenetre();
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ shopId?: string; tab?: string }>();
  const [shopId, setShopId] = useState(
    typeof params.shopId === "string" ? params.shopId : "",
  );
  // « Paramètres des publications » ouvre directement Brouillons, Archivés…
  const [tab, setTab] = useState<Tab>(
    TABS.find((item) => item.key === params.tab)?.key ?? "all",
  );
  const [editing, setEditing] = useState<SellerProduct | null>(null);
  const [priceText, setPriceText] = useState("");
  const [qtyText, setQtyText] = useState("0");
  const [busy, setBusy] = useState(false);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [republishOpen, setRepublishOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [pendingDelete, setPendingDelete] = useState<SellerProduct | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);
  // Son de l'article en cours d'édition (ajout, changement ou retrait).
  const [soundId, setSoundId] = useState<string | null>(null);
  const [soundStartMs, setSoundStartMs] = useState(0);
  const [localClip, setLocalClip] = useState<LocalSoundtrackClip | null>(null);
  const [motions, setMotions] = useState<string[]>([]);
  const [musicOpen, setMusicOpen] = useState(false);
  const [soundLabel, setSoundLabel] = useState<string | null>(null);
  // Outils Réduction / ShipBoost / ShipCreator du produit choisi.
  const [toolsId, setToolsId] = useState<string | null>(null);
  /** Gestionnaire des stocks : feuille réduite aux quantités. */
  const [stockOf, setStockOf] = useState<SellerProduct | null>(null);
  /** Vidéo MP4 en cours de téléchargement pour le partage. */
  const [sharingId, setSharingId] = useState<string | null>(null);
  // Caractéristiques : seules les retouches sont gardées (null = vidé). Sans
  // retouche, rien n'est envoyé et un ancien article reste tel quel.
  const [attrEdits, setAttrEdits] = useState<Record<string, DraftValue | null>>({});
  // Variantes : envoyées seulement si le vendeur y touche (sinon une vente
  // faite pendant l'édition serait écrasée par l'ancien stock).
  const [variantsOn, setVariantsOn] = useState(false);
  const [variantEdits, setVariantEdits] = useState<VariantEdits>({});
  const [variantsTouched, setVariantsTouched] = useState(false);
  // Options : envoyées seulement si le vendeur y touche (ou change de devise :
  // les suppléments suivent alors la nouvelle devise).
  const [optionDrafts, setOptionDrafts] = useState<OptionGroupDraft[]>([]);
  const [optionsTouched, setOptionsTouched] = useState(false);
  const [editCurrency, setEditCurrency] = useState<string | null>(null);
  const { byCategory } = useCategorySchemas();
  const editFields = useMemo(
    () => (editing ? (byCategory.get(editing.category ?? "")?.fields ?? []) : []),
    [byCategory, editing],
  );
  const editingAttributes = editing?.attributes;
  const attrDraft = useMemo(() => {
    const draft: AttributeDraft = initialDraft(editFields, editingAttributes ?? {});
    for (const [key, value] of Object.entries(attrEdits)) {
      if (value === null) delete draft[key];
      else draft[key] = value;
    }
    return draft;
  }, [attrEdits, editFields, editingAttributes]);
  const attrTouched = Object.keys(attrEdits).length > 0;
  const look: AttributeLook = {
    text: c.text,
    muted: c.textMuted,
    border: c.fieldBorder,
    fieldBg: "rgba(127,127,140,0.12)",
    accent: c.primary,
    accentSoft: `${c.primary}22`,
    onAccent: c.primaryForeground,
  };

  async function shareVideo(item: SellerProduct) {
    if (!item.montageVideoUrl || sharingId) return;
    setSharingId(item.id);
    try {
      await shareMontageVideo(item.montageVideoUrl, item.title);
    } catch (cause) {
      if (!isCancel(cause)) {
        showToast(cause instanceof Error ? friendlyError(cause) : "Partage impossible", "error");
      }
    } finally {
      setSharingId(null);
    }
  }

  const shopsQ = useQuery({
    // Avec les boutiques où le compte est équipier (et son rôle dans chacune).
    ...myShopsQuery<{ shops?: (ShopPickerShop & ShopTeamAccess)[]; isPlatformOwner?: boolean }>(token, { team: true }),
    enabled: Boolean(token),
  });
  const shops = useMemo(() => shopsQ.data?.shops ?? [], [shopsQ.data?.shops]);
  const platform = Boolean(shopsQ.data?.isPlatformOwner);
  // Boutons selon le rôle dans la boutique de l'article ; l'API refuse le reste.
  const can = (item: SellerProduct, permission: ShopPermission) =>
    shopCan(shops.find((shop) => shop.id === item.shop.id), permission);
  const canWrite = shopId
    ? shopCan(shops.find((shop) => shop.id === shopId), "catalog.write")
    : shops.length === 0 || shops.some((shop) => shopCan(shop, "catalog.write"));

  const list = useQuery({
    queryKey: ["seller-products", token ?? "guest", shopId],
    enabled: Boolean(token),
    queryFn: () => {
      const params = new URLSearchParams({ mine: "1" });
      if (shopId) params.set("shopId", shopId);
      return api<{ products?: SellerProduct[] }>(`/api/products?${params}`);
    },
  });
  const products = useMemo(
    () => list.data?.products ?? [],
    [list.data?.products],
  );
  const filtered = useMemo(() => {
    if (tab === "all") return products;
    return products.filter((p) => p.status === tab);
  }, [products, tab]);
  const paged = usePaged(filtered, `${shopId}-${tab}-${filtered.length}`);
  const writable = useMemo(
    () => products.filter((p) => shopCan(shops.find((shop) => shop.id === p.shop.id), "catalog.write")),
    [products, shops],
  );

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["seller-products"] });
  }

  function openEdit(p: SellerProduct) {
    setEditing({ ...p });
    setPriceText(p.priceCents ? (p.priceCents / 100).toString() : "");
    setQtyText(String(p.quantity ?? 0));
    setSoundId(p.soundtrack?.id ?? null);
    setSoundStartMs(p.soundtrackStartMs ?? 0);
    setLocalClip(null);
    setMotions(p.imageMotions ?? []);
    setSoundLabel(p.soundtrack?.title ?? null);
    setMusicOpen(false);
    setAttrEdits({});
    setVariantsOn(Boolean(p.variants?.length));
    setVariantEdits(editsFromVariants(p.variants));
    setVariantsTouched(false);
    setOptionDrafts(draftsFromGroups(p.optionGroups));
    setOptionsTouched(false);
    setEditCurrency(parseCurrency(p.currency));
  }

  const vRows = editing ? variantRows(editing.colors ?? [], editing.sizes ?? [], variantEdits, { price: priceText }) : [];
  const useVariants = variantsOn && vRows.length > 0;

  const closeEdit = useGuardedClose(() => setEditing(null), {
    dirty: useChanged(
      [editing, priceText, qtyText, soundId, soundStartMs, motions, attrEdits, variantsOn, variantEdits, optionDrafts],
      editing?.id ?? "",
    ),
    busy,
  });

  async function save() {
    if (!editing) return;
    if (editing.images.length === 0) {
      showToast("Ajoutez au moins une image ou une vidéo", "error");
      return;
    }
    const invalid = measuresError(editing);
    if (invalid) {
      showToast(invalid, "error");
      return;
    }
    const attrProblem = attrTouched ? attributeIssue(editFields, attrDraft) : null;
    if (attrProblem) {
      showToast(attrProblem, "error");
      return;
    }
    const variantProblem = useVariants && variantsTouched ? variantIssue(vRows, parseCurrency(editing.currency)) : null;
    if (variantProblem) {
      showToast(variantProblem, "error");
      return;
    }
    const currencyChanged = editCurrency !== null && parseCurrency(editing.currency) !== editCurrency;
    const sendOptions = optionsTouched || (currencyChanged && optionDrafts.length > 0);
    const optionProblem = sendOptions ? optionDraftIssue(optionDrafts) : null;
    if (optionProblem) {
      showToast(optionProblem, "error");
      return;
    }
    // Prix et stock : par variante (si retouchées), sinon ceux de l'article.
    const stockBody = useVariants
      ? variantsTouched
        ? { variants: variantPayload(vRows) }
        : {}
      : {
          ...(editing.variants?.length ? { variants: [] } : {}),
          priceCents: priceToCents(priceText),
          // Suivi par lot : le stock ne se change que par les lots.
          ...(editing.lotTracking ? {} : { quantity: parseInt(qtyText || "0", 10) || 0 }),
        };
    setBusy(true);
    try {
      // Son importé du téléphone : extrait envoyé au serveur avant la mise à jour.
      let nextSoundId = soundId;
      let nextStartMs = soundId ? soundStartMs : 0;
      if (soundId === LOCAL_SOUNDTRACK_ID) {
        if (!localClip) {
          showToast("Son temporaire introuvable — réimporte", "error");
          return;
        }
        nextSoundId = await uploadLocalSoundtrack(localClip, soundStartMs);
        nextStartMs = 0;
      }
      await api(`/api/products/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          soundtrackId: nextSoundId,
          soundtrackStartMs: nextStartMs,
          imageMotions: normalizeMotions(editing.images.length, motions),
          title: editing.title,
          description: editing.description,
          ...stockBody,
          ...(sendOptions ? { optionGroups: optionDraftPayload(optionDrafts) } : {}),
          currency: parseCurrency(editing.currency),
          category: editing.category,
          ...pickMeasures(editing),
          ...(attrTouched ? { attributes: attributePayload(editFields, attrDraft) } : {}),
          images: editing.images,
          location: editing.location ?? null,
          status: editing.status,
        }),
      });
      showToast("Produit mis à jour", "success");
      setEditing(null);
      await refresh();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Échec",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(id: string, status: string) {
    setBusy(true);
    try {
      await api(`/api/products/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      showToast(
        status === "ACTIVE"
          ? "Produit publié"
          : status === "HIDDEN"
            ? "Produit archivé"
            : status === "DRAFT"
              ? "Remis en brouillon"
              : "Statut mis à jour",
        "success",
      );
      await refresh();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Échec",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  function remove(p: SellerProduct) {
    if (!p.canDelete) {
      showToast(
        "Lié à un paiement — archivez-le plutôt que de le supprimer",
        "error",
      );
      return;
    }
    setPendingDelete(p);
  }

  async function confirmRemoveProduct() {
    const p = pendingDelete;
    if (!p) return;
    setDeleting(true);
    setBusy(true);
    try {
      await api(`/api/products/${p.id}`, { method: "DELETE" });
      showToast("Produit supprimé", "success");
      setPendingDelete(null);
      await refresh();
    } catch (cause) {
      showToast(
        cause instanceof Error
          ? friendlyError(cause)
          : "Suppression impossible",
        "error",
      );
    } finally {
      setDeleting(false);
      setBusy(false);
    }
  }

  function openRepublish() {
    if (writable.length === 0) {
      showToast("Aucun produit à republier", "info");
      return;
    }
    setSelectedIds(new Set());
    setRepublishOpen(true);
  }

  function toggleRepublishProduct(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllRepublish() {
    setSelectedIds((prev) => {
      if (prev.size === writable.length) return new Set();
      return new Set(writable.map((p) => p.id));
    });
  }

  async function confirmRepublish() {
    if (selectedIds.size === 0) {
      showToast("Sélectionnez au moins un produit", "error");
      return;
    }
    setBusy(true);
    try {
      const data = await api<{ updated?: number }>("/api/products", {
        method: "PATCH",
        body: JSON.stringify({
          action: "activate_products",
          productIds: Array.from(selectedIds),
        }),
      });
      showToast(
        data.updated != null
          ? `${data.updated} produit(s) republié(s)`
          : "Produits republiés",
        "success",
      );
      setRepublishOpen(false);
      await refresh();
    } catch (cause) {
      showToast(
        cause instanceof Error
          ? friendlyError(cause)
          : "Republication impossible",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  async function changeCurrency(next: AppCurrency) {
    if (!editing) return;
    const prev = parseCurrency(editing.currency);
    if (next === prev) return;
    const apply = () => {
      setEditing({ ...editing, currency: next, priceCents: 0 });
      // Autre monnaie : les prix des variantes sont à ressaisir, et renvoyés avec.
      if (useVariants) {
        setVariantEdits(
          Object.fromEntries(vRows.map((row) => [row.key, { price: "", stock: row.stock, sku: row.sku }])),
        );
        setVariantsTouched(true);
      }
    };
    if (editing.priceCents > 0) {
      const sure = await askConfirm({
        title: "Changer la monnaie ?",
        message: "Changer de monnaie vide le prix. Continuer ?",
        confirmLabel: "Continuer",
        destructive: false,
      });
      if (!sure) return;
      apply();
      setPriceText("");
      return;
    }
    apply();
  }

  const statusColor = (status?: string) => {
    if (status === "ACTIVE") return c.emerald;
    if (status === "DRAFT") return "#FBBF24";
    return c.textMuted;
  };

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <View style={[styles.head, { paddingTop: insets.top + 8 }]}>
        <IconBackButton color={c.text} />
        <View style={styles.titleRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: c.text }]}>
              {platform ? "Produits Business" : "Mes produits"}
            </Text>
            <Text style={[styles.sub, { color: c.textMuted }]}>
              {canWrite ? "Modifier · publier · archiver · supprimer" : "Consulter · changer le stock"}
            </Text>
          </View>
        </View>
        {canWrite ? (
          <View style={styles.actions}>
            <Pressable
              onPress={openRepublish}
              disabled={busy || writable.length === 0}
              style={[
                styles.ghostBtn,
                {
                  borderColor: HAIRLINE,
                  opacity: writable.length === 0 ? 0.45 : 1,
                },
              ]}
            >
              <Ionicons
                name="checkmark-circle-outline"
                size={16}
                color={c.text}
              />
              <Text style={[styles.ghostText, { color: c.text }]}>Republier</Text>
            </Pressable>
            <Pressable
              onPress={() =>
                router.push(
                  shopId
                    ? `/publish?mode=sell&shopId=${shopId}`
                    : "/publish?mode=sell",
                )
              }
              style={[styles.add, { backgroundColor: c.primary }]}
            >
              <Ionicons name="add" size={16} color={c.primaryForeground} />
              <Text style={[styles.addText, { color: c.primaryForeground }]}>
                Créer
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {!token ? (
        <View style={styles.center}>
          <Pressable
            style={[styles.add, { backgroundColor: c.primary }]}
            onPress={openAuth}
          >
            <Text style={[styles.addText, { color: c.primaryForeground }]}>
              Se connecter
            </Text>
          </Pressable>
        </View>
      ) : list.isLoading ? (
        <ActivityIndicator color={c.primary} style={{ marginTop: 24 }} />
      ) : (
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingBottom: insets.bottom + 24,
            gap: 12,
          }}
          keyboardShouldPersistTaps="handled"
        >
          <ShopPicker
            shops={shops}
            value={shopId}
            allLabel="Tous les Business"
            onChange={setShopId}
          />
          {shopId ? <ShipRewardsCard shopId={shopId} /> : null}

          <View style={styles.tabs}>
            {TABS.map((item) => {
              const on = tab === item.key;
              const count =
                item.key === "all"
                  ? null
                  : products.filter((p) => p.status === item.key).length;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => setTab(item.key)}
                  style={[
                    styles.tab,
                    on
                      ? { backgroundColor: c.primary }
                      : { backgroundColor: "rgba(127,127,140,0.14)" },
                  ]}
                >
                  <Text
                    style={[
                      styles.tabText,
                      { color: on ? c.primaryForeground : c.textMuted },
                    ]}
                  >
                    {item.label}
                    {count != null ? ` (${count})` : ""}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {filtered.length === 0 ? (
            <View style={{ paddingVertical: 32, alignItems: "center", gap: 8 }}>
              <Text style={{ color: c.textMuted, textAlign: "center" }}>
                {canWrite ? "Aucun produit —" : "Aucun produit"}
              </Text>
              {canWrite ? (
                <Pressable onPress={() => router.push("/publish")}>
                  <Text style={{ color: c.primary, fontWeight: "800" }}>
                    créer
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <>
              {paged.visible.map((item) => {
                const cover = mediaUrl(coverOf(item.images));
                return (
                  <View
                    key={item.id}
                    style={[
                      styles.row,
                      { backgroundColor: c.card, borderColor: HAIRLINE },
                    ]}
                  >
                    <View style={styles.rowTop}>
                      {cover ? (
                        <ProductWallImage
                          uri={cover}
                          style={styles.thumb}
                          blurBackdrop={false}
                          recyclingKey={`seller-${cover}`}
                        />
                      ) : (
                        <View
                          style={[styles.thumb, { backgroundColor: "#222" }]}
                        />
                      )}
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text
                          style={[styles.name, { color: c.text }]}
                          numberOfLines={1}
                        >
                          {item.title}
                        </Text>
                        <Text style={{ color: c.textMuted, fontSize: 12 }}>
                          {/* Variantes à prix différents : le plus petit, « dès ». */}
                          {new Set(item.variants?.map((row) => row.priceCents)).size > 1 ? "dès " : ""}
                          {formatMoney(item.priceCents, item.currency)} · stock{" "}
                          {item.quantity ?? 0} ·{" "}
                          <Text
                            style={{
                              color: statusColor(item.status),
                              fontWeight: "800",
                            }}
                          >
                            {STATUS_LABEL[item.status ?? "ACTIVE"] ??
                              item.status}
                          </Text>
                          {(item.ordersCount ?? 0) > 0
                            ? ` · ${item.ordersCount} vente(s)`
                            : ""}
                        </Text>
                        <Text style={{ color: c.textMuted, fontSize: 11 }}>
                          @{item.shop.name}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.btnRow}>
                      {can(item, "catalog.write") || can(item, "stock.write") ? (
                        <Pressable
                          disabled={busy}
                          onPress={() =>
                            can(item, "catalog.write")
                              ? openEdit(item)
                              : item.lotTracking
                                ? router.push(lotsHref(item.id))
                                : setStockOf(item)
                          }
                          style={[
                            styles.chip,
                            { backgroundColor: "rgba(127,127,140,0.14)" },
                          ]}
                        >
                          <Ionicons name={can(item, "catalog.write") ? "pencil" : "layers-outline"} size={13} color={c.text} />
                          <Text style={[styles.chipText, { color: c.text }]}>
                            {can(item, "catalog.write") ? "Modifier" : "Stock"}
                          </Text>
                        </Pressable>
                      ) : null}

                      {can(item, "stock.write") && (item.lotTracking || LOT_CATEGORIES.has(item.category ?? "")) ? (
                        <Pressable
                          disabled={busy}
                          onPress={() => router.push(lotsHref(item.id))}
                          style={[styles.chip, { backgroundColor: "rgba(127,127,140,0.14)" }]}
                          accessibilityRole="button"
                          accessibilityLabel={`Lots et péremption de ${item.title}`}
                        >
                          <Ionicons name="calendar-outline" size={13} color={c.text} />
                          <Text style={[styles.chipText, { color: c.text }]}>
                            {item.lotTracking ? "Lots" : "Lots et péremption"}
                          </Text>
                        </Pressable>
                      ) : null}

                      {item.montageStatus === "READY" && item.montageVideoUrl ? (
                        <Pressable
                          disabled={busy || sharingId !== null}
                          onPress={() => void shareVideo(item)}
                          style={[
                            styles.chip,
                            { backgroundColor: "rgba(255,102,0,0.16)" },
                          ]}
                          accessibilityRole="button"
                          accessibilityLabel={`Partager la vidéo de ${item.title}`}
                        >
                          {sharingId === item.id ? (
                            <ActivityIndicator size="small" color={c.text} />
                          ) : (
                            <Ionicons name="film-outline" size={13} color={c.text} />
                          )}
                          <Text style={[styles.chipText, { color: c.text }]}>
                            Partager la vidéo
                          </Text>
                        </Pressable>
                      ) : item.montageStatus === "QUEUED" ||
                        item.montageStatus === "RUNNING" ? (
                        <View
                          style={[
                            styles.chip,
                            { borderColor: HAIRLINE, borderWidth: 1 },
                          ]}
                          accessibilityLabel="Vidéo en préparation"
                        >
                          <Ionicons name="hourglass-outline" size={13} color={c.textMuted} />
                          <Text style={[styles.chipText, { color: c.textMuted }]}>
                            Vidéo en préparation…
                          </Text>
                        </View>
                      ) : null}

                      {item.status === "ACTIVE" && can(item, "promo.manage") ? (
                        <Pressable
                          disabled={busy}
                          onPress={() => setToolsId(item.id)}
                          style={[
                            styles.chip,
                            { backgroundColor: "rgba(0,200,83,0.14)" },
                          ]}
                          accessibilityRole="button"
                          accessibilityLabel="Réduction, ShopBoost et ShopCreator"
                        >
                          <Ionicons name="rocket-outline" size={13} color={c.text} />
                          <Text style={[styles.chipText, { color: c.text }]}>
                            Promo & boost
                          </Text>
                        </Pressable>
                      ) : null}

                      {item.status === "DRAFT" && can(item, "catalog.write") ? (
                        <Pressable
                          disabled={busy}
                          onPress={() => void setStatus(item.id, "ACTIVE")}
                          style={[styles.chip, { backgroundColor: c.primary }]}
                        >
                          <Ionicons
                            name="eye-outline"
                            size={13}
                            color={c.primaryForeground}
                          />
                          <Text
                            style={[
                              styles.chipText,
                              { color: c.primaryForeground },
                            ]}
                          >
                            Publier
                          </Text>
                        </Pressable>
                      ) : null}

                      {item.status === "ACTIVE" && can(item, "catalog.write") ? (
                        <Pressable
                          disabled={busy}
                          onPress={() => void setStatus(item.id, "HIDDEN")}
                          style={[
                            styles.chip,
                            { borderColor: HAIRLINE, borderWidth: 1 },
                          ]}
                        >
                          <Ionicons
                            name="archive-outline"
                            size={13}
                            color={c.text}
                          />
                          <Text style={[styles.chipText, { color: c.text }]}>
                            Archiver
                          </Text>
                        </Pressable>
                      ) : null}

                      {item.status === "HIDDEN" && can(item, "catalog.write") ? (
                        <Pressable
                          disabled={busy}
                          onPress={() => void setStatus(item.id, "ACTIVE")}
                          style={[styles.chip, { backgroundColor: c.primary }]}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              { color: c.primaryForeground },
                            ]}
                          >
                            Republier
                          </Text>
                        </Pressable>
                      ) : null}

                      {item.status === "SOLD" && (item.quantity ?? 0) > 0 && can(item, "catalog.write") ? (
                        <Pressable
                          disabled={busy}
                          onPress={() => void setStatus(item.id, "ACTIVE")}
                          style={[styles.chip, { backgroundColor: c.primary }]}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              { color: c.primaryForeground },
                            ]}
                          >
                            Remettre en vente
                          </Text>
                        </Pressable>
                      ) : null}

                      {can(item, "catalog.write") ? (
                        <Pressable
                          disabled={busy || !item.canDelete}
                          onPress={() => remove(item)}
                          style={[
                            styles.chip,
                            {
                              borderWidth: 1,
                              borderColor: item.canDelete
                                ? "rgba(255,69,58,0.45)"
                                : HAIRLINE,
                              opacity: item.canDelete ? 1 : 0.45,
                            },
                          ]}
                        >
                          <Ionicons
                            name="trash-outline"
                            size={13}
                            color={item.canDelete ? "#FF453A" : c.textMuted}
                          />
                          <Text
                            style={[
                              styles.chipText,
                              { color: item.canDelete ? "#FF453A" : c.textMuted },
                            ]}
                          >
                            Supprimer
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                );
              })}
              <PagedMore
                hasMore={paged.hasMore}
                remaining={paged.remaining}
                onMore={paged.more}
              />
            </>
          )}
        </ScrollView>
      )}

      <ProductToolsSheet
        productId={toolsId}
        onClose={() => setToolsId(null)}
        onChanged={() => void refresh()}
        hide={(() => {
          const item = products.find((p) => p.id === toolsId);
          return item && !can(item, "owner") ? (["boost"] as const) : undefined;
        })()}
      />

      <StockOnlySheet product={stockOf} onClose={() => setStockOf(null)} onSaved={refresh} />

      <Modal
        visible={Boolean(editing)}
        animationType="slide"
        transparent
        onRequestClose={closeEdit}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.modalWrap}
        >
          <Pressable style={styles.dim} onPress={closeEdit} />
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: c.sheet,
                paddingBottom: insets.bottom + 16,
              },
              fenetre.feuille,
            ]}
          >
            <SheetReduce onPress={closeEdit} />
            <Text style={[styles.sheetTitle, { color: c.text }]}>Éditer</Text>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 12, paddingBottom: 12 }}
            >
              <Text style={[styles.label, { color: c.textMuted }]}>Titre</Text>
              <TextInput
                value={editing?.title ?? ""}
                onChangeText={(title) =>
                  setEditing((prev) => (prev ? { ...prev, title } : prev))
                }
                style={[
                  styles.input,
                  { color: c.text, backgroundColor: "rgba(127,127,140,0.12)" },
                ]}
              />
              <Text style={[styles.label, { color: c.textMuted }]}>
                Monnaie
              </Text>
              <View style={styles.tabs}>
                {APP_CURRENCIES.map((code) => {
                  const on = parseCurrency(editing?.currency) === code;
                  return (
                    <Pressable
                      key={code}
                      onPress={() => changeCurrency(code)}
                      style={[
                        styles.tab,
                        on
                          ? { backgroundColor: c.primary }
                          : { backgroundColor: "rgba(127,127,140,0.14)" },
                      ]}
                    >
                      <Text
                        style={[
                          styles.tabText,
                          { color: on ? c.primaryForeground : c.textMuted },
                        ]}
                      >
                        {code}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <View style={styles.split}>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={[styles.label, { color: c.textMuted }]}>
                    {useVariants ? "Prix de départ" : "Prix"} ({editing?.currency ?? "USD"})
                  </Text>
                  <TextInput
                    keyboardType="decimal-pad"
                    value={priceText}
                    onChangeText={(raw) =>
                      setPriceText(sanitizePriceInput(raw))
                    }
                    style={[
                      styles.input,
                      {
                        color: c.text,
                        backgroundColor: "rgba(127,127,140,0.12)",
                      },
                    ]}
                  />
                </View>
                {useVariants ? null : (
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={[styles.label, { color: c.textMuted }]}>
                    Quantité
                  </Text>
                  <TextInput
                    keyboardType="number-pad"
                    value={qtyText}
                    onChangeText={setQtyText}
                    editable={!editing?.lotTracking}
                    style={[
                      styles.input,
                      {
                        color: editing?.lotTracking ? c.textMuted : c.text,
                        backgroundColor: "rgba(127,127,140,0.12)",
                      },
                    ]}
                  />
                  {editing?.lotTracking ? (
                    <Text style={{ color: c.textMuted, fontSize: 11 }}>Suivi par lot</Text>
                  ) : null}
                </View>
                )}
              </View>
              {vRows.length ? (
                <VariantEditor
                  enabled={variantsOn}
                  onToggle={(next) => {
                    setVariantsOn(next);
                    setVariantsTouched(true);
                  }}
                  rows={vRows}
                  onChange={(next) => {
                    setVariantEdits(next);
                    setVariantsTouched(true);
                  }}
                  currency={parseCurrency(editing?.currency)}
                  look={look}
                />
              ) : null}
              <OptionGroupsEditor
                value={optionDrafts}
                onChange={(next) => {
                  setOptionDrafts(next);
                  setOptionsTouched(true);
                }}
                currency={parseCurrency(editing?.currency)}
                look={look}
              />
              {editing ? (
                <ProductMeasuresFields
                  key={editing.id}
                  value={editing}
                  onChange={(changed) =>
                    setEditing((prev) => (prev ? { ...prev, ...changed } : prev))
                  }
                />
              ) : null}
              {editFields.length ? (
                <>
                  <Text style={[styles.label, { color: c.textMuted }]}>
                    Caractéristiques
                  </Text>
                  <AttributeFields
                    fields={editFields}
                    value={attrDraft}
                    onChange={(key, next) =>
                      setAttrEdits((prev) => ({ ...prev, [key]: next ?? null }))
                    }
                    look={look}
                  />
                </>
              ) : null}
              <Text style={[styles.label, { color: c.textMuted }]}>Statut</Text>
              <View style={styles.tabs}>
                {(
                  [
                    ["DRAFT", "Brouillon"],
                    ["ACTIVE", "Publié"],
                    ["HIDDEN", "Archivé"],
                    ["SOLD", "Épuisé"],
                  ] as const
                ).map(([key, label]) => {
                  const on = editing?.status === key;
                  return (
                    <Pressable
                      key={key}
                      onPress={() =>
                        setEditing((prev) =>
                          prev ? { ...prev, status: key } : prev,
                        )
                      }
                      style={[
                        styles.tab,
                        on
                          ? { backgroundColor: c.primary }
                          : { backgroundColor: "rgba(127,127,140,0.14)" },
                      ]}
                    >
                      <Text
                        style={[
                          styles.tabText,
                          { color: on ? c.primaryForeground : c.textMuted },
                        ]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={[styles.label, { color: c.textMuted }]}>
                Description
              </Text>
              <TextInput
                multiline
                value={editing?.description ?? ""}
                onChangeText={(description) =>
                  setEditing((prev) => (prev ? { ...prev, description } : prev))
                }
                style={[
                  styles.input,
                  styles.area,
                  { color: c.text, backgroundColor: "rgba(127,127,140,0.12)" },
                ]}
              />
              <Text style={[styles.label, { color: c.textMuted }]}>Médias</Text>
              {editing ? (
                <MediaStrip
                  urls={editing.images}
                  onChange={(images) =>
                    setEditing((prev) => (prev ? { ...prev, images } : prev))
                  }
                  busy={mediaBusy}
                  setBusy={setMediaBusy}
                  category={editing.category ?? "divers"}
                />
              ) : null}
              <Text style={[styles.label, { color: c.textMuted }]}>Son</Text>
              <View
                style={[
                  styles.soundRow,
                  { backgroundColor: "rgba(127,127,140,0.12)" },
                ]}
              >
                <View
                  style={[
                    styles.soundIcon,
                    { backgroundColor: `${c.primary}22` },
                  ]}
                >
                  <Ionicons
                    name={soundId ? "musical-notes" : "musical-note-outline"}
                    size={18}
                    color={soundId ? c.primary : c.textMuted}
                  />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    style={[styles.soundTitle, { color: c.text }]}
                    numberOfLines={1}
                  >
                    {soundId ? (soundLabel ?? "Son choisi") : "Aucun son"}
                  </Text>
                  <Text
                    style={[styles.soundHint, { color: c.textMuted }]}
                    numberOfLines={1}
                  >
                    {soundId
                      ? "Joué sur tes photos dans le fil"
                      : "Ajoute une musique pour animer tes photos"}
                  </Text>
                </View>
                {soundId ? (
                  <Pressable
                    onPress={async () => {
                      const sure = await askConfirm({ title: "Retirer le son ?", confirmLabel: "Retirer" });
                      if (!sure) return;
                      setSoundId(null);
                      setSoundStartMs(0);
                      setLocalClip(null);
                      setSoundLabel(null);
                    }}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Retirer le son"
                    style={styles.soundGhost}
                  >
                    <Ionicons name="trash-outline" size={16} color="#FF453A" />
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => setMusicOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel={
                    soundId ? "Changer le son" : "Ajouter un son"
                  }
                  style={[styles.soundBtn, { backgroundColor: c.primary }]}
                >
                  <Text
                    style={[
                      styles.soundBtnText,
                      { color: c.primaryForeground },
                    ]}
                  >
                    {soundId ? "Changer" : "Ajouter"}
                  </Text>
                </Pressable>
              </View>
              {editing ? (
                <MusicStudio
                  hideEntry
                  autoPick={false}
                  open={musicOpen}
                  onOpenChange={setMusicOpen}
                  productTitle={editing.title}
                  images={editing.images}
                  soundtrackId={soundId}
                  onSoundtrackId={setSoundId}
                  startMs={soundStartMs}
                  onStartMs={setSoundStartMs}
                  localClip={localClip}
                  onLocalClip={setLocalClip}
                  imageMotions={motions}
                  onImageMotions={setMotions}
                  onTrackLabel={(label) => {
                    if (label) setSoundLabel(label);
                  }}
                  currentTrack={
                    editing.soundtrack?.id
                      ? {
                          id: editing.soundtrack.id,
                          title: editing.soundtrack.title,
                          audioUrl: editing.soundtrack.audioUrl,
                          durationMs: editing.soundtrack.durationMs,
                        }
                      : null
                  }
                />
              ) : null}
            </ScrollView>
            <View style={styles.split}>
              <Pressable
                onPress={closeEdit}
                style={[styles.ghostBtn, { flex: 1, borderColor: HAIRLINE }]}
              >
                <Text style={[styles.ghostText, { color: c.text }]}>
                  Annuler
                </Text>
              </Pressable>
              <Pressable
                disabled={busy || mediaBusy}
                onPress={() => void save()}
                style={[
                  styles.add,
                  {
                    flex: 2,
                    backgroundColor: c.primary,
                    justifyContent: "center",
                  },
                ]}
              >
                <Text style={[styles.addText, { color: c.primaryForeground }]}>
                  {busy ? "…" : "Enregistrer"}
                </Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={republishOpen}
        animationType="fade"
        transparent
        onRequestClose={() => setRepublishOpen(false)}
      >
        <View style={styles.modalWrap}>
          <Pressable
            style={styles.dim}
            onPress={() => setRepublishOpen(false)}
          />
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: c.sheet,
                paddingBottom: insets.bottom + 16,
                maxHeight: "80%",
              },
              fenetre.feuille,
            ]}
          >
            <SheetReduce onPress={() => setRepublishOpen(false)} />
            <Text style={[styles.sheetTitle, { color: c.text }]}>
              Republier des produits
            </Text>
            <Text style={{ color: c.textMuted, fontSize: 13, marginBottom: 8 }}>
              Tous vos produits — cochez 1 ou plusieurs à republier
            </Text>
            <Pressable onPress={toggleAllRepublish} hitSlop={8}>
              <Text
                style={{ color: c.primary, fontWeight: "700", fontSize: 12 }}
              >
                {selectedIds.size === writable.length
                  ? "Tout désélectionner"
                  : "Tout sélectionner"}
              </Text>
            </Pressable>
            <ScrollView style={{ maxHeight: 360, marginTop: 8 }}>
              {writable.map((p) => {
                const checked = selectedIds.has(p.id);
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => toggleRepublishProduct(p.id)}
                    style={[
                      styles.pickRow,
                      {
                        borderColor: checked ? `${c.primary}80` : HAIRLINE,
                        backgroundColor: checked
                          ? `${c.primary}12`
                          : "transparent",
                      },
                    ]}
                  >
                    <Ionicons
                      name={checked ? "checkbox" : "square-outline"}
                      size={20}
                      color={checked ? c.primary : c.textMuted}
                    />
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[styles.name, { color: c.text }]}
                        numberOfLines={1}
                      >
                        {p.title}
                      </Text>
                      <Text style={{ color: c.textMuted, fontSize: 11 }}>
                        {formatMoney(p.priceCents, p.currency)} ·{" "}
                        {STATUS_LABEL[p.status ?? "ACTIVE"] ?? p.status}
                        {p.shop?.name ? ` · @${p.shop.name}` : ""}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
            <View style={[styles.split, { marginTop: 12 }]}>
              <Pressable
                disabled={busy}
                onPress={() => setRepublishOpen(false)}
                style={[styles.ghostBtn, { flex: 1, borderColor: HAIRLINE }]}
              >
                <Text style={[styles.ghostText, { color: c.text }]}>
                  Annuler
                </Text>
              </Pressable>
              <Pressable
                disabled={busy || selectedIds.size === 0}
                onPress={() => void confirmRepublish()}
                style={[
                  styles.add,
                  {
                    flex: 1,
                    backgroundColor: c.primary,
                    justifyContent: "center",
                    opacity: selectedIds.size === 0 ? 0.45 : 1,
                  },
                ]}
              >
                <Text style={[styles.addText, { color: c.primaryForeground }]}>
                  Republier ({selectedIds.size})
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Supprimer le produit ?"
        message={
          pendingDelete
            ? `Supprimer définitivement « ${pendingDelete.title} » ? Cette action est irréversible.`
            : undefined
        }
        confirmLabel="Supprimer"
        cancelLabel="Annuler"
        destructive
        busy={deleting}
        onCancel={() => {
          if (!deleting) setPendingDelete(null);
        }}
        onConfirm={() => void confirmRemoveProduct()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  head: { paddingHorizontal: 16, paddingBottom: 12, gap: 8 },
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingRight: 16,
    overflow: "visible",
  },
  backText: {
    fontWeight: "700",
    includeFontPadding: false,
    paddingRight: 12,
    flexShrink: 0,
  },
  titleRow: { flexDirection: "row", alignItems: "flex-start" },
  title: { fontSize: 26, fontWeight: "800" },
  sub: { fontSize: 12, marginTop: 2 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  add: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 44,
  },
  addText: { fontWeight: "800" },
  ghostBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 44,
  },
  ghostText: { fontWeight: "700", fontSize: 13 },
  center: { padding: 24 },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tab: {
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 36,
    justifyContent: "center",
  },
  tabText: { fontSize: 11, fontWeight: "700" },
  row: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  rowTop: { flexDirection: "row", gap: 10 },
  thumb: { width: 56, height: 56, borderRadius: 12 },
  name: { fontWeight: "800" },
  btnRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 36,
  },
  chipText: { fontSize: 12, fontWeight: "700" },
  modalWrap: { flex: 1, justifyContent: "flex-end" },
  dim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    maxHeight: "92%",
  },
  sheetTitle: { fontSize: 18, fontWeight: "800", marginBottom: 12 },
  label: { fontSize: 12, fontWeight: "700" },
  input: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  area: { minHeight: 80, textAlignVertical: "top" },
  split: { flexDirection: "row", gap: 8 },
  pickRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 6,
  },
  soundRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 14,
    padding: 10,
  },
  soundIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  soundTitle: { fontSize: 14, fontWeight: "800" },
  soundHint: { fontSize: 11.5, marginTop: 1 },
  soundGhost: { padding: 6 },
  soundBtn: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  soundBtnText: { fontSize: 13, fontWeight: "800" },
});
