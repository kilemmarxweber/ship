import { IconBackButton } from "@/components/ui/IconBackButton";
import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router, type Href } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
    ActivityIndicator,
    FlatList,
    Linking,
    Pressable,
    ScrollView,
    StyleSheet,
    Switch,
    Text,
    TextInput,
    useWindowDimensions,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ParcelMap } from "@/components/orders/ParcelMap";
import { CityPicker } from "@/components/ui/CityPicker";
import { Modal } from "@/components/ui/Modal";
import { PlaceChips } from "@/components/ui/PlaceChips";
import { SearchField } from "@/components/ui/SearchField";
import { SheetReduce } from "@/components/ui/SheetReduce";
import { WantedOfferForm } from "@/components/wanted/WantedOfferForm";
import { api, ApiError, apiPayment, mediaUrl } from "@/src/api";
import { askConfirm } from "@/src/confirm";
import { NO_CITY, reverseGeo, useCommunes, type CityChoice } from "@/src/cities";
import { useGuardedClose } from "@/src/nav/back";
import { openReport } from "@/src/report";
import {
    countries,
    digitsOnly,
    type CountryDial,
} from "@/src/countries";
import { formatMoney } from "@/src/format";
import { getDeviceCoords } from "@/src/geo";
import { useMe } from "@/src/me";
import { checkoutPath, type CheckoutResult } from "@/src/orders";
import {
    clearPaymentIdempotencyKey,
    paymentIdempotencyKey,
} from "@/src/pay-idempotency";
import { useDeviceCountry } from "@/src/device-country";
import { composePhone, splitPhone } from "@/src/phone";
import { useSession } from "@/src/session";
import { categoryLabel, colors } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import {
    reloadWantedRequest,
    setWantedInterest,
    useWantedDetail,
    WANTED_FEED_KEY,
    WANTED_MARKET_KEY,
    WANTED_NO_TRACE,
    wantedDetailKey,
    wantedOfferCount,
    type WantedCheckoutResult,
    type WantedOffer,
} from "@/src/wanted";
import { friendlyError } from "@/src/errors";

type Intent = "PICKUP" | "DELIVERY" | "SELLER_DROP";
type Rail = "SHIPSHOP" | "OFF_PLATFORM";
type OfferSort = "PRICE" | "RECENT" | "CONDITION";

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

function offerStatusLabel(status: string) {
  if (status === "ACCEPTED") return "Acceptée";
  if (status === "DECLINED") return "Refusée";
  return "En attente";
}

