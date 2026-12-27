/** Clavier du code PIN : chiffres masqués, pas de clavier du téléphone. */
import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useColors } from "@/src/use-colors";

export const PIN_LENGTH = 4;
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"];

export function PinPad({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  const c = useColors();
  return (
    <View style={styles.wrap}>
      <View
        style={styles.dots}
        accessible
        accessibilityLabel={`${value.length} chiffre(s) sur ${PIN_LENGTH}`}
      >
        {Array.from({ length: PIN_LENGTH }, (_, index) => (
          <View
            key={index}
            style={[
              styles.dot,
              { borderColor: c.textMuted },
              index < value.length && { backgroundColor: c.text, borderColor: c.text },
            ]}
          />
        ))}
      </View>
      <View style={styles.grid}>
        {KEYS.map((key, index) =>
          key === "" ? (
            <View key={index} style={styles.cell} />
          ) : (
            <View key={index} style={styles.cell}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={key === "del" ? "Effacer" : key}
                disabled={disabled}
                onPress={() => {
                  if (key === "del") onChange(value.slice(0, -1));
                  else if (value.length < PIN_LENGTH) onChange(value + key);
                }}
                style={({ pressed }) => [
                  styles.key,
                  { backgroundColor: key === "del" ? "transparent" : c.fieldBg, borderColor: c.fieldBorder },
                  key === "del" && styles.plain,
                  pressed && { opacity: 0.5 },
                  disabled && { opacity: 0.35 },
                ]}
              >
                {key === "del" ? (
                  <Ionicons name="backspace-outline" size={26} color={c.text} />
                ) : (
                  <Text style={[styles.digit, { color: c.text }]}>{key}</Text>
                )}
              </Pressable>
            </View>
          ),
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", gap: 18, width: "100%" },
  dots: { flexDirection: "row", gap: 18, height: 18, alignItems: "center" },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2 },
  grid: { flexDirection: "row", flexWrap: "wrap", width: 264 },
  cell: { width: 88, height: 68, alignItems: "center", justifyContent: "center" },
  key: {
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  plain: { borderWidth: 0 },
  digit: { fontSize: 24, lineHeight: 30, fontWeight: "700" },
});
