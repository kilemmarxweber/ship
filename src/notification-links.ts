/**
 * Lien d'une notification → écran de l'app (fonction pure, testée).
 *
 * Le serveur partage ses liens avec le site web : certains n'existent pas
 * tels quels dans l'app (`/discover`, `/auth/…`) ou
 * portent le groupe `(tabs)`. Tout lien inconnu ou externe est refusé
 * (pas de navigation arbitraire depuis une notification).
 */

const ALLOWED_PREFIXES = [
  "/orders",
  "/courier",
  "/partner",
  "/messages",
  "/product",
  "/shop",
  "/shops",
  "/live",
  "/wallet",
  "/profile",
  "/deal",
  "/events",
  "/tickets",
  "/wanted",
  "/kyc",
  "/community",
  "/seller",
  "/boutique",
  "/cart",
  "/publish",
];

/** Liens web sans équivalent direct → écran de l'app le plus proche. */
const ALIASES: Record<string, string> = {
  "/discover": "/boutique",
  "/auth/forgot-password": "/profile",
  "/notifications": "/",
  "/": "/",
};

export type NotificationData = Record<string, unknown> | null | undefined;

function str(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/**
 * La notification est-elle pour le compte connecté ? Sans l'une des deux
 * informations (ancienne notification, compte pas encore connu) on laisse
 * passer : le serveur refuse de toute façon les données d'un autre compte.
 */
export function belongsToAccount(data: NotificationData, accountId: string | null) {
  const recipient = str(data?.userId);
  return !recipient || !accountId || recipient === accountId;
}

/** Retourne la route de l'app à ouvrir, ou null si le lien est refusé. */
export function resolveNotificationHref(data: NotificationData): string | null {
  const conversationId = str(data?.conversationId);
  const raw = str(data?.href) ?? str(data?.url);

  // Un message ouvre toujours sa conversation, même si le lien manque.
  if (conversationId && (!raw || raw.startsWith("/messages") || raw.startsWith("/shops/shipdeals"))) {
    return /^[\w-]{4,64}$/.test(conversationId) ? `/messages/${conversationId}` : "/messages";
  }
  if (!raw) {
    const orderId = str(data?.orderId);
    return orderId && /^[\w-]{4,64}$/.test(orderId) ? `/orders/${orderId}` : null;
  }

  let href = raw.trim();
  // Lien absolu vers notre propre domaine → chemin.
  const own = /^https:\/\/shipshop\.klambocore\.com(\/.*)?$/i.exec(href);
  if (own) href = own[1] || "/";
  if (!href.startsWith("/") || href.startsWith("//") || href.includes("\\")) return null;
  if (href.includes("..")) return null;

  href = href.replace(/^\/\(tabs\)(?=\/|$)/, "") || "/";
  const [path, query] = href.split("?");
  const clean = path.length > 1 ? path.replace(/\/+$/, "") : path;

  const aliased = ALIASES[clean];
  if (aliased) return aliased;

  const ok = ALLOWED_PREFIXES.some((p) => clean === p || clean.startsWith(`${p}/`));
  if (!ok) return null;
  return query ? `${clean}?${query}` : clean;
}
