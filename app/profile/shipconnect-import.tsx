import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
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
import { api } from "@/src/api";
import { safeBack } from "@/src/nav";
import { useRequireSession } from "@/src/require-session";
import { previewImport, runImport } from "@/src/shipconnect";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { friendlyError } from "@/src/errors";

export default function ShipConnectImportScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const { token, allowed } = useRequireSession();
  const params = useLocalSearchParams<{
    connectionId?: string;
    platform?: string;
  }>();
  const connectionId = params.connectionId ?? "";
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [shopId, setShopId] = useState<string | null>(null);

  const shops = useQuery({
    queryKey: ["my-shops", token ?? "guest"],
    enabled: Boolean(token) && allowed,
    queryFn: () =>
      api<{ shops?: { id: string; name: string }[] }>("/api/shops?mine=1"),
  });

  const preview = useQuery({
    queryKey: ["shipconnect-preview", connectionId],
    enabled: Boolean(token) && allowed && Boolean(connectionId),
    queryFn: () => previewImport({ connectionId }),
  });

  const items = useMemo(() => preview.data?.items ?? [], [preview.data]);
  const chosen = useMemo(
    () => items.filter((i) => selected[i.externalId] && !i.alreadyImported),
    [items, selected],
  );

  if (!allowed) return null;

  async function importSelected() {
    const targetShop = shopId ?? shops.data?.shops?.[0]?.id ?? null;
    if (!targetShop) {
      showToast("Aucune boutique ShipShop", "error");
      return;
    }
    if (!chosen.length) {
      showToast("Sélectionne au moins un produit", "error");
      return;
    }
    setBusy(true);
    try {
      const job = await runImport({
        connectionId,
        shopId: targetShop,
        products: chosen,
        publish: false,
      });
      showToast(
        `${job.job.importedItems} importé(s) en brouillon (${job.job.skippedItems} ignoré(s))`,
        "success",
      );
      await preview.refetch();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Import impossible",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.screen, { backgroundColor: c.background }]}>
      <View
        style={[
          styles.top,
          { paddingTop: insets.top + 8, borderBottomColor: c.cardBorder },
        ]}
      >
        <IconBackButton onPress={() => safeBack("/profile/shipconnect")} />
        <Text style={[styles.title, { color: c.text }]}>Importer</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={{
          padding: 16,
          paddingBottom: insets.bottom + 32,
          gap: 10,
        }}
      >
        <Text style={[styles.hint, { color: c.textMuted }]}>
          Les produits arrivent en DRAFT. Choisis ta boutique ShipShop puis
          sélectionne.
        </Text>

        <Text style={[styles.section, { color: c.textMuted }]}>Boutique</Text>
        {(shops.data?.shops ?? []).map((shop) => (
          <Pressable
            key={shop.id}
            onPress={() => setShopId(shop.id)}
            style={[
              styles.shopChip,
              {
                borderColor: c.cardBorder,
                backgroundColor:
                  (shopId ?? shops.data?.shops?.[0]?.id) === shop.id
                    ? c.emerald
                    : c.card,
              },
            ]}
          >
            <Text
              style={{
                color:
                  (shopId ?? shops.data?.shops?.[0]?.id) === shop.id
                    ? "#04281c"
                    : c.text,
                fontWeight: "700",
              }}
            >
              {shop.name}
            </Text>
          </Pressable>
        ))}

        {preview.isLoading ? <ActivityIndicator color={c.emerald} /> : null}

        {items.map((item) => {
          const on = Boolean(selected[item.externalId]);
          return (
            <Pressable
              key={item.externalId}
              disabled={item.alreadyImported}
              onPress={() =>
                setSelected((prev) => ({
                  ...prev,
                  [item.externalId]: !prev[item.externalId],
                }))
              }
              style={[
                styles.card,
                {
                  backgroundColor: c.card,
                  borderColor: on ? c.emerald : c.cardBorder,
                  opacity: item.alreadyImported ? 0.55 : 1,
                },
              ]}
            >
              <Text style={[styles.rowTitle, { color: c.text }]}>
                {item.title}
              </Text>
              <Text style={{ color: c.textMuted, fontSize: 12 }}>
                {item.alreadyImported
                  ? "Déjà importé"
                  : item.priceCents != null
                    ? `${(item.priceCents / 100).toFixed(2)} ${item.currency ?? ""}`
                    : "Prix n/d"}
              </Text>
            </Pressable>
          );
        })}

        <Pressable
          style={[styles.primary, { backgroundColor: c.primary }]}
          onPress={() => void importSelected()}
          disabled={busy}
        >
          {busy ? (
            <ActivityIndicator color="#04281c" />
          ) : (
            <Text style={styles.primaryText}>
              Importer {chosen.length} en brouillon
            </Text>
          )}
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 18, fontWeight: "800" },
  hint: { fontSize: 13, lineHeight: 18 },
  section: { fontSize: 12, fontWeight: "700", textTransform: "uppercase" },
  shopChip: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  card: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 4,
  },
  rowTitle: { fontWeight: "700", fontSize: 14 },
  primary: {
    marginTop: 8,
    minHeight: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: "#04281c", fontWeight: "800" },
});
