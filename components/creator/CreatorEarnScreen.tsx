import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconBackButton } from "@/components/ui/IconBackButton";
import { PagedMore } from "@/components/ui/PagedMore";
import { api, ApiError, mediaUrl } from "@/src/api";
import {
  creatorCode,
  creatorGain,
  setCreatorCode,
  shareProductLink,
} from "@/src/creator-link";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { coverOf } from "@/src/media";
import { useSession } from "@/src/session";
import { categoryLabel } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { usePaged } from "@/src/use-paged";

type PromoProduct = {
  id: string;
  title: string;
  images: string[];
  priceCents: number;
  currency?: string;
  category?: string;
  creatorCommissionBps: number;
  shop: { id: string; name: string; slug?: string };
};

type Sale = {
  id: string;
  productTitle: string;
  shopName: string;
  source: "LINK" | "LIVE";
  status: "PENDING" | "CONFIRMED" | "CANCELLED";
  amountCents: number;
  currency: string;
};

type Earnings = {
  opens: number;
  orders: number;
  /** Une ligne par devise. */
  totals: { currency: string; confirmedCents: number; pendingCents: number }[];
  sales: Sale[];
};

const SALE_STATUS: Record<Sale["status"], string> = {
  PENDING: "En attente de réception",
  CONFIRMED: "Confirmée",
  CANCELLED: "Annulée",
};

/** Serveur pas encore à jour : l'écran le dit, sans message d'erreur. */
const notServed = (error: unknown) =>
  error instanceof ApiError && error.status === 404;

type PromoShop = {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  status: "PENDING" | "ACCEPTED" | "REFUSED" | "REVOKED" | null;
};

const SHOP_STATUS: Record<NonNullable<PromoShop["status"]>, string> = {
  PENDING: "En attente de sa réponse",
  ACCEPTED: "Tu peux le présenter en live",
  REFUSED: "Demande refusée",
  REVOKED: "Accord retiré",
};

const percent = (bps: number) => `${String(bps / 100).replace(".", ",")} %`;

