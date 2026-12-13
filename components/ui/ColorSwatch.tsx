import { View, type StyleProp, type ViewStyle } from "react-native";

import { colorFills, swatchRing } from "@/src/color";

/**
 * Pastille d'une couleur de produit. La teinte vient du nom saisi par le
 * vendeur (« Bleu nuit », « Noir et blanc », « Léopard »…), jamais du thème :
 * plusieurs teintes se partagent la pastille, et le contour suit la teinte
 * pour qu'un noir reste visible sur fond sombre et un blanc sur fond clair.
 */
export function ColorSwatch({
  name,
  size = 14,
  style,
}: {
  name: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const fills = colorFills(name);
  return (
    <View
      accessibilityLabel={name}
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 1,
          borderColor: swatchRing(fills),
          overflow: "hidden",
          flexDirection: "row",
          // Motif à 2 teintes : coupe en biais, plus lisible qu'une moitié.
          transform: fills.length === 2 ? [{ rotate: "-45deg" }] : undefined,
        },
        style,
      ]}
    >
      {fills.map((fill, index) => (
        <View
          key={`${fill}-${index}`}
          style={{ flex: 1, backgroundColor: fill }}
        />
      ))}
    </View>
  );
}
