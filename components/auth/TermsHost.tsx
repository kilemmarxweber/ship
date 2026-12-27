import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CguDrawer } from "@/components/auth/SignUpForm";
import { Modal } from "@/components/ui/Modal";
import { ShipButton } from "@/components/ui/ShipButton";
import { api, ApiError } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { useT } from "@/src/i18n";
import { formatLegalDate, useLegalDoc } from "@/src/legal";
import { useOnline } from "@/src/offline/network";
import { usePrefs } from "@/src/prefs";
import { useSession } from "@/src/session";
import { useColors } from "@/src/use-colors";

/** Écrans lisibles sans répondre : suppression du compte, textes légaux. */
const OPEN_PATHS = ["/profile/delete-account", "/legal"];

/** Champs CGU de GET /api/profile. */
type ProfileTerms = {
  needsBirthDate?: boolean;
  /** Ancien compte (sans trace) ou nouvelle version publiée. */
  needsTerms?: boolean;
  terms?: { current: string; accepted: string | null };
};

/**
 * CGU à accepter après coup : comptes créés avant l'enregistrement de
 * l'acceptation, ou nouvelle version des CGU. Obligatoire comme la date de
 * naissance (qui passe d'abord) ; hors ligne on ne bloque pas l'app.
 */
export function TermsHost() {
  const token = useSession((state) => state.token);
  const authOpen = useSession((state) => state.authOpen);
  const online = useOnline();
  const pathname = usePathname();
  const profile = useQuery({
    queryKey: ["profile", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<ProfileTerms>("/api/profile"),
  });

  const open =
    Boolean(token) &&
    !authOpen &&
    online &&
    profile.data?.needsTerms === true &&
    profile.data?.needsBirthDate !== true &&
    !OPEN_PATHS.some((path) => pathname.startsWith(path));

  if (!open) return null;
  return (
    <TermsSheet alreadyAccepted={Boolean(profile.data?.terms?.accepted)} />
  );
}

function TermsSheet({ alreadyAccepted }: { alreadyAccepted: boolean }) {
  const c = useColors();
  const t = useT();
  const insets = useSafeAreaInsets();
  const locale = usePrefs((state) => state.locale);
  const queryClient = useQueryClient();
  const logout = useSession((state) => state.logout);
  const doc = useLegalDoc("cgu");
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const date = locale === "fr" ? formatLegalDate(doc.updatedAt) : doc.updatedAt;

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      await api<{ ok: boolean }>("/api/account/terms", {
        method: "POST",
        body: JSON.stringify({ version: doc.version }),
      });
      // Fermer tout de suite, sans attendre le nouveau profil.
      queryClient.setQueriesData<ProfileTerms>(
        { queryKey: ["profile"] },
        (old) => (old ? { ...old, needsTerms: false } : old),
      );
      setReading(false);
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
    } catch (cause) {
      const code = cause instanceof ApiError ? cause.body.code : null;
      if (code === "TERMS_OUTDATED") {
        // Texte embarqué plus ancien que celui du serveur : relire.
        void queryClient.invalidateQueries({ queryKey: ["legal-doc", "cgu"] });
        setError(t("termsOutdated"));
      } else {
        setError(friendlyError(cause, t("termsAcceptFailed")));
      }
      setReading(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      // Obligatoire : le bouton retour Android ne la ferme pas.
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            {
              backgroundColor: c.sheet,
              marginBottom: Math.max(insets.bottom, 16),
            },
          ]}
          accessibilityViewIsModal
        >
          <View style={[styles.icon, { backgroundColor: `${c.emerald}22` }]}>
            <Ionicons name="document-text" size={22} color={c.emerald} />
          </View>
          <Text style={[styles.title, { color: c.text }]}>
            {alreadyAccepted ? t("termsUpdateTitle") : t("termsFirstTitle")}
          </Text>
          <Text style={[styles.sub, { color: c.textMuted }]}>
            {(alreadyAccepted ? t("termsUpdateText") : t("termsFirstText"))
              .replace("{v}", doc.version)
              .replace("{date}", date)}
          </Text>
          {error ? (
            <Text style={[styles.error, { color: "#FF453A" }]}>{error}</Text>
          ) : null}

          <ShipButton
            label={t("termsAcceptNow")}
            icon="checkmark-circle"
            busy={busy}
            disabled={busy}
            onPress={() => void accept()}
          />
          <ShipButton
            label={t("termsReadAction")}
            icon="document-text-outline"
            variant="ghost"
            disabled={busy}
            onPress={() => setReading(true)}
          />

          <Pressable
            onPress={() => void logout()}
            hitSlop={8}
            style={styles.link}
            accessibilityRole="button"
          >
            <Text style={[styles.linkText, { color: c.textMuted }]}>
              {t("termsSignOut")}
            </Text>
          </Pressable>
        </View>
      </View>
      {/* Dans la fenêtre : iOS n'affiche qu'une fenêtre à la fois. */}
      <CguDrawer
        open={reading}
        onClose={() => setReading(false)}
        onAccept={() => void accept()}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 18,
    backgroundColor: "rgba(0,0,0,0.65)",
  },
  card: {
    borderRadius: 24,
    padding: 20,
    gap: 12,
    maxWidth: 440,
    width: "100%",
    alignSelf: "center",
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 20, fontWeight: "800" },
  sub: { fontSize: 14, lineHeight: 20 },
  error: { fontSize: 13, lineHeight: 18, fontWeight: "600" },
  link: { alignSelf: "center", paddingVertical: 6 },
  linkText: { fontSize: 13, fontWeight: "700" },
});
