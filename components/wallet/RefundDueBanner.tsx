import { useQuery } from "@tanstack/react-query";
import { StyleSheet, Text, View } from "react-native";

import { api } from "@/src/api";
import { formatMoney } from "@/src/format";
import { useSession } from "@/src/session";
import { colors } from "@/src/theme";

type RefundDue = {
  count: number;
  amounts: { currency: string; cents: number }[];
  deadline: string | null;
  orders: { id: string; title: string; currency: string; cents: number }[];
};

/**
 * Vendeur qui doit rendre l'argent d'une vente remboursée : combien, avant
 * quand, et ce qui est bloqué. La clé commence par « wallet » : la bannière
 * est relue avec le solde après une recharge.
 */
export function RefundDueBanner() {
  const token = useSession((state) => state.token);
  const { data } = useQuery({
    queryKey: ["wallet", token ?? "guest", "refund-due"],
    enabled: Boolean(token),
    queryFn: () => api<RefundDue>("/api/wallet/refund-due"),
  });
  if (!data?.count) return null;
  const total = data.amounts
    .map((row) => formatMoney(row.cents, row.currency))
    .join(" + ");
  return (
    <View style={styles.box} accessibilityRole="alert">
      <Text style={styles.title}>
        {total} à rendre
        {data.deadline
          ? ` avant le ${new Date(data.deadline).toLocaleDateString("fr-FR")}`
          : ""}
      </Text>
      <Text style={styles.text}>
        Des acheteurs attendent leur remboursement. Dès que la somme est sur ton
        portefeuille, ils sont remboursés automatiquement. D’ici là, retraits et
        transferts sont bloqués ; passé le délai, tes boutiques sont suspendues.
      </Text>
      {data.orders.map((row) => (
        <Text key={row.id} style={styles.row}>
          {row.title} · {formatMoney(row.cents, row.currency)}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(239,68,68,0.45)",
    backgroundColor: "rgba(239,68,68,0.12)",
    padding: 14,
    gap: 6,
  },
  title: { color: colors.text, fontWeight: "800", fontSize: 15 },
  text: { color: colors.text, fontSize: 13, lineHeight: 19 },
  row: { color: colors.text, fontSize: 12, fontWeight: "700" },
});
