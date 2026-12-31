/**
 * Rôles par boutique, côté app : même grille que l'API (`src/lib/business/roles.ts`
 * du site). Le serveur décide toujours ; ici on cache seulement les boutons
 * qu'un rôle ne peut pas utiliser.
 */

export const SHOP_ROLES = [
  "ADMIN",
  "MANAGER",
  "PRODUCT_MANAGER",
  "STOCK_MANAGER",
  "ORDER_MANAGER",
  "VIEWER",
] as const;
export type ShopRole = (typeof SHOP_ROLES)[number];
/** OWNER = propriétaire, PLATFORM = équipe Kwetu Shop. */
export type ShopActorRole = ShopRole | "OWNER" | "PLATFORM";

export type ShopPermission =
  | "owner"
  | "team.manage"
  | "catalog.read"
  | "catalog.write"
  | "stock.write"
  | "promo.manage"
  | "orders.read"
  | "orders.manage"
  | "orders.cancel"
  | "sales.read";

export const ROLE_LABELS: Record<ShopActorRole, string> = {
  OWNER: "Propriétaire",
  PLATFORM: "Équipe Kwetu Shop",
  ADMIN: "Administrateur",
  MANAGER: "Responsable commercial",
  PRODUCT_MANAGER: "Gestionnaire du catalogue",
  STOCK_MANAGER: "Gestionnaire des stocks",
  ORDER_MANAGER: "Gestionnaire des commandes",
  VIEWER: "Consultation",
};

/** Une phrase par rôle : ce que la personne pourra faire. */
export const ROLE_HINTS: Record<ShopRole, string> = {
  ADMIN: "Tout, sauf l’argent et les réglages. Invite aussi l’équipe.",
  MANAGER: "Articles, stock, promos, commandes et ventes.",
  PRODUCT_MANAGER: "Publie et modifie les articles, change le stock.",
  STOCK_MANAGER: "Change seulement le stock des articles.",
  ORDER_MANAGER: "Prépare et suit les commandes, sans voir les commissions.",
  VIEWER: "Voit les articles, les commandes et les ventes, sans rien changer.",
};

/** Ce que le serveur renvoie avec `/api/shops?mine=1&team=1`. */
export type ShopTeamAccess = {
  myRole?: ShopActorRole;
  permissions?: ShopPermission[];
};

/** Sans rôle renvoyé (ancien serveur) : la boutique est au compte, tout est permis. */
export function shopCan(shop: ShopTeamAccess | null | undefined, permission: ShopPermission) {
  if (!shop?.myRole || shop.myRole === "OWNER" || shop.myRole === "PLATFORM") return true;
  return Boolean(shop.permissions?.includes(permission));
}

/** Boutique où le compte est équipier (pas propriétaire). */
export function isTeamShop(shop: ShopTeamAccess | null | undefined) {
  return Boolean(shop?.myRole && shop.myRole !== "OWNER" && shop.myRole !== "PLATFORM");
}

/** Rôles qu'un compte peut donner : l'administrateur ne nomme pas d'administrateur. */
export function assignableRoles(actor: ShopActorRole | null | undefined): ShopRole[] {
  if (actor === "OWNER" || actor === "PLATFORM") return [...SHOP_ROLES];
  if (actor === "ADMIN") return SHOP_ROLES.filter((role) => role !== "ADMIN");
  return [];
}
