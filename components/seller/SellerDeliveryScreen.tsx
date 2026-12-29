import { IconBackButton } from "@/components/ui/IconBackButton";
import { useQuery } from "@tanstack/react-query";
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

import { ShopPicker } from "@/components/profile/ShopPicker";
import { PagedMore } from "@/components/ui/PagedMore";
import { api } from "@/src/api";
import { formatMoney } from "@/src/format";
import { useSession } from "@/src/session";
import { HAIRLINE } from "@/src/theme";
import { usePaged } from "@/src/use-paged";
import { useColors } from "@/src/use-colors";

type Tab = "couriers" | "rates";
type DeliveryShop = { id: string; name: string; slug: string };

type Courier = {
  id: string;
  name: string;
  phone: string;
  address?: string | null;
  isAvailable: boolean;
  zone?: { commune: string } | null;
};

type Rate = {
  id?: string;
  pricingMode: string;
  baseCents: number;
  ratePerKmCents: number;
  flatCents: number | null;
  zone?: { commune: string; name: string } | null;
};

export function SellerDeliveryScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const [shopId, setShopId] = useState("");
  const [tab, setTab] = useState<Tab>("couriers");

  const shopsQ = useQuery({
    queryKey: ["delivery-shops", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () =>
      api<{ shops?: DeliveryShop[] }>("/api/shops?mine=1"),
  });
  const shops = shopsQ.data?.shops ?? [];
  const activeShopId = shopId || shops[0]?.id || "";

  const couriersQ = useQuery({
    queryKey: ["delivery-couriers", token ?? "guest", activeShopId],
    enabled: Boolean(token && activeShopId),
    queryFn: () =>
      api<{ couriers?: Courier[] }>(
        `/api/shops/delivery/couriers?shopId=${activeShopId}`,
      ),
  });
  const ratesQ = useQuery({
    queryKey: ["delivery-rates", token ?? "guest", activeShopId],
    enabled: Boolean(token && activeShopId),
    queryFn: () =>
      api<{ rates?: Rate[] }>(
        `/api/shops/delivery/rates?shopId=${activeShopId}`,
      ),
  });

  const couriers = couriersQ.data?.couriers ?? [];
  const rates = ratesQ.data?.rates ?? [];
  const pagedCouriers = usePaged(
    couriers,
    `c-${activeShopId}-${couriers.length}`,
  );
  const pagedRates = usePaged(rates, `r-${activeShopId}-${rates.length}`);

  return (
    <ScrollView
      style={[styles.wrap, { backgroundColor: c.background }]}
      contentContainerStyle={{
        paddingTop: insets.top + 12,
        paddingBottom: insets.bottom + 32,
        paddingHorizontal: 16,
        gap: 12,
      }}
    >
      <IconBackButton color={c.text} />
      <View>
        <Text style={[styles.title, { color: c.text }]}>Livraison boutique</Text>
        <Text style={[styles.lead, { color: c.textMuted }]}>
          Vos livreurs et vos tarifs, si vous livrez vous-même
        </Text>
      </View>

      {!token ? (
        <Pressable
          style={[styles.primary, { backgroundColor: c.primary }]}
          onPress={openAuth}
        >
          <Text style={[styles.primaryText, { color: c.primaryForeground }]}>
            Se connecter
          </Text>
        </Pressable>
      ) : (
        <>
          <ShopPicker
            shops={shops}
            value={activeShopId}
            onChange={setShopId}
          />
          <View style={styles.tabs}>
            {(
              [
                ["couriers", "Livreurs"],
                ["rates", "Tarifs"],
              ] as const
            ).map(([key, label]) => {
              const on = tab === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => setTab(key)}
                  style={[
                    styles.chip,
                    on
                      ? { backgroundColor: c.primary }
                      : { backgroundColor: "rgba(127,127,140,0.14)" },
                  ]}
                >
                  <Text
                    style={{
                      color: on ? c.primaryForeground : c.textMuted,
                      fontWeight: "700",
                      fontSize: 12,
                    }}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {!activeShopId ||
          (tab === "couriers" ? couriersQ.isLoading : ratesQ.isLoading) ? (
            <ActivityIndicator color={c.primary} />
          ) : tab === "couriers" ? (
            <>
              {pagedCouriers.visible.map((row) => (
                <View
                  key={row.id}
                  style={[
                    styles.card,
                    { backgroundColor: c.card, borderColor: HAIRLINE },
                  ]}
                >
                  <Text style={{ color: c.text, fontWeight: "800" }}>
                    {row.name}
                  </Text>
                  <Text style={{ color: c.textMuted, fontSize: 12 }}>
                    {row.phone}
                    {row.address ? ` · ${row.address}` : ""}
                  </Text>
                  <Text
                    style={{
                      color: row.isAvailable ? c.emerald : c.textMuted,
                      fontSize: 11,
                      fontWeight: "700",
                      marginTop: 4,
                    }}
                  >
                    {row.isAvailable ? "Disponible" : "Indisponible"}
                    {row.zone?.commune ? ` · ${row.zone.commune}` : ""}
                  </Text>
                </View>
              ))}
              {couriers.length === 0 ? (
                <Text style={{ color: c.textMuted, textAlign: "center" }}>
                  Aucun livreur
                </Text>
              ) : null}
              <PagedMore
                hasMore={pagedCouriers.hasMore}
                remaining={pagedCouriers.remaining}
                onMore={pagedCouriers.more}
              />
            </>
          ) : (
            <>
              {pagedRates.visible.map((row, index) => (
                <View
                  key={row.id ?? `${row.pricingMode}-${index}`}
                  style={[
                    styles.card,
                    { backgroundColor: c.card, borderColor: HAIRLINE },
                  ]}
                >
                  <Text style={{ color: c.text, fontWeight: "800" }}>
                    {row.zone?.name ?? row.zone?.commune ?? "Tarif"}
                  </Text>
                  <Text style={{ color: c.textMuted, fontSize: 12 }}>
                    {row.pricingMode} · base {formatMoney(row.baseCents)}
                    {row.ratePerKmCents
                      ? ` · ${formatMoney(row.ratePerKmCents)}/km`
                      : ""}
                    {row.flatCents != null
                      ? ` · forfait ${formatMoney(row.flatCents)}`
                      : ""}
                  </Text>
                </View>
              ))}
              <Text style={{ color: c.textMuted, fontSize: 12 }}>
                Ces tarifs servent seulement quand vos propres livreurs font la course (le transport vous revient, moins la commission Kwetu Shop). Sinon le tarif de la société de livraison s’applique.
              </Text>
              {rates.length === 0 ? (
                <Text style={{ color: c.textMuted, textAlign: "center" }}>
                  Aucun tarif
                </Text>
              ) : null}
              <PagedMore
                hasMore={pagedRates.hasMore}
                remaining={pagedRates.remaining}
                onMore={pagedRates.more}
              />
            </>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingRight: 16,
  },
  backText: {
    fontWeight: "700",
    includeFontPadding: false,
    paddingRight: 12,
    flexShrink: 0,
  },
  title: { fontSize: 26, fontWeight: "800" },
  lead: { fontSize: 12, marginTop: 4 },
  tabs: { flexDirection: "row", gap: 6 },
  chip: {
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 36,
    justifyContent: "center",
  },
  card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 2 },
  primary: { borderRadius: 16, paddingVertical: 14, alignItems: "center" },
  primaryText: { fontWeight: "800" },
});
