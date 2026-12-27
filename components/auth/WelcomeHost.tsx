import { router, type Href } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Reveal, SuccessBurst } from "@/components/motion/SuccessBurst";
import { Modal } from "@/components/ui/Modal";
import { ShipButton } from "@/components/ui/ShipButton";
import { useT } from "@/src/i18n";
import { useSession, type Welcome } from "@/src/session";
import { useColors } from "@/src/use-colors";

/** Le nom et le bouton arrivent une fois l'effet bien lancé. */
const REVEAL_AT = 1250;
const CTA_AT = 1550;

/** « Merveille Kabongo » → « Merveille K. » : prénom et initiale. */
export function shortName(full: string) {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return parts[0] ?? "";
  const last = parts[parts.length - 1];
  return `${parts[0]} ${last.charAt(0).toUpperCase()}.`;
}

/**
 * Après la création d'un compte : page « Compte créé ! » (effet d'abord,
 * puis le nom et le bouton). « Découvrir ShipFeed » ouvre l'accueil sur
 * « Pour toi ».
 */
export function WelcomeHost() {
  const token = useSession((state) => state.token);
  const welcome = useSession((state) => state.welcome);
  if (!token || !welcome) return null;
  return <WelcomeScreen welcome={welcome} />;
}

function WelcomeScreen({ welcome }: { welcome: Welcome }) {
  const c = useColors();
  const t = useT();
  const insets = useSafeAreaInsets();
  const closeWelcome = useSession((state) => state.closeWelcome);

  function discover() {
    closeWelcome();
    router.navigate("/?feed=foryou" as Href);
  }

  const name = shortName(welcome.name);

  return (
    <Modal
      visible
      animationType="fade"
      statusBarTranslucent
      onRequestClose={discover}
    >
      <View
        style={[
          styles.page,
          {
            backgroundColor: c.background,
            paddingTop: insets.top + 24,
            paddingBottom: Math.max(insets.bottom, 16) + 16,
          },
        ]}
      >
        <View style={styles.center}>
          <SuccessBurst />

          <Reveal delay={300} duration={320} from={10}>
            <Text
              style={[styles.title, { color: c.text }]}
              accessibilityRole="header"
            >
              {t("welcomeTitle")}
            </Text>
          </Reveal>

          <Reveal delay={REVEAL_AT} style={styles.lead}>
            <Text style={[styles.leadText, { color: c.textMuted }]}>
              {t("welcomeLead")}
            </Text>
            {name ? (
              <Text
                style={[styles.name, { color: c.primary }]}
                numberOfLines={1}
              >
                {name}
              </Text>
            ) : null}
            {welcome.noPhone ? (
              <Text style={[styles.note, { color: c.textMuted }]}>
                {t("welcomePhoneNote")}
              </Text>
            ) : null}
          </Reveal>
        </View>

        <Reveal delay={CTA_AT} from={24} style={styles.cta}>
          <ShipButton label={t("welcomeCta")} onPress={discover} />
        </Reveal>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 24 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.3,
    textAlign: "center",
  },
  lead: { alignItems: "center", gap: 2, maxWidth: 360 },
  leadText: { fontSize: 15, fontWeight: "500", textAlign: "center" },
  name: { fontSize: 17, fontWeight: "800", textAlign: "center" },
  note: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: "center",
    marginTop: 10,
  },
  cta: { width: "100%", maxWidth: 440, alignSelf: "center" },
});