/** « Gagner sans stock » : promouvoir les produits des autres (ShopCreator). */
export function CreatorEarnScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const [tab, setTab] = useState<"products" | "earnings" | "lives">("products");

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{
        paddingTop: insets.top + 12,
        paddingBottom: insets.bottom + 32,
        paddingHorizontal: 16,
        gap: 14,
      }}
    >
      <IconBackButton color={c.text} />
      <View>
        <Text style={[styles.title, { color: c.text }]}>Gagner sans stock</Text>
        <Text style={[styles.lead, { color: c.textMuted }]}>
          Partage un produit avec ton lien. Si ton contact l’achète, tu touches
          la commission fixée par le Business.
        </Text>
      </View>

      {!token ? (
        <Pressable
          onPress={openAuth}
          accessibilityRole="button"
          style={[styles.primary, { backgroundColor: c.primary }]}
        >
          <Text style={[styles.primaryText, { color: c.primaryForeground }]}>
            Se connecter pour commencer
          </Text>
        </Pressable>
      ) : (
        <>
          <View style={styles.tabs} accessibilityRole="tablist">
            {(
              [
                ["products", "Produits"],
                ["earnings", "Mes gains"],
                ["lives", "Lives"],
              ] as const
            ).map(([key, label]) => {
              const on = tab === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => setTab(key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  style={[
                    styles.tab,
                    { borderColor: on ? c.primary : c.cardBorder },
                  ]}
                >
                  <Text
                    style={[
                      styles.tabText,
                      { color: on ? c.text : c.textMuted },
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {tab === "products" ? (
            <Products token={token} />
          ) : tab === "earnings" ? (
            <Gains token={token} />
          ) : (
            <Lives token={token} />
          )}
        </>
      )}
    </ScrollView>
  );
}

function Products({ token }: { token: string }) {
  const c = useColors();
  const [category, setCategory] = useState<string | null>(null);
  const [sharing, setSharing] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ["creator-products", token],
    retry: false,
    queryFn: async () => {
      const data = await api<{ code?: string | null; products?: PromoProduct[] }>(
        "/api/growth/creator/products",
      );
      // Profil pas encore lu : le code vient aussi avec la liste.
      if (data.code && useSession.getState().token === token) {
        setCreatorCode(data.code);
      }
      return data;
    },
  });

  // Le meilleur gain d'abord, comme le promoteur le cherche.
  const all = [...(query.data?.products ?? [])].sort(
    (a, b) => b.creatorCommissionBps - a.creatorCommissionBps,
  );
  const categories = [
    ...new Set(all.map((row) => row.category).filter((x): x is string => Boolean(x))),
  ];
  const active = category && categories.includes(category) ? category : null;
  const rows = active ? all.filter((row) => row.category === active) : all;
  const paged = usePaged(rows, active ?? "all");

  async function share(product: PromoProduct) {
    if (sharing) return;
    // Sans code, la vente ne serait attribuée à personne : ne pas partager.
    if (!creatorCode()) {
      showToast("Ton lien personnel n’est pas encore prêt. Réessaie plus tard.", "warning");
      return;
    }
    setSharing(product.id);
    try {
      if (await shareProductLink(product)) {
        void api(`/api/products/${product.id}/share`, { method: "POST" }).catch(
          () => undefined,
        );
      }
    } catch (error) {
      showToast(friendlyError(error, "Partage impossible"), "error");
    } finally {
      setSharing(null);
    }
  }

  if (query.isLoading) return <ActivityIndicator color={c.primary} />;
  if (query.isError) {
    return <Failed error={query.error} onRetry={() => void query.refetch()} />;
  }
  if (all.length === 0) {
    return (
      <Note text="Aucun Business ne propose de commission pour le moment. Reviens bientôt." />
    );
  }

  return (
    <>
      {categories.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
        >
          {[null, ...categories].map((value) => {
            const on = value === active;
            return (
              <Pressable
                key={value ?? "all"}
                onPress={() => setCategory(value)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[
                  styles.chip,
                  { borderColor: on ? c.primary : c.cardBorder },
                ]}
              >
                <Text
                  style={[styles.tabText, { color: on ? c.text : c.textMuted }]}
                >
                  {value ? categoryLabel(value) : "Tous"}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {paged.visible.map((product) => {
        const cover = mediaUrl(coverOf(product.images));
        const gain = formatMoney(
          creatorGain(product.priceCents, product.creatorCommissionBps),
          product.currency,
        );
        return (
          <View
            key={product.id}
            style={[
              styles.row,
              { backgroundColor: c.card, borderColor: c.cardBorder },
            ]}
          >
            <Pressable
              style={styles.rowMain}
              onPress={() => router.push(`/product/${product.id}` as Href)}
              accessibilityRole="link"
              accessibilityLabel={`Voir ${product.title}`}
            >
              {cover ? (
                <Image
                  source={{ uri: cover }}
                  style={styles.thumb}
                  contentFit="cover"
                />
              ) : (
                <View style={[styles.thumb, { backgroundColor: c.fieldBg }]} />
              )}
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <Text
                  style={[styles.rowTitle, { color: c.text }]}
                  numberOfLines={1}
                >
                  {product.title}
                </Text>
                <Text
                  style={[styles.small, { color: c.textMuted }]}
                  numberOfLines={1}
                >
                  {product.shop.name} ·{" "}
                  {formatMoney(product.priceCents, product.currency)}
                </Text>
                <Text style={[styles.gain, { color: c.emerald }]}>
                  Tu gagnes {gain} ({percent(product.creatorCommissionBps)})
                </Text>
              </View>
            </Pressable>
            <Pressable
              onPress={() => void share(product)}
              disabled={sharing !== null}
              accessibilityRole="button"
              accessibilityLabel={`Partager ${product.title} et gagner ${gain}`}
              style={[
                styles.share,
                {
                  backgroundColor: c.primary,
                  opacity: sharing === product.id ? 0.5 : 1,
                },
              ]}
            >
              <Ionicons
                name="share-social"
                size={19}
                color={c.primaryForeground}
              />
            </Pressable>
          </View>
        );
      })}
      <PagedMore
        hasMore={paged.hasMore}
        remaining={paged.remaining}
        onMore={paged.more}
      />
      <Text style={[styles.small, { color: c.textMuted }]}>
        Précise à tes contacts que tu touches une commission. Tes propres achats
        n’en donnent pas.
      </Text>
    </>
  );
}

function Gains({ token }: { token: string }) {
  const c = useColors();
  const query = useQuery({
    queryKey: ["creator-earnings", token],
    retry: false,
    staleTime: 0,
    queryFn: () => api<Earnings>("/api/growth/creator/earnings"),
  });
  const sales = query.data?.sales ?? [];
  const paged = usePaged(sales, "sales");

  if (query.isLoading) return <ActivityIndicator color={c.primary} />;
  if (query.isError || !query.data) {
    return <Failed error={query.error} onRetry={() => void query.refetch()} />;
  }
  const { opens, orders } = query.data;
  const totals = query.data.totals?.length
    ? query.data.totals
    : [{ currency: "USD", confirmedCents: 0, pendingCents: 0 }];

  return (
    <>
      <View
        style={[
          styles.total,
          { backgroundColor: c.card, borderColor: c.cardBorder },
        ]}
      >
        {totals.map((row) => (
          <View key={row.currency} style={styles.between}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.small, { color: c.textMuted }]}>
                Confirmé
              </Text>
              <Text style={[styles.big, { color: c.emerald }]}>
                {formatMoney(row.confirmedCents, row.currency)}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.small, { color: c.textMuted }]}>
                En attente
              </Text>
              <Text style={[styles.big, { color: c.text }]}>
                {formatMoney(row.pendingCents, row.currency)}
              </Text>
            </View>
          </View>
        ))}
        <Text style={[styles.small, { color: c.textMuted }]}>
          Ouvertures de tes liens : {opens} · Commandes : {orders}
        </Text>
        <Pressable
          onPress={() => router.push("/wallet" as Href)}
          accessibilityRole="button"
          style={[styles.primary, { backgroundColor: c.primary }]}
        >
          <Text style={[styles.primaryText, { color: c.primaryForeground }]}>
            Ouvrir mon portefeuille
          </Text>
        </Pressable>
      </View>

      {sales.length === 0 ? (
        <Note text="Pas encore de vente. Partage un premier produit pour commencer." />
      ) : (
        paged.visible.map((sale) => (
          <View
            key={sale.id}
            style={[
              styles.row,
              { backgroundColor: c.card, borderColor: c.cardBorder },
            ]}
          >
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <Text
                style={[styles.rowTitle, { color: c.text }]}
                numberOfLines={1}
              >
                {sale.productTitle}
              </Text>
              <Text
                style={[styles.small, { color: c.textMuted }]}
                numberOfLines={1}
              >
                {sale.source === "LIVE" ? "Live" : "Lien"} · {sale.shopName}
              </Text>
            </View>
            <View style={{ alignItems: "flex-end", gap: 3 }}>
              <Text style={[styles.rowTitle, { color: c.text }]}>
                {formatMoney(
                  sale.status === "CANCELLED" ? 0 : sale.amountCents,
                  sale.currency,
                )}
              </Text>
              <Text
                style={[
                  styles.small,
                  {
                    color:
                      sale.status === "CONFIRMED" ? c.emerald : c.textMuted,
                  },
                ]}
              >
                {SALE_STATUS[sale.status] ?? sale.status}
              </Text>
            </View>
          </View>
        ))
      )}
      <PagedMore
        hasMore={paged.hasMore}
        remaining={paged.remaining}
        onMore={paged.more}
      />
    </>
  );
}

/** Business que je demande à présenter en live : le Business accepte ou refuse. */
function Lives({ token }: { token: string }) {
  const c = useColors();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ["creator-shops", token],
    retry: false,
    staleTime: 0,
    queryFn: () => api<{ shops?: PromoShop[] }>("/api/growth/creator/shops"),
  });
  const shops = query.data?.shops ?? [];
  const paged = usePaged(shops, "shops");

  async function act(shop: PromoShop) {
    if (busy) return;
    const leaving = shop.status === "PENDING" || shop.status === "ACCEPTED";
    setBusy(shop.id);
    try {
      if (leaving) {
        await api(`/api/growth/creator/shops/${encodeURIComponent(shop.id)}`, {
          method: "DELETE",
        });
        showToast(
          shop.status === "ACCEPTED"
            ? "Tu ne présentes plus ce Business"
            : "Demande retirée",
          "success",
        );
      } else {
        await api("/api/growth/creator/shops", {
          method: "POST",
          body: JSON.stringify({ shopId: shop.id }),
        });
        showToast(`Demande envoyée à ${shop.name}`, "success");
      }
      await queryClient.invalidateQueries({ queryKey: ["creator-shops", token] });
      // Le studio relit ses Business de live.
      void queryClient.invalidateQueries({ queryKey: ["growth-me"] });
    } catch (error) {
      showToast(friendlyError(error, "Action impossible"), "error");
    } finally {
      setBusy(null);
    }
  }

  if (query.isLoading) return <ActivityIndicator color={c.primary} />;
  if (query.isError) {
    return <Failed error={query.error} onRetry={() => void query.refetch()} />;
  }

  return (
    <>
      <Note text="Pour présenter les produits d’un Business en live, demande-lui son accord. Une fois accepté, choisis-le au lancement du live dans ton studio." />
      {shops.length === 0 ? (
        <Note text="Aucun Business ne propose de commission pour le moment." />
      ) : (
        paged.visible.map((shop) => {
          const logo = shop.logoUrl ? mediaUrl(shop.logoUrl) : null;
          const leaving = shop.status === "PENDING" || shop.status === "ACCEPTED";
          return (
            <View
              key={shop.id}
              style={[
                styles.row,
                { backgroundColor: c.card, borderColor: c.cardBorder },
              ]}
            >
              {logo ? (
                <Image source={{ uri: logo }} style={styles.logo} contentFit="cover" />
              ) : (
                <View style={[styles.logo, { backgroundColor: c.fieldBg }]} />
              )}
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <Text
                  style={[styles.rowTitle, { color: c.text }]}
                  numberOfLines={1}
                >
                  {shop.name}
                </Text>
                {shop.status ? (
                  <Text
                    style={[
                      styles.small,
                      {
                        color:
                          shop.status === "ACCEPTED"
                            ? c.emerald
                            : shop.status === "PENDING"
                              ? c.primary
                              : c.textMuted,
                      },
                    ]}
                  >
                    {SHOP_STATUS[shop.status]}
                  </Text>
                ) : null}
              </View>
              <Pressable
                onPress={() => void act(shop)}
                disabled={busy !== null}
                accessibilityRole="button"
                accessibilityLabel={
                  leaving
                    ? `${shop.status === "ACCEPTED" ? "Arrêter" : "Retirer la demande"} : ${shop.name}`
                    : `Demander à présenter ${shop.name} en live`
                }
                style={[
                  styles.action,
                  leaving
                    ? { borderColor: c.cardBorder, borderWidth: 1 }
                    : { backgroundColor: c.primary },
                  { opacity: busy === shop.id ? 0.5 : 1 },
                ]}
              >
                <Text
                  style={[
                    styles.actionText,
                    { color: leaving ? c.text : c.primaryForeground },
                  ]}
                >
                  {leaving
                    ? shop.status === "ACCEPTED"
                      ? "Arrêter"
                      : "Retirer"
                    : "Demander"}
                </Text>
              </Pressable>
            </View>
          );
        })
      )}
      <PagedMore
        hasMore={paged.hasMore}
        remaining={paged.remaining}
        onMore={paged.more}
      />
    </>
  );
}

function Failed({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const c = useColors();
  if (notServed(error)) return <Note text="Cette page arrive bientôt." />;
  return (
    <View style={{ gap: 10 }}>
      <Note text={friendlyError(error, "Chargement impossible.")} />
      <Pressable
        onPress={onRetry}
        accessibilityRole="button"
        style={[styles.tab, { borderColor: c.cardBorder }]}
      >
        <Text style={[styles.tabText, { color: c.text }]}>Réessayer</Text>
      </Pressable>
    </View>
  );
}

function Note({ text }: { text: string }) {
  const c = useColors();
  return <Text style={[styles.lead, { color: c.textMuted }]}>{text}</Text>;
}

const styles = StyleSheet.create({
  title: { fontSize: 26, fontWeight: "800" },
  lead: { fontSize: 14, lineHeight: 20, marginTop: 4 },
  small: { fontSize: 12, lineHeight: 17 },
  tabs: { flexDirection: "row", gap: 8 },
  tab: {
    flexGrow: 1,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  tabText: { fontSize: 14, fontWeight: "700" },
  chip: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderWidth: 1,
    borderRadius: 16,
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  thumb: { width: 60, height: 68, borderRadius: 10 },
  logo: { width: 40, height: 40, borderRadius: 20 },
  action: {
    minHeight: 40,
    borderRadius: 12,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  actionText: { fontSize: 13, fontWeight: "800" },
  rowTitle: { fontSize: 15, fontWeight: "700" },
  gain: { fontSize: 13, fontWeight: "800" },
  share: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  total: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 12 },
  between: { flexDirection: "row", gap: 12 },
  big: { fontSize: 24, fontWeight: "800" },
  primary: {
    minHeight: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  primaryText: { fontSize: 15, fontWeight: "800" },
});
