import { useInfiniteQuery } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconBackButton } from "@/components/ui/IconBackButton";
import { SearchField } from "@/components/ui/SearchField";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { useSession } from "@/src/session";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

type Product = {
  id: string;
  title: string;
  status: string;
  priceCents: number;
  currency?: string;
  shop?: { name?: string } | null;
};

type Page = {
  products?: Product[];
  nextCursor?: string | null;
  /** Première page seulement. */
  counts?: Record<string, number>;
};

const STATUSES = [
  ["all", "Tous"],
  ["ACTIVE", "Publiés"],
  ["DRAFT", "Brouillons"],
  ["HIDDEN", "Archivés"],
  ["SOLD", "Épuisés"],
] as const;

const STATUS: Record<string, string> = {
  ACTIVE: "Publié",
  DRAFT: "Brouillon",
  HIDDEN: "Archivé",
  SOLD: "Épuisé",
};

/** Tous les articles de la plateforme, page par page. Owner et admins. */
export function ProductsAdminScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<string>("all");

  // La recherche se fait sur le serveur : on attend la fin de la frappe.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(text.trim()), 350);
    return () => clearTimeout(timer);
  }, [text]);

  const q = useInfiniteQuery({
    queryKey: ["admin-products", token ?? "guest", search, status],
    enabled: Boolean(token),
    retry: false,
    initialPageParam: "",
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams();
      if (search) params.set("q", search);
      if (status !== "all") params.set("status", status);
      if (pageParam) params.set("cursor", pageParam);
      return api<Page>(`/api/admin/products?${params}`);
    },
    getNextPageParam: (last) => last.nextCursor || undefined,
    placeholderData: (previous) => previous,
  });

  const products = q.data?.pages.flatMap((page) => page.products ?? []) ?? [];
  const counts = q.data?.pages[0]?.counts;
  const total = counts ? Object.values(counts).reduce((sum, n) => sum + n, 0) : 0;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{
        paddingTop: insets.top + 12,
        paddingBottom: insets.bottom + 32,
        paddingHorizontal: 16,
        gap: 12,
      }}
      keyboardShouldPersistTaps="handled"
    >
      <IconBackButton color={c.text} />
      <View>
        <Text style={[styles.title, { color: c.text }]}>Modération produits</Text>
        <Text style={[styles.lead, { color: c.textMuted }]}>
          Tous les articles de la plateforme. Touche un article pour le voir.
        </Text>
      </View>

      {!token ? (
        <Pressable style={[styles.wide, { backgroundColor: c.primary }]} onPress={openAuth}>
          <Text style={[styles.wideText, { color: c.primaryForeground }]}>Se connecter</Text>
        </Pressable>
      ) : (
        <>
          <SearchField value={text} onChangeText={setText} placeholder="Article ou boutique" />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
            keyboardShouldPersistTaps="handled"
          >
            {STATUSES.map(([key, label]) => {
              const on = status === key;
              const count = key === "all" ? total : (counts?.[key] ?? 0);
              return (
                <Pressable
                  key={key}
                  onPress={() => setStatus(key)}
                  style={[styles.chip, on && { borderColor: c.primary }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[styles.chipText, { color: on ? c.text : c.textMuted }]}>
                    {counts ? `${label} (${count})` : label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {q.isLoading ? (
            <ActivityIndicator color={c.primary} style={{ marginTop: 24 }} />
          ) : q.isError && !products.length ? (
            <>
              <Text style={[styles.empty, { color: c.textMuted }]}>
                {friendlyError(q.error, "Articles non chargés")}
              </Text>
              <Pressable style={[styles.wide, styles.soft]} onPress={() => void q.refetch()}>
                <Text style={[styles.wideText, { color: c.text }]}>Réessayer</Text>
              </Pressable>
            </>
          ) : products.length === 0 ? (
            <Text style={[styles.empty, { color: c.textMuted }]}>Aucun article</Text>
          ) : (
            <View style={[styles.list, { backgroundColor: c.card, opacity: q.isPlaceholderData ? 0.5 : 1 }]}>
              {products.map((item, index) => (
                <Pressable
                  key={item.id}
                  onPress={() => router.push(`/product/${item.id}` as Href)}
                  style={[styles.row, index > 0 && styles.line]}
                  accessibilityRole="button"
                >
                  <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                    <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
                      {item.title}
                    </Text>
                    <Text style={[styles.sub, { color: c.textMuted }]} numberOfLines={1}>
                      {[STATUS[item.status] ?? item.status, item.shop?.name].filter(Boolean).join(" · ")}
                    </Text>
                  </View>
                  <Text style={[styles.price, { color: c.text }]}>
                    {formatMoney(item.priceCents, item.currency)}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
          {q.hasNextPage ? (
            <Pressable
              disabled={q.isFetchingNextPage}
              onPress={() => void q.fetchNextPage()}
              style={[styles.wide, styles.soft]}
              accessibilityRole="button"
            >
              <Text style={[styles.wideText, { color: c.text }]}>
                {q.isFetchingNextPage ? "Chargement…" : "Voir plus"}
              </Text>
            </Pressable>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 26, fontWeight: "800" },
  lead: { fontSize: 13, lineHeight: 18, marginTop: 4 },
  chip: {
    minHeight: 38,
    justifyContent: "center",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "transparent",
    paddingHorizontal: 12,
    backgroundColor: "rgba(127,127,140,0.14)",
  },
  chipText: { fontSize: 13, fontWeight: "700" },
  list: { borderRadius: 16, borderWidth: 1, borderColor: HAIRLINE, overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 58,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  line: { borderTopWidth: 1, borderTopColor: HAIRLINE },
  name: { fontSize: 14, fontWeight: "700" },
  sub: { fontSize: 12, lineHeight: 17 },
  price: { fontSize: 13, fontWeight: "700" },
  wide: { minHeight: 48, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  soft: { backgroundColor: "rgba(127,127,140,0.14)" },
  wideText: { fontSize: 14, fontWeight: "800" },
  empty: { textAlign: "center", paddingVertical: 28, fontSize: 14 },
});
