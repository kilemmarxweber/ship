import { askConfirm } from "@/src/confirm";
import { coverOf } from "@/src/media";
import { useLeaveGuard } from "@/src/nav/back";
import { variantLabel } from "@/src/variant";
import { chosenLabel } from "@/src/options";
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DeliveryPlanSummary } from "@/components/cart/DeliveryPlanSummary";
import {
    SavedAddresses,
    toDeliveryAddress,
    useSavedAddresses,
    type DeliveryAddress,
} from "@/components/cart/SavedAddresses";
import { ParcelMap } from "@/components/orders/ParcelMap";
import { TransportChoice } from "@/components/shipments/TransportChoice";
import { CityPicker } from "@/components/ui/CityPicker";
import { PlaceChips } from "@/components/ui/PlaceChips";
import { PhoneField } from "@/components/ui/PhoneField";
import { ShipButton } from "@/components/ui/ShipButton";
import { api, ApiError, apiPayment } from "@/src/api";
import { groupByShop, parseCart, type CartItem } from "@/src/cart";
import type { CartPlan } from "@/src/cart-plan";
import { cartQueryKey, useCart } from "@/src/cart-store";
import { NO_CITY, placeKey, reverseGeo, useCommunes, type CityChoice } from "@/src/cities";
import { translate } from "@/src/i18n";
import { formatMoney } from "@/src/format";
import { useReception } from "@/src/reception";
import { cartAmounts } from "@/src/wallet-pin-prompt";
import { formatDistanceM } from "@/src/tracking";
import { isValidContactPhone } from "@/src/phone";
import {
    geoErrorCode,
    getDeviceCoords,
    openAppPermissionSettings,
    openDeviceLocationSettings,
} from "@/src/geo";
import { isOnline } from "@/src/offline/network";
import { persistCart } from "@/src/offline/persist";
import {
    clearCartLines,
    removeCartLine,
    saveCartLine,
} from "@/src/offline/writes";
import {
    checkoutPath,
    type CheckoutHref,
    type CheckoutResult,
    type FulfillmentType,
} from "@/src/orders";
import {
    clearPaymentIdempotencyKey,
    paymentIdempotencyKey,
} from "@/src/pay-idempotency";
import { useSession } from "@/src/session";
import { refreshSoldProducts } from "@/src/shelf";
import { tripModes, type TransportMode, type Trip } from "@/src/shipments";
import { productInStock, stockAlertColor, stockRemaining } from "@/src/stock";
import { usePrefs } from "@/src/prefs";
import { useTabBarMetrics } from "@/src/tab-bar-metrics";
import { palettes, type ThemeColors } from "@/src/theme";
import { useColors } from "@/src/use-colors";
import type { CartInLive } from "@/src/cart-in-live";
import { showToast } from "@/src/toast";
import { friendlyError } from "@/src/errors";

function composeAddress(parts: {
  city: string;
  commune: string;
  quartier: string;
  avenue: string;
  parcelle: string;
}) {
  return [
    parts.avenue,
    parts.parcelle,
    parts.quartier,
    parts.commune,
    parts.city,
  ]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(", ");
}

/** Un colis par boutique : chacun a son propre transport. */
type QuoteRequest = {
  /** Change pour redemander le prix après un refus « prix modifié ». */
  tick: number;
  /** Lignes payées quand ce n'est pas tout le panier. */
  only?: string[];
  parcels: { shopId: string; items: { productId: string; quantity: number }[] }[];
  to: {
    cityId: CityChoice["id"];
    city: string;
    commune: string | null;
    lat: number | null;
    lng: number | null;
    onQuote: boolean;
  };
};
type QuoteAnswer = {
  quote?: { shippingCents: number; distanceKm: number } | null;
  /** Boutique dans une autre ville : transport payé après la pesée. */
  transport?: Trip;
};
const NO_TRIPS: Trip[] = [];

