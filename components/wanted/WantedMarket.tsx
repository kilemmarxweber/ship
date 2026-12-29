/**
 * « Les articles les plus recherchés » : le marché de la demande, sous le
 * formulaire « Je cherche ». Deux nombres, jamais mélangés : les demandes
 * publiées pour l'article, et les personnes intéressées (« Moi aussi »).
 */
import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { useMemo } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";

import { SearchPicker } from "@/components/ui/SearchPicker";
import { conditionLabel, Cover, useWantedTheme } from "@/components/wanted/wanted-theme";
import { useCities } from "@/src/cities";
import { formatMoney } from "@/src/format";
import { formatAgo } from "@/src/shop-users";
import { categories, categoryLabel } from "@/src/theme";
import { useColors } from "@/src/use-colors";
import { NO_FILTERS, type MarketFilters, type MarketItem } from "@/src/wanted";

const plural = (n: number) => (n > 1 ? "s" : "");

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const { styles } = useWantedTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[styles.filterChip, on && styles.filterChipOn]}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
    >
      <Text style={[styles.filterText, on && styles.filterTextOn]}>{label}</Text>
    </Pressable>
  );
}

export function MarketHeader({
  filters,
  onChange,
  seller,
}: {
  filters: MarketFilters;
  onChange: (next: MarketFilters) => void;
  /** Compte avec une boutique : « Mon activité » est proposée. */
  seller: boolean;
}) {
  const { T, styles } = useWantedTheme();
  const c = useColors();
  const { data, isError, isFetching, refetch } = useCities();
  const cities = useMemo(
    () => [
      { id: "", label: "Toutes les villes" },
      ...(data?.cities ?? []).map((city) => ({ id: city.name, label: city.name })),
    ],
    [data],
  );
  const set = (patch: Partial<MarketFilters>) => onChange({ ...filters, ...patch });

  return (
    <View style={own.header} testID="wanted-market">
      <View style={own.titleBox}>
        <Text style={styles.section} accessibilityRole="header">
          Les articles les plus recherchés
        </Text>
        <Text style={styles.meta}>
          Touche « Moi aussi » si tu cherches le même article. Tu vends ? Ouvre la demande et envoie ton offre.
        </Text>
      </View>

      <View style={[own.tabs, { backgroundColor: T.card, borderColor: T.border }]}>
        {(
          [
            ["popular", "Populaires"],
            ["recent", "Récentes"],
          ] as const
        ).map(([sort, label]) => {
          const on = filters.sort === sort;
          return (
            <Pressable
              key={sort}
              onPress={() => set({ sort })}
              style={[own.tab, on && { backgroundColor: T.activeBg }]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Text style={[own.tabText, { color: on ? T.activeFg : T.muted }]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={own.bleed}
        contentContainerStyle={own.chips}
      >
        {seller ? (
          <Chip
            label="Mon activité"
            on={filters.activity}
            onPress={() => set({ activity: !filters.activity, category: "" })}
          />
        ) : null}
        <Chip
          label="Toutes"
          on={!filters.category && !filters.activity}
          onPress={() => set({ category: "", activity: false })}
        />
        {categories.map((name) => (
          <Chip
            key={name}
            label={categoryLabel(name)}
            on={filters.category === name}
            onPress={() => set({ category: filters.category === name ? "" : name, activity: false })}
          />
        ))}
      </ScrollView>

      <View style={styles.filterRow}>
        {(
          [
            ["", "Neuf et occasion"],
            ["NEW_SHOP", "Neuf"],
            ["USED", "Occasion"],
          ] as const
        ).map(([condition, label]) => (
          <Chip
            key={label}
            label={label}
            on={filters.condition === condition}
            onPress={() => set({ condition })}
          />
        ))}
      </View>
      <SearchPicker
        title="Ville"
        icon="location-outline"
        options={cities}
        selectedId={filters.city}
        label={filters.city || "Toutes les villes"}
        placeholder="Toutes les villes"
        searchPlaceholder="Chercher une ville"
        empty="Aucune ville trouvée"
        loading={isFetching}
        onRetry={isError ? () => void refetch() : undefined}
        onPick={(city) => set({ city })}
        palette={c}
      />
    </View>
  );
}

function budgetText(item: MarketItem, popular: boolean) {
  const { budgetMinCents: min, budgetMaxCents: max } = item;
  if (popular && min != null && max != null && min < max) {
    return `Budget ${formatMoney(min, item.currency)} à ${formatMoney(max, item.currency)}`;
  }
  return `Budget max ${formatMoney(item.budgetCents, item.currency)}`;
}

export function MarketCard({
  item,
  index,
  popular,
  busy,
  onInterest,
}: {
  item: MarketItem;
  index: number;
  popular: boolean;
  busy: boolean;
  onInterest: () => void;
}) {
  const { T, styles } = useWantedTheme();
  return (
    <Animated.View entering={FadeInDown.duration(220).delay(Math.min(index % 8, 7) * 40)}>
      <View style={styles.requestCard}>
        {/* Sous le contenu : toute la carte s'ouvre, « Moi aussi » reste un bouton à part. */}
        <Pressable
          onPress={() => router.push(`/wanted/${item.id}` as Href)}
          style={({ pressed }) => [own.open, pressed && { backgroundColor: T.cardSoft }]}
          accessibilityRole="button"
          accessibilityLabel={`${item.title}, ${item.requestCount} demande${plural(item.requestCount)}, ${item.interestCount} intéressé${plural(item.interestCount)}`}
        />
        <View style={own.through}>
          <Cover uri={item.image} size={76} icon="search-outline" />
        </View>
        <View style={[styles.cardBody, own.around]}>
          <View style={[own.through, own.texts]}>
            <View style={own.titleRow}>
              <Text style={[styles.cardTitle, own.flex]} numberOfLines={2}>
                {item.title}
              </Text>
              <View style={[own.state, { backgroundColor: T.cardSoft }]}>
                <Text style={[own.stateText, { color: T.muted }]}>{conditionLabel(item.condition)}</Text>
              </View>
            </View>
            {item.description ? (
              <Text style={styles.meta} numberOfLines={1}>
                {item.description}
              </Text>
            ) : null}
            <Text style={[own.budget, { color: T.activeFg }]}>
              {budgetText(item, popular)}
              {item.quantity ? ` · Qté ${item.quantity}` : ""}
            </Text>
            <Text style={[styles.meta, own.small]} numberOfLines={1}>
              {categoryLabel(item.category)} · {item.commune ? `${item.commune}, ` : ""}
              {item.city} · {formatAgo(item.createdAt)}
            </Text>
            <View style={own.counts}>
              <View style={own.count}>
                <Ionicons name="megaphone-outline" size={14} color={T.orange} />
                <Text style={[own.countText, { color: T.text }]}>
                  {item.requestCount} demande{plural(item.requestCount)}
                </Text>
              </View>
              {item.interestCount > 0 ? (
                <View style={own.count}>
                  <Ionicons name="people-outline" size={14} color={T.muted} />
                  <Text style={[own.countText, { color: T.muted }]}>
                    {item.interestCount} intéressé{plural(item.interestCount)}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
          {item.mine ? (
            <Text style={[own.countText, own.through, { color: T.activeFg }]}>Tu le cherches déjà</Text>
          ) : (
            <Pressable
              onPress={onInterest}
              disabled={busy}
              hitSlop={6}
              style={[
                own.interest,
                { borderColor: T.contactBorder, backgroundColor: item.interested ? T.activeBg : T.cardSoft },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Moi aussi"
              accessibilityState={{ selected: item.interested, disabled: busy }}
            >
              <Ionicons
                name={item.interested ? "checkmark" : "add"}
                size={15}
                color={item.interested ? T.activeFg : T.text}
              />
              <Text style={[own.countText, { color: item.interested ? T.activeFg : T.text }]}>Moi aussi</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Animated.View>
  );
}

export function MarketEmpty({
  loading,
  failed,
  filters,
  onReset,
  onRetry,
}: {
  loading: boolean;
  failed: boolean;
  filters: MarketFilters;
  onReset: (next: MarketFilters) => void;
  onRetry: () => void;
}) {
  const { T, styles } = useWantedTheme();
  if (loading) {
    return (
      <View style={own.skeletons} accessibilityLabel="Chargement">
        {[0, 1, 2].map((row) => (
          <View key={row} style={[styles.skeleton, own.skeleton]} />
        ))}
      </View>
    );
  }
  const filtered = Boolean(filters.category || filters.condition || filters.city || filters.activity);
  return (
    <View style={[styles.requestCard, own.empty]}>
      <Ionicons name="search-outline" size={24} color={T.muted} />
      <Text style={[styles.cardTitle, own.center]}>
        {failed ? "Demandes indisponibles" : filtered ? "Aucune demande avec ces filtres" : "Aucune demande pour l’instant"}
      </Text>
      <Text style={[styles.meta, own.center]}>
        {failed
          ? "Vérifie ta connexion, puis réessaie."
          : filtered
            ? "Essaie une autre catégorie ou une autre ville."
            : "Publie ton besoin : il apparaîtra ici pour les vendeurs."}
      </Text>
      {failed || filtered ? (
        <Pressable
          onPress={() => (failed ? onRetry() : onReset({ ...NO_FILTERS, sort: filters.sort }))}
          style={styles.contactBtn}
          accessibilityRole="button"
        >
          <Text style={styles.contactText}>{failed ? "Réessayer" : "Effacer les filtres"}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function MarketMore({ loading, onPress }: { loading: boolean; onPress: () => void }) {
  const { T, styles } = useWantedTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={loading}
      style={[styles.contactBtn, own.more]}
      accessibilityRole="button"
      accessibilityLabel="Voir plus"
    >
      {loading ? <ActivityIndicator size="small" color={T.activeFg} /> : null}
      <Text style={styles.contactText}>Voir plus</Text>
    </Pressable>
  );
}

const own = StyleSheet.create({
  header: { gap: 12, marginTop: 18, marginBottom: 12 },
  titleBox: { gap: 4 },
  tabs: { flexDirection: "row", gap: 4, padding: 4, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, minHeight: 38, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  tabText: { fontSize: 13, fontWeight: "800" },
  // La rangée va jusqu'aux bords de l'écran, malgré la marge de la liste.
  bleed: { marginHorizontal: -16 },
  chips: { gap: 8, paddingHorizontal: 16 },
  flex: { flex: 1 },
  open: { ...StyleSheet.absoluteFill, borderRadius: 22 },
  through: { pointerEvents: "none" },
  around: { pointerEvents: "box-none" },
  texts: { gap: 5 },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  state: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  stateText: { fontSize: 11, fontWeight: "700" },
  budget: { fontSize: 13, fontWeight: "700" },
  small: { fontSize: 12 },
  counts: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12, rowGap: 4 },
  count: { flexDirection: "row", alignItems: "center", gap: 4 },
  countText: { fontSize: 12.5, fontWeight: "700" },
  interest: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    marginTop: 2,
  },
  skeletons: { gap: 10 },
  skeleton: { height: 130, borderRadius: 22 },
  empty: { flexDirection: "column", alignItems: "center", gap: 8, paddingVertical: 24 },
  center: { textAlign: "center" },
  more: { flexDirection: "row", alignSelf: "center", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 20, marginTop: 4 },
});
