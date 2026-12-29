/** Parcours du code PIN : preuve du titulaire, code actuel, nouveau code, confirmation. */
import { useEffect, useState } from "react";
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { CodeCountdown } from "@/components/ui/CodeCountdown";
import { clearCode, noteCodeSent, useCodeCountdown } from "@/src/code-expiry";
import { PIN_LENGTH, PinPad } from "@/components/wallet/PinPad";
import { ShipButton } from "@/components/ui/ShipButton";
import { ApiError } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { useBackLevel } from "@/src/nav/back";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { pinApi, type PinChange, type PinProof, type PinStatus } from "@/src/wallet-pin";

export type PinFlowKind =
  | { type: "create" | "change" | "reset" | "unfreeze" }
  | { type: "device"; id: string; action: "revoke" | "restore" };

/** `pin` : code créé ou changé. `code` : refus qui termine le parcours. */
export type PinFlowEnd = { pin?: string; code?: string };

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
  intro,
  onDone,
  onForgot,
  onClose,
}: {
  flow: PinFlowKind;
  status: PinStatus;
  /** Phrase affichée avant la première consigne. */
  intro?: string;
  onDone: (end: PinFlowEnd) => void;
  /** Code actuel oublié : en recevoir un pour le remplacer. */
  onForgot?: () => void;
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
  useBackLevel(true, onClose, { busy });
  const [wait, setWait] = useState(0);
  const [sentTo, setSentTo] = useState<string | null>(null);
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
      const sent = await pinApi.sendCode(flow.type === "reset" ? "reset" : "create");
      noteCodeSent("pin", sent);
      setCode("");
      setWait(RESEND_S);
      setSentTo(sent.email ?? "ton téléphone");
    } catch (cause) {
      setError(friendlyError(cause, "Envoi impossible, réessaie."));
    } finally {
      setBusy(false);
    }
  }

  /** Mot de passe faux : on s'arrête là, aucun code n'est choisi ni créé. */
  async function leaveProof() {
    setError(null);
    if (needsPassword) {
      setBusy(true);
      try {
        await pinApi.checkPassword(password);
      } catch (cause) {
        return setError(friendlyError(cause, "Vérification impossible, réessaie."));
      } finally {
        setBusy(false);
      }
    }
    Keyboard.dismiss();
    setStep("new");
  }

  async function submit(currentPin: string, pin: string) {
    setBusy(true);
    setError(null);
    const proof: PinProof = {
      ...(needsPassword ? { currentPassword: password } : {}),
      ...(needsCode ? { securityCode: code.trim() } : {}),
    };
    try {
      let changed: PinChange = {};
      if (flow.type === "create") await pinApi.create(pin, proof);
      else if (flow.type === "change") changed = await pinApi.change(currentPin, pin);
      else if (flow.type === "reset") changed = await pinApi.reset(pin, proof);
      else if (flow.type === "device") await pinApi.device(flow.id, flow.action, currentPin);
      else await pinApi.unfreeze(currentPin);
      if (needsCode) clearCode("pin");
      showToast(
        changed.reviewPending
          ? "Demande envoyée : l'équipe Kwetu Shop doit la valider, car tes coordonnées ont changé il y a moins de 48 heures"
          : flow.type === "reset"
          ? "Demande enregistrée : le nouveau code sera actif dans 24 heures"
          : flow.type === "unfreeze"
            ? "Portefeuille dégelé"
            : flow.type === "device"
              ? flow.action === "revoke" ? "Appareil retiré" : "Appareil remis"
              : "Code PIN enregistré",
        "success",
      );
      onDone({ pin: changed.reviewPending || flow.type === "reset" ? undefined : pin || undefined });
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
        onDone({ code: reason || "FAILED" });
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

  const byEmail = status.codeBy !== "phone";
  const prompt =
    step === "proof"
      ? flow.type === "reset"
        ? `Pour te reconnaître, il faut ${needsPassword ? "ton mot de passe et " : ""}un code envoyé ${byEmail ? "par e-mail" : "sur ton téléphone"}. Le nouveau code PIN sera actif dans 24 heures.`
        : needsPassword
          ? "Entre d'abord ton mot de passe Kwetu Shop."
          : `Demande un code ${byEmail ? "par e-mail" : "sur ton téléphone"}, puis entre-le.`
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
      <Text style={[styles.title, { color: c.text }]}>{flow.type !== "device"
          ? TITLES[flow.type]
          : flow.action === "revoke" ? "Retirer cet appareil ?" : "Remettre cet appareil ?"}</Text>
      <Text style={[styles.text, { color: c.textMuted }]}>
        {intro && step === "proof" ? `${intro} ` : ""}
        {prompt}
      </Text>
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
              {sentTo ? (
                <Text accessibilityLiveRegion="polite" style={[styles.text, { color: c.textMuted }]}>
                  Code envoyé à {sentTo}. Pense à regarder les spams.
                </Text>
              ) : null}
              <CodeCountdown codeKey="pin" />
              <ShipButton
                variant="ghost"
                icon="mail"
                label={
                  cooling
                    ? `Renvoyer le code dans ${wait} s`
                    : sentTo
                      ? "Renvoyer le code"
                      : byEmail
                        ? "Recevoir le code par e-mail"
                        : "Recevoir le code"
                }
                disabled={busy || cooling}
                onPress={() => void sendCode()}
              />
            </>
          ) : null}
          <ShipButton label="Continuer" busy={busy} disabled={!ready || busy} onPress={() => void leaveProof()} />
        </View>
      ) : busy ? (
        <ActivityIndicator size="large" color={c.text} style={styles.busy} />
      ) : (
        <PinPad value={step === "current" ? current : step === "new" ? next : again} onChange={typed} />
      )}

      {step === "current" && onForgot && !busy ? (
        <ShipButton variant="ghost" label="Code oublié ? Recevoir un code" onPress={onForgot} />
      ) : null}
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
