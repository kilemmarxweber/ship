import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { StyleSheet } from "react-native";

import { PressableScale } from "@/components/motion/PressableScale";
import { startOrResumeCall, type CallPeer } from "@/src/calls/store";
import { useT } from "@/src/i18n";
import { BRAND } from "@/src/theme";

/** Bouton téléphone de l'en-tête de conversation. */
export function CallButton({
  peer,
  dark,
}: {
  peer: CallPeer;
  dark: boolean;
}) {
  const t = useT();
  const color = dark ? BRAND.green : BRAND.greenDeep;

  function press() {
    // Un appel est déjà en cours : on y retourne au lieu d'en lancer un autre.
    router.push(`/call/${startOrResumeCall(peer)}` as Href);
  }

  return (
    <PressableScale
      onPress={press}
      haptic="tap"
      scaleTo={0.86}
      hitSlop={6}
      style={[
        styles.btn,
        { backgroundColor: dark ? "rgba(0,200,83,0.14)" : "rgba(0,133,90,0.1)" },
      ]}
      accessibilityRole="button"
      accessibilityLabel={t("callStartA11y").replace("{name}", peer.name)}
    >
      <Ionicons name="call" size={18} color={color} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  btn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
});
