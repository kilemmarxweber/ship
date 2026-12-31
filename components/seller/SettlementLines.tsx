import { Text, View } from "react-native";

import { formatMoney } from "@/src/format";
import { ratePct, SETTLEMENT_LABEL, type Settlement } from "@/src/settlement";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

/** Détail privé du règlement d'une vente : boutique uniquement. */
export function SettlementLines({ settlement }: { settlement: Settlement }) {
  const c = useColors();
  const money = (cents: number) => formatMoney(cents, settlement.currency);
  const rows: [string, string, boolean?][] = [
    ["Brut", money(settlement.grossCents)],
    [`Commission Kuetu Shop ${ratePct(settlement.feeBps)}`, `− ${money(settlement.commissionCents)}`],
    ...(settlement.creatorCents > 0
      ? ([["Commission créateur", `− ${money(settlement.creatorCents)}`]] as [string, string][])
      : []),
    [`Net vendeur${settlement.estimated ? " (estimé)" : ""}`, money(settlement.netCents), true],
    ["Règlement", SETTLEMENT_LABEL[settlement.status]],
    ...(settlement.status === "adjusting"
      ? ([["À rendre", money(settlement.returnCents)]] as [string, string][])
      : []),
  ];
  return (
    <View style={{ borderWidth: 1, borderColor: HAIRLINE, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, gap: 2 }}>
      {rows.map(([label, value, strong]) => (
        <View key={label} style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
          <Text style={{ color: c.textMuted, fontSize: 11, flexShrink: 1 }}>{label}</Text>
          <Text style={{ color: strong ? c.emerald : c.text, fontSize: 11, fontWeight: strong ? "800" : "600" }}>
            {value}
          </Text>
        </View>
      ))}
    </View>
  );
}
