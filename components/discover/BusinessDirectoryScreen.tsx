import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useEffect, useMemo, useState, type ComponentProps } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { SearchField } from "@/components/ui/SearchField";
import { mediaUrl } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { geoErrorCode, getDeviceCoords, openAppPermissionSettings } from "@/src/geo";
import {
  distanceLabel,
  MARKET_ENTRIES,
  marketEntry,
  PRICE_RANGES,
  RADII,
  RADIUS_DEFAULT_KM,
  useBusinessDirectory,
  type BusinessCard,
  type DirectoryFilters,
  type DirectorySort,
  type MarketEntryId,
  type NearPoint,
} from "@/src/marketplace";
import { openShopPage } from "@/src/shop-nav";
import { categories, categoryLabel, HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

type SheetKind = "city" | "commune" | "type" | "category" | "price" | "radius" | "sort";
type Option = { value: string; label: string };

const SORT_LABELS: Record<DirectorySort, string> = {
  near: "Les plus proches",
  popular: "Les plus populaires",
  recent: "Les nouveaux",
};

/**
 * Annuaire des Business : entrées (Boutiques, Restaurants…), recherche et
 * filtres (ville, commune, type, articles, prix, ouvert, livraison, près de moi).
 */
export function BusinessDirectoryScreen({ initialEntry }: { initialEntry?: MarketEntryId }) {
  const fenetre = useFenetre();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [filters, setFilters] = useState<DirectoryFilters>(() => (initialEntry ? { entry: initialEntry } : {}));
  const [text, setText] = useState("");
  const [near, setNear] = useState<NearPoint | null>(null);
  const [locating, setLocating] = useState(false);
  const [sheet, setSheet] = useState<SheetKind | null>(null);
  const directory = useBusinessDirectory(filters, near);

  // Recherche : appliquée après une courte pause de frappe.
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((prev) => (prev.q === (text.trim() || undefined) ? prev : { ...prev, q: text.trim() || undefined }));
    }, 400);
    return () => clearTimeout(timer);
  }, [text]);

  const pages = useMemo(() => directory.data?.pages ?? [], [directory.data]);
  const facets = pages[0]?.facets;
  const total = pages[0]?.total ?? 0;
  const truncated = Boolean(pages[0]?.truncated);
  const items = useMemo(() => {
    const seen = new Set<string>();
    return pages.flatMap((page) => page.businesses).filter((card) => (seen.has(card.id) ? false : (seen.add(card.id), true)));
  }, [pages]);

  function patch(change: DirectoryFilters) {
    setFilters((prev) => {
      const next = { ...prev, ...change };
      if ("entry" in change) delete next.type;
      if ("city" in change) delete next.commune;
      return next;
    });
  }

  async function toggleNear() {
    if (near) {
      setNear(null);
      if (filters.sort === "near") patch({ sort: undefined });
      return;
    }
    setLocating(true);
    try {
      const coords = await getDeviceCoords();
      setNear({ lat: coords.latitude, lng: coords.longitude });
    } catch (cause) {
      const code = geoErrorCode(cause);
      if (code === "permission") {
        Alert.alert("Autorisation requise", "Autorise la localisation pour voir les Business près de toi.", [
          { text: "Plus tard", style: "cancel" },
          { text: "Autoriser dans Réglages", onPress: () => void openAppPermissionSettings() },
        ]);
      } else {
        Alert.alert(
          code === "services" ? "Localisation désactivée" : "Position introuvable",
          code === "services" ? "Le GPS du téléphone est éteint. Active-le puis réessaie." : "Réessaie dans un endroit plus dégagé.",
        );
      }
    } finally {
      setLocating(false);
    }
  }

  const count = (id: MarketEntryId) => facets?.entries.find((entry) => entry.id === id)?.count;
  const cityName = facets?.cities.find((city) => city.id === filters.city)?.name;
  const typeName = facets?.types.find((type) => type.id === filters.type)?.label;
  const priceName = PRICE_RANGES.find((range) => range.id === filters.price)?.label;
  const sort: DirectorySort = filters.sort && (filters.sort !== "near" || near) ? filters.sort : near ? "near" : "popular";

  const options: Record<SheetKind, { title: string; current?: string; items: Option[]; apply: (value: string) => void }> = {
    city: {
      title: "Ville",
      current: filters.city ?? "",
      items: [
        { value: "", label: "Toutes les villes" },
        ...(facets?.cities ?? []).map((city) => ({ value: city.id, label: `${city.name} (${city.count})` })),
      ],
      apply: (value) => patch({ city: value || undefined }),
    },
    commune: {
      title: "Commune",
      current: filters.commune ?? "",
      items: [
        { value: "", label: "Toutes les communes" },
        ...(facets?.communes ?? []).map((commune) => ({ value: commune.name, label: `${commune.name} (${commune.count})` })),
      ],
      apply: (value) => patch({ commune: value || undefined }),
    },
    type: {
      title: "Type de Business",
      current: filters.type ?? "",
      items: [
        { value: "", label: "Tous les types" },
        ...(facets?.types ?? []).map((type) => ({ value: type.id, label: `${type.label} (${type.count})` })),
      ],
      apply: (value) => patch({ type: value || undefined }),
    },
    category: {
      title: "Articles",
      current: filters.category ?? "",
      items: [{ value: "", label: "Tous les articles" }, ...categories.map((id) => ({ value: id, label: categoryLabel(id) }))],
      apply: (value) => patch({ category: value || undefined }),
    },
    price: {
      title: "Prix",
      current: filters.price ?? "",
      items: PRICE_RANGES.map((range) => ({ value: range.id, label: range.label })),
      apply: (value) => patch({ price: value || undefined }),
    },
    radius: {
      title: "Rayon",
      current: String(filters.radiusKm ?? RADIUS_DEFAULT_KM),
      items: RADII.map((km) => ({ value: String(km), label: `${km} km` })),
      apply: (value) => patch({ radiusKm: Number(value) }),
    },
    sort: {
      title: "Trier",
      current: sort,
      items: (near ? (["near", "popular", "recent"] as const) : (["popular", "recent"] as const)).map((id) => ({
        value: id,
        label: SORT_LABELS[id],
      })),
      apply: (value) => patch({ sort: value as DirectorySort }),
    },
  };

  const header = (
    <View style={{ gap: 12, paddingBottom: 8 }}>
      <IconBackButton color={c.text} fallback="/(tabs)/boutique" />
      <View>
        <Text style={[styles.title, { color: c.text }]}>Business</Text>
        <Text style={[styles.lead, { color: c.textMuted }]}>Boutiques, restaurants, pharmacies… près de chez toi.</Text>
      </View>
      <SearchField value={text} onChangeText={setText} placeholder="Nom, activité (pharmacie, pizzeria…)" />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.bleed}>
        <Chip label="Tous" active={!filters.entry} onPress={() => patch({ entry: undefined })} />
        {MARKET_ENTRIES.map((entry) => (
          <Chip
            key={entry.id}
            label={entry.label}
            icon={entry.icon}
            iconColor={entry.color}
            badge={count(entry.id)}
            active={filters.entry === entry.id}
            onPress={() => patch({ entry: filters.entry === entry.id ? undefined : entry.id })}
          />
        ))}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.bleed}>
        <Chip
          label={locating ? "Localisation…" : "Près de moi"}
          icon="locate-outline"
          active={Boolean(near)}
          onPress={() => void toggleNear()}
        />
        {near ? <Chip label={`${filters.radiusKm ?? RADIUS_DEFAULT_KM} km`} caret onPress={() => setSheet("radius")} /> : null}
        <Chip label="Ouvert maintenant" icon="time-outline" active={Boolean(filters.open)} onPress={() => patch({ open: !filters.open })} />
        <Chip label="Livraison" icon="bicycle-outline" active={Boolean(filters.delivery)} onPress={() => patch({ delivery: !filters.delivery })} />
        <Chip label={cityName ?? "Ville"} caret active={Boolean(filters.city)} onPress={() => setSheet("city")} />
        {filters.city && facets?.communes.length ? (
          <Chip label={filters.commune ?? "Commune"} caret active={Boolean(filters.commune)} onPress={() => setSheet("commune")} />
        ) : null}
        {facets?.types.length ? (
          <Chip label={typeName ?? "Type"} caret active={Boolean(filters.type)} onPress={() => setSheet("type")} />
        ) : null}
        <Chip
          label={filters.category ? categoryLabel(filters.category) : "Articles"}
          caret
          active={Boolean(filters.category)}
          onPress={() => setSheet("category")}
        />
        <Chip label={filters.price ? priceName ?? "Prix" : "Prix"} caret active={Boolean(filters.price)} onPress={() => setSheet("price")} />
        <Chip label={SORT_LABELS[sort]} icon="swap-vertical-outline" caret onPress={() => setSheet("sort")} />
      </ScrollView>

      {directory.isSuccess && items.length ? (
        <Text style={[styles.lead, { color: c.textMuted }]}>
          {total} Business{truncated ? " (affine la recherche pour tout voir)" : ""}
        </Text>
      ) : null}
    </View>
  );

  const current = sheet ? options[sheet] : null;

  return (
    <View style={[styles.wrap, { backgroundColor: c.background }]}>
      <FlatList
        data={items}
        keyExtractor={(card) => card.id}
        renderItem={({ item }) => <Card card={item} />}
        ListHeaderComponent={header}
        ListEmptyComponent={
          directory.isPending ? (
            <ActivityIndicator color={c.primary} style={{ marginTop: 32 }} />
          ) : directory.isError ? (
            <Text style={[styles.empty, { color: c.textMuted }]}>{friendlyError(directory.error, "Annuaire indisponible")}</Text>
          ) : (
            <View style={{ paddingVertical: 32, gap: 4 }}>
              <Text style={[styles.empty, { color: c.text, fontWeight: "700" }]}>Aucun Business ne correspond.</Text>
              <Text style={[styles.empty, { color: c.textMuted }]}>Retire un filtre ou élargis le rayon.</Text>
            </View>
          )
        }
        ListFooterComponent={
          directory.isFetchingNextPage ? <ActivityIndicator color={c.primary} style={{ marginVertical: 16 }} /> : undefined
        }
        onEndReachedThreshold={0.6}
        onEndReached={() => {
          if (directory.hasNextPage && !directory.isFetchingNextPage) void directory.fetchNextPage();
        }}
        refreshControl={
          <RefreshControl
            refreshing={directory.isRefetching && !directory.isFetchingNextPage}
            onRefresh={() => void directory.refetch()}
            tintColor={c.primary}
          />
        }
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32, paddingHorizontal: 16, gap: 12 }}
      />

      <Modal visible={Boolean(current)} transparent animationType="slide" onRequestClose={() => setSheet(null)}>
        <Pressable style={[styles.backdrop, fenetre.fond]} onPress={() => setSheet(null)} accessibilityLabel="Fermer" />
        {current ? (
          <View style={[styles.sheet, { backgroundColor: c.sheet, paddingBottom: insets.bottom + 16 }, fenetre.feuille]}>
            <Text style={[styles.sheetTitle, { color: c.text }]}>{current.title}</Text>
            <ScrollView style={{ maxHeight: 420 }}>
              {current.items.map((option) => {
                const on = option.value === current.current;
                return (
                  <Pressable
                    key={option.value || "all"}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    onPress={() => {
                      current.apply(option.value);
                      setSheet(null);
                    }}
                    style={[styles.option, { borderBottomColor: HAIRLINE }]}
                  >
                    <Text style={[styles.optionText, { color: on ? c.primary : c.text }]}>{option.label}</Text>
                    {on ? <Ionicons name="checkmark" size={20} color={c.primary} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}
      </Modal>
    </View>
  );
}

function Chip({
  label,
  icon,
  iconColor,
  badge,
  active,
  caret,
  onPress,
}: {
  label: string;
  icon?: ComponentProps<typeof Ionicons>["name"];
  iconColor?: string;
  badge?: number;
  active?: boolean;
  caret?: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  const fg = active ? c.primaryForeground : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(active) }}
      onPress={onPress}
      style={[
        styles.chip,
        active ? { backgroundColor: c.primary, borderColor: c.primary } : { backgroundColor: c.card, borderColor: c.cardBorder },
      ]}
    >
      {icon ? <Ionicons name={icon} size={16} color={active ? fg : (iconColor ?? c.text)} /> : null}
      <Text style={[styles.chipText, { color: fg }]}>{label}</Text>
      {badge !== undefined ? <Text style={[styles.chipBadge, { color: active ? fg : c.textMuted }]}>{badge}</Text> : null}
      {caret ? <Ionicons name="chevron-down" size={14} color={fg} /> : null}
    </Pressable>
  );
}

function Card({ card }: { card: BusinessCard }) {
  const c = useColors();
  const entry = marketEntry(card.entry);
  // Chemins /uploads/… : complétés par l'adresse du serveur.
  const cover = mediaUrl(card.coverUrl ?? card.previews[0]?.image);
  const side = card.previews
    .slice(card.coverUrl ? 0 : 1, card.coverUrl ? 2 : 3)
    .flatMap((preview) => {
      const uri = mediaUrl(preview.image);
      return uri ? [{ productId: preview.productId, uri }] : [];
    });
  const logo = mediaUrl(card.logoUrl);
  const place = [card.quartier, card.commune, card.city?.name].filter(Boolean).join(" · ");
  const where = [place, card.km != null ? distanceLabel(card.km) : null].filter(Boolean).join(" · ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={card.name}
      onPress={() => openShopPage({ slug: card.slug })}
      style={[styles.card, { backgroundColor: c.card, borderColor: c.cardBorder }]}
    >
      <View style={styles.media}>
        {cover ? (
          <Image source={{ uri: cover }} style={{ flex: 2 }} contentFit="cover" transition={150} />
        ) : (
          <View style={[styles.mediaEmpty, { backgroundColor: `${entry?.color ?? "#888"}22` }]}>
            <Ionicons name={entry?.icon ?? "storefront-outline"} size={30} color={entry?.color ?? c.textMuted} />
          </View>
        )}
        {side.map((preview) => (
          <Image key={preview.productId} source={{ uri: preview.uri }} style={{ flex: 1 }} contentFit="cover" transition={150} />
        ))}
      </View>
      <View style={styles.body}>
        <View style={[styles.logo, { borderColor: c.card, backgroundColor: c.muted }]}>
          {logo ? <Image source={{ uri: logo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.name, { color: c.text }]}>{card.name}</Text>
          <View style={styles.line}>
            <Text style={[styles.small, { color: entry?.color ?? c.primary, fontWeight: "700" }]}>
              {card.type?.label ?? entry?.label}
            </Text>
            {card.verified ? (
              <View style={styles.line}>
                <Ionicons name="shield-checkmark" size={13} color={c.emerald} />
                <Text style={[styles.small, { color: c.emerald, fontWeight: "700" }]}>Vérifiée</Text>
              </View>
            ) : null}
          </View>
          {where ? (
            <View style={styles.line}>
              <Ionicons name="location-outline" size={13} color={c.textMuted} />
              <Text style={[styles.small, { color: c.textMuted, flex: 1 }]}>{where}</Text>
            </View>
          ) : null}
          <View style={styles.line}>
            {card.openNow === true ? <Text style={[styles.small, { color: c.emerald, fontWeight: "700" }]}>Ouvert</Text> : null}
            {card.openNow === false ? <Text style={[styles.small, { color: c.textMuted, fontWeight: "700" }]}>Fermé</Text> : null}
            <Text style={[styles.small, { color: c.textMuted }]}>{card.delivery ? "Livraison ou retrait" : "Retrait en boutique"}</Text>
          </View>
          <Text style={[styles.small, { color: c.textMuted }]}>
            {card.productsCount} article{card.productsCount > 1 ? "s" : ""}
            {card.fromUsdCents != null ? ` · dès ${formatMoney(card.fromUsdCents, "USD")}` : ""}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  title: { fontSize: 26, fontWeight: "800" },
  lead: { fontSize: 13, marginTop: 2 },
  empty: { textAlign: "center", alignSelf: "stretch", fontSize: 14 },
  bleed: { marginHorizontal: -16 },
  chips: { paddingHorizontal: 16, gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipText: { fontSize: 13, fontWeight: "700" },
  chipBadge: { fontSize: 12, fontWeight: "700" },
  card: { borderRadius: 18, borderWidth: 1, overflow: "hidden" },
  media: { height: 112, flexDirection: "row", gap: 2 },
  mediaEmpty: { flex: 2, alignItems: "center", justifyContent: "center" },
  body: { flexDirection: "row", gap: 12, padding: 12 },
  logo: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, marginTop: -32, overflow: "hidden" },
  name: { fontSize: 15, fontWeight: "800" },
  line: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 },
  small: { fontSize: 12 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, paddingTop: 16 },
  sheetTitle: { fontSize: 17, fontWeight: "800", marginBottom: 8 },
  option: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  optionText: { flex: 1, fontSize: 15, fontWeight: "600" },
});
