import { useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";

import { qrMatrix, type QrLevel } from "@/src/qr";

/**
 * QR vectoriel rendu localement. Avec `center`, le niveau de correction
 * passe à H pour rester lisible malgré le badge au milieu.
 */
export function QrCode({
  value,
  size,
  margin = 2,
  color = "#000000",
  background = "#FFFFFF",
  level,
  center,
  accessibilityLabel,
}: {
  value: string;
  size: number;
  margin?: number;
  color?: string;
  background?: string;
  level?: QrLevel;
  center?: ReactNode;
  accessibilityLabel?: string;
}) {
  const matrix = useMemo(
    () => qrMatrix(value, level ?? (center ? "H" : "M")),
    [value, level, center],
  );
  const total = matrix.count + margin * 2;

  return (
    <View
      style={{ width: size, height: size }}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel ?? "Code QR"}
    >
      <Svg width={size} height={size} viewBox={`0 0 ${total} ${total}`}>
        <Rect width={total} height={total} fill={background} />
        <Path d={matrix.path} fill={color} transform={`translate(${margin} ${margin})`} />
      </Svg>
      {center ? (
        <View style={styles.center} pointerEvents="none">
          {center}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
});
