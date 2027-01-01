import { Ionicons } from "@expo/vector-icons";
import { FlashList } from "@shopify/flash-list";
import { LinearGradient } from "expo-linear-gradient";
import { router, type Href } from "expo-router";
import { useRef, useState } from "react";
import {
    ActivityIndicator,
    Pressable,
    Text,
    useWindowDimensions,
    View,
} from "react-native";

import {
    MarketCard,
    MarketEmpty,
    MarketHeader,
    MarketMore,
} from "@/components/wanted/WantedMarket";
import { conditionLabel, Cover, useWantedTheme } from "@/components/wanted/wanted-theme";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { useQueryClient } from "@tanstack/react-query";
import { useMe } from "@/src/me";
import { coverOf } from "@/src/media";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";
import {
    NO_FILTERS,
    setWantedInterest,
    useWantedMarket,
    wantedDetailKey,
    wantedIsOpen,
    wantedOfferCount,
    type MarketFilters,
    type MarketItem,
    type WantedListItem,
    type WantedOffer,
} from "@/src/wanted";

type OfferRow = {
  key: string;
  requestId: string;
  requestTitle: string;
  currency?: string;
  cover?: string | null;
  offer: WantedOffer;
};

type Props = {
  items: WantedListItem[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  paddingTop: number;
};

/** Statut lisible d'une demande. */
function statusLabel(status?: string | null) {
  switch (status) {
    case undefined:
    case null:
    case "OPEN":
      return "Ouverte";
    case "MATCHED":
    case "FULFILLED":
    case "ACCEPTED":
      return "Trouvée";
    case "EXPIRED":
      return "Expirée";
    case "CANCELLED":
    case "CLOSED":
      return "Fermée";
    default:
      return "Fermée";
  }
}

/** Comment ça marche : 3 étapes simples. */
const HOW_IT_WORKS = [
  {
    icon: "create-outline" as const,
    title: "Publie",
    text: "Photo, budget et quartier",
  },
  {
    icon: "pricetags-outline" as const,
    title: "Reçois des offres",
    text: "Les vendeurs te répondent",
  },
  {
    icon: "shield-checkmark-outline" as const,
    title: "Choisis",
    text: "Paiement protégé dans l’app",
  },
];

export function WantedHomePane({
  items,
  loading,
  error,
  onRetry,
  paddingTop,
}: Props) {
  const { T, styles } = useWantedTheme();
  const token = useSession((s) => s.token);
  const openAuth = useSession((s) => s.openAuth);
  const me = useMe();
  const myId = me.data?.id;
  const [showAllMine, setShowAllMine] = useState(false);
  const [showAllOffers, setShowAllOffers] = useState(false);
  const [filters, setFilters] = useState<MarketFilters>(NO_FILTERS);
  const market = useWantedMarket(filters);
  const queryClient = useQueryClient();
  /** Articles dont « Moi aussi » attend la réponse du serveur. */
  const [pending, setPending] = useState<string[]>([]);
  const pendingRef = useRef(new Set<string>());
  const { width } = useWindowDimensions();
  const cols = width >= 720 ? 2 : 1;
  const popular = filters.sort === "popular";

  const mine = items.filter(
    (row) => row.isOwner || (myId && row.buyer?.id === myId),
  );
  // Publiées, offres reçues, demandes où un vendeur a été retenu.
  const counts = token
    ? [
        mine.length,
        mine.reduce((total, row) => total + wantedOfferCount(row), 0),
        mine.filter((row) => row.status === "MATCHED").length,
      ]
    : null;
  const offerRows: OfferRow[] = mine.flatMap((req) =>
    (req.offers ?? [])
      .filter((o) => o.status !== "DECLINED")
      .map((offer) => ({
        key: `${req.id}:${offer.id}`,
        requestId: req.id,
        requestTitle: req.title,
        currency: req.currency,
        cover: coverOf(offer.images) ?? coverOf(req.images),
        offer,
      })),
  );

  async function toggleInterest(item: MarketItem) {
    if (!token) {
      openAuth();
      return;
    }
    const key = item.needId ?? item.id;
    if (pendingRef.current.has(key)) return;
    pendingRef.current.add(key);
    setPending([...pendingRef.current]);
    try {
      await setWantedInterest(queryClient, item);
      void queryClient.invalidateQueries({ queryKey: wantedDetailKey(item.id) });
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Impossible d’enregistrer ton intérêt",
        "error",
      );
    } finally {
      pendingRef.current.delete(key);
      setPending([...pendingRef.current]);
    }
  }

  function createWanted() {
    if (!token) {
      openAuth();
      return;
    }
    router.push({ pathname: "/(tabs)/publish", params: { mode: "wanted" } });
  }

  async function contactSeller(row: OfferRow) {
    const shopId = row.offer.shop?.id;
    if (!token) {
      openAuth();
      return;
    }
    if (!shopId) {
      router.push(`/wanted/${row.requestId}` as Href);
      return;
    }
    try {
      const data = await api<{ conversation?: { id: string } }>(
        "/api/conversations",
        {
          method: "POST",
          body: JSON.stringify({
            shopId,
            wantedRequestId: row.requestId,
          }),
        },
      );
      if (data.conversation?.id) {
        router.push(`/messages/${data.conversation.id}` as Href);
      }
    } catch {
      router.push(`/wanted/${row.requestId}` as Href);
    }
  }

  if (loading) {
    return (
      <View style={[styles.loadingWrap, { paddingTop, backgroundColor: T.bg }]}>
        <View style={[styles.skeleton, styles.skeletonHero]} />
        <View style={styles.skeletonTitle} />
        {[0, 1, 2].map((key) => (
          <View key={key} style={[styles.skeleton, styles.skeletonCard]} />
        ))}
        <ActivityIndicator color={T.activeFg} style={styles.loadingSpinner} />
      </View>
    );
  }

  if (error) {
    return (
      <View style={[styles.center, { paddingTop, backgroundColor: T.bg }]}>
        <Text style={styles.emptyTitle}>Demandes indisponibles</Text>
        <Pressable style={styles.retry} onPress={onRetry}>
          <Text style={styles.retryText}>Réessayer</Text>
        </Pressable>
      </View>
    );
  }

  const listHeader = (
    <View style={styles.headerBlock} testID="wanted-home-pane">
      {/* Hero maquette */}
      <LinearGradient
        colors={[...T.hero]}
        locations={[0, 0.48, 1]}
        start={{ x: 0, y: 0.85 }}
        end={{ x: 1, y: 0.05 }}
        style={styles.hero}
      >
        <Ionicons
          name="search"
          size={34}
          color="#fff"
          style={styles.heroIcon}
        />
        <Text style={styles.heroTitle}>
          Tu ne trouves pas{"\n"}ce que tu veux ?
        </Text>
        <Text style={styles.heroSub}>
          Publie ton besoin : les vendeurs{"\n"}te font des offres. C’est gratuit.
        </Text>
        <Pressable
          style={({ pressed }) => [
            styles.heroCta,
            pressed && { opacity: 0.92, transform: [{ scale: 0.985 }] },
          ]}
          onPress={createWanted}
          accessibilityRole="button"
          accessibilityLabel="Publier un besoin"
        >
          <Ionicons name="add-circle" size={18} color={T.orange} />
          <Text style={styles.heroCtaText} numberOfLines={2}>
            Publier un besoin
          </Text>
          <Ionicons name="arrow-forward" size={16} color="#111722" />
        </Pressable>
      </LinearGradient>

      <View style={styles.howRow}>
        {HOW_IT_WORKS.map((step, index) => {
          // Visiteur : numéro de l'étape. Connecté : son compteur réel.
          const badge = counts ? counts[index] : index + 1;
          return (
            <View key={step.title} style={styles.howStep}>
              <View style={styles.howIcon}>
                <Ionicons name={step.icon} size={18} color={T.orange} />
                <View style={styles.howNum}>
                  <Text style={styles.howNumText} testID={`wanted-count-${index}`}>
                    {badge > 99 ? "99+" : badge}
                  </Text>
                </View>
              </View>
              <Text style={styles.howTitle}>{step.title}</Text>
              <Text style={styles.howText}>{step.text}</Text>
            </View>
          );
        })}
      </View>

      {/* Mes demandes */}
      <View style={styles.sectionRow}>
        <Text style={styles.section}>Mes demandes</Text>
        {mine.length > 2 ? (
          <Pressable onPress={() => setShowAllMine((value) => !value)}>
            <Text style={styles.seeAll}>
              {showAllMine ? "Réduire" : "Voir tout"} ›
            </Text>
          </Pressable>
        ) : null}
      </View>

      {mine.length === 0 ? (
        <View style={styles.requestCard}>
          <Cover uri={null} icon="search-outline" />
          <View style={styles.cardBody}>
            <Text style={styles.cardTitle}>Aucune demande pour l’instant</Text>
            <Text style={styles.meta}>
              Ta première demande apparaîtra ici, avec les offres reçues.
            </Text>
          </View>
        </View>
      ) : (
        (showAllMine ? mine : mine.slice(0, 2)).map((item) => {
          const offers = wantedOfferCount(item);
          const cover = coverOf(item.images);
          const active = wantedIsOpen(item);
          const maxLabel = formatMoney(item.budgetCents, item.currency);
          return (
            <Pressable
              key={item.id}
              onPress={() => router.push(`/wanted/${item.id}` as Href)}
              style={({ pressed }) => [
                styles.requestCard,
                pressed && { opacity: 0.9 },
              ]}
            >
              <Cover uri={cover} icon="search-outline" />
              <View style={styles.cardBody}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {conditionLabel(item.condition)} • Budget max {maxLabel}
                  {item.quantity ? ` • Qté ${item.quantity}` : ""}
                </Text>
                {active && (item.interestCount ?? 0) > 0 ? (
                  <Text style={styles.meta} numberOfLines={1}>
                    {item.interestCount} autre{item.interestCount! > 1 ? "s" : ""}{" "}
                    personne{item.interestCount! > 1 ? "s" : ""} intéressée
                    {item.interestCount! > 1 ? "s" : ""}
                  </Text>
                ) : null}
                <View style={styles.cardFooter}>
                  <View
                    style={[
                      styles.badge,
                      active ? styles.badgeActive : styles.badgeMuted,
                    ]}
                  >
                    <Text
                      style={[
                        styles.badgeText,
                        { color: active ? T.activeFg : T.muted },
                      ]}
                    >
                      {statusLabel(item.status)}
                      {active
                        ? ` • ${offers} offre${offers > 1 ? "s" : ""}`
                        : ""}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={T.muted} />
                </View>
              </View>
            </Pressable>
          );
        })
      )}

      {/* Offres reçues */}
      <View style={[styles.sectionRow, { marginTop: 18 }]}>
        <Text style={styles.section}>
          Offres reçues
          {offerRows.length ? (
            <Text style={styles.sectionCount}> · {offerRows.length}</Text>
          ) : null}
        </Text>
        {offerRows.length > 3 ? (
          <Pressable onPress={() => setShowAllOffers((value) => !value)}>
            <Text style={styles.seeAll}>
              {showAllOffers ? "Réduire" : "Voir tout"} ›
            </Text>
          </Pressable>
        ) : null}
      </View>
      {offerRows.length === 0 ? (
        <View style={styles.requestCard}>
          <Cover uri={null} icon="pricetags-outline" />
          <View style={styles.cardBody}>
            <Text style={styles.cardTitle}>Pas encore d’offre</Text>
            <Text style={styles.meta}>
              Quand un vendeur répond à ta demande, son offre arrive ici et tu
              reçois une notification.
            </Text>
          </View>
        </View>
      ) : (
        (showAllOffers ? offerRows : offerRows.slice(0, 3)).map((row) => (
          <View key={row.key} style={styles.requestCard}>
            <Cover uri={row.cover} icon="pricetag-outline" />
            <View style={styles.cardBody}>
              <Text style={styles.meta} numberOfLines={1}>
                Proposé par{" "}
                <Text style={styles.cardTitle}>
                  {row.offer.shop?.name ?? row.offer.seller?.name ?? "Vendeur"}
                </Text>
              </Text>
              <Text style={styles.meta} numberOfLines={1}>
                {formatMoney(row.offer.priceCents, row.currency)}
                {" • "}
                {conditionLabel(row.offer.condition)}
              </Text>
              <View style={styles.cardFooter}>
                <Pressable
                  style={({ pressed }) => [
                    styles.contactBtn,
                    pressed && { opacity: 0.85 },
                  ]}
                  onPress={() => void contactSeller(row)}
                  accessibilityRole="button"
                >
                  <Text style={styles.contactText}>Contacter</Text>
                </Pressable>
                <Pressable
                  onPress={() => router.push(`/wanted/${row.requestId}` as Href)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Voir l’offre"
                >
                  <Text style={styles.seeAll}>Voir ›</Text>
                </Pressable>
              </View>
            </View>
          </View>
        ))
      )}

      <MarketHeader
        filters={filters}
        onChange={setFilters}
        seller={Boolean(me.data?.shopIds.length)}
      />
    </View>
  );

  return (
    <View style={[styles.pane, { paddingTop, backgroundColor: T.bg }]}>
      <FlashList
        // Une tablette tournée change de colonnes : la liste repart à neuf.
        key={cols}
        numColumns={cols}
        data={market.items}
        extraData={pending}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          <MarketEmpty
            loading={market.isPending}
            failed={market.isError}
            filters={filters}
            onReset={setFilters}
            onRetry={() => void market.refetch()}
          />
        }
        ListFooterComponent={
          market.hasNextPage ? (
            <MarketMore
              loading={market.isFetchingNextPage}
              onPress={() => void market.fetchNextPage()}
            />
          ) : null
        }
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 120 }}
        renderItem={({ item, index }) => (
          <View
            style={
              cols > 1
                ? { flex: 1, paddingLeft: index % cols ? 5 : 0, paddingRight: index % cols ? 0 : 5 }
                : undefined
            }
          >
            <MarketCard
              item={item}
              index={index}
              popular={popular}
              busy={pending.includes(item.needId ?? item.id)}
              onInterest={() => void toggleInterest(item)}
            />
          </View>
        )}
      />
    </View>
  );
}
