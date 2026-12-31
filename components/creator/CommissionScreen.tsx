import { useQuery } from "@tanstack/react-query";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CommissionTab, type CommissionProduct } from "@/components/creator/CommissionTab";
import { BackCircle, useMaquette } from "@/components/maquette/kit";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { useSession } from "@/src/session";

/** « Commission des promoteurs » en plein écran, pour l'équipe du Business. */
export function CommissionScreen({ productId }: { productId: string }) {
  const m = useMaquette();
  const insets = useSafeAreaInsets();
  const token = useSession((state) => state.token);
  const query = useQuery({
    queryKey: ["commission", productId, token ?? "guest"],
    enabled: Boolean(productId),
    staleTime: 0,
    queryFn: () => api<{ product?: CommissionProduct & { canManage?: boolean } }>(`/api/products/${productId}`),
  });
  const product = query.data?.product;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: m.bg }}
      contentContainerStyle={[styles.page, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}
    >
      <View style={styles.head}>
        <BackCircle m={m} />
        <Text style={[styles.title, m.title, { color: m.text }]}>Commission des promoteurs</Text>
      </View>
      {query.isLoading ? <ActivityIndicator color={m.orange} /> : null}
      {query.isError ? (
        <Text style={[styles.note, { color: m.muted }]}>{friendlyError(query.error, "Article indisponible")}</Text>
      ) : null}
      {product && !product.canManage ? (
        <Text style={[styles.note, { color: m.muted }]}>Réservé à l’équipe de ce Business.</Text>
      ) : null}
      {product?.canManage ? (
        <CommissionTab key={String(product.creatorCommissionBps ?? 0)} product={product} />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: 20, gap: 14 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { flex: 1, fontSize: 20 },
  note: { textAlign: "center", paddingVertical: 24, lineHeight: 20 },
});
