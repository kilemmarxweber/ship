import { StyleSheet, Text } from "react-native";

import { useCodeCountdown, type CodeKey } from "@/src/code-expiry";
import { useColors } from "@/src/use-colors";

/** « Code valable encore 14:59 », puis « Code expiré ». Rien avant un envoi. */
export function CodeCountdown({
  codeKey,
  valid = "Code valable encore {time}",
  expired = "Code expiré : demande un nouveau code.",
}: {
  codeKey: CodeKey;
  valid?: string;
  expired?: string;
}) {
  const c = useColors();
  const code = useCodeCountdown(codeKey);
  if (!code.active) return null;
  return (
    <Text
      style={[styles.text, { color: code.expired ? c.live : c.textMuted }]}
      accessibilityLiveRegion={code.expired ? "polite" : "none"}
    >
      {code.expired ? expired : valid.replace("{time}", code.time)}
    </Text>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 13, lineHeight: 18, fontWeight: "700", textAlign: "center" },
});
