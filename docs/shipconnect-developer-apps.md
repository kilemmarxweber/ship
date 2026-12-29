# ShopConnect — Configuration des applications développeur

Guide pour brancher Google, TikTok Login Kit et Meta (Facebook) sur Kwetu Shop.
Les secrets restent **uniquement** dans le backend `shop` (`.env`). Jamais dans l’app Expo.

## Architecture

| Couche                   | Rôle                                                          |
| ------------------------ | ------------------------------------------------------------- |
| Mobile Expo (`Kwetu Shop`) | Boutons social, deep link `shipshop://auth/callback`          |
| Backend Next.js (`shop`) | Better Auth OAuth, tokens chiffrés, APIs `/api/shipconnect/*` |
| Prod API                 | `https://shipshop.klambocore.com`                             |

**Login social ≠ commerce.** Google Login n’ouvre pas Merchant Center. TikTok Login Kit n’ouvre pas TikTok Shop. Facebook Login n’ouvre pas les catalogues Meta Business.

## Redirect URIs (Better Auth)

Pour chaque provider, enregistrer :

```
https://shipshop.klambocore.com/api/auth/callback/google
https://shipshop.klambocore.com/api/auth/callback/facebook
https://shipshop.klambocore.com/api/auth/callback/tiktok
```

Local (Google / Facebook) :

```
http://localhost:3000/api/auth/callback/google
http://localhost:3000/api/auth/callback/facebook
```

TikTok local : `http://localhost:3000/api/auth/callback/tiktok` est traité comme
**Login Kit Desktop** (PKCE hex auto côté shop). Enregistrer l’URI exacte
(port inclus) dans le portail + Target Users sandbox. Pour le mode Web TikTok,
utiliser une URI **HTTPS** (ngrok ou prod) via `TIKTOK_REDIRECT_URI`.

Callback mobile (pont deep link) :

```
https://shipshop.klambocore.com/auth/mobile-callback
http://localhost:3000/auth/mobile-callback
```

Deep link app : `shipshop://auth/callback`

## Google Cloud Console

1. Créer un projet OAuth consent screen.
2. Créer des Client IDs :
   - **Web** (client secret requis pour le code flow serveur)
   - **iOS** (`com.kilemmarxweber.ShipShop` ou bundle réel)
   - **Android** (package `com.kilemmarxweber.ShipShop` + SHA-256)
3. Variables `shop/.env` :

```env
GOOGLE_CLIENT_ID=....apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=...
GOOGLE_IOS_CLIENT_ID=
GOOGLE_ANDROID_CLIENT_ID=
```

Scopes login : `openid`, `email`, `profile`.

Scopes Merchant Center (commerce, distinct) : à configurer seulement quand l’intégration Merchant est activée.

## Meta for Developers

1. Créer une app type Business / Consumer selon le besoin.
2. Ajouter **Facebook Login**.
3. Valid OAuth Redirect URIs : callbacks Better Auth ci-dessus.
4. Variables :

```env
FACEBOOK_CLIENT_ID=
FACEBOOK_CLIENT_SECRET=
```

Permissions login : `public_profile`, `email`.

Permissions commerce (App Review requis) :

- `pages_show_list`, `pages_read_engagement`
- `catalog_management` / `business_management` selon le produit Meta
- Instagram Business : `instagram_basic`, `instagram_manage_insights` (si demandés)

Sans App Review : le centre ShopConnect affiche `PENDING_APPROVAL` pour Meta Catalog / Instagram Business — **aucun appel API catalogue**.

```env
SHIPCONNECT_META_CATALOG_ENABLED=0
SHIPCONNECT_INSTAGRAM_BUSINESS_ENABLED=0
```

Mettre à `1` uniquement après approbation.

## TikTok Developer Portal (Login Kit)

1. Créer une app Login Kit.
2. Redirect URI = callback Better Auth TikTok (exact match, port inclus).
3. Sandbox → Target Users : ajouter le compte TikTok de test.
4. Variables :

```env
TIKTOK_CLIENT_KEY=
TIKTOK_CLIENT_SECRET=
# Optionnel Web HTTPS (ngrok / prod) :
# TIKTOK_REDIRECT_URI=https://xxxx.ngrok-free.app/api/auth/callback/tiktok
```

Si TikTok renvoie `error_type=code_challenge` sur localhost : le shop injecte
déjà le PKCE hex (Desktop). Vérifier aussi que le `redirect_uri` de la requête
correspond à celui enregistré (ex. `:3000` vs `:3011`).

Scopes login / Display : profil et vidéos selon l’app TikTok (ex. `user.info.basic`, `video.list` si autorisés).

## TikTok Shop Partner Center (commerce — distinct)

1. Demander l’accès Partner / Seller API pour le marché cible.
2. Ne pas réutiliser les credentials Login Kit.
3. Variables (quand approuvé) :

```env
TIKTOK_SHOP_APP_KEY=
TIKTOK_SHOP_APP_SECRET=
SHIPCONNECT_TIKTOK_SHOP_ENABLED=0
```

Sans Partner approval : statut `PENDING_APPROVAL`, pas d’appel Shop API.

## Google Merchant Center (plus tard)

Indépendant de Google Login.

```env
GOOGLE_MERCHANT_CLIENT_ID=
GOOGLE_MERCHANT_CLIENT_SECRET=
SHIPCONNECT_GOOGLE_MERCHANT_ENABLED=0
```

## Cron sync

```env
SHIPCONNECT_CRON_SECRET=long-random-secret
```

Appeler `POST /api/shipconnect/cron` avec header `x-shipconnect-cron-secret`.

## Checklist go-live Social Login

- [ ] Client IDs / secrets renseignés dans `shop/.env` prod
- [ ] Redirect URIs prod enregistrés chez chaque provider
- [ ] `BETTER_AUTH_URL` / `NEXT_PUBLIC_APP_URL` = URL publique
- [ ] `BETTER_AUTH_TRUSTED_ORIGINS` inclut le domaine + `shipshop://`
- [ ] Test connexion Google / Facebook / TikTok sur device
- [ ] Test liaison compte existant (pas de doublon)
- [ ] Test déconnexion provider

## Statut fonctionnalités

| Fonctionnalité        | Prérequis        | Flag                                       |
| --------------------- | ---------------- | ------------------------------------------ |
| Google Login          | Client OAuth     | toujours si keys présentes                 |
| Facebook Login        | App Meta + Login | keys présentes                             |
| TikTok Login          | Login Kit        | keys présentes                             |
| TikTok Display vidéos | scopes Display   | keys + scopes                              |
| Meta Catalog import   | App Review       | `SHIPCONNECT_META_CATALOG_ENABLED=1`       |
| Instagram Business    | App Review       | `SHIPCONNECT_INSTAGRAM_BUSINESS_ENABLED=1` |
| TikTok Shop import    | Partner Center   | `SHIPCONNECT_TIKTOK_SHOP_ENABLED=1`        |
| Google Merchant       | Merchant API     | `SHIPCONNECT_GOOGLE_MERCHANT_ENABLED=1`    |
