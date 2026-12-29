/** Parcours du code PIN : preuve du titulaire, code actuel, nouveau code, confirmation. */
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { CodeCountdown } from "@/components/ui/CodeCountdown";
import { clearCode, noteCodeSent, useCodeCountdown } from "@/src/code-expiry";
import { PIN_LENGTH, PinPad } from "@/components/wallet/PinPad";
import { ShipButton } from "@/components/ui/ShipButton";
import { ApiError } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { pinApi, type PinProof, type PinStatus } from "@/src/wallet-pin";

export type PinFlowKind =
  | { type: "create" | "change" | "reset" | "unfreeze" }
  | { type: "device"; id: string; action: "revoke" | "restore" };

type Step = "proof" | "current" | "new" | "confirm";

/** Attente avant « Renvoyer le code » (le serveur en accepte 5 par 15 min). */
const RESEND_S = 45;

const TITLES = {
  create: "Créer mon code PIN",
  change: "Changer mon code PIN",
  reset: "Code PIN oublié",
  unfreeze: "Dégeler le portefeuille",
  device: "Confirmer",
} as const;

export function PinFlow({
  flow,
  status,
  onDone,
  onClose,
}: {
  flow: PinFlowKind;
  status: PinStatus;
  onDone: () => void;
  onClose: () => void;
}) {
  const c = useColors();
  const needsProof = flow.type === "create" || flow.type === "reset";
  /** PIN oublié : mot de passe ET code. */
  const needsPassword = needsProof && status.hasPassword;
  const needsCode = flow.type === "reset" || (flow.type === "create" && !status.hasPassword);

  const [step, setStep] = useState<Step>(needsProof ? "proof" : "current");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const otp = useCodeCountdown("pin");
  const cooling = wait > 0 && !otp.expired;

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((left) => left - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function sendCode() {
    setBusy(true);
    setError(null);
    try {
      noteCodeSent("pin", await pinApi.sendCode(flow.type === "reset" ? "reset" : "create"));
      setCode("");
      setWait(RESEND_S);
      showToast("Code envoyé", "success");
    } catch (cause) {
      setError(friendlyError(cause, "Envoi impossible, réessaie."));
    } finally {
      setBusy(false);
    }
  }

  async function submit(currentPin: string, pin: string) {
    setBusy(true);
    setError(null);
    const proof: PinProof = {
      ...(needsPassword ? { currentPassword: password } : {}),
      ...(needsCode ? { securityCode: code.trim() } : {}),
    };
    try {
      if (flow.type === "create") await pinApi.create(pin, proof);
      else if (flow.type === "change") await pinApi.change(currentPin, pin);
      else if (flow.type === "reset") await pinApi.reset(pin, proof);
      else if (flow.type === "device") await pinApi.device(flow.id, flow.action, currentPin);
      else await pinApi.unfreeze(currentPin);
      if (needsCode) clearCode("pin");
      showToast(
        flow.type === "reset"
          ? "Demande enregistrée : le nouveau code sera actif dans 24 heures"
          : flow.type === "unfreeze"
            ? "Portefeuille dégelé"
            : flow.type === "device"
              ? flow.action === "revoke" ? "Appareil retiré" : "Appareil remis"
              : "Code PIN enregistré",
        "success",
      );
      onDone();
    } catch (cause) {
      const body = cause instanceof ApiError ? cause.body : {};
      const reason = typeof body.code === "string" ? body.code : "";
      const message = friendlyError(cause, "Opération impossible pour le moment");
      setBusy(false);
      setNext("");
      setAgain("");
      if (reason === "PIN_INVALID") {
        const left = Number(body.attemptsLeft);
        setCurrent("");
        setStep("current");
        setError(left > 0 ? `${message}. ${left} essai(s) avant blocage.` : message);
      } else if (reason === "PIN_TOO_SIMPLE" || reason === "PIN_MISMATCH") {
        setStep("new");
        setError(message);
      } else if (reason.startsWith("OWNER_PROOF")) {
        setStep("proof");
        setError(message);
      } else {
        showToast(message, "error");
        onDone();
      }
    }
  }

  function typed(value: string) {
    if (value) setError(null);
    const full = value.length === PIN_LENGTH;
    if (step === "current") {
      setCurrent(value);
      if (!full) return;
      if (flow.type === "change") setStep("new");
      else void submit(value, "");
    } else if (step === "new") {
      setNext(value);
      if (full) setStep("confirm");
    } else {
      setAgain(value);
      if (!full) return;
      if (value === next) void submit(current, next);
      else {
        setNext("");
        setAgain("");
        setStep("new");
        setError("Les deux codes sont différents : recommence.");
      }
    }
  }

  const prompt =
    step === "proof"
      ? flow.type === "reset"
        ? "Pour te reconnaître, il faut ton mot de passe et un code envoyé. Le nouveau code PIN sera actif dans 24 heures."
        : needsPassword
          ? "Entre ton mot de passe ShipShop."
          : "Demande un code, puis entre-le."
      : step === "current"
        ? flow.type === "change" ? "Ton code PIN actuel" : "Ton code PIN"
        : step === "new"
          ? "Choisis un code de 4 chiffres"
          : "Entre le même code une deuxième fois";

  const ready =
    (!needsPassword || password.length > 0) && (!needsCode || (code.trim().length >= 4 && !otp.expired));
  const input = [styles.input, { color: c.text, borderColor: c.fieldBorder, backgroundColor: c.fieldBg }];

  return (
    <View style={[styles.card, { backgroundColor: c.card }]}>
      <Text style={[styles.title, { color: c.text }]}>{TITLES[flow.type]}</Text>
      <Text style={[styles.text, { color: c.textMuted }]}>{prompt}</Text>
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}

      {step === "proof" ? (
        <View style={styles.form}>
          {needsPassword ? (
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="Mot de passe"
              placeholderTextColor={c.textMuted}
              secureTextEntry
              autoCapitalize="none"
              style={input}
            />
          ) : null}
          {needsCode ? (
            <>
              <TextInput
                value={code}
                onChangeText={setCode}
                placeholder="Code reçu"
                placeholderTextColor={c.textMuted}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                style={input}
              />
              <CodeCountdown codeKey="pin" />
              <Pressable hitSlop={8} disabled={busy || cooling} onPress={() => void sendCode()}>
                <Text style={[styles.link, { color: cooling ? c.textMuted : c.text }]}>
                  {cooling ? `Renvoyer le code dans ${wait} s` : "Envoyer le code"}
                </Text>
              </Pressable>
            </>
          ) : null}
          <ShipButton label="Continuer" disabled={!ready || busy} onPress={() => { setError(null); setStep("new"); }} />
        </View>
      ) : busy ? (
        <ActivityIndicator size="large" color={c.text} style={styles.busy} />
      ) : (
        <PinPad value={step === "current" ? current : step === "new" ? next : again} onChange={typed} />
      )}

      <Pressable hitSlop={10} disabled={busy} onPress={onClose}>
        <Text style={[styles.link, { color: c.textMuted }]}>Annuler</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, padding: 18, gap: 14, alignItems: "center" },
  title: { fontSize: 18, lineHeight: 24, fontWeight: "800", textAlign: "center" },
  text: { fontSize: 14, lineHeight: 20, fontWeight: "600", textAlign: "center" },
  error: { color: "#EF4444", fontSize: 14, lineHeight: 19, fontWeight: "700", textAlign: "center" },
  form: { alignSelf: "stretch", gap: 12 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, height: 48, fontSize: 16 },
  link: { fontSize: 14, fontWeight: "700", textAlign: "center" },
  busy: { height: 304 },
});
