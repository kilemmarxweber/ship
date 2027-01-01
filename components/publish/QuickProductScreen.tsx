/**
 * « Nouveau produit » (écran 2 de la maquette) : filmer, mettre le prix,
 * publier, passer au suivant. La publication détaillée (plusieurs photos, son,
 * montage, variantes) reste dans SellFlow.
 */
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import type { ImagePickerAsset } from "expo-image-picker";
import { Redirect, router, type Href } from "expo-router";
import { useEffect, useRef, useState } from "react";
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

import { BackCircle, MButton, useMaquette } from "@/components/maquette/kit";
import { AttributeFields } from "@/components/publish/AttributeFields";
import { CategoryPicker } from "@/components/publish/CategoryPicker";
import { PublishCameraScreen, type PublishCameraCapture } from "@/components/publish/PublishCameraScreen";
import type { SellShop } from "@/components/publish/SellFlow";
import { SizeOptions } from "@/components/publish/SizeOptions";
import { ApiError, api, apiUpload, isVideoUrl, mediaUrl } from "@/src/api";
import { UserFacingError, friendlyError } from "@/src/errors";
import { MY_SHOPS_KEY, myShopsQuery } from "@/src/my-shops";
import { useBackLevel, useLeaveGuard } from "@/src/nav/back";
import { kvGet, kvSet } from "@/src/offline/db";
import { feedQueryKey } from "@/src/offline/keys";
import { pickFromCamera, pickMediaLibrary } from "@/src/pick-media";
import {
  attributeIssue,
  attributePayload,
  carryDraft,
  useCategorySchemas,
  type AttributeDraft,
  type SizeConfig,
} from "@/src/product-attributes";
import { CLOTHING_SIZES, SHOE_SIZES, priceToCents, sanitizePriceInput, type AppCurrency } from "@/src/product-options";
import { useRequireSession } from "@/src/require-session";
import { useSession } from "@/src/session";
import { shopCan, type ShopTeamAccess } from "@/src/shop-roles";
import { categories, categoryLabel } from "@/src/theme";
import { showToast } from "@/src/toast";
import type { Product } from "@/src/types";
import { appendUploadFile } from "@/src/upload-file";
import { canRecordWeb } from "@/src/web-recorder";
import { usePartnerAccount } from "@/src/work-account";

type Shop = SellShop & ShopTeamAccess & { _count?: { products?: number } };

type Media = {
  uri: string;
  fileName: string;
  mimeType: string;
  video: boolean;
  durationMs: number | null;
  /** Web seulement : le fichier lui-même, jamais gardé dans le brouillon. */
  file?: ImagePickerAsset["file"];
};

type Draft = {
  shopId: string;
  title: string;
  price: string;
  currency: AppCurrency;
  category: string;
  sizes: string[];
  quantity: number;
  attrs: AttributeDraft;
  media: Media | null;
  urls: string[];
};

type Upload = { state: "idle" | "sending" | "waiting" | "done" | "failed"; sent: number; error?: string };

const DRAFT_KEY = "quick-product.draft";
/** Les quatre de la maquette ; « Autres » ouvre la liste complète. */
const FEATURED = ["Vêtements", "Beauté", "Tech", "Maison"];
const MAX_SECONDS = 60;
/** Objectif de démarrage affiché : « Produit 3 sur 5 ». */
const FIRST_GOAL = 5;

const NO_OUTLINE = Platform.select({ web: { outlineStyle: "solid" as const, outlineWidth: 0 }, default: {} });

/** Sur le web, la base locale ne survit pas au rechargement. */
const browser = () => (Platform.OS === "web" && typeof window !== "undefined" ? window.localStorage : null);

function readDraft(): Partial<Draft> {
  try {
    const web = browser();
    return JSON.parse((web ? web.getItem(DRAFT_KEY) : kvGet(DRAFT_KEY)) || "{}") as Partial<Draft>;
  } catch {
    return {};
  }
}

function writeDraft(draft: Draft | null) {
  try {
    // Web : l'adresse d'un fichier choisi ne vaut plus après un rechargement.
    const media = draft?.media ? { ...draft.media, file: undefined, uri: browser() ? "" : draft.media.uri } : null;
    const value = draft ? JSON.stringify({ ...draft, media: browser() && !draft.urls.length ? null : media }) : "";
    const web = browser();
    if (web) web.setItem(DRAFT_KEY, value);
    else kvSet(DRAFT_KEY, value);
  } catch {
    /* sans stockage : la saisie reste à l'écran */
  }
}

