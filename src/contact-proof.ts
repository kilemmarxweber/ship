import { useCallback, useEffect, useState } from "react";

import { api, ApiError } from "@/src/api";
import { clearCode, noteCodeSent } from "@/src/code-expiry";
import { friendlyError } from "@/src/errors";

/**
 * Changer un numéro ou un e-mail demande une preuve : le mot de passe, ou un
 * code pour les comptes sans mot de passe (Google, TikTok…). Le serveur le
 * signale par un refus `CONTACT_PROOF_*` : le champ n'apparaît qu'à ce moment.
 */
export type ProofMethod = "password" | "code";

/** Attente avant « Renvoyer le code » (le serveur en accepte 5 par 15 min). */
const RESEND_S = 45;

export function useContactProof() {
  const [method, setMethod] = useState<ProofMethod | null>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  /** Un code est parti et n'a pas encore servi. */
  const [sent, setSent] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((left) => left - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function sendCode() {
    setSending(true);
    setError(null);
    try {
      noteCodeSent("contact-change", await api("/api/profile/security-code", { method: "POST" }));
      setSent(true);
      setValue("");
      setWait(RESEND_S);
    } catch (cause) {
      setError(
        cause instanceof Error ? friendlyError(cause) : "Envoi impossible, réessaie.",
      );
    } finally {
      setSending(false);
    }
  }

  /** Vrai si ce refus concerne la preuve : le champ l'affiche, rien d'autre à dire. */
  function refused(cause: unknown) {
    if (!(cause instanceof ApiError)) return false;
    const code = cause.body.code;
    if (typeof code !== "string" || !code.startsWith("CONTACT_PROOF")) return false;
    const asked: ProofMethod = cause.body.method === "code" ? "code" : "password";
    const missing = code === "CONTACT_PROOF_REQUIRED";
    setMethod(asked);
    if (!missing) {
      setError(typeof cause.body.error === "string" ? cause.body.error : cause.message);
    } else if (asked === "code" && !sent) {
      // Compte sans mot de passe : le code part dès qu'il est demandé.
      void sendCode();
    } else {
      // Champ déjà là et laissé vide (à sa première apparition, il suffit).
      setError(
        method === null
          ? null
          : asked === "code"
            ? "Entre le code reçu."
            : "Entre ton mot de passe actuel.",
      );
    }
    return true;
  }

  const reset = useCallback(() => {
    setMethod(null);
    setValue("");
    setError(null);
    setSent(false);
    setWait(0);
  }, []);

  return {
    method,
    value,
    error,
    sending,
    sent,
    wait,
    /** À ajouter au corps de la demande. */
    body:
      !method || !value
        ? {}
        : method === "password"
          ? { currentPassword: value }
          : { securityCode: value.trim() },
    change(next: string) {
      setValue(next);
      setError(null);
    },
    /** Demande acceptée : un code ne sert qu'une fois. */
    accepted() {
      if (method !== "code") return;
      clearCode("contact-change");
      setValue("");
      setSent(false);
    },
    sendCode,
    refused,
    reset,
  };
}

export type ContactProof = ReturnType<typeof useContactProof>;
