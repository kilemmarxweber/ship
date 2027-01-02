import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ContactProofField } from "@/components/auth/ContactProofField";
import { useFenetre } from "@/components/layout/Colonne";
import { CodeCountdown } from "@/components/ui/CodeCountdown";
import { Modal } from "@/components/ui/Modal";
import { ShipButton } from "@/components/ui/ShipButton";
import { clearCode, noteCodeSent, useCodeCountdown } from "@/src/code-expiry";
import { useContactProof } from "@/src/contact-proof";
import {
  claimErrorText,
  claimProviderLabel,
  confirmEmailClaim,
  requestEmailClaim,
} from "@/src/email-claim";
import { useBackLevel } from "@/src/nav/back";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Attente avant « Renvoyer le code » (le serveur en accepte 5 par 15 min). */
const RESEND_S = 45;

/**
 * Compte ouvert avec un réseau qui n'a pas partagé l'e-mail (TikTok, Facebook
 * sans adresse) : relier un e-mail vérifié par code. Si l'e-mail a déjà un
 * compte Kuetu Shop, le réseau y est rattaché et l'app bascule sur ce compte.
 */
export function EmailClaimSheet({
  open,
  onClose,
  onLater,
  provider,
}: {
  open: boolean;
  onClose: () => void;
  /** « Plus tard » (absent : simple fermeture). */
  onLater?: () => void;
  /** Réseau d'origine du compte (claimProvider du profil). */
  provider?: string | null;
}) {
  const fenetre = useFenetre();
  const network = claimProviderLabel(provider);
  const c = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const setToken = useSession((state) => state.setToken);
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  // Erreur affichée dans la fiche : un toast resterait caché sous la Modal.
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const proof = useContactProof();
  const otp = useCodeCountdown("email-claim");
  const cooling = wait > 0 && !otp.expired;
  const resetProof = proof.reset;

  // Le mot de passe ne reste pas en mémoire une fois la fiche fermée.
  useEffect(() => {
    if (!open) resetProof();
  }, [open, resetProof]);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((left) => left - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  function reset() {
    setStep("email");
    setCode("");
    setBusy(false);
    setError(null);
  }

  useBackLevel(open && step === "code", reset, { busy });

  async function send() {
    const value = email.trim().toLowerCase();
    if (!EMAIL_RE.test(value)) {
      setError("Entre une adresse e-mail valide.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      noteCodeSent("email-claim", await requestEmailClaim(value, proof.body));
      proof.accepted();
      setEmail(value);
      setCode("");
      setStep("code");
      setWait(RESEND_S);
    } catch (cause) {
      // Preuve demandée (ou à refaire pour un renvoi) : le champ est à la 1re étape.
      if (proof.refused(cause)) setStep("email");
      else setError(claimErrorText(cause, "Envoi impossible, réessaie."));
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!/^\d{6}$/.test(code.trim())) {
      setError("Le code fait 6 chiffres.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await confirmEmailClaim(code.trim());
      clearCode("email-claim");
      if (result.status === "merged") {
        // Session sur le compte existant : tout se recharge avec ce jeton.
        await setToken(result.token);
        showToast(`${network ?? "Ton réseau"} est relié à ton compte`, "success");
      } else {
        showToast(result.status === "review" ? result.message : "E-mail vérifié", "success");
      }
      await queryClient.invalidateQueries({ queryKey: ["profile"] });
      reset();
      onClose();
    } catch (cause) {
      setError(claimErrorText(cause, "Vérification impossible, réessaie."));
      setBusy(false);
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

  return (
    <Modal
      visible={open}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <Pressable style={[styles.backdrop, fenetre.fond]} onPress={onClose} />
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
              <Ionicons name="mail-outline" size={20} color={c.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: c.text }]}>
                {step === "email" ? "Ajoute ton e-mail" : "Entre le code"}
              </Text>
              <Text style={[styles.sub, { color: c.textMuted }]}>
                {step === "email"
                  ? `${network ? `${network} ne partage pas ton e-mail.` : "Ton compte n’a pas encore d’e-mail."} Relie-le pour retrouver ton compte, tes commandes et récupérer l’accès.`
                  : `Code à 6 chiffres envoyé à ${email}. Si cet e-mail a déjà un compte Kuetu Shop, ${network ?? "ce réseau"} y sera relié avec tes commandes.`}
              </Text>
              {step === "code" ? (
                <Text style={[styles.sub, { color: c.textMuted }]}>
                  Pas reçu ? Regarde dans « Spam » ou « Courrier indésirable ».
                </Text>
              ) : null}
            </View>
          </View>

          {step === "email" ? (
            <TextInput
              value={email}
              onChangeText={(value) => {
                setEmail(value);
                setError(null);
              }}
              placeholder="ton.email@exemple.com"
              placeholderTextColor={c.textMuted}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              autoFocus
              style={input}
              accessibilityLabel="Adresse e-mail"
              onSubmitEditing={() => void send()}
            />
          ) : (
            <TextInput
              value={code}
              onChangeText={(value) => {
                setCode(value.replace(/\D/g, "").slice(0, 6));
                setError(null);
              }}
              placeholder="000000"
              placeholderTextColor={c.textMuted}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              autoFocus
              maxLength={6}
              style={[input, styles.code]}
              accessibilityLabel="Code de vérification"
              onSubmitEditing={() => void confirm()}
            />
          )}

          {step === "code" ? <CodeCountdown codeKey="email-claim" /> : null}

          {step === "email" ? (
            <ContactProofField
              proof={proof}
              reason="ajouter un e-mail"
              onSubmit={() => void send()}
            />
          ) : null}

          {error ? (
            <View style={styles.errorRow} accessibilityLiveRegion="polite">
              <Ionicons name="alert-circle" size={16} color={c.live} />
              <Text style={[styles.error, { color: c.live }]}>{error}</Text>
            </View>
          ) : null}

          <ShipButton
            label={step === "email" ? "Recevoir le code" : "Vérifier"}
            icon={step === "email" ? "send" : "checkmark-circle"}
            variant="green"
            busy={busy}
            disabled={busy || (step === "code" && otp.expired)}
            onPress={() => void (step === "email" ? send() : confirm())}
          />

          {/* Liens pleine largeur : certains Android (OnePlus, OPPO…) mesurent
              mal le texte gras et coupaient le dernier mot (« Plus tard »). */}
          {step === "code" ? (
            <View style={styles.links}>
              <Pressable
                style={styles.linkHit}
                onPress={reset}
                disabled={busy}
                accessibilityRole="button"
              >
                <Text style={[styles.link, { color: c.text }]}>
                  Changer d’e-mail
                </Text>
              </Pressable>
              <Pressable
                style={styles.linkHit}
                onPress={() => void send()}
                disabled={busy || cooling}
                accessibilityRole="button"
              >
                <Text
                  style={[
                    styles.link,
                    { color: cooling ? c.textMuted : c.text },
                  ]}
                >
                  {cooling ? `Renvoyer dans ${wait} s` : "Renvoyer le code"}
                </Text>
              </Pressable>
            </View>
          ) : null}
          <Pressable
            style={styles.linkSolo}
            onPress={() => {
              reset();
              (onLater ?? onClose)();
            }}
            accessibilityRole="button"
          >
            <Text style={[styles.link, { color: c.textMuted }]}>
              {onLater ? "Plus tard" : "Fermer"}
            </Text>
          </Pressable>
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
  errorRow: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  error: { flex: 1, fontSize: 13, lineHeight: 18, fontWeight: "600" },
  links: { flexDirection: "row", gap: 8 },
  linkHit: { flex: 1, paddingVertical: 10 },
  // Colonne : étiré sur toute la largeur (pas de flex: 1, la fiche n'a pas de hauteur fixe).
  linkSolo: { paddingVertical: 10 },
  link: { fontSize: 13, fontWeight: "700", textAlign: "center" },
});