/** `live` : panier ouvert par-dessus un direct, sans barre d'onglets. */
export default function CartScreen({ live }: { live?: CartInLive } = {}) {
  const styles = useStyles();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const tabBar = useTabBarMetrics();
  const queryClient = useQueryClient();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const setCount = useCart((state) => state.setCount);
  const [busy, setBusy] = useState(false);
  useLeaveGuard({ busy });
  const [fulfillmentType, setFulfillmentType] =
    useState<FulfillmentType>("PICKUP");
  // Livraison ou retrait déjà choisi dans le volet d'achat.
  useFocusEffect(
    useCallback(() => {
      const { wanted } = useReception.getState();
      if (!wanted) return;
      setFulfillmentType(wanted);
      useReception.setState({ wanted: null });
    }, []),
  );
  // Téléphone de contact en E.164 (indicatif pays inclus).
  const [contactPhone, setContactPhone] = useState("");
  const [city, setCity] = useState<CityChoice>(NO_CITY);
  const [commune, setCommune] = useState("");
  const [quartier, setQuartier] = useState("");
  const [avenue, setAvenue] = useState("");
  const [parcelle, setParcelle] = useState("");
  const [shippingQuote, setShippingQuote] = useState<{
    key: string;
    shippingCents: number;
    distanceKm: number | null;
    trips: Trip[];
    /** Livraison refusée (ville non desservie…) : pas de paiement. */
    error: string | null;
    /** Trajet fermé : de quoi demander un devis ou écrire à la boutique. */
    blocked?: { shopId: string; productId: string; canQuote: boolean };
  } | null>(null);
  /** Ville pour laquelle l'acheteur a demandé un transport sur devis. */
  const [onQuoteCity, setOnQuoteCity] = useState<string | null>(null);
  const [contacting, setContacting] = useState(false);
  /** Moyen de transport choisi pour les colis vers une autre ville. */
  const [wantedMode, setWantedMode] = useState<TransportMode | null>(null);
  const [quoteTick, setQuoteTick] = useState(0);
  const [quotingKey, setQuotingKey] = useState<string | null>(null);
  const [deliveryLat, setDeliveryLat] = useState<number | null>(null);
  const [deliveryLng, setDeliveryLng] = useState<number | null>(null);
  const [accuracyM, setAccuracyM] = useState<number | null>(null);
  const [locating, setLocating] = useState(false);

  const cart = useQuery({
    queryKey: cartQueryKey(token),
    enabled: Boolean(token),
    staleTime: 45_000,
    gcTime: 24 * 60 * 60 * 1000,
    networkMode: "offlineFirst",
    queryFn: async () => {
      const raw = await api<unknown>("/api/cart");
      persistCart(token, parseCart(raw));
      return raw;
    },
  });

  const payload = useMemo(
    () => parseCart(cart.data ?? { items: [], totalCents: 0, count: 0 }),
    [cart.data],
  );

  useEffect(() => {
    if (token && cart.data) setCount(payload.count);
  }, [token, cart.data, payload.count, setCount]);

  useEffect(() => {
    if (!token) return;
    void api<{ user?: { phone?: string | null } }>("/api/profile")
      .then((data) => {
        const phone = data.user?.phone?.trim();
        if (!phone) return;
        setContactPhone((current) => current || phone);
      })
      .catch(() => undefined);
  }, [token]);

  // Article payé seul ; absent ou retiré entre-temps : tout le panier.
  const [onlyId, setOnlyId] = useState<string | null>(null);
  // Depuis un direct : l'article acheté est payé seul, tant qu'on ne choisit pas autre chose.
  // Reconnu par son article, pas par l'identifiant de ligne (il change à l'envoi).
  const [picked, setPicked] = useState(false);
  const liveRows = live ? payload.items.filter((item) => item.productId === live.line.productId) : [];
  const liveRow =
    liveRows.find((item) => item.optionColor === live?.line.color && item.optionSize === live?.line.size) ??
    liveRows[0];
  const onlyWanted = live && !picked ? (liveRow?.id ?? null) : onlyId;
  const single = payload.paySingle ? (payload.items.find((item) => item.id === onlyWanted) ?? null) : null;
  const paying = single ? [single] : payload.items;
  const payingCents = single ? single.product.priceCents * single.quantity : payload.totalCents;
  const cartItemIds = single ? [single.id] : undefined;
  const canPayOne = Boolean(payload.paySingle) && payload.items.length > 1;
  const groups = groupByShop(payload.items);
  const payingGroups = groupByShop(paying);
  const currency = payload.items[0]?.product.currency ?? "USD";
  const quoteKey =
    fulfillmentType === "DELIVERY" && payingGroups.length > 0 && city.name.trim()
      ? JSON.stringify({
          tick: quoteTick,
          only: cartItemIds,
          parcels: payingGroups.map(([shopId, items]) => ({
            shopId,
            items: items.map(({ productId, quantity }) => ({ productId, quantity })),
          })),
          to: {
            cityId: city.id,
            city: city.name.trim(),
            commune: commune.trim() || null,
            lat: deliveryLat,
            lng: deliveryLng,
            onQuote: onQuoteCity === city.name.trim(),
          },
        } satisfies QuoteRequest)
      : null;
  const currentQuote =
    quoteKey && shippingQuote?.key === quoteKey ? shippingQuote : null;
  const distanceKm = currentQuote?.distanceKm ?? null;
  const quoteError = currentQuote?.error ?? null;
  const trips = currentQuote?.trips ?? NO_TRIPS;
  // Toutes les boutiques sont dans une autre ville : pas de transport à payer maintenant.
  const allLater = trips.length > 0 && trips.length === payingGroups.length;
  const transportMode =
    trips.length === 0
      ? null
      : wantedMode && tripModes(trips).includes(wantedMode)
        ? wantedMode
        : (trips[0].options[0]?.mode ?? null);
  // Les courses réelles (regroupements compris), calculées par le serveur sur le panier enregistré.
  const planKey = currentQuote && !currentQuote.error ? quoteKey : null;
  const plan = useQuery({
    queryKey: ["cart-plan", planKey, transportMode],
    enabled: planKey !== null,
    staleTime: 30_000,
    retry: 1,
    queryFn: () => {
      const { to, only } = JSON.parse(planKey!) as QuoteRequest;
      return api<CartPlan>("/api/cart/plan", {
        method: "POST",
        body: JSON.stringify({
          deliveryCityId: to.cityId,
          deliveryCity: to.city,
          deliveryCommune: to.commune,
          deliveryLat: to.lat,
          deliveryLng: to.lng,
          transportOnQuote: to.onQuote,
          transportMode,
          cartItemIds: only,
        }),
      });
    },
  });
  const shippingCents = plan.data?.shippingCents ?? currentQuote?.shippingCents ?? 0;
  const courierCount = plan.data?.missions.length ?? 0;
  const quoting = (quoteKey !== null && quotingKey === quoteKey) || (planKey !== null && plan.isLoading);
  const payable =
    payingCents + (fulfillmentType === "DELIVERY" ? shippingCents : 0);
  const filledCart = Boolean(token) && payload.items.length > 0;
  const blockedStock = paying.some(
    (item) => !productInStock(item.product),
  );
  const blockedOwn = paying.some((item) => item.own);
  const communes = useCommunes(fulfillmentType === "DELIVERY" ? city.id : null);

  useEffect(() => {
    if (!quoteKey) return;
    const key = quoteKey;
    const timer = setTimeout(() => {
      setQuotingKey(key);
      const { parcels, to } = JSON.parse(key) as QuoteRequest;
      let blocked: { shopId: string; productId: string; canQuote: boolean } | undefined;
      void Promise.all(
        parcels.map((parcel) =>
          api<QuoteAnswer>("/api/shipping/quote", {
            method: "POST",
            body: JSON.stringify({ ...to, ...parcel, transport: true }),
          }).catch((cause) => {
            blocked ??= {
              shopId: parcel.shopId,
              productId: parcel.items[0].productId,
              canQuote: cause instanceof ApiError && cause.body.canRequestQuote === true,
            };
            throw cause;
          }),
        ),
      )
        .then((answers) => {
          const complete = answers.every((answer) => answer.quote || answer.transport);
          const local = answers.flatMap(({ quote }) => (quote ? [quote.shippingCents] : []));
          // Somme des courses séparées, en attendant le plan : jamais moins que le montant débité.
          setShippingQuote({
            key,
            shippingCents: local.reduce((sum, row) => sum + row, 0),
            distanceKm: answers.length === 1 ? (answers[0].quote?.distanceKm ?? null) : null,
            trips: answers.flatMap(({ transport }) => transport ?? []),
            error: complete ? null : "Frais de transport indisponibles",
          });
        })
        .catch((cause) => {
          setShippingQuote({
            key,
            shippingCents: 0,
            distanceKm: null,
            trips: [],
            blocked,
            error:
              cause instanceof Error
                ? friendlyError(cause)
                : "Frais de transport indisponibles",
          });
        })
        .finally(() => {
          setQuotingKey((current) => (current === key ? null : current));
        });
    }, 450);
    return () => clearTimeout(timer);
  }, [quoteKey]);

  const { data: savedAddresses } = useSavedAddresses(
    fulfillmentType === "DELIVERY",
  );
  const [defaultApplied, setDefaultApplied] = useState(false);
  const deliveryAddress: DeliveryAddress = {
    city,
    commune,
    quartier,
    avenue,
    parcelle,
    lat: deliveryLat,
    lng: deliveryLng,
  };

  function applyAddress(next: DeliveryAddress, phone?: string | null) {
    setCity(next.city);
    setCommune(next.commune);
    setQuartier(next.quartier);
    setAvenue(next.avenue);
    setParcelle(next.parcelle);
    setDeliveryLat(next.lat);
    setDeliveryLng(next.lng);
    setAccuracyM(null);
    if (phone) setContactPhone(phone);
  }

  // Adresse par défaut du compte, une seule fois et sans écraser une saisie.
  if (savedAddresses && !defaultApplied) {
    setDefaultApplied(true);
    const first = savedAddresses.find((a) => a.isDefault);
    if (first && !city.name) {
      applyAddress(toDeliveryAddress(first), first.contactPhone);
    }
  }

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      void queryClient.refetchQueries({ queryKey: cartQueryKey(token) });
    }, [token, queryClient]),
  );

  async function setQuantity(item: CartItem, quantity: number) {
    if (quantity < 1) {
      await removeItem(item);
      return;
    }
    setBusy(true);
    try {
      await saveCartLine(queryClient, token, {
        productId: item.productId,
        optionColor: item.optionColor,
        optionSize: item.optionSize,
        // Même combinaison d'options : la même ligne.
        optionIds: item.optionIds,
        quantity,
      });
      setCount(
        parseCart(queryClient.getQueryData(cartQueryKey(token)) ?? {}).count,
      );
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Quantité impossible",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  async function removeItem(item: CartItem) {
    const sure = await askConfirm({
      title: "Retirer cet article ?",
      message: item.product.title,
      confirmLabel: "Retirer",
    });
    if (!sure) return;
    setBusy(true);
    try {
      await removeCartLine(queryClient, token, item.productId, item);
      showToast("Retiré du panier", "success");
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Suppression impossible",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  async function cancelCart() {
    const sure = await askConfirm({
      title: "Vider le panier ?",
      message: "Tous les articles sont retirés du panier.",
      confirmLabel: "Vider",
    });
    if (!sure) return;
    setBusy(true);
    try {
      await clearCartLines(queryClient, token);
      showToast("Panier annulé", "success");
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Annulation impossible",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  async function captureGps() {
    setLocating(true);
    try {
      const position = await getDeviceCoords();
      const lat = position.latitude;
      const lng = position.longitude;
      const accuracy = position.accuracy;
      setDeliveryLat(lat);
      setDeliveryLng(lng);
      setAccuracyM(
        Number.isFinite(accuracy) && accuracy && accuracy > 0 ? accuracy : null,
      );
      try {
        const geo = await reverseGeo(lat, lng);
        // Autre ville : l'adresse déjà saisie n'y correspond plus.
        const moved = geo.city.id !== city.id;
        setCity(geo.city);
        if (moved || geo.commune) setCommune(geo.commune);
        if (moved || geo.quartier) setQuartier(geo.quartier);
        if (moved || geo.avenue) setAvenue(geo.avenue);
        if (moved || geo.houseNumber) setParcelle(geo.houseNumber);
        showToast(
          accuracy
            ? `Position précise (~${Math.round(accuracy)} m)`
            : "Position enregistrée",
          "success",
        );
      } catch {
        showToast(
          "Position GPS OK — complète commune / quartier à la main",
          "info",
        );
      }
    } catch (cause) {
      const code = geoErrorCode(cause);
      if (code === "permission") {
        Alert.alert(
          "Autorisation requise",
          "Kuetu Shop n’a pas encore l’accès à ta position. Autorise la localisation pour cette application.",
          [
            { text: "Plus tard", style: "cancel" },
            {
              text: "Autoriser dans Réglages",
              onPress: () => void openAppPermissionSettings(),
            },
          ],
        );
      } else if (code === "services") {
        Alert.alert(
          "Localisation désactivée",
          "Le GPS du téléphone est éteint. Active-le puis appuie encore sur Ma position.",
          [
            { text: "Plus tard", style: "cancel" },
            {
              text: "Ouvrir la localisation",
              onPress: () => void openDeviceLocationSettings(),
            },
          ],
        );
      } else {
        showToast(
          "Position introuvable. Réessaie dans quelques secondes.",
          "error",
        );
      }
    } finally {
      setLocating(false);
    }
  }

  async function openPaid(result?: CheckoutResult | null) {
    let path: CheckoutHref = result
      ? checkoutPath(result, fulfillmentType)
      : "/orders";
    if (path === "/orders") {
      try {
        const latest = await api<{
          orders?: {
            id: string;
            fulfillmentType?: string;
            handover?: { id: string } | null;
          }[];
        }>("/api/orders?status=active");
        const first = latest.orders?.[0];
        if (first?.fulfillmentType === "DELIVERY" && first.id) {
          path = { pathname: "/orders/[id]", params: { id: first.id } };
        } else if (first?.handover?.id) {
          path = {
            pathname: "/orders/ticket/[id]",
            params: { id: first.handover.id },
          };
        } else if (first?.id) {
          path = { pathname: "/orders/[id]", params: { id: first.id } };
        }
      } catch {
        path = "/orders";
      }
    }
    const message =
      fulfillmentType === "PICKUP"
        ? "Payé — présente le QR au Business"
        : allLater
          ? "Payé — le Business va peser ton colis"
          : "Payé — suis le colis et le QR de remise";
    // Dans un direct, on reste sur la vidéo : la feuille annonce le paiement.
    if (live) {
      live.onPaid({ message, path });
      return;
    }
    showToast(message, "success");
    router.push(path);
  }

  /** Trajet fermé : conversation avec la boutique, message déjà écrit. */
  async function writeToShop(blocked: { shopId: string; productId: string }) {
    const title = payload.items.find((item) => item.productId === blocked.productId)?.product.title;
    setContacting(true);
    try {
      const data = await api<{ conversation?: { id: string } }>("/api/conversations", {
        method: "POST",
        body: JSON.stringify({
          shopId: blocked.shopId,
          productId: blocked.productId,
          message: `Bonjour, je veux acheter « ${title ?? "cet article"} » avec livraison vers ${city.name.trim()}. Pouvez-vous me proposer un transport ?`,
        }),
      });
      if (!data.conversation?.id) throw new Error("Conversation introuvable.");
      router.push({ pathname: "/(tabs)/messages/[id]", params: { id: data.conversation.id } });
    } catch (cause) {
      showToast(cause instanceof Error ? friendlyError(cause) : "Impossible d'ouvrir la discussion.", "error");
    } finally {
      setContacting(false);
    }
  }

  async function pay() {
    if (!(await isOnline())) {
      showToast("Paiement indisponible hors-ligne", "info");
      return;
    }
    if (!isValidContactPhone(contactPhone)) {
      showToast(
        "Indique un téléphone de contact avec l’indicatif pays",
        "error",
      );
      return;
    }
    if (fulfillmentType === "DELIVERY" && !city.name.trim()) {
      showToast("Choisis la ville de livraison", "error");
      return;
    }
    if (fulfillmentType === "DELIVERY" && (quoting || !currentQuote)) {
      showToast("Calcul du transport en cours, patiente un instant", "info");
      return;
    }
    if (quoteError) {
      showToast(quoteError, "error");
      return;
    }
    if (paying.some((item) => !productInStock(item.product))) {
      showToast("Retire les produits en rupture avant de payer", "error");
      return;
    }
    if (blockedOwn) {
      showToast(translate("ownProduct"), "error");
      return;
    }
    const intent = "checkout";
    const idempotencyKey = await paymentIdempotencyKey(intent);
    const hadItems = payload.items.length > 0;
    const soldLines = paying.map((item) => ({
      id: item.productId,
      quantity: item.quantity,
    }));
    setBusy(true);
    try {
      const paid = await apiPayment<CheckoutResult>("/api/cart/checkout", {
        method: "POST",
        idempotencyKey,
        replayScope: "CHECKOUT",
        pin: {
          title: "Payer ma commande",
          // Ce que le code PIN autorise à débiter.
          amounts: cartAmounts(
            paying.map((item) => ({
              currency: item.product.currency ?? currency,
              priceCents: item.product.priceCents,
              quantity: item.quantity,
            })),
            fulfillmentType === "DELIVERY" ? shippingCents : 0,
            plan.data ? [...plan.data.missions.flatMap((mission) => mission.shops), ...plan.data.collects] : undefined,
          ),
        },
        body: JSON.stringify({
          fulfillmentType,
          transportMode,
          cartItemIds,
          deliveryCityId: city.id,
          deliveryCity: city.name.trim() || null,
          deliveryAddress:
            composeAddress({
              city: city.name,
              commune,
              quartier,
              avenue,
              parcelle,
            }) || null,
          deliveryCommune: commune.trim() || null,
          deliveryQuartier: quartier.trim() || null,
          deliveryAvenue: avenue.trim() || null,
          deliveryParcelle: parcelle.trim() || null,
          deliveryLat:
            typeof deliveryLat === "number" && Number.isFinite(deliveryLat)
              ? deliveryLat
              : null,
          deliveryLng:
            typeof deliveryLng === "number" && Number.isFinite(deliveryLng)
              ? deliveryLng
              : null,
          contactPhone,
          idempotencyKey,
          transportOnQuote: onQuoteCity === city.name.trim(),
          // Collecte entre boutiques : seulement si son prix a été affiché.
          groupTransport: Boolean(plan.data),
          expectedShippingCents: fulfillmentType === "DELIVERY" ? shippingCents : null,
        }),
      });
      await clearPaymentIdempotencyKey(intent);
      setCount(payload.items.length - paying.length);
      setOnlyId(null);
      await cart.refetch();
      void refreshSoldProducts(queryClient, soldLines);
      await openPaid(paid);
    } catch (cause) {
      if (cause instanceof ApiError && cause.body.code === "SHIPPING_CHANGED") setQuoteTick((n) => n + 1);
      const refreshed = await cart.refetch();
      const next = parseCart(
        refreshed.data ?? { items: [], totalCents: 0, count: 0 },
      );
      // La réponse d'un paiement précédent s'était perdue : le prochain essai est un nouvel achat.
      if (cause instanceof ApiError && cause.body.code === "ALREADY_PAID") {
        await clearPaymentIdempotencyKey(intent);
        showToast(cause.message, "warning", { href: "/orders", label: "Mes commandes" });
        return;
      }
      const cleared =
        hadItems &&
        (next.items.length === 0 ||
          (cause instanceof ApiError &&
            /déjà enregistré|déjà en cours|panier vide/i.test(cause.message)));
      if (cleared) {
        await clearPaymentIdempotencyKey(intent);
        setCount(0);
        await cart.refetch();
        void refreshSoldProducts(queryClient, soldLines);
        await openPaid();
      } else if (cause instanceof ApiError && cause.status === 402) {
        const needed =
          typeof cause.body.needed === "number" ? cause.body.needed : payable;
        const balance =
          typeof cause.body.balance === "number" ? cause.body.balance : 0;
        showToast(
          `${cause.message} · à payer ${formatMoney(needed, currency)} · solde ${formatMoney(balance, currency)}`,
          "error",
        );
      } else {
        showToast(
          cause instanceof Error ? friendlyError(cause) : "Paiement impossible",
          "error",
        );
      }
    } finally {
      setBusy(false);
    }
  }

  // Au-dessus de la barre et du bouton central, qui en dépasse (plus haut sur tablette).
  const dockPad = live
    ? Math.max(10, insets.bottom) + 4
    : Math.max(10, insets.bottom) + tabBar.barBody + tabBar.fab / 2 - tabBar.cy + 4;

  return (
    <View
      style={[
        styles.wrap,
        {
          paddingTop: live ? 14 : insets.top + 12,
          paddingBottom: filledCart ? 0 : insets.bottom + (live ? 12 : 78),
        },
      ]}
    >
      <View style={styles.header}>
        <Text style={styles.title}>{live ? "Payer" : "Panier"}</Text>
        {payload.count > 0 ? (
          <View style={styles.countPill}>
            <Text style={styles.countText}>{payload.count}</Text>
          </View>
        ) : null}
        {live ? (
          <Pressable
            onPress={live.onClose}
            style={styles.closeLive}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Revenir au live"
          >
            <Ionicons name="close" size={24} color={c.text} />
          </Pressable>
        ) : null}
      </View>

      {!token ? (
        <View style={styles.guestCenter}>
          <Ionicons name="cart-outline" size={40} color={c.muted} />
          <Text style={styles.guestText}>Connecte-toi pour voir ton sac.</Text>
          <Pressable style={styles.guestButton} onPress={openAuth}>
            <Text style={styles.buttonText}>Se connecter</Text>
          </Pressable>
        </View>
      ) : cart.isLoading && payload.items.length === 0 ? (
        <ActivityIndicator color={c.emerald} style={{ marginTop: 40 }} />
      ) : cart.isError && payload.items.length === 0 ? (
        <Text style={styles.text}>
          {cart.error instanceof Error
            ? cart.error.message
            : "Panier indisponible"}
        </Text>
      ) : payload.items.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="bag-outline" size={36} color={c.muted} />
          <Text style={styles.text}>
            Ton sac est vide. Ajoute un produit depuis Pour toi.
          </Text>
        </View>
      ) : (
        <>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            style={{ flex: 1 }}
            contentContainerStyle={styles.list}
          >
            {groups.map(([id, items]) => (
              <View key={id} style={styles.shopBlock}>
                <Text style={styles.shopName}>
                  {items[0]?.product.shop.name}
                </Text>
                {items.map((item) => (
                  <CartRow
                    key={item.id}
                    item={item}
                    disabled={busy}
                    onMinus={() =>
                      void setQuantity(item, item.quantity - 1)
                    }
                    onPlus={() =>
                      void setQuantity(item, item.quantity + 1)
                    }
                    onRemove={() => void removeItem(item)}
                    paidAlone={single?.id === item.id}
                    onPayOnly={
                      canPayOne && !item.own
                        ? () => {
                            setPicked(true);
                            setOnlyId(single?.id === item.id ? null : item.id);
                          }
                        : undefined
                    }
                  />
                ))}
              </View>
            ))}

            <Pressable
              disabled={busy}
              onPress={() => void cancelCart()}
              style={styles.cancel}
            >
              <Text style={styles.cancelText}>Vider le panier</Text>
            </Pressable>

            <Text style={styles.section}>Retrait ou livraison</Text>
            <View style={styles.modeRow}>
              <Pressable
                onPress={() => setFulfillmentType("PICKUP")}
                style={[
                  styles.mode,
                  styles.modePickup,
                  fulfillmentType === "PICKUP" && styles.modeOn,
                ]}
              >
                <Ionicons
                  name="storefront-outline"
                  size={18}
                  color={fulfillmentType === "PICKUP" ? "#fff" : c.text}
                />
                <Text
                  style={[
                    styles.modeText,
                    fulfillmentType === "PICKUP" && styles.modeTextOn,
                  ]}
                  numberOfLines={2}
                >
                  Payer au Business
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setFulfillmentType("DELIVERY")}
                style={[
                  styles.mode,
                  styles.modeDelivery,
                  fulfillmentType === "DELIVERY" && styles.modeOn,
                ]}
              >
                <Ionicons
                  name="bicycle-outline"
                  size={18}
                  color={fulfillmentType === "DELIVERY" ? "#fff" : c.text}
                />
                <Text
                  style={[
                    styles.modeText,
                    fulfillmentType === "DELIVERY" && styles.modeTextOn,
                  ]}
                  numberOfLines={1}
                >
                  Livraison
                </Text>
              </Pressable>
            </View>

            {fulfillmentType === "PICKUP" ? (
              <Text style={styles.hint}>
                Transport 0$ — un reçu virtuel sera généré pour retirer le colis
                au Business.
              </Text>
            ) : (
              <View style={{ gap: 8 }}>
                <SavedAddresses
                  current={deliveryAddress}
                  contactPhone={contactPhone}
                  onPick={(a) =>
                    applyAddress(toDeliveryAddress(a), a.contactPhone)
                  }
                />
                <Pressable
                  onPress={() => void captureGps()}
                  disabled={locating}
                  style={styles.gpsBtn}
                >
                  {locating ? (
                    <ActivityIndicator color={styles.gpsText.color} />
                  ) : (
                    <Ionicons name="locate" size={18} color={styles.gpsText.color} />
                  )}
                  <Text style={styles.gpsText} numberOfLines={1}>
                    {locating ? "GPS…" : "Ma position"}
                  </Text>
                </Pressable>
                {deliveryLat != null && deliveryLng != null ? (
                  <View style={{ gap: 8 }}>
                    <ParcelMap
                      mode="pin"
                      courier={null}
                      destination={{ lat: deliveryLat, lng: deliveryLng }}
                      label={
                        accuracyM != null
                          ? `Tu es ici · ~${Math.round(accuracyM)} m`
                          : "Tu es ici"
                      }
                    />
                    <Text style={styles.hint}>
                      Point GPS {deliveryLat.toFixed(6)},{" "}
                      {deliveryLng.toFixed(6)}
                      {accuracyM != null
                        ? ` · précision ~${Math.round(accuracyM)} m`
                        : ""}
                    </Text>
                  </View>
                ) : null}
                <View>
                  <Text style={styles.fieldLabel}>Ville</Text>
                  <CityPicker
                    palette={c}
                    value={city}
                    onChange={(next) =>
                      applyAddress({
                        city: next,
                        commune: "",
                        quartier: "",
                        avenue: "",
                        parcelle: "",
                        lat: null,
                        lng: null,
                      })
                    }
                  />
                </View>
                {quoteError ? (
                  <View style={{ gap: 8 }}>
                    <Text style={styles.quoteError} accessibilityRole="alert">
                      {quoteError}
                    </Text>
                    {currentQuote?.blocked?.canQuote ? (
                      <ShipButton
                        label="Commander avec transport sur devis"
                        variant="green"
                        icon="cube-outline"
                        onPress={() => setOnQuoteCity(city.name.trim())}
                      />
                    ) : null}
                    {currentQuote?.blocked ? (
                      <ShipButton
                        label="Écrire au Business"
                        variant="ghost"
                        icon="chatbubble-outline"
                        busy={contacting}
                        onPress={() => void writeToShop(currentQuote.blocked!)}
                      />
                    ) : null}
                  </View>
                ) : trips.length > 0 ? (
                  <TransportChoice trips={trips} mode={transportMode} onMode={setWantedMode} />
                ) : null}
                <Field
                  label="Commune"
                  value={commune}
                  onChange={setCommune}
                />
                <PlaceChips
                  names={communes.map((row) => row.name)}
                  text={commune}
                  onPick={(name) => {
                    setCommune(name);
                    setQuartier("");
                    setAvenue("");
                  }}
                  palette={c}
                />
                <Field
                  label="Quartier"
                  value={quartier}
                  onChange={setQuartier}
                />
                <PlaceChips
                  names={communes.find((row) => placeKey(row.name) === placeKey(commune))?.quartiers ?? []}
                  text={quartier}
                  onPick={setQuartier}
                  palette={c}
                />
                <Field label="Avenue" value={avenue} onChange={setAvenue} />
                <Field
                  label="Parcelle / n°"
                  value={parcelle}
                  onChange={setParcelle}
                />
                {plan.data && !quoting ? <DeliveryPlanSummary plan={plan.data} /> : null}
              </View>
            )}

            <Text style={styles.section}>Téléphone de contact</Text>
            <PhoneField
              value={contactPhone}
              onChange={setContactPhone}
              placeholder="Numéro de contact"
              palette={c}
            />
          </ScrollView>
          <View style={[styles.dock, { paddingBottom: dockPad }]}>
            <View style={styles.totals}>
              <SummaryRow
                label={single ? "Cet article seul" : "Articles"}
                value={`${paying.length} · ${formatMoney(payingCents, currency)}`}
              />
              <SummaryRow
                label="Transport"
                value={
                  fulfillmentType === "DELIVERY" && !city.name
                    ? "Choisis la ville"
                    : quoteError
                      ? "Indisponible"
                      : quoteKey && (quoting || !currentQuote)
                    ? "Calcul…"
                    : allLater
                      ? "Après la pesée"
                    : `${formatMoney(
                        fulfillmentType === "DELIVERY" ? shippingCents : 0,
                        currency,
                      )}${distanceKm != null ? ` · ${formatDistanceM(distanceKm * 1000)} à vol d’oiseau` : ""}${courierCount > 1 ? ` · ${courierCount} livreurs` : ""}${trips.length > 0 ? " + envoi après la pesée" : ""}`
                }
              />
              <SummaryRow
                label={trips.length > 0 ? "À payer maintenant" : "Total à payer"}
                value={formatMoney(payable, currency)}
                strong
              />
            </View>
            <Pressable
              disabled={busy || blockedStock || blockedOwn}
              onPress={() => void pay()}
              style={busy || blockedStock || blockedOwn ? { opacity: 0.7 } : undefined}
            >
              <LinearGradient
                colors={[c.buyStart, c.buyEnd]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.pay}
              >
                {busy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <>
                    <Ionicons name="cart" size={18} color="#fff" />
                    <Text style={styles.payText} numberOfLines={2}>
                      {blockedStock
                        ? "Retire les ruptures de stock"
                        : blockedOwn
                          ? "Retire ton propre article pour payer"
                        : fulfillmentType === "PICKUP"
                          ? `Payer au Business · ${formatMoney(payable, currency)}`
                          : allLater
                            ? `Payer les articles · ${formatMoney(payable, currency)}`
                            : `Payer avec livraison · ${formatMoney(payable, currency)}`}
                    </Text>
                  </>
                )}
              </LinearGradient>
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}

function CartRow({
  item,
  disabled,
  onMinus,
  onPlus,
  onRemove,
  paidAlone,
  onPayOnly,
}: {
  item: CartItem;
  disabled: boolean;
  onMinus: () => void;
  onPlus: () => void;
  onRemove: () => void;
  paidAlone: boolean;
  onPayOnly?: () => void;
}) {
  const styles = useStyles();
  const c = useColors();
  const image = coverOf(item.product.images);
  const remaining = stockRemaining(item.product);
  const inStock = productInStock(item.product);
  return (
    <View style={styles.row}>
      {image ? (
        <Image
          source={{ uri: image }}
          style={styles.thumb}
          contentFit="cover"
        />
      ) : (
        <View style={styles.thumb} />
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        <Text style={styles.lineTitle} numberOfLines={2}>
          {item.product.title}
        </Text>
        {variantLabel(item) ? (
          <Text style={styles.meta}>{variantLabel(item)}</Text>
        ) : null}
        {item.options?.length ? (
          <Text style={[styles.meta, { color: c.text, fontWeight: "600" }]} numberOfLines={3}>
            {chosenLabel(item.options)}
          </Text>
        ) : null}
        {item.buyerNote ? (
          <Text style={[styles.meta, { color: c.textMuted, fontWeight: "400", fontStyle: "italic" }]} numberOfLines={3}>
            « {item.buyerNote} »
          </Text>
        ) : null}
        {item.optionsProblem ? (
          <Text style={[styles.meta, styles.stockGone]}>{item.optionsProblem}</Text>
        ) : null}
        <Text
          style={[styles.meta, !inStock && styles.stockGone]}
          numberOfLines={1}
        >
          {formatMoney(item.product.priceCents, item.product.currency)}
          {inStock ? "" : " · rupture"}
        </Text>
        {item.own ? <Text style={[styles.meta, styles.stockGone]}>{translate("ownProduct")}</Text> : null}
        {onPayOnly ? (
          <Pressable disabled={disabled} onPress={onPayOnly} hitSlop={6}>
            <Text style={[styles.meta, { color: c.emerald, fontWeight: "800" }]}>
              {paidAlone ? "Payer tout le panier" : "Payer seulement cet article"}
            </Text>
          </Pressable>
        ) : null}
        <View style={styles.qtyRow}>
          <Pressable
            disabled={disabled || !inStock}
            onPress={onMinus}
            style={styles.qtyBtn}
          >
            <Ionicons name="remove" size={16} color={c.text} />
          </Pressable>
          <Text
            style={[styles.qtyFrac, { color: stockAlertColor(item.product) }]}
          >
            {`${item.quantity}/${remaining}`}
          </Text>
          <Pressable
            disabled={disabled || !inStock || item.quantity >= remaining}
            onPress={onPlus}
            style={styles.qtyBtn}
          >
            <Ionicons name="add" size={16} color={c.text} />
          </Pressable>
          <Pressable
            disabled={disabled}
            onPress={onRemove}
            style={styles.trash}
          >
            <Ionicons name="trash-outline" size={16} color="#ff8a8a" />
          </Pressable>
        </View>
      </View>
      <Text style={styles.lineTotal}>
        {formatMoney(
          item.product.priceCents * item.quantity,
          item.product.currency,
        )}
      </Text>
    </View>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  const styles = useStyles();
  const c = useColors();
  return (
    <View>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={c.textMuted}
        style={styles.field}
      />
    </View>
  );
}

function SummaryRow({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  const styles = useStyles();
  return (
    <View style={styles.totalRow}>
      <Text style={[styles.totalLabel, strong && styles.totalStrong]}>
        {label}
      </Text>
      <Text style={[styles.totalValue, strong && styles.totalStrong]}>
        {value}
      </Text>
    </View>
  );
}

const makeStyles = (c: ThemeColors, dark: boolean) =>
  StyleSheet.create({
  wrap: { flex: 1, backgroundColor: c.background, paddingHorizontal: 18 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 14,
  },
  title: { color: c.text, fontSize: 28, fontWeight: "800" },
  closeLive: { marginLeft: "auto", width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  countPill: {
    minWidth: 24,
    height: 24,
    paddingHorizontal: 8,
    borderRadius: 12,
    backgroundColor: c.buyStart,
    alignItems: "center",
    justifyContent: "center",
  },
  countText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  center: { gap: 12, marginTop: 24 },
  guestCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    paddingHorizontal: 28,
  },
  guestText: {
    color: c.muted,
    lineHeight: 22,
    textAlign: "center",
    fontSize: 15,
  },
  guestButton: {
    backgroundColor: c.emerald,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  text: { color: c.muted, lineHeight: 22 },
  button: {
    alignSelf: "flex-start",
    backgroundColor: c.emerald,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  buttonText: { color: "#04281c", fontWeight: "800" },
  list: { gap: 14, paddingBottom: 20 },
  dock: {
    paddingTop: 10,
    paddingHorizontal: 0,
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.cardBorder,
    backgroundColor: c.background,
  },
  shopBlock: { gap: 10 },
  shopName: { color: c.emerald, fontWeight: "800", fontSize: 13 },
  row: {
    flexDirection: "row",
    gap: 10,
    backgroundColor: dark ? "rgba(255,255,255,0.06)" : c.card,
    borderRadius: 14,
    padding: 10,
    alignItems: "flex-start",
  },
  thumb: { width: 72, height: 88, borderRadius: 10, backgroundColor: dark ? "#222" : "#E5E5EA" },
  lineTitle: { color: c.text, fontWeight: "700" },
  meta: { color: c.emerald, fontWeight: "700" },
  qtyFrac: {
    fontWeight: "800",
    fontSize: 16,
    minWidth: 44,
    textAlign: "center",
    flexShrink: 0,
  },
  stockGone: { color: dark ? "#ff8a8a" : "#C62828" },
  lineTotal: { color: c.text, fontWeight: "800", fontSize: 12, marginTop: 4 },
  qtyRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  qtyBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: dark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.06)",
    alignItems: "center",
    justifyContent: "center",
  },
  trash: { marginLeft: 4, padding: 6 },
  cancel: { alignSelf: "flex-start" },
  cancelText: { color: dark ? "#ff8a8a" : "#C62828", fontWeight: "700" },
  section: {
    color: c.text,
    fontWeight: "800",
    fontSize: 16,
    marginTop: 6,
  },
  modeRow: { flexDirection: "row", gap: 8, alignItems: "stretch" },
  mode: {
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 72,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: dark ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.12)",
    paddingVertical: 10,
    paddingHorizontal: 6,
    overflow: "visible",
  },
  modePickup: { flex: 1.4 },
  modeDelivery: { flex: 1 },
  modeOn: { backgroundColor: c.buyStart, borderColor: c.buyStart },
  modeText: {
    alignSelf: "stretch",
    color: c.text,
    fontWeight: "800",
    fontSize: 13,
    lineHeight: 17,
    textAlign: "center",
    includeFontPadding: false,
  },
  modeTextOn: { color: "#fff" },
  hint: { color: c.emerald, lineHeight: 20, fontSize: 13 },
  gpsBtn: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: c.emerald,
    paddingHorizontal: 16,
  },
  gpsText: {
    color: dark ? "#04281c" : "#fff",
    fontWeight: "800",
    fontSize: 15,
    flexShrink: 0,
  },
  quoteError: { color: dark ? "#f5b040" : "#B45309", fontSize: 13, lineHeight: 18 },
  fieldLabel: { color: c.muted, marginBottom: 4, fontSize: 12 },
  field: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.fieldBorder,
    backgroundColor: c.fieldBg,
    color: c.text,
    paddingHorizontal: 12,
  },
  totals: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.cardBorder,
    backgroundColor: dark ? "rgba(0,0,0,0.28)" : c.card,
    padding: 14,
    gap: 8,
  },
  totalRow: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  totalLabel: { color: c.muted },
  totalValue: {
    color: c.text,
    fontWeight: "700",
    flexShrink: 1,
    textAlign: "right",
  },
  totalStrong: { color: c.text, fontWeight: "800", fontSize: 16 },
  pay: {
    borderRadius: 999,
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  payText: {
    color: "#fff",
    fontWeight: "800",
    textAlign: "center",
    fontSize: 15,
    lineHeight: 20,
    flexShrink: 1,
  },
});

const STYLES = {
  light: makeStyles(palettes.light, false),
  dark: makeStyles(palettes.dark, true),
};

function useStyles() {
  return STYLES[usePrefs((state) => state.theme)];
}
