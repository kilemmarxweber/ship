/**
 * Ma demande et ses offres (écran 3 de la maquette) : le besoin en haut, les
 * offres triées, la meilleure mise en avant, et de quoi décrire un autre besoin.
 * Le paiement d'une offre reste dans WantedDetailScreen.
 */
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Linking,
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
import { mediaUrl } from "@/src/api";
import { locationAlreadyAllowed } from "@/src/feed-zone";
import { formatMoney } from "@/src/format";
import { getDeviceCoords } from "@/src/geo";
import { distanceLabel } from "@/src/marketplace";
import { formatAgo } from "@/src/shop-users";
import { categoryLabel } from "@/src/theme";
import { WANTED_NO_TRACE, type WantedListItem, type WantedOffer } from "@/src/wanted";

type Sort = "DISTANCE" | "PRICE" | "RECENT";
type Point = { lat: number; lng: number };

const SORT_TEXT: Record<Sort, string> = {
  DISTANCE: "Triées par distance",
  PRICE: "Triées par prix",
  RECENT: "Les plus récentes",
};

const NO_OUTLINE = Platform.select({ web: { outlineStyle: "solid" as const, outlineWidth: 0 }, default: {} });

/** Distance à vol d'oiseau, en kilomètres. */
function kilometres(a: Point, b: Point) {
  const rad = (value: number) => (value * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12_742 * Math.asin(Math.sqrt(h));
}

function offerPoint(offer: WantedOffer): Point | null {
  const lat = offer.sellerLat ?? offer.shop?.lat;
  const lng = offer.sellerLng ?? offer.shop?.lng;
  return lat == null || lng == null ? null : { lat, lng };
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");

const offerName = (offer: WantedOffer) => offer.shop?.name ?? offer.seller?.name ?? "Vendeur";

/** Temps qui reste avant que la demande quitte le marché. */
function expiresText(iso: string | undefined, now: number) {
  const left = iso ? new Date(iso).getTime() - now : NaN;
  if (!Number.isFinite(left) || left <= 0) return "";
  const days = Math.floor(left / 86_400_000);
  if (days >= 1) return `Expire dans ${days} j`;
  return `Expire dans ${Math.max(1, Math.floor(left / 3_600_000))} h`;
}

export function WantedNeedView({
  request,
  offerCount,
  acting,
  onCloseRequest,
  onMessage,
  onAccept,
}: {
  request: WantedListItem;
  offerCount: number;
  acting: boolean;
  onCloseRequest: () => void;
  onMessage: (offer: WantedOffer) => void;
  onAccept: (offer: WantedOffer) => void;
}) {
  const m = useMaquette();
  const insets = useSafeAreaInsets();
  const [now] = useState(Date.now);
  const [here, setHere] = useState<Point | null>(null);
  const [picked, setSort] = useState<Sort | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [next, setNext] = useState("");

  // Position déjà autorisée seulement : la page ne demande rien.
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        if (!(await locationAlreadyAllowed())) return;
        const point = await getDeviceCoords();
        if (alive) setHere({ lat: point.latitude, lng: point.longitude });
      } catch {
        /* sans position : tri par prix */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const offers = request.offers ?? [];
  const distance = (offer: WantedOffer) => {
    const point = offerPoint(offer);
    return here && point ? kilometres(here, point) : null;
  };
  const located = offers.some((offer) => distance(offer) !== null);
  const sorts: Sort[] = located ? ["DISTANCE", "PRICE", "RECENT"] : ["PRICE", "RECENT"];
  const sort = picked && sorts.includes(picked) ? picked : sorts[0];
  const sorted = [...offers].sort((a, b) => {
    // L'offre acceptée reste en tête.
    const accepted = Number(b.status === "ACCEPTED") - Number(a.status === "ACCEPTED");
    if (accepted) return accepted;
    if (sort === "DISTANCE") return (distance(a) ?? Infinity) - (distance(b) ?? Infinity);
    if (sort === "PRICE") return a.priceCents - b.priceCents;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
  const open = sorted.find((offer) => offer.id === openId) ?? sorted[0];

  const isOpen = (request.status ?? "OPEN") === "OPEN";
  const state = isOpen
    ? expiresText(request.expiresAt, now)
    : request.status === "EXPIRED"
      ? "Expirée"
      : request.status === "CANCELLED"
        ? "Clôturée"
        : "Offre acceptée";
  const quote = request.description?.trim() || request.title;
  const place = [request.commune, request.city].filter(Boolean)[0];
  const tags = [
    ...(request.description?.trim() ? [{ text: request.title, tone: "plain" }] : []),
    { text: `≤ ${formatMoney(request.budgetCents, request.currency)}`, tone: "green" },
    ...(place ? [{ text: place, tone: "plain" }] : []),
    { text: request.condition === "USED" ? "Occasion" : "Neuf", tone: "plain" },
    { text: categoryLabel(request.category), tone: "plain" },
    ...(request.quantity ? [{ text: `Quantité ${request.quantity}`, tone: "plain" }] : []),
  ];
  const card = { backgroundColor: m.surface, borderColor: m.line };

  function describe() {
    const text = next.trim();
    setNext("");
    router.push(`/publish?mode=wanted${text ? `&text=${encodeURIComponent(text)}` : ""}` as Href);
  }

  function summary(offer: WantedOffer) {
    const km = distance(offer);
    return [
      offer.condition === "USED" ? "Occasion" : offer.condition === "NEW_SHOP" ? "Neuf" : null,
      offer.sellerCommune,
      km === null ? null : distanceLabel(km),
    ]
      .filter(Boolean)
      .join(" · ");
  }

  const avatar = (offer: WantedOffer, strong: boolean) => (
    <View style={[styles.avatar, { backgroundColor: strong ? m.orange : m.tile }]}>
      <Text style={[styles.avatarText, { color: strong ? m.onAccent : m.text }]}>{initials(offerName(offer))}</Text>
    </View>
  );

  const head = (offer: WantedOffer, strong: boolean) => (
    <View style={styles.head}>
      {avatar(offer, strong)}
      <View style={styles.grow}>
        <View style={styles.nameRow}>
          <Text style={[styles.name, { color: m.text }]} numberOfLines={1}>
            {offerName(offer)}
          </Text>
          {offer.shop?.verified ? (
            <View style={[styles.badge, { backgroundColor: m.green }]}>
              <Text style={[styles.badgeText, { color: m.onAccent }]}>Vérifié</Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.small, { color: m.muted }]} numberOfLines={1}>
          {summary(offer)}
        </Text>
      </View>
      <Text style={[styles.price, { color: offer.overBudget ? m.orangeSoft : m.green }]}>
        {formatMoney(offer.priceCents, request.currency)}
      </Text>
    </View>
  );

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: m.bg }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.page, { paddingTop: insets.top + 12 }]}
      >
        <View style={styles.header}>
          <BackCircle m={m} />
          <View style={styles.grow}>
            <Text style={[styles.title, m.title, { color: m.text }]}>Je cherche</Text>
            <Text style={[styles.lead, { color: m.muted }]}>Dis ce que tu cherches, les vendeurs viennent à toi</Text>
          </View>
        </View>

        <View style={[styles.need, card]}>
          <View style={styles.needHead}>
            <Text style={[styles.kicker, styles.grow, { color: m.orangeSoft }]}>
              Mon besoin{request.createdAt ? ` · publié ${formatAgo(request.createdAt, now)}` : ""}
            </Text>
            {state ? <Text style={[styles.small, { color: m.muted }]}>{state}</Text> : null}
          </View>
          <Text style={[styles.quote, { color: m.text }]}>« {quote} »</Text>
          {request.images.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
              {request.images.map((image, index) => (
                <Image
                  key={`${image}-${index}`}
                  source={{ uri: mediaUrl(image) ?? image }}
                  style={styles.photo}
                  contentFit="cover"
                />
              ))}
            </ScrollView>
          ) : null}
          <View style={styles.tags}>
            {tags.map((tag) => (
              <View
                key={tag.text}
                style={[styles.tag, { backgroundColor: tag.tone === "green" ? m.greenSoft : m.track }]}
              >
                <Text style={[styles.tagText, { color: tag.tone === "green" ? m.greenText : m.text }]}>{tag.text}</Text>
              </View>
            ))}
          </View>
          {(request.requestCount ?? 0) > 1 ? (
            <Text style={[styles.small, { color: m.muted }]}>
              {request.requestCount} demandes pour cet article
              {request.interestCount ? ` · ${request.interestCount} intéressé${request.interestCount > 1 ? "s" : ""}` : ""}
            </Text>
          ) : null}
          {isOpen ? (
            <View style={styles.needActions}>
              {request.canEdit ? (
                <Pressable
                  onPress={() => router.push(`/wanted/${request.id}/edit` as Href)}
                  accessibilityRole="button"
                  style={styles.link}
                >
                  <Text style={[styles.linkText, { color: m.green }]}>Modifier</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={onCloseRequest} disabled={acting} accessibilityRole="button" style={styles.link}>
                <Text style={[styles.linkText, { color: m.muted }]}>Clôturer la demande</Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        <View style={styles.listHead}>
          <Text style={[styles.section, styles.grow, { color: m.text }]}>
            {offerCount} offre{offerCount > 1 ? "s" : ""} reçue{offerCount > 1 ? "s" : ""}
          </Text>
          {offers.length > 1 ? (
            <Pressable
              onPress={() => setSort(sorts[(sorts.indexOf(sort) + 1) % sorts.length])}
              hitSlop={10}
              style={styles.sort}
              accessibilityRole="button"
              accessibilityLabel={`${SORT_TEXT[sort]}. Changer le tri`}
            >
              <Text style={[styles.small, { color: m.muted }]}>{SORT_TEXT[sort]}</Text>
              <Ionicons name="swap-vertical" size={14} color={m.muted} />
            </Pressable>
          ) : null}
        </View>

        {!offers.length ? (
          <Text style={[styles.empty, { color: m.muted }]}>Pas encore d’offre. Les prix proposés apparaîtront ici.</Text>
        ) : null}

        {sorted.map((offer) =>
          offer.id === open?.id ? (
            <View key={offer.id} style={[styles.offer, styles.opened, { backgroundColor: m.surface, borderColor: m.green }]}>
              {head(offer, true)}
              {offer.images?.length ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
                  {offer.images.map((image, index) => (
                    <Image
                      key={`${image}-${index}`}
                      source={{ uri: mediaUrl(image) ?? image }}
                      style={styles.offerPhoto}
                      contentFit="cover"
                    />
                  ))}
                </ScrollView>
              ) : null}
              {offer.message ? <Text style={[styles.small, { color: m.text }]}>{offer.message}</Text> : null}
              {offer.overBudget ? (
                <Text style={[styles.small, { color: m.orangeSoft }]}>Au-dessus de ton budget</Text>
              ) : null}
              {offer.sellerPhone ? (
                <Pressable onPress={() => void Linking.openURL(`tel:${offer.sellerPhone}`)} accessibilityRole="link">
                  <Text style={[styles.phone, { color: m.green }]}>{offer.sellerPhone}</Text>
                </Pressable>
              ) : null}
              {offer.sellerAddress ? (
                <Text style={[styles.small, { color: m.muted }]}>{offer.sellerAddress}</Text>
              ) : null}
              {offer.status !== "PENDING" ? (
                <Text style={[styles.status, { color: offer.status === "ACCEPTED" ? m.green : m.muted }]}>
                  {offer.status === "ACCEPTED" ? "Offre acceptée" : "Offre refusée"}
                </Text>
              ) : (
                <View style={styles.buttons}>
                  <MButton m={m} kind="outline" label="Discuter" onPress={() => onMessage(offer)} style={styles.button} />
                  {isOpen ? (
                    <MButton m={m} label="Accepter l’offre" onPress={() => onAccept(offer)} height={44} style={styles.button} />
                  ) : null}
                </View>
              )}
            </View>
          ) : (
            <Pressable
              key={offer.id}
              onPress={() => setOpenId(offer.id)}
              style={[styles.offer, card]}
              accessibilityRole="button"
              accessibilityLabel={`Voir l’offre de ${offerName(offer)}`}
            >
              {head(offer, false)}
            </Pressable>
          ),
        )}
        <Text style={[styles.note, { color: m.muted }]}>
          Paiement Kuetu Shop = traces, QR et remboursement possible. {WANTED_NO_TRACE}
        </Text>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={[styles.ask, card]}>
          <TextInput
            value={next}
            onChangeText={setNext}
            placeholder="Décris ce que tu cherches…"
            placeholderTextColor={m.muted}
            maxLength={300}
            returnKeyType="send"
            onSubmitEditing={describe}
            accessibilityLabel="Décris un nouveau besoin"
            style={[styles.input, { color: m.text }]}
          />
          <Pressable
            onPress={describe}
            style={[styles.send, { backgroundColor: m.orange }]}
            accessibilityRole="button"
            accessibilityLabel="Publier ce besoin"
          >
            <Ionicons name="arrow-up" size={22} color={m.onAccent} />
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flex: 1, minWidth: 0 },
  page: { paddingHorizontal: 20, paddingBottom: 12, gap: 14 },
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { alignSelf: "stretch", fontSize: 22 },
  lead: { alignSelf: "stretch", fontSize: 13, marginTop: 2 },
  need: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  needHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  kicker: { fontSize: 12, fontWeight: "600" },
  quote: { fontSize: 15, lineHeight: 22 },
  photos: { gap: 8 },
  photo: { width: 56, height: 56, borderRadius: 10 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, maxWidth: "100%" },
  tagText: { fontSize: 12, fontWeight: "600", paddingHorizontal: 2 },
  needActions: { flexDirection: "row", flexWrap: "wrap", gap: 18 },
  link: { minHeight: 32, justifyContent: "center" },
  linkText: { fontSize: 13, fontWeight: "600", paddingRight: 2 },
  listHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  section: { fontSize: 16, fontWeight: "700" },
  sort: { flexDirection: "row", alignItems: "center", gap: 4 },
  empty: { alignSelf: "stretch", textAlign: "center", paddingVertical: 16 },
  offer: { borderRadius: 14, borderWidth: 1, padding: 12, gap: 10 },
  opened: { borderWidth: 2 },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  avatarText: { alignSelf: "stretch", textAlign: "center", fontSize: 13, fontWeight: "700" },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { flexShrink: 1, fontSize: 14, fontWeight: "600", paddingRight: 2 },
  badge: { borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1 },
  badgeText: { fontSize: 10, fontWeight: "700", paddingHorizontal: 1 },
  small: { fontSize: 12, lineHeight: 17 },
  price: { fontSize: 18, fontWeight: "700" },
  offerPhoto: { width: 88, height: 88, borderRadius: 10 },
  phone: { fontSize: 14, fontWeight: "700" },
  status: { fontSize: 13, fontWeight: "700" },
  buttons: { flexDirection: "row", gap: 8 },
  button: { flex: 1, minWidth: 0 },
  note: { fontSize: 12, lineHeight: 17 },
  footer: { paddingHorizontal: 20, paddingTop: 8 },
  ask: { flexDirection: "row", alignItems: "center", gap: 8, padding: 7, borderRadius: 30, borderWidth: 1 },
  input: { flex: 1, minWidth: 0, height: 44, paddingHorizontal: 10, fontSize: 15, ...NO_OUTLINE },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
});
