import { Text, type StyleProp, type TextStyle } from "react-native";

import { orderLotsLabel, type OrderLotLine } from "@/src/lots";
import { useColors } from "@/src/use-colors";

/**
 * Lots des unités vendues (numéro, péremption), figés sur la commande :
 * traçabilité pour le client et la boutique. Aucun lot : rien n'est rendu.
 */
export function OrderLotsText({ lots, style }: { lots?: OrderLotLine[] | null; style?: StyleProp<TextStyle> }) {
  const c = useColors();
  const label = orderLotsLabel(lots);
  if (!label) return null;
  return (
    <Text style={[{ color: c.textMuted, fontSize: 12 }, style]} numberOfLines={3}>
      {label}
    </Text>
  );
}
