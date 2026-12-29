import { api } from "@/src/api";
import type { SocialProvider } from "@/src/social-auth";

/** Connexion Google/Facebook dont l'e-mail a déjà un compte Kwetu Shop. */
export type SocialLinkStatus = {
  provider: Extract<SocialProvider, "google" | "facebook">;
  /** k•••@gmail.com */
  emailHint: string;
  /** Adresse vérifiée des deux côtés : un seul bouton suffit. */
  quick: boolean;
  hasPassword: boolean;
  expiresAt: string;
};

export type SocialLinkProof =
  | { method: "quick" }
  | { method: "code"; code: string }
  | { method: "password"; password: string };

export const PROVIDER_LABEL: Record<SocialProvider, string> = {
  google: "Google",
  facebook: "Facebook",
  tiktok: "TikTok",
};

export function fetchSocialLink(ticket: string) {
  return api<SocialLinkStatus>(
    `/api/account/social-link?ticket=${encodeURIComponent(ticket)}`,
  );
}

export function requestSocialLinkCode(ticket: string) {
  return api<{ sent: boolean; emailHint: string; expiresInSeconds: number }>(
    "/api/account/social-link/request",
    { method: "POST", body: JSON.stringify({ ticket }) },
  );
}

export function confirmSocialLink(ticket: string, proof: SocialLinkProof) {
  return api<{ status: "linked"; provider: string; token: string }>(
    "/api/account/social-link/confirm",
    { method: "POST", body: JSON.stringify({ ticket, ...proof }) },
  );
}
