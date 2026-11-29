import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";

import { apiOrigin, authRequest, ApiError } from "@/src/api";

WebBrowser.maybeCompleteAuthSession();

export type SocialProvider = "google" | "facebook" | "tiktok";

const REDIRECT = "shipshop://auth/callback";

function mobileCallbackUrl() {
  return `${apiOrigin()}/auth/mobile-callback`;
}

function tokenFromUrl(url: string): string | null {
  try {
    const parsed = Linking.parse(url);
    const token = parsed.queryParams?.token;
    if (typeof token === "string" && token.length > 8) return token;
    const err = parsed.queryParams?.error;
    if (typeof err === "string" && err) {
      throw new Error(decodeURIComponent(err));
    }
  } catch (cause) {
    if (cause instanceof Error) throw cause;
  }
  // Fallback querystring parse
  const match = /[?&]token=([^&]+)/.exec(url);
  if (match?.[1]) return decodeURIComponent(match[1]);
  const errMatch = /[?&]error=([^&]+)/.exec(url);
  if (errMatch?.[1]) {
    throw new Error(decodeURIComponent(errMatch[1]));
  }
  return null;
}

/**
 * Ouvre le flux Better Auth social dans le navigateur in-app,
 * puis récupère le bearer via deep link shipshop://auth/callback?token=
 */
export async function signInWithSocial(provider: SocialProvider): Promise<{
  token: string;
}> {
  const result = await authRequest("/api/auth/sign-in/social", {
    provider,
    callbackURL: mobileCallbackUrl(),
    disableRedirect: true,
  });

  const url =
    typeof result.data.url === "string"
      ? result.data.url
      : typeof (result.data as { data?: { url?: string } }).data?.url ===
          "string"
        ? (result.data as { data: { url: string } }).data.url
        : null;

  if (!url) {
    const code = String(
      result.data.code ?? result.data.error ?? "",
    ).toLowerCase();
    if (code.includes("account_not_linked") || code.includes("not_linked")) {
      const err = new ApiError(409, "Compte non lié", {
        code: "ACCOUNT_NOT_LINKED",
        provider,
      });
      throw err;
    }
    throw new Error("URL OAuth manquante. Vérifie la config provider.");
  }

  const browser = await WebBrowser.openAuthSessionAsync(url, REDIRECT);
  if (browser.type !== "success" || !browser.url) {
    throw new Error(
      browser.type === "cancel" ? "Connexion annulée" : "Connexion interrompue",
    );
  }

  const token = tokenFromUrl(browser.url);
  if (!token) {
    throw new Error("Jeton de session manquant après OAuth.");
  }
  return { token };
}

/** Lie un provider au compte déjà connecté (session bearer présente). */
export async function linkSocialProvider(provider: SocialProvider): Promise<{
  token?: string | null;
}> {
  const result = await authRequest("/api/auth/link-social", {
    provider,
    callbackURL: mobileCallbackUrl(),
    disableRedirect: true,
  });

  const url =
    typeof result.data.url === "string" ? result.data.url : null;
  if (!url) {
    throw new Error("URL de liaison OAuth manquante.");
  }

  const browser = await WebBrowser.openAuthSessionAsync(url, REDIRECT);
  if (browser.type !== "success" || !browser.url) {
    throw new Error(
      browser.type === "cancel" ? "Liaison annulée" : "Liaison interrompue",
    );
  }

  const token = tokenFromUrl(browser.url);
  return { token };
}

export async function unlinkSocialProvider(provider: SocialProvider) {
  await authRequest("/api/auth/unlink-account", {
    providerId: provider,
  });
}
