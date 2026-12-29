import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { CodeCountdown } from "@/components/ui/CodeCountdown";
import { useCodeCountdown } from "@/src/code-expiry";
import type { ContactProof } from "@/src/contact-proof";
import { useColors } from "@/src/use-colors";

/** Mot de passe actuel (ou code reçu) avant de changer un numéro ou un e-mail. */
export function ContactProofField({
  proof,
  reason,
  onSubmit,
}: {
  proof: ContactProof;
  /** « changer ton numéro ou ton e-mail ». */
  reason: string;
  onSubmit: () => void;
}) {
  const c = useColors();
  const [show, setShow] = useState(false);
  const otp = useCodeCountdown("contact-change");
  if (!proof.method) return null;
  const password = proof.method === "password";
  const cooling = proof.wait > 0 && !otp.expired;
  const resendOff = proof.sending || cooling;

  return (
    <View style={styles.wrap}>
      <Text style={[styles.lead, { color: c.textMuted }]}>
        {password
          ? `Pour ${reason}, confirme ton mot de passe.`
          : proof.sent
            ? `Pour ${reason}, entre le code envoyé sur ton numéro ou ton e-mail actuel.`
            : `Pour ${reason}, entre le code reçu.`}
      </Text>
      <View style={styles.box}>
        <TextInput
          value={proof.value}
          onChangeText={(value) =>
            proof.change(password ? value : value.replace(/\D/g, "").slice(0, 6))
          }
          placeholder={password ? "Mot de passe actuel" : "Code à 6 chiffres"}
          placeholderTextColor={c.textMuted}
          secureTextEntry={password && !show}
          keyboardType={password ? "default" : "number-pad"}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={password ? "current-password" : "one-time-code"}
          textContentType={password ? "password" : "oneTimeCode"}
          autoFocus
          onSubmitEditing={onSubmit}
          style={[styles.input, { color: c.text }, webNoOutline]}
          accessibilityLabel={password ? "Mot de passe actuel" : "Code de vérification"}
        />
        {password ? (
          <Pressable
            onPress={() => setShow((value) => !value)}
            hitSlop={10}
            style={styles.eye}
            accessibilityRole="button"
            accessibilityLabel={show ? "Masquer le mot de passe" : "Voir le mot de passe"}
          >
            <Ionicons name={show ? "eye-off" : "eye"} size={20} color={c.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {proof.error ? (
        <View style={styles.errorRow} accessibilityLiveRegion="polite">
          <Ionicons name="alert-circle" size={16} color={c.live} />
          <Text style={[styles.error, { color: c.live }]}>{proof.error}</Text>
        </View>
      ) : null}
      {password ? null : <CodeCountdown codeKey="contact-change" />}
      {password ? null : (
        // Pleine largeur : certains Android coupent le dernier mot d'un texte gras.
        <Pressable
          style={styles.resend}
          disabled={resendOff}
          onPress={() => void proof.sendCode()}
          accessibilityRole="button"
        >
          <Text style={[styles.link, { color: resendOff ? c.textMuted : c.text }]}>
            {proof.sending
              ? "Envoi…"
              : cooling
                ? `Renvoyer dans ${proof.wait} s`
                : proof.sent
                  ? "Renvoyer le code"
                  : "Envoyer le code"}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

// La boîte porte déjà le style du champ : pas de second cadre sur le web.
const webNoOutline =
  Platform.OS === "web" ? ({ outlineStyle: "none", outlineWidth: 0 } as object) : null;

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  lead: { fontSize: 13, lineHeight: 18 },
  box: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 14,
    backgroundColor: "rgba(127,127,140,0.12)",
  },
  input: { flex: 1, minWidth: 0, paddingVertical: 10, fontSize: 16 },
  eye: { paddingLeft: 10 },
  errorRow: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  error: { flex: 1, fontSize: 13, lineHeight: 18, fontWeight: "600" },
  resend: { paddingVertical: 8 },
  link: { fontSize: 13, fontWeight: "700", textAlign: "center" },
});
