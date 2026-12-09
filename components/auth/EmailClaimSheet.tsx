import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ShipButton } from "@/components/ui/ShipButton";
import {
  claimErrorText,
  claimProviderLabel,
  confirmEmailClaim,
  requestEmailClaim,
} from "@/src/email-claim";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Compte ouvert avec un réseau qui n'a pas partagé l'e-mail (TikTok, Facebook
 * sans adresse) : relier un e-mail vérifié par code. Si l'e-mail a déjà un
 * compte ShipShop, le réseau y est rattaché et l'app bascule sur ce compte.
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
  const network = claimProviderLabel(provider);
  const c = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const setToken = useSession((state) => state.setToken);
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  function reset() {
    setStep("email");
    setCode("");
    setBusy(false);
  }

  async function send() {
    const value = email.trim().toLowerCase();
    if (!EMAIL_RE.test(value)) {
      showToast("Entre une adresse e-mail valide", "error");
      return;
    }
    setBusy(true);
    try {
      await requestEmailClaim(value);
      setEmail(value);
      setStep("code");
      showToast(`Code envoyé à ${value}`, "success");
    } catch (cause) {
      showToast(claimErrorText(cause, "Envoi impossible"), "error");
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!/^\d{6}$/.test(code.trim())) {
      showToast("Le code fait 6 chiffres", "error");
      return;
    }
    setBusy(true);
    try {
      const result = await confirmEmailClaim(code.trim());
      if (result.status === "merged") {
        // Session sur le compte existant : tout se recharge avec ce jeton.
        await setToken(result.token);
        showToast(`${network ?? "Ton réseau"} est relié à ton compte`, "success");
      } else {
        showToast("E-mail vérifié", "success");
      }
      await queryClient.invalidateQueries({ queryKey: ["profile"] });
      reset();
      onClose();
    } catch (cause) {
      showToast(claimErrorText(cause, "Vérification impossible"), "error");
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
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: c.sheet,
              paddingBottom: Math.max(insets.bottom, 16) + 8,
            },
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
                  : `Code à 6 chiffres envoyé à ${email}. Si cet e-mail a déjà un compte ShipShop, ${network ?? "ce réseau"} y sera relié.`}
              </Text>
            </View>
          </View>

          {step === "email" ? (
            <TextInput
              value={email}
              onChangeText={setEmail}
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
              onSubmitEditing={() => void confirm()}
            />
          )}

          <ShipButton
            label={step === "email" ? "Recevoir le code" : "Vérifier"}
            icon={step === "email" ? "send" : "checkmark-circle"}
            variant="green"
            busy={busy}
            disabled={busy}
            onPress={() => void (step === "email" ? send() : confirm())}
          />

          <View style={styles.links}>
            {step === "code" ? (
              <Pressable onPress={reset} hitSlop={8} disabled={busy}>
                <Text style={[styles.link, { color: c.text }]}>
                  Changer d’e-mail
                </Text>
              </Pressable>
            ) : null}
            {step === "code" ? (
              <Pressable onPress={() => void send()} hitSlop={8} disabled={busy}>
                <Text style={[styles.link, { color: c.text }]}>
                  Renvoyer le code
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => {
                reset();
                (onLater ?? onClose)();
              }}
              hitSlop={8}
            >
              <Text style={[styles.link, { color: c.textMuted }]}>
                {onLater ? "Plus tard" : "Fermer"}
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
  links: {
    flexDirection: "row",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: 18,
    paddingVertical: 4,
  },
  link: { fontSize: 13, fontWeight: "700" },
});
