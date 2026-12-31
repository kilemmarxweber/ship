import { Text, type StyleProp, type TextStyle } from "react-native";

import { chosenLabel, parseChosenOptions } from "@/src/options";
import { useColors } from "@/src/use-colors";

/**
 * Options choisies (accompagnements, suppléments) et instructions du client,
 * figées sur la commande. Rien à afficher : rien n'est rendu.
 */
export function OrderOptionsText({
  options,
  buyerNote,
  style,
}: {
  /** `selectedOptions` d'une commande, ou `options` d'une ligne de facture. */
  options?: unknown;
  buyerNote?: string | null;
  style?: StyleProp<TextStyle>;
}) {
  const c = useColors();
  const label = chosenLabel(parseChosenOptions(options));
  if (!label && !buyerNote) return null;
  return (
    <>
      {label ? (
        <Text style={[{ color: c.text, fontSize: 12, fontWeight: "600" }, style]} numberOfLines={3}>
          {label}
        </Text>
      ) : null}
      {buyerNote ? (
        <Text style={[{ color: "#F5A524", fontSize: 12 }, style]} numberOfLines={4}>
          Instructions : « {buyerNote} »
        </Text>
      ) : null}
    </>
  );
}
