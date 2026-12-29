# ShopConnect — Statut fonctionnalités

Mis à jour avec l’implémentation KWETU SHOP 3.0 (dual-repo).

## Opérationnel (dès clés env présentes)

| Fonction | Repo | Notes |
|----------|------|-------|
| Social Login Google / Facebook / TikTok | `shop` Better Auth + mobile AuthSheet | `disableImplicitLinking` actif |
| Deep link `shipshop://auth/callback` | mobile + `/auth/mobile-callback` | Bearer renvoyé à l’app |
| Centre Mes comptes connectés | mobile `profile/shipconnect` | Identité vs commerce séparés |
| Schéma External* / Import* / Sync* | `shop` Prisma | Migration `20261129140000_shipconnect` |
| APIs `/api/shipconnect/*` | `shop` | connections, shops, catalogs, import, sync, media, cron, webhooks |
| Import → Product DRAFT + mapping | `shop` import-engine | Pas de publication auto |
| Sync manuel + cron | `shop` | Field ownership local/remote |
| TikTok Display list media | `shop` connector | Si Login Kit + scopes |

## En attente d’approbation (flags = 0)

| Fonction | Flag | Comportement UI |
|----------|------|-----------------|
| Meta Catalog import | `SHIPCONNECT_META_CATALOG_ENABLED` | `PENDING_APPROVAL` |
| Instagram Business médias | `SHIPCONNECT_INSTAGRAM_BUSINESS_ENABLED` | `PENDING_APPROVAL` / DISABLED |
| TikTok Shop products | `SHIPCONNECT_TIKTOK_SHOP_ENABLED` | `PENDING_APPROVAL` |
| Google Merchant | `SHIPCONNECT_GOOGLE_MERCHANT_ENABLED` | `PENDING_APPROVAL` |

Mettre le flag à `1` **uniquement** après App Review / Partner Center. Aucun scraping.

## Config

Voir [shipconnect-developer-apps.md](./shipconnect-developer-apps.md).