/** Coupure de réseau : l'envoi vaut la peine d'être relancé tout seul. */
const networkFailure = (cause: unknown) =>
  (cause instanceof UserFacingError && ["offline", "unreachable", "timeout", "upload"].includes(cause.kind)) ||
  (cause instanceof ApiError && [502, 503, 504].includes(cause.status));

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const clock = (ms: number) => {
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

export function QuickProductScreen({ initialShopId }: { initialShopId?: string }) {
  const m = useMaquette();
  const { token, allowed } = useRequireSession();
  const partner = usePartnerAccount();
  const shopsQuery = useQuery({
    ...myShopsQuery<{ shops?: Shop[]; mainShopId?: string | null }>(token, { team: true }),
    enabled: Boolean(token),
    select: (data) => ({ ...data, shops: (data.shops ?? []).filter((shop) => shopCan(shop, "catalog.write")) }),
  });

  if (partner) return <Redirect href="/" />;
  if (!allowed || !shopsQuery.data) {
    return (
      <View style={[styles.flex, styles.center, { backgroundColor: m.bg }]}>
        {shopsQuery.isError ? (
          <View style={styles.failed}>
            <Text style={[styles.status, { color: m.muted }]}>
              {friendlyError(shopsQuery.error, "Tes Business sont indisponibles")}
            </Text>
            <MButton m={m} kind="outline" label="Réessayer" onPress={() => void shopsQuery.refetch()} />
          </View>
        ) : (
          <ActivityIndicator color={m.orange} />
        )}
      </View>
    );
  }
  const shops = shopsQuery.data.shops;
  // Pas encore de Business : sa création d'abord.
  if (!shops.length) return <Redirect href={"/publish?mode=sell" as Href} />;
  return (
    <QuickProductForm shops={shops} mainShopId={shopsQuery.data.mainShopId} initialShopId={initialShopId} />
  );
}

/** Brouillon du téléphone ; celui d'un autre compte est ignoré. */
function ownDraft(shops: Shop[]): Partial<Draft> {
  const draft = readDraft();
  return draft.shopId && !shops.some((shop) => shop.id === draft.shopId) ? {} : draft;
}

function QuickProductForm({
  shops,
  mainShopId,
  initialShopId,
}: {
  shops: Shop[];
  mainShopId?: string | null;
  initialShopId?: string;
}) {
  const m = useMaquette();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const token = useSession((state) => state.token);
  const { byCategory } = useCategorySchemas();

  const [start] = useState(() => ownDraft(shops));
  /** Envoi interrompu (application fermée) : le fichier est encore sur le téléphone. */
  const [pending] = useState(() => (start.media?.uri && !start.urls?.length ? start.media : null));
  const [shopId, setShopId] = useState(initialShopId || start.shopId || "");
  const [shopsOpen, setShopsOpen] = useState(false);
  const [title, setTitle] = useState(start.title ?? "");
  const [price, setPrice] = useState(start.price ?? "");
  const [currency, setCurrency] = useState<AppCurrency | null>(start.currency ?? null);
  const [category, setCategory] = useState(start.category ?? "");
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [sizes, setSizes] = useState<string[]>(start.sizes ?? []);
  const [sizesOpen, setSizesOpen] = useState(false);
  const [quantity, setQuantity] = useState(start.quantity ?? 1);
  const [attrs, setAttrs] = useState<AttributeDraft>(start.attrs ?? {});
  const [media, setMedia] = useState<Media | null>(start.media ?? null);
  const [urls, setUrls] = useState<string[]>(start.urls ?? []);
  const [upload, setUpload] = useState<Upload>(
    start.urls?.length ? { state: "done", sent: 1 } : { state: pending ? "sending" : "idle", sent: 0 },
  );
  const [busy, setBusy] = useState(false);
  /** Envoi en cours : un nouveau choix (ou la sortie) abandonne l'ancien. */
  const run = useRef(0);

  useLeaveGuard({ busy });
  const [cameraOpen, setCameraOpen] = useState(false);
  useBackLevel(cameraOpen, () => setCameraOpen(false));

  const shop = shops.find((item) => item.id === shopId) ?? shops.find((item) => item.id === mainShopId) ?? shops[0];
  const money: AppCurrency = currency ?? (shop?.currency as AppCurrency | undefined) ?? "USD";

  const serverCategories = useQuery({
    queryKey: ["catalog-categories"],
    staleTime: 5 * 60_000,
    queryFn: () => api<{ categories?: string[] }>("/api/catalog/categories"),
  });
  const known = new Set(categories.map((name) => name.toLowerCase()));
  // « Mode » vient d'un ancien serveur : elle est maintenant séparée.
  const categoryOptions = [
    ...categories,
    ...(serverCategories.data?.categories ?? []).filter(
      (name) => name.trim() !== "Mode" && !known.has(name.trim().toLowerCase()),
    ),
  ].filter((name) => name !== "Mode");
  const chips = category && !FEATURED.includes(category) ? [category, ...FEATURED.slice(0, 3)] : FEATURED;

  const schema = byCategory.get(category) ?? null;
  const sizeConfig: SizeConfig | null = schema
    ? schema.sizes
    : category === "Vêtements"
      ? { label: "Tailles", one: "Taille", presets: CLOTHING_SIZES, custom: true }
      : category === "Chaussures"
        ? { label: "Pointures", one: "Pointure", presets: SHOE_SIZES, custom: true }
        : null;
  const required = schema?.fields.filter((field) => field.required) ?? [];
  const look = {
    text: m.text,
    muted: m.muted,
    border: m.border,
    fieldBg: m.surface,
    accent: m.orange,
    accentSoft: m.orangeTint,
    onAccent: m.onAccent,
  };

  async function send(next: Media) {
    const mine = ++run.current;
    const current = () => run.current === mine;
    setUpload({ state: "sending", sent: 0 });
    for (let failures = 0; current(); ) {
      try {
        let uri = next.uri;
        if (!next.video) {
          const { normalizeProductWallStill } = await import("@/src/product-wall-image");
          uri = await normalizeProductWallStill(next.uri);
        }
        const form = new FormData();
        await appendUploadFile(form, { ...next, uri });
        form.append("variant", "product");
        const saved = await apiUpload<{ url?: string; posterUrl?: string }>("/api/upload", form, (sent) => {
          if (current()) setUpload({ state: "sending", sent });
        });
        if (!current()) return;
        if (!saved.url) throw new Error("Média non reçu");
        setUrls(saved.posterUrl ? [saved.posterUrl, saved.url] : [saved.url]);
        setUpload({ state: "done", sent: 1 });
        return;
      } catch (cause) {
        if (!current()) return;
        if (!networkFailure(cause)) {
          setUpload({ state: "failed", sent: 0, error: friendlyError(cause, "Envoi impossible") });
          return;
        }
        setUpload((before) => ({ state: "waiting", sent: before.sent }));
        failures += 1;
        await sleep(Math.min(30_000, 2000 * 2 ** (failures - 1)));
      }
    }
  }

  function take(asset: ImagePickerAsset) {
    const video = (asset.type ?? "").includes("video") || (asset.mimeType ?? "").startsWith("video/");
    if (video && (asset.duration ?? 0) > MAX_SECONDS * 1000 + 500) {
      showToast("60 secondes au plus ici. Pour une vidéo longue, passe par la publication détaillée.", "error");
      return;
    }
    const next: Media = {
      uri: asset.uri,
      fileName: asset.fileName ?? (video ? "video.mp4" : "photo.jpg"),
      mimeType: asset.mimeType ?? (video ? "video/mp4" : "image/jpeg"),
      video,
      durationMs: video ? (asset.duration ?? null) : null,
      file: asset.file,
    };
    setMedia(next);
    setUrls([]);
    void send(next);
  }

  /** Comme la publication détaillée : caméra du téléphone sur Android, écran caméra ailleurs. */
  async function pick(source: "camera" | "gallery") {
    // Un navigateur qui ne sait pas filmer ici garde le sélecteur du système.
    if (source === "camera" && Platform.OS !== "android" && (Platform.OS !== "web" || canRecordWeb())) {
      setCameraOpen(true);
      return;
    }
    try {
      const [asset] =
        source === "camera"
          ? await pickFromCamera({ kind: "videos", videoMaxDuration: MAX_SECONDS })
          : await pickMediaLibrary({ kind: "mixed", limit: 1, videoMaxDuration: MAX_SECONDS });
      if (asset) take(asset);
    } catch (cause) {
      showToast(friendlyError(cause, source === "camera" ? "Caméra indisponible" : "Fichier illisible"), "error");
    }
  }

  function filmed(shot: PublishCameraCapture) {
    setCameraOpen(false);
    const type = shot.mimeType.startsWith("video/") ? "video" : "image";
    take({ ...shot, type, width: 0, height: 0 });
  }

  useEffect(() => {
    const timer = pending ? setTimeout(() => void send(pending), 0) : null;
    return () => {
      if (timer) clearTimeout(timer);
      run.current += 1;
    };
    // Au montage seulement : reprise de l'envoi, abandon en sortant.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filled = Boolean(title.trim() || price || media || urls.length);
  useEffect(() => {
    writeDraft(
      filled
        ? { shopId: shop.id, title, price, currency: money, category, sizes, quantity, attrs, media, urls }
        : null,
    );
  }, [attrs, category, filled, media, money, price, quantity, shop.id, sizes, title, urls]);

  function chooseCategory(next: string) {
    setAttrs((before) => carryDraft(before, schema?.fields ?? [], byCategory.get(next)?.fields ?? []));
    if (next !== category) setSizes([]);
    setCategory(next);
    setCategoriesOpen(false);
  }

  async function publish(another: boolean) {
    const priceCents = priceToCents(price);
    const problem = !urls.length
      ? upload.state === "sending" || upload.state === "waiting"
        ? "Patiente : l’envoi n’est pas fini"
        : "Ajoute la vidéo ou la photo"
      : title.trim().length < 2
        ? "Indique un titre"
        : priceCents < 100
          ? `Prix minimum 1 ${money}`
          : !category
            ? "Choisis une catégorie"
            : schema
              ? attributeIssue(schema.fields, attrs)
              : null;
    if (problem) {
      showToast(problem, "error");
      return;
    }
    setBusy(true);
    try {
      const posted = await api<{ product?: Product }>("/api/products", {
        method: "POST",
        body: JSON.stringify({
          shopId: shop.id,
          title: title.trim(),
          priceCents,
          currency: money,
          quantity,
          category,
          images: urls,
          colors: [],
          sizes: sizeConfig ? sizes : [],
          ...(schema ? { attributes: attributePayload(schema.fields, attrs) } : {}),
          status: "ACTIVE",
        }),
      });
      writeDraft(null);
      void queryClient.invalidateQueries({ queryKey: ["seller-products"] });
      void queryClient.invalidateQueries({ queryKey: MY_SHOPS_KEY });
      void queryClient.invalidateQueries({ queryKey: feedQueryKey(token, "foryou") });
      showToast("Article publié", "success");
      if (another) {
        setTitle("");
        setPrice("");
        setSizes([]);
        setQuantity(1);
        setAttrs({});
        setMedia(null);
        setUrls([]);
        setUpload({ state: "idle", sent: 0 });
        void pick("camera");
        return;
      }
      const id = posted.product?.id;
      router.replace(id ? { pathname: "/", params: { focus: id } } : "/");
    } catch (cause) {
      showToast(friendlyError(cause, "Publication impossible"), "error");
    } finally {
      setBusy(false);
    }
  }

  const count = shop._count?.products;
  const rank = count === undefined ? null : count + 1;
  const poster = urls.find((url) => !isVideoUrl(url));
  const still = poster ? mediaUrl(poster) : media && !media.video ? media.uri : null;
  const isVideo = media ? media.video : urls.some((url) => isVideoUrl(url));
  const hasMedia = Boolean(media || urls.length);
  const percent = Math.round(upload.sent * 100);
  const status =
    upload.state === "sending"
      ? percent >= 100
        ? "Envoi terminé · préparation en cours…"
        : `Envoi ${percent} % · repart tout seul après une coupure de réseau`
      : upload.state === "waiting"
        ? "Pas de réseau · l’envoi repart tout seul"
        : upload.state === "failed"
          ? upload.error
          : upload.state === "done"
            ? "Envoyée. Tu peux publier."
            : hasMedia
              ? "À envoyer de nouveau"
              : "Une courte vidéo (60 s au plus) ou une photo.";

  const field = [styles.input, { color: m.text, backgroundColor: m.surface, borderColor: m.border }];
  const label = [styles.label, { color: m.muted }];
  const outline = [styles.small, { borderColor: m.border }];
  const chip = (on: boolean) => [
    styles.chip,
    on ? { borderColor: m.orange, borderWidth: 2, backgroundColor: m.orangeTint } : { borderColor: m.border },
  ];

  return (
    <View style={styles.flex}>
      <KeyboardAvoidingView
        style={[styles.flex, { backgroundColor: m.bg }]}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.page,
            { paddingTop: insets.top + 12, paddingBottom: Math.max(insets.bottom, 12) + 8 },
          ]}
        >
          <View style={styles.header}>
            <BackCircle m={m} />
            <View style={styles.grow}>
              <View style={styles.headline}>
                <Text style={[styles.title, m.title, { color: m.text }]} numberOfLines={1}>
                  Nouveau produit
                </Text>
                {rank !== null ? (
                  <Text style={[styles.hint, { color: m.muted }]}>
                    {rank <= FIRST_GOAL ? `Produit ${rank} sur ${FIRST_GOAL}` : `Produit ${rank}`}
                  </Text>
                ) : null}
              </View>
              {rank !== null && rank <= FIRST_GOAL ? (
                <View style={[styles.track, { backgroundColor: m.track }]}>
                  <View style={[styles.bar, { width: `${(rank / FIRST_GOAL) * 100}%`, backgroundColor: m.green }]} />
                </View>
              ) : null}
            </View>
          </View>

            <Pressable
              disabled={shops.length < 2}
              onPress={() => setShopsOpen((open) => !open)}
              style={[styles.banner, { backgroundColor: m.greenSoft }]}
              accessibilityRole={shops.length > 1 ? "button" : undefined}
              accessibilityLabel={`Publié chez ${shop.name}`}
            >
              <Ionicons name="storefront-outline" size={16} color={m.green} />
              <Text style={[styles.bannerText, { color: m.greenText }]} numberOfLines={1}>
                Publié chez {shop.name}
              </Text>
              {shops.length > 1 ? (
                <Ionicons name={shopsOpen ? "chevron-up" : "chevron-down"} size={16} color={m.greenText} />
              ) : null}
            </Pressable>
          {shopsOpen ? (
            <View style={styles.chips}>
              {shops.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => {
                    setShopId(item.id);
                    setCurrency((item.currency as AppCurrency | undefined) ?? null);
                    setShopsOpen(false);
                  }}
                  style={chip(item.id === shop.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: item.id === shop.id }}
                >
                  <Text style={[styles.chipText, { color: m.text }]} numberOfLines={1}>
                    {item.name}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          <View style={styles.media}>
            <Pressable
              onPress={() => void pick("camera")}
              style={[styles.tile, { backgroundColor: m.panel }]}
              accessibilityRole="button"
              accessibilityLabel={hasMedia ? "Filmer de nouveau" : "Filmer le produit"}
            >
              {still ? <Image source={{ uri: still }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
              {!hasMedia ? (
                <Ionicons name="videocam" size={28} color={m.text} />
              ) : isVideo ? (
                <Ionicons name="play" size={24} color="#fff" />
              ) : null}
              {media?.durationMs ? (
                <View style={styles.duration}>
                  <Text style={styles.durationText}>{clock(media.durationMs)}</Text>
                </View>
              ) : null}
            </Pressable>
            <View style={styles.mediaBody}>
              <Text style={[styles.strong, { color: m.text }]}>
                {!hasMedia ? "Filme ton produit" : isVideo ? "Vidéo du produit" : "Photo du produit"}
              </Text>
              {hasMedia && upload.state !== "failed" ? (
                <View style={[styles.track, { backgroundColor: m.track }]}>
                  <View style={[styles.bar, { width: `${percent}%`, backgroundColor: m.orange }]} />
                </View>
              ) : null}
              <Text style={[styles.status, { color: upload.state === "failed" ? m.orangeSoft : m.muted }]}>{status}</Text>
              <View style={styles.actions}>
                <Pressable onPress={() => void pick("camera")} style={outline} accessibilityRole="button">
                  <Text style={[styles.smallText, { color: m.text }]}>{hasMedia && isVideo ? "Refilmer" : "Filmer"}</Text>
                </Pressable>
                <Pressable onPress={() => void pick("gallery")} style={outline} accessibilityRole="button">
                  <Text style={[styles.smallText, { color: m.text }]}>Galerie</Text>
                </Pressable>
                {upload.state === "failed" && media?.uri ? (
                  <Pressable onPress={() => void send(media)} style={outline} accessibilityRole="button">
                    <Text style={[styles.smallText, { color: m.text }]}>Réessayer</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          </View>

          <View style={styles.block}>
            <Text style={label}>Titre</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Ex. Robe en wax, coupe droite"
              placeholderTextColor={m.muted}
              maxLength={120}
              accessibilityLabel="Titre"
              style={field}
            />
          </View>

          <View style={styles.block}>
            <Text style={label}>Prix</Text>
            <View style={styles.row}>
              <TextInput
                value={price}
                onChangeText={(next) => setPrice(sanitizePriceInput(next.replace(",", ".")))}
                placeholder="0"
                placeholderTextColor={m.muted}
                keyboardType="decimal-pad"
                accessibilityLabel="Prix"
                style={[field, styles.price, styles.grow, { color: m.green }]}
              />
              <View style={[styles.currencies, { borderColor: m.border }]}>
                {(["USD", "CDF", ...(money === "KW" ? ["KW" as const] : [])] as AppCurrency[]).map((item) => {
                  const on = money === item;
                  return (
                    <Pressable
                      key={item}
                      onPress={() => setCurrency(item)}
                      style={[styles.currency, on && { backgroundColor: m.green }]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={item}
                    >
                      <Text style={[styles.currencyText, { color: on ? m.onAccent : m.text }]}>
                        {item === "USD" ? "$" : item === "CDF" ? "FC" : "Kz"}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          <View style={styles.block}>
            <Text style={label}>Catégorie</Text>
            <View style={styles.chips}>
              {chips.map((name) => (
                <Pressable
                  key={name}
                  onPress={() => chooseCategory(name)}
                  style={chip(category === name)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: category === name }}
                >
                  <Text style={[styles.chipText, { color: m.text }]}>{categoryLabel(name)}</Text>
                </Pressable>
              ))}
              <Pressable
                onPress={() => setCategoriesOpen((open) => !open)}
                style={chip(false)}
                accessibilityRole="button"
                accessibilityState={{ expanded: categoriesOpen }}
              >
                <Text style={[styles.chipText, { color: m.muted }]}>Autres…</Text>
              </Pressable>
            </View>
            {categoriesOpen ? <CategoryPicker options={categoryOptions} value={category} onChange={chooseCategory} /> : null}
          </View>

          <View style={styles.columns}>
            {sizeConfig ? (
              <View style={[styles.block, styles.grow]}>
                <Text style={label}>{sizeConfig.label}</Text>
                <Pressable
                  onPress={() => setSizesOpen((open) => !open)}
                  style={[styles.box, { borderColor: m.border }]}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: sizesOpen }}
                  accessibilityLabel={`${sizeConfig.label} : ${sizes.join(", ") || "aucune"}`}
                >
                  <Text style={[styles.strong, styles.grow, { color: sizes.length ? m.text : m.muted }]} numberOfLines={1}>
                    {sizes.join(" · ") || "Choisir"}
                  </Text>
                  <Ionicons name={sizesOpen ? "chevron-up" : "chevron-down"} size={16} color={m.muted} />
                </Pressable>
              </View>
            ) : null}
            <View style={[styles.block, styles.grow]}>
              <Text style={label}>Stock</Text>
              <View style={[styles.box, styles.stepper, { borderColor: m.border }]}>
                <Pressable
                  onPress={() => setQuantity((value) => Math.max(1, value - 1))}
                  style={styles.step}
                  accessibilityRole="button"
                  accessibilityLabel="Retirer une pièce"
                >
                  <Ionicons name="remove" size={20} color={m.text} />
                </Pressable>
                <Text style={[styles.count, { color: m.text }]}>{quantity}</Text>
                <Pressable
                  onPress={() => setQuantity((value) => Math.min(9999, value + 1))}
                  style={styles.step}
                  accessibilityRole="button"
                  accessibilityLabel="Ajouter une pièce"
                >
                  <Ionicons name="add" size={20} color={m.text} />
                </Pressable>
              </View>
            </View>
          </View>
          {sizeConfig && sizesOpen ? <SizeOptions config={sizeConfig} value={sizes} onChange={setSizes} look={look} /> : null}

          {required.length ? (
            <AttributeFields
              fields={required}
              value={attrs}
              onChange={(key, next) =>
                setAttrs((before) => {
                  const after = { ...before };
                  if (next === undefined) delete after[key];
                  else after[key] = next;
                  return after;
                })
              }
              look={look}
            />
          ) : null}

          <View style={[styles.reception, { backgroundColor: m.surface }]}>
            <View style={[styles.receptionRow, { borderBottomWidth: 1, borderBottomColor: m.track }]}>
              <Text style={[styles.receptionText, { color: m.text }]}>Livraison proposée au panier</Text>
              <Ionicons name="checkmark-circle" size={22} color={m.green} />
            </View>
            <View style={styles.receptionRow}>
              <Text style={[styles.receptionText, { color: m.text }]}>Retrait sur place proposé aussi</Text>
              <Ionicons name="checkmark-circle" size={22} color={m.green} />
            </View>
          </View>

          <View style={styles.footer}>
            <Text style={[styles.draft, { color: m.muted }]}>Brouillon enregistré sur le téléphone, même hors ligne</Text>
            <MButton m={m} label="Publier" onPress={() => void publish(false)} busy={busy} />
            <MButton m={m} kind="link" label="Publier et filmer le suivant" onPress={() => void publish(true)} disabled={busy} height={36} />
            <Pressable
              onPress={() => router.push(`/publish?mode=sell&shopId=${encodeURIComponent(shop.id)}` as Href)}
              accessibilityRole="button"
            >
              <Text style={[styles.draft, { color: m.muted }]}>Plusieurs photos, son, montage : publication détaillée</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      {cameraOpen ? (
        <View style={StyleSheet.absoluteFill}>
          <PublishCameraScreen
            initialMode="60s"
            initialFacing="back"
            onClose={() => setCameraOpen(false)}
            onCaptured={filmed}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flex: 1, minWidth: 0 },
  center: { alignItems: "center", justifyContent: "center" },
  page: { flexGrow: 1, paddingHorizontal: 20, gap: 10 },
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  headline: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6 },
  title: { flex: 1, minWidth: 0, fontSize: 20 },
  hint: { fontSize: 13 },
  track: { height: 6, borderRadius: 3, overflow: "hidden" },
  bar: { height: 6 },
  banner: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10 },
  bannerText: { flex: 1, minWidth: 0, fontSize: 12 },
  media: { flexDirection: "row", gap: 12 },
  tile: { width: 96, minHeight: 112, borderRadius: 12, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  duration: { position: "absolute", bottom: 6, right: 6, backgroundColor: "rgba(0,0,0,0.6)", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  durationText: { color: "#fff", fontSize: 11, fontWeight: "600" },
  mediaBody: { flex: 1, minWidth: 0, gap: 8, justifyContent: "center" },
  strong: { fontSize: 14, fontWeight: "600" },
  status: { fontSize: 12, lineHeight: 17 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  small: { minHeight: 36, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, justifyContent: "center" },
  smallText: { fontSize: 13, fontWeight: "600", textAlign: "center", paddingHorizontal: 2 },
  block: { gap: 6 },
  label: { alignSelf: "stretch", fontSize: 13, fontWeight: "600" },
  input: { height: 46, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, fontSize: 15, ...NO_OUTLINE },
  price: { fontSize: 18, fontWeight: "700" },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  currencies: { flexDirection: "row", borderRadius: 12, borderWidth: 1, overflow: "hidden" },
  currency: { width: 52, height: 44, alignItems: "center", justifyContent: "center" },
  currencyText: { alignSelf: "stretch", textAlign: "center", fontSize: 15, fontWeight: "700" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 36, maxWidth: "100%", paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, justifyContent: "center" },
  chipText: { fontSize: 13, fontWeight: "600", textAlign: "center", paddingHorizontal: 2 },
  columns: { flexDirection: "row", gap: 12 },
  box: { height: 44, borderRadius: 12, borderWidth: 1, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 6 },
  stepper: { justifyContent: "space-between", paddingHorizontal: 0 },
  step: { width: 44, height: 42, alignItems: "center", justifyContent: "center" },
  count: { fontSize: 16, fontWeight: "700", textAlign: "center", minWidth: 40 },
  reception: { borderRadius: 12 },
  receptionRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 14 },
  receptionText: { flex: 1, minWidth: 0, fontSize: 14, fontWeight: "500" },
  footer: { marginTop: "auto", gap: 8, paddingTop: 4 },
  failed: { alignSelf: "stretch", gap: 12, paddingHorizontal: 24 },
  draft: { alignSelf: "stretch", fontSize: 12, textAlign: "center", paddingVertical: 2 },
});
