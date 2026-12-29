import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ShopPicker, type ShopPickerShop } from "@/components/profile/ShopPicker";
import { Badge, Card, EmptyState, ErrorState, Header, Loading, styles as ui } from "@/components/shop-users/ui";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { useSession } from "@/src/session";
import {
  CATEGORY_HINT,
  CATEGORY_ICON,
  CATEGORY_LABEL,
  plural,
  screenHref,
  shopUsersApi,
  usePartnerRole,
  type PeopleCategory,
} from "@/src/shop-users";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

const CATEGORIES: PeopleCategory[] = ["sellers", "customers", "couriers", "partners"];

/** Paramètres de la boutique → Gestion des utilisateurs. */
export function UsersHomeScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const params = useLocalSearchParams<{ shop?: string }>();
  const [shopId, setShopId] = useState(typeof params.shop === "string" ? params.shop : "");
  const partnerRole = usePartnerRole();

  const shopsQ = useQuery({
    queryKey: ["people-shops", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<{ shops?: ShopPickerShop[] }>("/api/shops?mine=1"),
  });
  const shops = shopsQ.data?.shops ?? [];
  const activeShopId = (shopId && shops.some((row) => row.id === shopId) ? shopId : "") || shops[0]?.id || "";

  const summaryQ = useQuery({
    queryKey: ["people-summary", token ?? "guest", activeShopId],
    enabled: Boolean(token && activeShopId),
    queryFn: () => shopUsersApi.summary(activeShopId),
  });

  const open = (category: PeopleCategory) =>
    router.push(screenHref("/shops/users/list", { kind: category, shop: activeShopId }));

  const refreshing = summaryQ.isRefetching || shopsQ.isRefetching;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{
        paddingTop: insets.top + 12,
        paddingBottom: insets.bottom + 32,
        paddingHorizontal: 16,
        gap: 14,
      }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={c.primary}
          colors={[c.primary]}
          onRefresh={() => {
            void shopsQ.refetch();
            void summaryQ.refetch();
          }}
        />
      }
    >
      <IconBackButton color={c.text} />
      <Header
        title="Gestion des utilisateurs"
        subtitle="Gérez les personnes qui interagissent avec votre boutique."
      />

      {!token ? (
        <EmptyState icon="lock-closed" title="Connectez-vous" body="Connectez-vous pour gérer votre boutique." />
      ) : shopsQ.isLoading ? (
        <Loading />
      ) : shopsQ.isError ? (
        <ErrorState message={friendlyError(shopsQ.error)} onRetry={() => void shopsQ.refetch()} />
      ) : shops.length === 0 ? (
        <EmptyState
          icon="storefront"
          title="Aucune boutique"
          body="Ouvrez une boutique pour retrouver ici vos clients, livreurs et partenaires."
        />
      ) : (
        <>
          {shops.length > 1 ? (
            <ShopPicker shops={shops} value={activeShopId} onChange={setShopId} />
          ) : null}

          {summaryQ.isLoading ? (
            <Loading />
          ) : summaryQ.isError ? (
            <ErrorState message={friendlyError(summaryQ.error)} onRetry={() => void summaryQ.refetch()} />
          ) : summaryQ.data ? (
            <View style={local.grid}>
              {CATEGORIES.map((category) => {
                const counts = summaryQ.data.counts?.[category] ?? { total: 0, active: 0, suspended: 0 };
                return (
                  <Card key={category} onPress={() => open(category)} style={local.tile}>
                    <View style={local.tileHead}>
                      <View style={[local.icon, { backgroundColor: "rgba(255,102,0,0.14)" }]}>
                        <Ionicons name={CATEGORY_ICON[category]} size={20} color={c.primary} />
                      </View>
                      <Text style={[local.total, { color: c.text }]}>{counts.total}</Text>
                    </View>
                    <Text style={[local.label, { color: c.text }]}>{CATEGORY_LABEL[category]}</Text>
                    <Text style={[local.hint, { color: c.textMuted }]}>{CATEGORY_HINT[category]}</Text>
                    <View style={ui.badges}>
                      <Badge tone="green" label={plural(counts.active, "actif", "actifs")} />
                      <Badge
                        tone={counts.suspended > 0 ? "red" : "grey"}
                        label={plural(counts.suspended, "suspendu", "suspendus")}
                      />
                    </View>
                  </Card>
                );
              })}
            </View>
          ) : null}

          {summaryQ.data && !summaryQ.data.canManageCouriers ? (
            <View style={[local.note, { borderColor: HAIRLINE }]}>
              <Ionicons name="information-circle" size={18} color={c.textMuted} />
              <Text style={[local.noteText, { color: c.textMuted }]}>
                Les livreurs sont gérés par l’équipe Kwetu Shop et leurs partenaires de livraison. Vous consultez ici
                ceux qui travaillent pour votre boutique.
              </Text>
            </View>
          ) : null}
        </>
      )}

      {partnerRole.data && partnerRole.data !== "none" ? (
        <Pressable
          onPress={() => router.push(screenHref("/partner", {}))}
          accessibilityRole="button"
          style={[local.partnerLink, { backgroundColor: c.card, borderColor: HAIRLINE }]}
        >
          <Ionicons name="briefcase" size={20} color={c.primary} />
          <Text style={[local.partnerText, { color: c.text }]}>
            {partnerRole.data === "platform" ? "Partenaires de livraison (équipe Kwetu Shop)" : "Mon espace partenaire"}
          </Text>
          <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
        </Pressable>
      ) : null}

      {!token ? (
        <Pressable onPress={openAuth} style={[local.login, { backgroundColor: c.primary }]}>
          <Text style={[local.loginText, { color: c.primaryForeground }]}>Se connecter</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

const local = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { flexGrow: 1, flexBasis: "46%", gap: 6 },
  tileHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  icon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  total: { fontSize: 26, fontWeight: "800" },
  label: { fontSize: 16, fontWeight: "800" },
  hint: { fontSize: 12, lineHeight: 16, fontWeight: "500" },
  note: { flexDirection: "row", gap: 8, borderWidth: 1, borderRadius: 14, padding: 12 },
  noteText: { flex: 1, fontSize: 12, lineHeight: 17, fontWeight: "500" },
  partnerLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    minHeight: 54,
  },
  partnerText: { flex: 1, fontSize: 14, fontWeight: "800", lineHeight: 19 },
  login: { minHeight: 48, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  loginText: { fontSize: 15, fontWeight: "800" },
});
