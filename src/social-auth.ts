import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";

import { apiOrigin, authRequest, ApiError } from "@/src/api";
import { errorText, UserFacingError } from "@/src/errors";

WebBrowser.maybeCompleteAuthSession();

export type SocialProvider = "google" | "facebook" | "tiktok";

const REDIRECT = "shipshop://auth/callback";

function mobileCallbackUrl(mode?: "link") {
  // Sous /api/ : hors de la page anti-bot (Anubis) qui bloquait le retour.
  return `${apiOrigin()}/api/mobile-auth/callback${mode ? `?mode=${mode}` : ""}`;
}

/** Ticket « Relier à ton compte » renvoyé avec account_not_linked. */
export type SocialLinkTicket = {
  ticket: string;
  provider: Extract<SocialProvider, "google" | "facebook">;
};

/**
 * Code d'erreur OAuth (access_denied, account_not_linked, invalid_client…)
 * → erreur lisible. Le code brut reste dans `rawMessage` pour le debug.
 */
function oauthError(raw: string, link?: SocialLinkTicket | null): Error {
  const code = decodeURIComponent(raw);
  if (/account_not_linked|not_linked/i.test(code)) {
    return new ApiError(409, errorText("socialLogin"), {
      code: "ACCOUNT_NOT_LINKED",
      rawMessage: code,
      ...(link ? { link: link.ticket, provider: link.provider } : {}),
    });
  }
  if (/access_denied|cancel/i.test(code)) {
    return new UserFacingError("cancelled", code);
  }
  return new UserFacingError("socialLogin", code);
}

function linkTicketFrom(params: Record<string, unknown> | null | undefined) {
  const ticket = params?.link;
  const provider = params?.provider;
  if (
    typeof ticket === "string" &&
    /^[A-Za-z0-9_-]{20,64}$/.test(ticket) &&
    (provider === "google" || provider === "facebook")
  ) {
    return { ticket, provider } satisfies SocialLinkTicket;
  }
  return null;
}

function tokenFromUrl(url: string): string | null {
  let oauthErr: Error | null = null;
  try {
    const parsed = Linking.parse(url);
    const token = parsed.queryParams?.token;
    if (typeof token === "string" && token.length > 8) return token;
    const err = parsed.queryParams?.error;
    if (typeof err === "string" && err) {
      oauthErr = oauthError(err, linkTicketFrom(parsed.queryParams));
    }
  } catch {
    // URL illisible : on tente le parse manuel ci-dessous.
  }
  if (oauthErr) throw oauthErr;
  // Fallback querystring parse
  const match = /[?&]token=([^&]+)/.exec(url);
  if (match?.[1]) return decodeURIComponent(match[1]);
  const errMatch = /[?&]error=([^&]+)/.exec(url);
  if (errMatch?.[1]) throw oauthError(errMatch[1]);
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
    // Sans lui, un refus (compte déjà inscrit…) reste sur une page d'erreur
    // du navigateur au lieu de revenir dans l'app.
    errorCallbackURL: mobileCallbackUrl(),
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
      const err = new ApiError(409, errorText("socialLogin"), {
        code: "ACCOUNT_NOT_LINKED",
        provider,
      });
      throw err;
    }
    // Provider non configuré côté serveur (clé manquante…).
    throw new UserFacingError("socialLogin", `no OAuth url for ${provider}`);
  }

  const browser = await WebBrowser.openAuthSessionAsync(url, REDIRECT);
  if (browser.type !== "success" || !browser.url) {
    throw new UserFacingError(
      browser.type === "cancel" || browser.type === "dismiss"
        ? "cancelled"
        : "socialLogin",
      `auth session: ${browser.type}`,
    );
  }

  const token = tokenFromUrl(browser.url);
  if (!token) {
    throw new UserFacingError("socialLogin", "no token after OAuth");
  }
  return { token };
}

/** Lie un provider au compte déjà connecté (session bearer présente). */
export async function linkSocialProvider(provider: SocialProvider): Promise<{
  token?: string | null;
}> {
  const result = await authRequest("/api/auth/link-social", {
    provider,
    // mode=link : le pont confirme sans relire une session du navigateur
    // (qui pourrait être celle d'un autre compte).
    callbackURL: mobileCallbackUrl("link"),
    errorCallbackURL: mobileCallbackUrl("link"),
    disableRedirect: true,
  });

  const url =
    typeof result.data.url === "string" ? result.data.url : null;
  if (!url) {
    throw new UserFacingError("socialLogin", `no link url for ${provider}`);
  }

  const browser = await WebBrowser.openAuthSessionAsync(url, REDIRECT);
  if (browser.type !== "success" || !browser.url) {
    throw new UserFacingError(
      browser.type === "cancel" || browser.type === "dismiss"
        ? "cancelled"
        : "socialLogin",
      `link session: ${browser.type}`,
    );
  }

  if (/[?&]linked=1(?:&|$)/.test(browser.url)) return { token: null };
  const token = tokenFromUrl(browser.url);
  return { token };
}
