import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { mediaUrl } from "@/src/api";
import { useColors } from "@/src/use-colors";

/** « Commandes boutique », plusieurs boutiques : un bloc par boutique. */
export function ShopOrdersBlock({
  name,
  ownerName,
  logoUrl,
  open,
  total,
  onSeeAll,
  children,
}: {
  name: string;
  /** Vue ShipShop : à qui est la boutique. */
  ownerName?: string | null;
  logoUrl?: string | null;
  /** Commandes pas encore terminées. */
  open: number;
  total: number;
  /** Absent quand tout est déjà affiché. */
  onSeeAll?: () => void;
  children?: ReactNode;
}) {
  const c = useColors();
  const logo = mediaUrl(logoUrl);
  return (
    <View
      style={[
        styles.block,
        {
          backgroundColor: "rgba(127,127,140,0.08)",
          borderColor: open > 0 ? `${c.primary}66` : "rgba(127,127,140,0.22)",
        },
      ]}
    >
      <View style={styles.head}>
        {logo ? (
          <Image source={{ uri: logo }} style={styles.logo} contentFit="cover" />
        ) : (
          <View style={[styles.logo, styles.initial, { backgroundColor: c.primary }]}>
            <Text style={[styles.initialText, { color: c.primaryForeground }]}>
              {name.slice(0, 1).toUpperCase()}
            </Text>
          </View>
        )}
        <View style={styles.texts}>
          <Text
            style={[styles.name, { color: c.text }]}
            numberOfLines={1}
            accessibilityRole="header"
          >
            {name}
          </Text>
          <Text style={[styles.sub, { color: c.textMuted }]} numberOfLines={1}>
            {[
              ownerName,
              total === 0
                ? "Aucune commande"
                : `${total} commande${total > 1 ? "s" : ""}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </View>
        {open > 0 ? (
          <View style={[styles.pill, { backgroundColor: c.primary }]}>
            <Text style={[styles.pillText, { color: c.primaryForeground }]}>
              {open} en cours
            </Text>
          </View>
        ) : null}
      </View>

      {children}

      {onSeeAll ? (
        <Pressable
          onPress={onSeeAll}
          style={styles.more}
          accessibilityRole="button"
          accessibilityLabel={`Voir les ${total} commandes de ${name}`}
        >
          <Text style={[styles.moreText, { color: c.text }]}>
            {total === 1 ? "Voir la commande" : `Voir les ${total} commandes`}
          </Text>
          <Ionicons name="chevron-forward" size={16} color={c.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { borderRadius: 20, borderWidth: 1, padding: 10, gap: 10 },
  head: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 4 },
  logo: { width: 38, height: 38, borderRadius: 19 },
  initial: { alignItems: "center", justifyContent: "center" },
  initialText: { fontWeight: "800", fontSize: 16 },
  texts: { flex: 1, minWidth: 0, gap: 1 },
  name: { fontSize: 15, fontWeight: "800" },
  sub: { fontSize: 12, lineHeight: 17 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  pillText: { fontSize: 11, fontWeight: "800" },
  more: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  moreText: { fontSize: 13, fontWeight: "700" },
});
