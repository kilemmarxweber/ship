import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { useFenetre } from "@/components/layout/Colonne";
import { Modal } from "@/components/ui/Modal";
import { compactCount } from "@/src/format";
import {
  CATALOG_FILTERS,
  CATALOG_SORTS,
  type CatalogFilter,
  type CatalogSort,
  type CatalogView,
} from "@/src/profile-catalog";
import { BRAND, HAIRLINE } from "@/src/theme";
import type { useColors } from "@/src/use-colors";

type Colors = ReturnType<typeof useColors>;

/**
 * En-tête du catalogue vendeur : titre + total, filtres (avec compteurs),
 * tri et bascule grille / liste. Les compteurs viennent du serveur (tout le
 * catalogue), pas des pages déjà chargées.
 */
export function CatalogToolbar({
  c,
  total,
  counts,
  filter,
  onFilter,
  sort,
  onSort,
  view,
  onView,
  onOpenShop,
}: {
  c: Colors;
  total: string;
  counts: Record<CatalogFilter, number> | null;
  filter: CatalogFilter;
  onFilter: (next: CatalogFilter) => void;
  sort: CatalogSort;
  onSort: (next: CatalogSort) => void;
  view: CatalogView;
  onView: (next: CatalogView) => void;
  onOpenShop: () => void;
}) {
  const fenetre = useFenetre();
  const [sortOpen, setSortOpen] = useState(false);
  const sortLabel = CATALOG_SORTS.find((row) => row.id === sort)?.label;

  return (
    <View style={styles.wrap}>
      <View style={styles.titleRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: c.text }]}>Catalogue</Text>
          <Text style={[styles.sub, { color: c.textMuted }]}>{total}</Text>
        </View>
        <Pressable
          onPress={onOpenShop}
          hitSlop={6}
          style={[styles.iconBtn, { borderColor: HAIRLINE }]}
          accessibilityLabel="Voir mon Business"
        >
          <Ionicons name="storefront-outline" size={18} color={c.text} />
        </Pressable>
        <View style={[styles.segment, { borderColor: HAIRLINE }]}>
          {(["grid", "list"] as const).map((mode) => {
            const on = view === mode;
            return (
              <Pressable
                key={mode}
                onPress={() => onView(mode)}
                style={[styles.segBtn, on && { backgroundColor: c.text }]}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={
                  mode === "grid" ? "Vue grille" : "Vue liste"
                }
              >
                <Ionicons
                  name={mode === "grid" ? "grid" : "list"}
                  size={16}
                  color={on ? c.background : c.textMuted}
                />
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.filterRow}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
          style={{ flex: 1 }}
        >
          {CATALOG_FILTERS.map((row) => {
            const on = filter === row.id;
            const n = counts?.[row.id];
            return (
              <Pressable
                key={row.id}
                onPress={() => onFilter(row.id)}
                style={[
                  styles.chip,
                  { borderColor: on ? BRAND.orange : HAIRLINE },
                  on && { backgroundColor: `${BRAND.orange}22` },
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: on ? BRAND.orange : c.text },
                  ]}
                >
                  {row.label}
                  {n != null ? ` · ${compactCount(n)}` : ""}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <Pressable
          onPress={() => setSortOpen(true)}
          style={[styles.sortBtn, { borderColor: HAIRLINE }]}
          accessibilityLabel={`Trier : ${sortLabel}`}
        >
          <Ionicons name="swap-vertical" size={15} color={c.text} />
        </Pressable>
      </View>

      <Modal
        visible={sortOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSortOpen(false)}
      >
        <Pressable style={styles.backdrop} onPress={() => setSortOpen(false)}>
          <View style={[styles.sheet, { backgroundColor: c.sheet }, fenetre.feuille]}>
            <Text style={[styles.sheetTitle, { color: c.text }]}>
              Trier par
            </Text>
            {CATALOG_SORTS.map((row) => {
              const on = row.id === sort;
              return (
                <Pressable
                  key={row.id}
                  onPress={() => {
                    onSort(row.id);
                    setSortOpen(false);
                  }}
                  style={styles.sheetRow}
                >
                  <Text
                    style={[
                      styles.sheetText,
                      { color: on ? BRAND.orange : c.text },
                    ]}
                  >
                    {row.label}
                  </Text>
                  {on ? (
                    <Ionicons name="checkmark" size={18} color={BRAND.orange} />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 10,
    paddingTop: 6,
    paddingBottom: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: HAIRLINE,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { fontSize: 18, fontWeight: "900" },
  sub: { fontSize: 12, fontWeight: "600", marginTop: 1 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  segment: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: 999,
    padding: 2,
  },
  segBtn: {
    width: 34,
    height: 30,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  filterRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  chips: { gap: 6, paddingRight: 4 },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipText: { fontSize: 12, fontWeight: "800" },
  sortBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 32,
    gap: 4,
  },
  sheetTitle: { fontSize: 16, fontWeight: "900", marginBottom: 6 },
  sheetRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 46,
  },
  sheetText: { fontSize: 15, fontWeight: "700" },
});
