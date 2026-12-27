import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { plural, type AdminActions, type Vendor } from "@/components/seller/admin/shared";
import { PagedMore } from "@/components/ui/PagedMore";
import { api } from "@/src/api";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";
import { usePaged } from "@/src/use-paged";

type Article = {
  id: string;
  title: string;
  status: string;
  priceCents: number;
  currency?: string;
  quantity: number;
};

const STATUS: Record<string, string> = {
  ACTIVE: "Publié",
  DRAFT: "Brouillon",
  HIDDEN: "Archivé",
  SOLD: "Épuisé",
};

/** Maximum accepté par le serveur en un envoi. */
const BATCH = 200;

/** Articles d'une boutique, chargés à l'ouverture du tiroir. */
export function ShopArticles({ vendor, actions }: { vendor: Vendor; actions: AdminActions }) {
  const c = useColors();
  const queryClient = useQueryClient();
  const queryKey = ["admin-shop-products", vendor.id];
  const articlesQ = useQuery({
    queryKey,
    queryFn: async () => {
      // Un serveur pas encore à jour ignore `shopId` et renvoie la liste entière.
      const data = await api<{
        products?: Article[];
        vendors?: { id: string; products?: Article[] }[];
      }>(`/api/admin/vendors?shopId=${encodeURIComponent(vendor.id)}`);
      return data.products ?? data.vendors?.find((row) => row.id === vendor.id)?.products ?? [];
    },
  });
  const articles = articlesQ.data ?? [];
  const paged = usePaged(articles, vendor.id, 8);
  const published = articles.filter((item) => item.status === "ACTIVE").map((item) => item.id);

  function change(action: "hide_products" | "activate_products", ids: string[], done: string) {
    return actions.send(async () => {
      for (let i = 0; i < ids.length; i += BATCH) {
        await api("/api/admin/vendors", {
          method: "PATCH",
          body: JSON.stringify({ shopId: vendor.id, action, productIds: ids.slice(i, i + BATCH) }),
        });
      }
      await queryClient.invalidateQueries({ queryKey });
    }, done);
  }

  if (articlesQ.isLoading) return <ActivityIndicator color={c.primary} />;
  if (articlesQ.isError) {
    return (
      <Pressable onPress={() => void articlesQ.refetch()} style={styles.all} accessibilityRole="button">
        <Text style={[styles.btnText, { color: c.text }]}>
          {friendlyError(articlesQ.error, "Articles non chargés")} · Réessayer
        </Text>
      </Pressable>
    );
  }
  if (!articles.length) {
    return <Text style={{ color: c.textMuted, fontSize: 13 }}>Cette boutique n’a pas d’article.</Text>;
  }

  return (
    <>
      <View>
        {paged.visible.map((item, index) => {
          const on = item.status === "ACTIVE";
          return (
            <View key={item.id} style={[styles.row, index > 0 && styles.line]}>
              <View style={styles.texts}>
                <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
                  {item.title}
                </Text>
                <Text style={{ color: c.textMuted, fontSize: 12 }}>
                  {STATUS[item.status] ?? item.status} · {formatMoney(item.priceCents, item.currency)}
                </Text>
              </View>
              {on || item.status === "HIDDEN" ? (
                <Pressable
                  disabled={actions.busy}
                  onPress={async () => {
                    if (on) {
                      const sure = await askConfirm({
                        title: "Archiver cet article ?",
                        message: item.title,
                        confirmLabel: "Archiver",
                      });
                      if (!sure) return;
                    }
                    void change(
                      on ? "hide_products" : "activate_products",
                      [item.id],
                      on ? "Article archivé" : "Article republié",
                    );
                  }}
                  style={[styles.btn, actions.busy && { opacity: 0.5 }]}
                  accessibilityRole="button"
                  accessibilityLabel={`${on ? "Archiver" : "Republier"} ${item.title}`}
                >
                  <Text style={[styles.btnText, { color: c.text }]}>{on ? "Archiver" : "Republier"}</Text>
                </Pressable>
              ) : null}
            </View>
          );
        })}
      </View>
      <PagedMore hasMore={paged.hasMore} remaining={paged.remaining} onMore={paged.more} />
      {published.length > 1 ? (
        <Pressable
          disabled={actions.busy}
          onPress={() =>
            actions.ask({
              title: `Archiver ${plural(published.length, "article")} ?`,
              message: `Les articles publiés de « ${vendor.name} » ne seront plus visibles. Tu pourras les republier un par un.`,
              confirmLabel: "Tout archiver",
              run: () =>
                change("hide_products", published, `${plural(published.length, "article")} archivés`),
            })
          }
          style={[styles.all, actions.busy && { opacity: 0.5 }]}
          accessibilityRole="button"
        >
          <Text style={[styles.btnText, { color: c.text }]}>
            Archiver les {published.length} articles publiés
          </Text>
        </Pressable>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56, paddingVertical: 8 },
  line: { borderTopWidth: 1, borderTopColor: HAIRLINE },
  texts: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 14, fontWeight: "600" },
  btn: {
    minHeight: 40,
    justifyContent: "center",
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: "rgba(127,127,140,0.14)",
  },
  btnText: { fontSize: 13, fontWeight: "700", textAlign: "center" },
  all: {
    minHeight: 46,
    justifyContent: "center",
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: "rgba(127,127,140,0.14)",
  },
});
