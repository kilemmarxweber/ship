import { ApiError } from "@/src/api";
import { friendlyError } from "@/src/errors";

/**
 * Erreurs de connexion / inscription : le serveur (Better Auth) répond en
 * anglais avec un code stable, on affiche une phrase qui dit quoi faire.
 */
const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD:
    "Identifiant ou mot de passe incorrect. Compte Google, Facebook ou TikTok ? Utilise son bouton.",
  USER_ALREADY_EXISTS:
    "Un compte existe déjà avec cet identifiant. Connecte-toi avec ton mot de passe.",
  PHONE_TAKEN:
    "Un compte existe déjà avec ce numéro. Connecte-toi avec ton mot de passe.",
  PHONE_INVALID: "Ce numéro n’est pas valide pour le pays choisi.",
  EMAIL_INVALID: "Cette adresse e-mail n’est pas valide.",
  PASSWORD_TOO_SHORT: "Le mot de passe doit contenir au moins 8 caractères.",
  PASSWORD_TOO_LONG: "Ce mot de passe est trop long.",
  ACCOUNT_DISABLED: "Ce compte est désactivé. Contacte le support Kwetu Shop.",
  BIRTHDATE_INVALID: "Cette date de naissance n’est pas valide (JJ/MM/AAAA).",
  AGE_TOO_YOUNG: "Tu ne peux pas encore ouvrir un compte Kwetu Shop.",
};

export function authErrorCode(cause: unknown) {
  const code = cause instanceof ApiError ? cause.body.code : null;
  if (typeof code !== "string") return null;
  if (code.startsWith("USER_ALREADY_EXISTS")) return "USER_ALREADY_EXISTS";
  if (code === "INVALID_EMAIL") return "EMAIL_INVALID";
  return code;
}

/** L'identifiant a déjà un compte : il faut se connecter, pas s'inscrire. */
export function isAccountTaken(cause: unknown) {
  const code = authErrorCode(cause);
  return code === "USER_ALREADY_EXISTS" || code === "PHONE_TAKEN";
}

export function authErrorText(cause: unknown, fallback: string) {
  const known = MESSAGES[authErrorCode(cause) ?? ""];
  if (known) return known;
  return cause instanceof Error ? friendlyError(cause) : fallback;
}
