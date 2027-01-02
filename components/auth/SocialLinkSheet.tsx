import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { CodeCountdown } from "@/components/ui/CodeCountdown";
import { Modal } from "@/components/ui/Modal";
import { ShipButton } from "@/components/ui/ShipButton";
import { noteCodeSent, useCodeCountdown } from "@/src/code-expiry";
import { claimErrorText } from "@/src/email-claim";
import { sayBusy, useBackLevel } from "@/src/nav/back";
import { useSession } from "@/src/session";
import type { SocialLinkTicket } from "@/src/social-auth";
import {
  PROVIDER_LABEL,
  confirmSocialLink,
  fetchSocialLink,
  requestSocialLinkCode,
  type SocialLinkProof,
} from "@/src/social-link";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

const ICON = { google: "logo-google", facebook: "logo-facebook" } as const;

/**
 * Google/Facebook renvoie un e-mail qui a déjà un compte Kuetu Shop : au lieu
 * d'un refus, on propose de relier ce réseau au compte existant, une fois
 * prouvé qu'il est bien à toi (code e-mail, mot de passe, ou adresse déjà
 * vérifiée des deux côtés). Les erreurs restent dans la feuille : un toast
 * serait caché sous la modale.
 */
export function SocialLinkSheet({
  link,
  onClose,
}: {
  link: SocialLinkTicket;
  onClose: () => void;
}) {
  const fenetre = useFenetre();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const setToken = useSession((state) => state.setToken);
  const label = PROVIDER_LABEL[link.provider];
  const [step, setStep] = useState<"choose" | "code" | "password">("choose");
  function toChoice() {
    setError(null);
    setStep("choose");
  }
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const otp = useCodeCountdown("social-link");

  const status = useQuery({
    queryKey: ["social-link", link.ticket],
    queryFn: () => fetchSocialLink(link.ticket),
    retry: false,
    staleTime: Infinity,
  });
  const info = status.data;
  const hint = info?.emailHint ?? "ton e-mail";

  async function sendCode() {
    setBusy(true);
    setError(null);
    try {
      const res = await requestSocialLinkCode(link.ticket);
      setSentTo(res.emailHint);
      noteCodeSent("social-link", res);
      setCode("");
      setStep("code");
    } catch (cause) {
      setError(claimErrorText(cause, "Envoi impossible"));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(proof: SocialLinkProof) {
    setBusy(true);
    setError(null);
    try {
      const res = await confirmSocialLink(link.ticket, proof);
      // Ferme aussi l'écran de connexion : session sur le compte existant.
      await setToken(res.token);
      showToast(`${label} est relié à ton compte`, "success");
      onClose();
    } catch (cause) {
      setError(claimErrorText(cause, "Liaison impossible"));
      setBusy(false);
    }
  }

  function submit() {
    if (step === "code") {
      if (!/^\d{6}$/.test(code.trim())) {
        setError("Le code fait 6 chiffres");
        return;
      }
      void confirm({ method: "code", code: code.trim() });
    } else if (step === "password") {
      if (!password) {
        setError("Entre ton mot de passe");
        return;
      }
      void confirm({ method: "password", password });
    }
  }

  const input = [
    styles.input,
    {
      color: c.text,
      backgroundColor: "rgba(127,127,140,0.12)",
      borderColor: "rgba(127,127,140,0.22)",
    },
  ];

  const subtitle = status.isError
    ? claimErrorText(status.error, "Ce lien a expiré : reconnecte-toi.")
    : step === "code"
      ? `Code à 6 chiffres envoyé à ${sentTo ?? hint}.`
      : step === "password"
        ? `Mot de passe du compte Kuetu Shop ${hint}.`
        : info?.quick
          ? `${hint} a déjà un compte Kuetu Shop, vérifié aussi par ${label}. Relie-les pour te connecter en un geste.`
          : `Un compte Kuetu Shop utilise déjà ${hint}. Confirme que c’est le tien pour y relier ${label}.`;

  useBackLevel(step !== "choose", toChoice, { busy });
  return (
    <Modal
      visible
      transparent
      animationType="slide"
      onRequestClose={busy ? sayBusy : onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <Pressable style={[styles.backdrop, fenetre.fond]} onPress={busy ? undefined : onClose} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: c.sheet,
              paddingBottom: Math.max(insets.bottom, 16) + 8,
            },
            fenetre.feuille,
          ]}
        >
          <View style={styles.grab} />
          <View style={styles.head}>
            <View style={[styles.icon, { backgroundColor: `${c.primary}22` }]}>
              <Ionicons name={ICON[link.provider]} size={20} color={c.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: c.text }]}>
                {step === "code"
                  ? "Entre le code"
                  : step === "password"
                    ? "Ton mot de passe"
                    : "Ce compte existe déjà"}
              </Text>
              <Text style={[styles.sub, { color: c.textMuted }]}>{subtitle}</Text>
            </View>
          </View>

          {status.isPending ? (
            <ActivityIndicator color={c.primary} style={{ marginVertical: 18 }} />
          ) : status.isError ? null : step === "choose" ? (
            <View style={{ gap: 10 }}>
              {info?.quick ? (
                <ShipButton
                  label={`Relier ${label} et continuer`}
                  icon="link"
                  variant="green"
                  busy={busy}
                  disabled={busy}
                  onPress={() => void confirm({ method: "quick" })}
                />
              ) : (
                <ShipButton
                  label="Recevoir un code par e-mail"
                  icon="mail"
                  variant="green"
                  busy={busy}
                  disabled={busy}
                  onPress={() => void sendCode()}
                />
              )}
              {info?.hasPassword ? (
                <ShipButton
                  label="Utiliser mon mot de passe"
                  icon="key"
                  variant="ghost"
                  disabled={busy}
                  onPress={() => {
                    setError(null);
                    setStep("password");
                  }}
                />
              ) : null}
            </View>
          ) : (
            <>
              {step === "code" ? (
                <TextInput
                  value={code}
                  onChangeText={(value) =>
                    setCode(value.replace(/\D/g, "").slice(0, 6))
                  }
                  placeholder="000000"
                  placeholderTextColor={c.textMuted}
                  keyboardType="number-pad"
                  autoComplete="one-time-code"
                  textContentType="oneTimeCode"
                  autoFocus
                  maxLength={6}
                  style={[input, styles.code]}
                  accessibilityLabel="Code de vérification"
                  onSubmitEditing={submit}
                />
              ) : (
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Mot de passe"
                  placeholderTextColor={c.textMuted}
                  secureTextEntry
                  autoCapitalize="none"
                  autoComplete="current-password"
                  textContentType="password"
                  autoFocus
                  style={input}
                  accessibilityLabel="Mot de passe"
                  onSubmitEditing={submit}
                />
              )}
              <ShipButton
                label={`Relier ${label}`}
                icon="checkmark-circle"
                variant="green"
                busy={busy}
                disabled={busy || (step === "code" && otp.expired)}
                onPress={submit}
              />
              {step === "code" ? (
                // Le lien s'éteint avec le code : il faut alors se reconnecter.
                <CodeCountdown
                  codeKey="social-link"
                  expired={`Code expiré : reconnecte-toi avec ${label} pour en recevoir un nouveau.`}
                />
              ) : null}
            </>
          )}

          {error ? (
            <Text style={[styles.error, { color: c.live }]}>{error}</Text>
          ) : null}

          <View style={styles.links}>
            {step === "code" ? (
              <Pressable onPress={() => void sendCode()} hitSlop={8} disabled={busy}>
                <Text style={[styles.link, { color: c.text }]}>
                  Renvoyer le code
                </Text>
              </Pressable>
            ) : null}
            {step !== "choose" ? (
              <Pressable
                onPress={toChoice}
                hitSlop={8}
                disabled={busy}
              >
                <Text style={[styles.link, { color: c.text }]}>
                  Autre méthode
                </Text>
              </Pressable>
            ) : null}
            <Pressable onPress={onClose} hitSlop={8} disabled={busy}>
              <Text style={[styles.link, { color: c.textMuted }]}>
                {status.isError ? "Fermer" : "Annuler"}
              </Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 10,
    gap: 12,
  },
  grab: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(127,127,140,0.4)",
  },
  head: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 19, fontWeight: "800" },
  sub: { fontSize: 13, lineHeight: 18, marginTop: 2 },
  input: {
    minHeight: 50,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  code: {
    textAlign: "center",
    fontSize: 24,
    fontWeight: "800",
    letterSpacing: 8,
  },
  error: { fontSize: 13, fontWeight: "600", textAlign: "center" },
  links: {
    flexDirection: "row",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: 18,
    paddingVertical: 4,
  },
  link: { fontSize: 13, fontWeight: "700" },
});
