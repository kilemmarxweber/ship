import { api, ApiError } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { kvGet, kvSet } from "@/src/offline/db";

/** Réponse de GET /api/profile (champs utiles ici). */
export type ProfilePayload = {
  user?: { id?: string; name?: string; email?: string; image?: string | null };
  /** Compte ouvert sans vrai e-mail (TikTok, Facebook…) : proposer de le relier. */
  needsEmail?: boolean;
  /** Date de naissance à demander d'abord (BirthDateHost). */
  needsBirthDate?: boolean;
  /** Réseau qui a ouvert ce compte sans e-mail. */
  claimProvider?: string | null;
};

const CLAIM_LABEL: Record<string, string> = {
  tiktok: "TikTok",
  facebook: "Facebook",
  google: "Google",
};

/** « TikTok », « Facebook »… ; null si le réseau est inconnu. */
export function claimProviderLabel(provider?: string | null) {
  return (provider && CLAIM_LABEL[provider]) || null;
}

export type EmailClaimResult =
  | { status: "updated"; email: string }
  | { status: "review"; email: string; message: string }
  | { status: "merged"; email: string; token: string };

/** `proof` : mot de passe ou code, quand le serveur l'a demandé (useContactProof). */
export function requestEmailClaim(email: string, proof: object = {}) {
  return api<{ sent: boolean; expiresInMinutes?: number }>(
    "/api/account/email-claim/request",
    { method: "POST", body: JSON.stringify({ email, ...proof }) },
  );
}

export function confirmEmailClaim(code: string) {
  return api<EmailClaimResult>("/api/account/email-claim/confirm", {
    method: "POST",
    body: JSON.stringify({ code }),
  });
}

/** Message précis du serveur (code expiré, compte déjà utilisé…). */
export function claimErrorText(cause: unknown, fallback: string) {
  if (cause instanceof ApiError && typeof cause.body.error === "string") {
    return cause.body.error;
  }
  return cause instanceof Error ? friendlyError(cause) : fallback;
}

const SNOOZE_KEY = "emailClaimSnoozeUntil";
const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;

/** « Plus tard » : on ne redemande pas avant 3 jours. */
export function snoozeEmailClaim() {
  kvSet(SNOOZE_KEY, String(Date.now() + SNOOZE_MS));
}

export function emailClaimSnoozed() {
  const until = Number(kvGet(SNOOZE_KEY) ?? "0");
  return Number.isFinite(until) && until > Date.now();
}