export function WantedDetailScreen({ requestId }: { requestId: string }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const me = useMe();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const queryClient = useQueryClient();
  const detail = useWantedDetail(requestId);
  const request = detail.data?.request;
  const isOwner = Boolean(
    request?.isOwner || (me.data?.id && request?.buyer?.id === me.data.id),
  );

  const [offer, setOffer] = useState<WantedOffer | null>(null);
  const [replying, setReplying] = useState(false);
  const [acting, setActing] = useState(false);
  const [offerSort, setOfferSort] = useState<OfferSort>("PRICE");
  const [intent, setIntent] = useState<Intent>("PICKUP");
  const [rail, setRail] = useState<Rail>("SHIPSHOP");
  const [waiver, setWaiver] = useState(false);
  const [busy, setBusy] = useState(false);
  // Paiement de l'offre en cours : la fenêtre ne se ferme pas.
  const closeOffer = useGuardedClose(() => setOffer(null), { busy });
  // Indicatif : pays choisi, sinon le pays de la position vérifiée.
  const { country: hereCountry } = useDeviceCountry();
  const [pickedCountry, setCountry] = useState<CountryDial | null>(null);
  const country = pickedCountry ?? hereCountry;
  const [national, setNational] = useState("");
  const [pickingCountry, setPickingCountry] = useState(false);
  const [countryQuery, setCountryQuery] = useState("");
  const [city, setCity] = useState<CityChoice>(NO_CITY);
  const communes = useCommunes(intent === "DELIVERY" ? city.id : null);
  const [commune, setCommune] = useState("");
  const quartier = "";
  const avenue = "";
  const parcelle = "";
  const [deliveryLat, setDeliveryLat] = useState<number | null>(null);
  const [deliveryLng, setDeliveryLng] = useState<number | null>(null);
  const [shippingQuote, setShippingQuote] = useState<{
    key: string;
    shippingCents: number;
    error: string | null;
  } | null>(null);

  const quoteKey =
    intent === "DELIVERY" && offer?.shop?.id && city.name
      ? JSON.stringify([
          offer.shop.id,
          city.id,
          city.name,
          commune.trim(),
          deliveryLat,
          deliveryLng,
        ])
      : null;
  const shippingCents =
    quoteKey && shippingQuote?.key === quoteKey
      ? shippingQuote.shippingCents
      : 0;
  const quoteError =
    quoteKey && shippingQuote?.key === quoteKey ? shippingQuote.error : null;

  useEffect(() => {
    if (!token) return;
    void api<{ user?: { phone?: string | null } }>("/api/profile")
      .then((data) => {
        const phone = data.user?.phone?.trim();
        if (!phone) return;
        const parts = splitPhone(phone);
        setCountry(parts.country);
        setNational((current) =>
          digitsOnly(current || parts.national).slice(0, parts.country.max),
        );
      })
      .catch(() => undefined);
  }, [token]);

  useEffect(() => {
    if (!quoteKey) return;
    const key = quoteKey;
    const timer = setTimeout(() => {
      void api<{ quote?: { shippingCents: number } }>("/api/shipping/quote", {
        method: "POST",
        body: JSON.stringify({
          shopId: offer?.shop?.id,
          cityId: city.id,
          city: city.name,
          commune: commune.trim() || null,
          lat: deliveryLat,
          lng: deliveryLng,
          currency: request?.currency,
        }),
      })
        .then((data) =>
          setShippingQuote({
            key,
            shippingCents: data.quote?.shippingCents ?? 0,
            error: data.quote ? null : "Frais de transport indisponibles",
          }),
        )
        .catch((cause) =>
          setShippingQuote({
            key,
            shippingCents: 0,
            error:
              cause instanceof Error
                ? friendlyError(cause)
                : "Frais de transport indisponibles",
          }),
        );
    }, 450);
    return () => clearTimeout(timer);
  }, [quoteKey, commune, deliveryLat, deliveryLng, offer?.shop?.id, city, request?.currency]);

  const filteredCountries = useMemo(() => {
    const needle = countryQuery.trim().toLowerCase();
    if (!needle) return countries;
    return countries.filter(
      (item) =>
        item.name.toLowerCase().includes(needle) ||
        item.dial.includes(needle) ||
        item.iso.toLowerCase().includes(needle),
    );
  }, [countryQuery]);

  function onNationalChange(value: string) {
    setNational(digitsOnly(value).slice(0, country.max));
  }

  function pickCountry(next: CountryDial) {
    setCountry(next);
    setNational((current) => digitsOnly(current).slice(0, next.max));
    setPickingCountry(false);
    setCountryQuery("");
  }

  async function pinGps() {
    try {
      const point = await getDeviceCoords();
      setDeliveryLat(point.latitude);
      setDeliveryLng(point.longitude);
      const place = await reverseGeo(point.latitude, point.longitude).catch(
        () => null,
      );
      if (place?.city.name) {
        setCity(place.city);
        setCommune(place.commune);
      }
    } catch {
      showToast("Position indisponible", "error");
    }
  }

  async function checkout() {
    if (!offer) return;
    if (!token) {
      openAuth();
      return;
    }
    if (rail === "OFF_PLATFORM" && !waiver) {
      showToast(WANTED_NO_TRACE, "error");
      return;
    }
    const local = digitsOnly(national);
    if (
      rail === "SHIPSHOP" &&
      (local.length < country.min || local.length > country.max)
    ) {
      showToast(
        `Le numéro ${country.name} doit avoir ${country.min}${
          country.min === country.max ? "" : ` à ${country.max}`
        } chiffre${country.max > 1 ? "s" : ""}.`,
        "error",
      );
      return;
    }
    if (intent === "DELIVERY" && rail === "SHIPSHOP" && (!city.name || quoteError)) {
      showToast(quoteError ?? "Choisis la ville de livraison", "error");
      return;
    }
    const contactPhone = composePhone(country.dial, local);
    setBusy(true);
    const intentKey = `wanted:${requestId}:${offer.id}`;
    try {
      const idempotencyKey = await paymentIdempotencyKey(intentKey);
      const paid = await apiPayment<WantedCheckoutResult>(
        `/api/wanted/${requestId}/offers/${offer.id}/checkout`,
        {
          method: "POST",
          idempotencyKey,
          replayScope: "CHECKOUT",
          pin: {
            title: "Payer l’offre",
            amounts: request ? [{ currency: request.currency ?? "USD", cents: offer.priceCents + shipping }] : [],
          },
          body: JSON.stringify({
            paymentRail: rail,
            fulfillmentType: intent,
            waiver: rail === "OFF_PLATFORM" ? true : undefined,
            deliveryCity: city.name || null,
            deliveryAddress:
              composeAddress({ city: city.name, commune, quartier, avenue, parcelle }) ||
              null,
            deliveryCommune: commune.trim() || null,
            deliveryQuartier: quartier.trim() || null,
            deliveryAvenue: avenue.trim() || null,
            deliveryParcelle: parcelle.trim() || null,
            deliveryLat,
            deliveryLng,
            contactPhone: rail === "SHIPSHOP" ? contactPhone : undefined,
            idempotencyKey,
          }),
        },
      );
      await clearPaymentIdempotencyKey(intentKey);
      await reloadWantedRequest(queryClient, requestId);
      setOffer(null);
      if (paid.paymentRail === "OFF_PLATFORM") {
        showToast(
          "Offre acceptée hors Kwetu Shop — pas de remboursement.",
          "info",
        );
        return;
      }
      const paidText =
        intent === "DELIVERY"
          ? "Payé — suis le colis et présente le QR à la remise."
          : intent === "SELLER_DROP"
            ? "Payé — présente le QR au vendeur à la remise."
            : "Payé — présente le QR au vendeur pour récupérer l’article.";
      showToast(paidText, "success");
      const path = checkoutPath(
        paid as CheckoutResult,
        intent === "DELIVERY" ? "DELIVERY" : "PICKUP",
      );
      router.push(path as Href);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 402) {
        showToast(cause.message, "error");
        router.push("/wallet?mode=deposit" as Href);
      } else {
        showToast(
          cause instanceof Error ? friendlyError(cause) : "Acceptation impossible",
          "error",
        );
      }
    } finally {
      setBusy(false);
    }
  }

  /** « Moi aussi » ou clôture : un seul envoi à la fois, puis la fiche se relit. */
  async function act(run: () => Promise<unknown>, done?: string) {
    if (acting) return;
    setActing(true);
    try {
      await run();
      await queryClient.invalidateQueries({ queryKey: wantedDetailKey(requestId) });
      if (done) showToast(done, "success");
    } catch (cause) {
      showToast(cause instanceof Error ? friendlyError(cause) : "Action impossible", "error");
    } finally {
      setActing(false);
    }
  }

  function toggleInterest() {
    if (!request) return;
    if (!token) {
      openAuth();
      return;
    }
    void act(() =>
      setWantedInterest(queryClient, {
        id: request.id,
        needId: null,
        interested: Boolean(request.interested),
        interestCount: request.interestCount ?? 0,
        requestCount: request.requestCount ?? 0,
      }),
    );
  }

  async function closeRequest() {
    const sure = await askConfirm({
      title: "Clôturer cette demande ?",
      message: "Elle disparaît du marché et les vendeurs ne peuvent plus répondre.",
      confirmLabel: "Clôturer",
      destructive: true,
    });
    if (!sure) return;
    await act(async () => {
      await api(`/api/wanted/${requestId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "CANCELLED" }),
      });
      void queryClient.invalidateQueries({ queryKey: WANTED_FEED_KEY });
      void queryClient.invalidateQueries({ queryKey: WANTED_MARKET_KEY });
    }, "Demande clôturée");
  }

  async function messageSeller(row: WantedOffer) {
    if (!token) {
      openAuth();
      return;
    }
    if (!row.shop?.id) {
      showToast("Cette boutique n’est pas disponible", "error");
      return;
    }
    try {
      const data = await api<{ conversation?: { id: string } }>(
        "/api/conversations",
        {
          method: "POST",
          body: JSON.stringify({
            shopId: row.shop.id,
            wantedRequestId: requestId,
          }),
        },
      );
      if (data.conversation?.id) {
        router.push(`/messages/${data.conversation.id}` as Href);
      }
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Conversation indisponible",
        "error",
      );
    }
  }

  if (detail.isLoading) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        <ActivityIndicator color={c.emerald} />
      </View>
    );
  }
  if (detail.isError) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        <Ionicons name="cloud-offline-outline" size={34} color={c.textMuted} />
        <Text style={{ color: c.text, fontWeight: "800" }}>
          Demande indisponible
        </Text>
        <Pressable
          style={styles.retryBtn}
          onPress={() => void detail.refetch()}
        >
          <Text style={styles.retryText}>Réessayer</Text>
        </Pressable>
      </View>
    );
  }
  if (!request) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        <Text style={{ color: c.text }}>Demande introuvable</Text>
      </View>
    );
  }

  const offers = request.offers ?? [];
  const offerCount = wantedOfferCount(request);
  const isOpen = (request.status ?? "OPEN") === "OPEN";
  const mine = isOwner ? undefined : offers.find((row) => row.mine);
  const { requestCount = 0, interestCount = 0 } = request;
  const sortedOffers = [...offers].sort((a, b) => {
    if (offerSort === "PRICE") return a.priceCents - b.priceCents;
    if (offerSort === "CONDITION") {
      return (
        Number(b.condition === request.condition) -
        Number(a.condition === request.condition)
      );
    }
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
  const shipping =
    rail === "SHIPSHOP" && intent === "DELIVERY" ? shippingCents : 0;

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom + 24,
          paddingHorizontal: 16,
          gap: 12,
        }}
      >
        <View style={styles.topRow}>
          <IconBackButton color={c.text} style={styles.back} />
          {!isOwner ? (
            <Pressable
              onPress={() =>
                openReport({ type: "WANTED", id: request.id, label: request.title })
              }
              hitSlop={8}
              style={styles.reportBtn}
              accessibilityRole="button"
              accessibilityLabel="Signaler cette demande"
            >
              <Ionicons name="flag-outline" size={20} color={c.textMuted} />
            </Pressable>
          ) : null}
        </View>
        {request.images.length ? (
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            style={styles.gallery}
          >
            {request.images.map((image, index) => (
              <Image
                key={`${image}-${index}`}
                source={{ uri: mediaUrl(image) ?? image }}
                style={[styles.hero, { width: width - 32 }]}
                contentFit="cover"
              />
            ))}
          </ScrollView>
        ) : (
          <LinearGradient
            colors={["#162B32", "#151A22", "#2A1711"]}
            style={styles.heroFallback}
          >
            <Ionicons name="search" size={42} color="rgba(255,255,255,0.5)" />
          </LinearGradient>
        )}
        <Text style={[styles.title, { color: c.text }]}>{request.title}</Text>
        <Text style={{ color: c.emerald, fontWeight: "800" }}>
          Budget {formatMoney(request.budgetCents, request.currency)}
          {request.quantity ? ` · Quantité ${request.quantity}` : ""}
        </Text>
        <Text style={{ color: c.textMuted, fontSize: 13 }}>
          {request.condition === "USED" ? "Occasion" : "Neuf / magasin"}
          {` · ${categoryLabel(request.category)}`}
          {request.commune || request.city
            ? ` · ${[request.commune, request.city].filter(Boolean).join(", ")}`
            : ""}
          {request.buyer?.name && !isOwner ? ` · ${request.buyer.name}` : ""}
        </Text>
        {request.description ? (
          <Text style={{ color: c.text, fontSize: 14 }}>
            {request.description}
          </Text>
        ) : null}
        {isOpen && requestCount > 0 ? (
          <View style={styles.counts}>
            <View style={styles.count}>
              <Ionicons name="megaphone-outline" size={15} color="#FF5A1F" />
              <Text style={[styles.countText, { color: c.text }]}>
                {requestCount} demande{requestCount > 1 ? "s" : ""} pour cet article
              </Text>
            </View>
            {interestCount > 0 ? (
              <View style={styles.count}>
                <Ionicons name="people-outline" size={15} color={c.textMuted} />
                <Text style={[styles.countText, { color: c.textMuted }]}>
                  {interestCount} intéressé{interestCount > 1 ? "s" : ""}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
        {isOpen ? (
          <View style={styles.actions}>
            {isOwner ? (
              <>
                {request.canEdit ? (
                  <Pressable
                    onPress={() => router.push(`/wanted/${request.id}/edit` as Href)}
                    style={[styles.action, { borderColor: c.cardBorder, backgroundColor: c.card }]}
                    accessibilityRole="button"
                  >
                    <Ionicons name="create-outline" size={16} color={c.text} />
                    <Text style={[styles.actionText, { color: c.text }]}>Modifier</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => void closeRequest()}
                  disabled={acting}
                  style={[styles.action, { borderColor: c.cardBorder, backgroundColor: c.card }]}
                  accessibilityRole="button"
                >
                  <Ionicons name="close-circle-outline" size={16} color={c.text} />
                  <Text style={[styles.actionText, { color: c.text }]}>Clôturer</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Pressable
                  onPress={() => (token ? setReplying(true) : openAuth())}
                  style={[styles.action, { borderColor: c.primary, backgroundColor: c.primary }]}
                  accessibilityRole="button"
                >
                  <Ionicons name="pricetag-outline" size={16} color={c.primaryForeground} />
                  <Text style={[styles.actionText, { color: c.primaryForeground }]}>
                    {mine ? "Modifier mon offre" : "J’ai ça"}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={toggleInterest}
                  disabled={acting}
                  style={[
                    styles.action,
                    { borderColor: request.interested ? c.primary : c.cardBorder, backgroundColor: c.card },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: Boolean(request.interested), disabled: acting }}
                >
                  <Ionicons
                    name={request.interested ? "checkmark" : "add"}
                    size={16}
                    color={request.interested ? c.primary : c.text}
                  />
                  <Text style={[styles.actionText, { color: request.interested ? c.primary : c.text }]}>
                    Moi aussi
                  </Text>
                </Pressable>
              </>
            )}
          </View>
        ) : null}
        <View style={styles.sectionHead}>
          <Text style={[styles.section, { color: c.text }]}>
            {offerCount} offre{offerCount > 1 ? "s" : ""}
          </Text>
          {offers.length > 1 ? (
            <Text style={{ color: c.textMuted, fontSize: 12 }}>
              Compare avant de choisir
            </Text>
          ) : null}
        </View>
        {offers.length > 1 ? (
          <View style={styles.sortRow}>
            {(
              [
                ["PRICE", "Prix"],
                ["RECENT", "Récentes"],
                ["CONDITION", "État"],
              ] as const
            ).map(([value, label]) => (
              <Pressable
                key={value}
                onPress={() => setOfferSort(value)}
                style={[
                  styles.sortChip,
                  offerSort === value && styles.sortChipOn,
                ]}
              >
                <Text
                  style={[
                    styles.sortText,
                    offerSort === value && styles.sortTextOn,
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {!isOwner && offerCount > 0 ? (
          <Text style={{ color: c.textMuted, fontSize: 12 }}>
            Seul l’auteur de la demande voit les prix proposés.
          </Text>
        ) : null}
        {offers.length === 0 ? (
          offerCount > 0 ? null : (
            <Text style={{ color: c.textMuted }}>Pas encore d’offre.</Text>
          )
        ) : (
          sortedOffers.map((row) => (
            <View
              key={row.id}
              style={[
                styles.card,
                {
                  backgroundColor: c.card,
                  borderColor: "rgba(127,127,140,0.22)",
                },
              ]}
            >
              {row.images?.[0] ? (
                <Image
                  source={{ uri: mediaUrl(row.images[0]) ?? row.images[0] }}
                  style={styles.offerPhoto}
                  contentFit="cover"
                />
              ) : null}
              <View style={styles.offerHead}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.offerName, { color: c.text }]}>
                    {row.mine ? "Mon offre" : (row.seller?.name ?? "Vendeur")}
                  </Text>
                  <Text style={{ color: c.textMuted, fontSize: 12 }}>
                    {row.shop?.name}
                    {row.shop?.isOccasionStall ? " · occasion" : ""}
                    {row.kycApproved ? " · KYC" : ""}
                  </Text>
                </View>
                <Text
                  style={{
                    color: row.overBudget ? "#fbbf24" : c.emerald,
                    fontWeight: "800",
                  }}
                >
                  {formatMoney(row.priceCents, request.currency)}
                </Text>
              </View>
              {row.message ? (
                <Text style={{ color: c.textMuted, fontSize: 12 }}>
                  {row.message}
                </Text>
              ) : null}
              {isOwner && row.sellerPhone ? (
                <Pressable
                  onPress={() => void Linking.openURL(`tel:${row.sellerPhone}`)}
                >
                  <Text style={{ color: c.emerald, fontWeight: "700" }}>
                    {row.sellerPhone}
                  </Text>
                </Pressable>
              ) : null}
              {isOwner && row.sellerAddress ? (
                <Text style={{ color: c.textMuted, fontSize: 12 }}>
                  {row.sellerAddress}
                </Text>
              ) : null}
              <Text style={{ color: c.textMuted, fontSize: 11 }}>
                {offerStatusLabel(row.status)}
                {row.sellerCommune ? ` · ${row.sellerCommune}` : ""}
              </Text>
              {isOwner && row.status === "PENDING" ? (
                <Pressable
                  onPress={() => void messageSeller(row)}
                  style={styles.messageBtn}
                >
                  <Ionicons
                    name="chatbubble-outline"
                    size={15}
                    color={c.text}
                  />
                  <Text style={[styles.messageText, { color: c.text }]}>
                    Discuter avec le vendeur
                  </Text>
                </Pressable>
              ) : null}
              {isOwner &&
              row.status === "PENDING" &&
              request.status === "OPEN" ? (
                <Pressable onPress={() => setOffer(row)}>
                  <LinearGradient
                    colors={[colors.buyStart, colors.buyEnd]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.acceptBtn}
                  >
                    <Text style={styles.acceptText}>Accepter</Text>
                  </LinearGradient>
                </Pressable>
              ) : null}
            </View>
          ))
        )}
        <Text style={{ color: c.textMuted, fontSize: 12, marginTop: 8 }}>
          Paiement Kwetu Shop = traces, QR et remboursement possible.{" "}
          {WANTED_NO_TRACE}
        </Text>
      </ScrollView>

      {!isOwner && token ? (
        <WantedOfferForm
          // Chaque ouverture repart de l'offre enregistrée.
          key={String(replying)}
          open={replying}
          request={request}
          mine={mine}
          onClose={() => setReplying(false)}
        />
      ) : null}

      <Modal visible={Boolean(offer)} animationType="slide" transparent onRequestClose={closeOffer}>
        <View style={styles.modalFrame}>
          <Pressable style={styles.backdrop} onPress={closeOffer} />
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: c.sheet,
                paddingBottom: Math.max(16, insets.bottom),
              },
            ]}
          >
            <SheetReduce onPress={closeOffer} />
            <Text style={[styles.sheetTitle, { color: c.text }]}>
              Accepter {offer?.seller?.name}
            </Text>
            <Text style={{ color: c.emerald, fontWeight: "800" }}>
              {offer ? formatMoney(offer.priceCents, request.currency) : null}
              {shipping > 0 ? ` + transport ${formatMoney(shipping, request.currency)}` : ""}
            </Text>
            {(
              [
                ["PICKUP", "Je vais le chercher"],
                ["DELIVERY", "Livreur Kwetu Shop"],
                ["SELLER_DROP", "Le vendeur apporte"],
              ] as const
            ).map(([value, label]) => (
              <Pressable
                key={value}
                onPress={() => setIntent(value)}
                style={[
                  styles.choice,
                  intent === value && { borderColor: c.emerald },
                ]}
              >
                <Text style={{ color: c.text, fontWeight: "700" }}>
                  {label}
                </Text>
              </Pressable>
            ))}
            <Pressable
              onPress={() => setRail("SHIPSHOP")}
              style={[
                styles.choice,
                rail === "SHIPSHOP" && { borderColor: c.emerald },
              ]}
            >
              <Text style={{ color: c.text, fontWeight: "700" }}>
                Payer sur Kwetu Shop (QR + traces)
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setRail("OFF_PLATFORM")}
              style={[
                styles.choice,
                rail === "OFF_PLATFORM" && { borderColor: "#f59e0b" },
              ]}
            >
              <Text style={{ color: c.text, fontWeight: "700" }}>
                Hors Kwetu Shop (espèces / direct)
              </Text>
            </Pressable>
            {rail === "OFF_PLATFORM" ? (
              <View style={styles.waiver}>
                <Switch value={waiver} onValueChange={setWaiver} />
                <Text style={{ color: c.textMuted, flex: 1, fontSize: 12 }}>
                  {WANTED_NO_TRACE}
                </Text>
              </View>
            ) : pickingCountry ? (
              <View style={{ gap: 8 }}>
                <SearchField
                  value={countryQuery}
                  onChangeText={setCountryQuery}
                  placeholder="Pays ou indicatif"
                  autoFocus
                  autoCapitalize="words"
                />
                <FlatList
                  data={filteredCountries}
                  keyExtractor={(item) => item.iso + item.dial}
                  keyboardShouldPersistTaps="handled"
                  style={{ maxHeight: 200 }}
                  renderItem={({ item }) => (
                    <Pressable
                      style={styles.countryRow}
                      onPress={() => pickCountry(item)}
                    >
                      <Text style={styles.flag}>{item.flag}</Text>
                      <Text style={[styles.countryName, { color: c.text }]}>
                        {item.name}
                      </Text>
                      <Text style={{ color: c.textMuted, fontWeight: "700" }}>
                        +{item.dial}
                      </Text>
                    </Pressable>
                  )}
                />
                <Pressable onPress={() => setPickingCountry(false)}>
                  <Text style={{ color: c.emerald, fontWeight: "700" }}>
                    Fermer la liste
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View style={{ gap: 6 }}>
                <View style={styles.phoneRow}>
                  <Pressable
                    style={[styles.dialBtn, { borderColor: c.textMuted }]}
                    onPress={() => setPickingCountry(true)}
                  >
                    <Text style={styles.flag}>{country.flag}</Text>
                    <Text style={[styles.dialText, { color: c.text }]}>
                      +{country.dial}
                    </Text>
                    <Ionicons
                      name="chevron-down"
                      size={14}
                      color={c.textMuted}
                    />
                  </Pressable>
                  <View
                    style={[
                      styles.input,
                      styles.phoneField,
                      { flex: 1, borderColor: c.textMuted },
                    ]}
                  >
                    <TextInput
                      value={national}
                      onChangeText={onNationalChange}
                      keyboardType="phone-pad"
                      maxLength={country.max}
                      placeholder={`${country.min} chiffres`}
                      placeholderTextColor={c.textMuted}
                      style={[styles.phoneInput, { color: c.text }]}
                    />
                  </View>
                </View>
                <Text style={{ color: c.textMuted, fontSize: 11 }}>
                  {country.name} · {country.min}
                  {country.min === country.max ? "" : `–${country.max}`}{" "}
                  chiffres après +{country.dial}
                </Text>
              </View>
            )}
            {intent === "DELIVERY" ? (
              <View style={{ gap: 8 }}>
                <Pressable onPress={() => void pinGps()} style={styles.choice}>
                  <Text style={{ color: c.text }}>Ma position GPS</Text>
                </Pressable>
                {deliveryLat != null && deliveryLng != null ? (
                  <ParcelMap
                    mode="pin"
                    courier={null}
                    destination={{ lat: deliveryLat, lng: deliveryLng }}
                    label="Livraison ici"
                  />
                ) : null}
                <CityPicker
                  palette={c}
                  value={city}
                  onChange={(next) => {
                    setCity(next);
                    setCommune("");
                    setDeliveryLat(null);
                    setDeliveryLng(null);
                  }}
                />
                {quoteError ? (
                  <Text style={{ color: "#f5a524", fontSize: 13 }}>
                    {quoteError}
                  </Text>
                ) : null}
                <TextInput
                  value={commune}
                  onChangeText={setCommune}
                  placeholder="Commune"
                  placeholderTextColor={c.textMuted}
                  style={[
                    styles.input,
                    { color: c.text, borderColor: c.textMuted },
                  ]}
                />
                <PlaceChips
                  names={communes.map((row) => row.name)}
                  text={commune}
                  onPick={setCommune}
                  palette={c}
                />
              </View>
            ) : null}
            <Pressable disabled={busy} onPress={() => void checkout()}>
              <LinearGradient
                colors={[colors.buyStart, colors.buyEnd]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.acceptBtn}
              >
                {busy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.acceptText}>
                    {rail === "SHIPSHOP"
                      ? "Payer et confirmer"
                      : "Accepter hors piste"}
                  </Text>
                )}
              </LinearGradient>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 24,
  },
  retryBtn: {
    borderRadius: 999,
    backgroundColor: "#FF5A1F",
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  retryText: { color: "#fff", fontWeight: "800" },
  back: { marginLeft: -6 },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  reportBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  gallery: { width: "100%", borderRadius: 20, overflow: "hidden" },
  hero: { height: 210 },
  heroFallback: {
    width: "100%",
    height: 210,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 22, fontWeight: "800" },
  section: { fontSize: 16, fontWeight: "800", marginTop: 8 },
  sectionHead: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 8,
  },
  counts: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 6 },
  count: { flexDirection: "row", alignItems: "center", gap: 5 },
  countText: { fontSize: 13, fontWeight: "700" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  action: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 16,
  },
  actionText: { fontSize: 13, fontWeight: "800" },
  sortRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  sortChip: {
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 8,
    backgroundColor: "#151A22",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.1)",
  },
  sortChipOn: {
    backgroundColor: "rgba(0,214,165,0.15)",
    borderColor: "rgba(0,214,165,0.4)",
  },
  sortText: { color: "#9AA3B5", fontSize: 12, fontWeight: "700" },
  sortTextOn: { color: "#00D6A5" },
  card: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 12,
    gap: 6,
  },
  offerPhoto: { width: "100%", height: 120, borderRadius: 12 },
  offerHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  offerName: { fontWeight: "800", fontSize: 15 },
  messageBtn: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.12)",
  },
  messageText: { fontSize: 12, fontWeight: "800" },
  acceptBtn: {
    marginTop: 8,
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: "center",
  },
  acceptText: { color: "#fff", fontWeight: "800" },
  modalFrame: { flex: 1, justifyContent: "flex-end" },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 16,
    gap: 10,
  },
  sheetTitle: { fontSize: 18, fontWeight: "800" },
  choice: {
    borderWidth: 1,
    borderColor: "rgba(127,127,140,0.35)",
    borderRadius: 14,
    padding: 12,
  },
  waiver: { flexDirection: "row", alignItems: "center", gap: 10 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  phoneRow: { flexDirection: "row", gap: 8, alignItems: "stretch" },
  dialBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
  },
  flag: { fontSize: 18 },
  dialText: { fontWeight: "700" },
  phoneField: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 48,
  },
  phoneInput: { flex: 1, fontSize: 16, paddingVertical: 8 },
  countryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
  },
  countryName: { flex: 1, fontWeight: "600" },
});
