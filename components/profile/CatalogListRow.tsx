import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ProductWallImage } from "@/components/media/ProductWallImage";
import { compactCount, formatMoney } from "@/src/format";
import {
  isLow,
  isOut,
  isPromo,
  type CatalogProduct,
} from "@/src/profile-catalog";
import { BRAND, HAIRLINE } from "@/src/theme";
import type { useColors } from "@/src/use-colors";

type Colors = ReturnType<typeof useColors>;

export const LIST_THUMB = 72;

/**
 * Vue « gestion » : tout ce qu'un vendeur vérifie d'un coup d'œil (prix,
 * stock, performance) + accès direct à la modification.
 */
export function CatalogListRow({
  item,
  cover,
  c,
  selectMode,
  selected,
  onPress,
  onLongPress,
  onEdit,
}: {
  item: CatalogProduct;
  cover: string | null;
  c: Colors;
  selectMode: boolean;
  selected: boolean;
  onPress: () => void;
  onLongPress: () => void;
  onEdit: () => void;
}) {
  const out = isOut(item);
  const low = isLow(item);
  const compare =
    item.compareAtCents && item.compareAtCents > item.priceCents
      ? item.compareAtCents
      : null;
  const stock = out
    ? { label: item.status === "SOLD" ? "Vendu" : "Épuisé", color: "#FF453A" }
    : low
      ? { label: `Plus que ${item.quantity}`, color: BRAND.orange }
      : {
          label:
            typeof item.quantity === "number"
              ? `${item.quantity} en stock`
              : "En vente",
          color: c.emerald,
        };

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={[
        styles.row,
        { borderBottomColor: HAIRLINE },
        selected && { backgroundColor: `${BRAND.orange}18` },
      ]}
      accessibilityLabel={`${item.title}, ${formatMoney(item.priceCents, item.currency)}, ${stock.label}`}
    >
      <View style={styles.thumb}>
        {cover ? (
          <ProductWallImage
            uri={cover}
            style={StyleSheet.absoluteFill}
            recyclingKey={`profile-row-${item.id}`}
            blurBackdrop={false}
          />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.thumbEmpty]}>
            <Ionicons name="image-outline" size={20} color="#777" />
          </View>
        )}
        {out ? <View style={styles.thumbDim} /> : null}
        {isPromo(item) && item.promoPercent ? (
          <View style={styles.promo}>
            <Text style={styles.promoText}>-{item.promoPercent}%</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.body}>
        <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
          {item.title}
        </Text>
        <View style={styles.priceRow}>
          <Text style={[styles.price, { color: c.text }]}>
            {formatMoney(item.priceCents, item.currency)}
          </Text>
          {compare ? (
            <Text style={[styles.compare, { color: c.textMuted }]}>
              {formatMoney(compare, item.currency)}
            </Text>
          ) : null}
        </View>
        <View style={styles.metaRow}>
          <View style={[styles.stock, { backgroundColor: `${stock.color}22` }]}>
            <View style={[styles.dot, { backgroundColor: stock.color }]} />
            <Text style={[styles.stockText, { color: stock.color }]}>
              {stock.label}
            </Text>
          </View>
          <Metric icon="heart" value={item.likesCount ?? 0} c={c} />
          <Metric icon="eye" value={item.viewsCount ?? 0} c={c} />
          {item.soldCount ? (
            <Metric icon="bag-check" value={item.soldCount} c={c} />
          ) : null}
        </View>
      </View>

      {selectMode ? (
        <View
          style={[
            styles.check,
            selected && {
              backgroundColor: BRAND.orange,
              borderColor: BRAND.orange,
            },
          ]}
        >
          {selected ? (
            <Ionicons name="checkmark" size={14} color="#000" />
          ) : null}
        </View>
      ) : (
        <Pressable
          onPress={onEdit}
          hitSlop={8}
          style={[styles.edit, { borderColor: HAIRLINE }]}
          accessibilityLabel={`Modifier ${item.title}`}
        >
          <Ionicons name="pencil" size={15} color={c.text} />
        </Pressable>
      )}
    </Pressable>
  );
}

function Metric({
  icon,
  value,
  c,
}: {
  icon: "heart" | "eye" | "bag-check";
  value: number;
  c: Colors;
}) {
  return (
    <View style={styles.metric}>
      <Ionicons name={icon} size={12} color={c.textMuted} />
      <Text style={[styles.metricText, { color: c.textMuted }]}>
        {compactCount(value)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  thumb: {
    width: LIST_THUMB,
    height: Math.round(LIST_THUMB * 1.25),
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "#1a1a1a",
  },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  thumbDim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  promo: {
    position: "absolute",
    left: 4,
    top: 4,
    borderRadius: 999,
    paddingHorizontal: 5,
    paddingVertical: 1,
    backgroundColor: BRAND.orange,
  },
  promoText: { color: "#fff", fontSize: 9, fontWeight: "900" },
  body: { flex: 1, gap: 4 },
  title: { fontSize: 14, fontWeight: "800", lineHeight: 18 },
  priceRow: { flexDirection: "row", alignItems: "baseline", gap: 6 },
  price: { fontSize: 15, fontWeight: "900" },
  compare: { fontSize: 12, textDecorationLine: "line-through" },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  stock: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  stockText: { fontSize: 11, fontWeight: "800" },
  metric: { flexDirection: "row", alignItems: "center", gap: 3 },
  metricText: { fontSize: 11, fontWeight: "700" },
  edit: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: "#888",
    alignItems: "center",
    justifyContent: "center",
  },
});
