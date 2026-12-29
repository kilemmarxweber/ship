# Kwetu Shop — Plan final de la mise à jour

## Notifications intelligentes · Alertes de livraison · Boost 2.0 · ShopStreak · Recommandations

Version 1.1 — 2 décembre 2026
Statut : **phases 1 à 3 codées** (socle push, onboarding, suivi de livraison) — migration non appliquée, voir § 16. Phases 4 à 10 à faire.
Source : `docs/SHIPSHOP — MAJOR UPDATE.md` (cahier initial), complété par les alertes de livraison, puis corrigé après audit de `Desktop/ShipShop` (Expo) et `Desktop/shop` (Next.js + Prisma).

Ce plan remplace la version initiale du cahier sur les points marqués **[CORRIGÉ]**. Les annexes PDR (§ 12) et TDR (§ 13) sont rédigées pour être fusionnées dans `docs/PDR.md` et `docs/TDR.md` une fois le plan validé.

---

## 1. Résumé

Le cahier demande de construire un moteur de notifications. L'audit montre que **beaucoup de choses existent déjà** côté serveur : une cloche in-app (`AppNotice`), des alertes WhatsApp/SMS/e-mail sur la livraison (`notifyOrderEvent`, templates `COURIER_ASSIGNED`, `OUT_FOR_DELIVERY`, `COURIER_NEAR_100M`…), un boost produit payé par le portefeuille (`ShopBoost`), des campagnes de marque (`BrandCampaign`), des missions hebdomadaires, des badges, des récompenses et un moteur de recommandations explicable (CIS).

Ce qui **manque vraiment** :

1. **Le push natif.** `expo-notifications` n'est pas installé, aucun jeton d'appareil n'est stocké. Aujourd'hui l'app interroge `/api/conversations` et `/api/inbox/summary` toutes les 25 s, **uniquement quand elle est ouverte**.
2. **Une file d'envoi fiable.** Les notifications partent en « fire and forget » (`void notify…().catch(console.error)`) : pas de retry, pas de déduplication, pas de file de lettres mortes (DLQ), pas d'heures silencieuses.
3. **Les préférences.** Aucune table de préférences, ni globale ni par boutique.
4. **Les alertes de nouveaux messages.** Le destinataire d'un message n'est pas notifié.
5. **Les étapes de livraison intermédiaires.** Il n'y a pas d'événement « le livreur a récupéré le colis », et l'alerte « le livreur approche » se déclenche seulement à 100 m.

La stratégie : **étendre l'existant** (pas de second système), ajouter le push par-dessus les fonctions de notification existantes, et traiter la livraison en premier parce que les données sont déjà là et que c'est l'alerte la plus attendue.

---

## 2. Audit de l'existant (phase 0 — réalisée)

### 2.1 Architecture

```
Kwetu Shop (Expo SDK 58, RN 0.88, Expo Router, TanStack Query, Zustand, SQLite offline)
        |  Authorization: Bearer (Better Auth)
        v
shop (Next.js 16, Prisma 7, Postgres 16)  — VPS, `next start`
        |-- CinetPay (paiements, webhook)
        |-- LiveKit (lives)
        |-- Klambo / Infobip (WhatsApp, SMS), SMTP (e-mail)
        |-- Sanity (contenu)
```

- **Mobile** : `expo-dev-client`, EAS configuré (`projectId` présent dans `app.json`), `expo-updates`, deep links `https://shipshop.klambocore.com/{product,shop,live}` et schéma `shipshop://`.
- **Backend** : 73 migrations Prisma. Aucun Redis, aucun worker, aucune tâche planifiée (pas de cron dans le dépôt). Les traitements asynchrones utilisent `after()` de Next.js.
- **Permissions** : `POST_NOTIFICATIONS` est déjà déclarée dans `app.json` (Android), mais rien ne la demande.

### 2.2 Inventaire par domaine

| Domaine | Ce qui existe | Décision |
| --- | --- | --- |
| Cloche in-app | `AppNotice` (userId, title, body, href, readAt), `GET /api/notices` (30 derniers + commandes en cours synthétisées), `components/inbox/NotificationsSheet.tsx` | **Étendre** : `AppNotice` devient l'historique unique du centre de notifications (catégorie, données, déduplication, suppression). Pas de nouvelle table « Notification ». |
| Alertes externes | `src/lib/messaging/notify.ts` : `notifyOrderEvent`, `notifyCourierJob`, `notifyBuyerProximityInApp`, notifications portefeuille ; `MessageTemplate` ; `NotificationLog` ; `MessagingConfig` (Klambo/Infobip/e-mail) | **Conserver** comme canaux secondaires ; les brancher derrière le nouveau moteur. |
| Outbox | `NotifyOutbox` **lié à `MoneyMovement`** (movementId obligatoire) | **Conserver tel quel** pour le portefeuille. Ne pas le détourner : créer une file générique distincte. |
| Messagerie | `Conversation`, `Message` (readAt, isUrgent, requiresAck), `ShipDeal` + `ShipDealNegotiation` | **Étendre** : émettre des événements à l'envoi d'un message et sur les étapes de négociation. |
| Abonnements | `ShopFollow` (userId, shopId), `UserFollow` (créateurs) | **Étendre** : préférences par boutique dans une table séparée. |
| Produits / prix | `ProductPromo`, `ProductPriceHistory`, stock (`product-stock.ts`) | **Réutiliser** pour baisse de prix, promo, retour en stock. |
| Commandes / livraison | `Order` (status, courierId, etaMinutes, etaAt, courierDistanceKm, `proximityNotifiedAt`), `DeliveryEvent`, `Courier` (lastLat/lastLng), `ShopHandover` + QR, `POST /api/couriers/{id}/location`, `POST /api/courier/jobs/{id}/depart` | **Étendre** : nouvelles étapes (colis récupéré, approche), corrections de sécurité. |
| Boost | `ShopBoost` (produit seulement, packs 1–365 jours, ciblage ville/commune/quartier/avenue, impressions, clics), `POST /api/products/{id}/boost` payé par le portefeuille, utilisé dans le classement `GET /api/products` | **Étendre en Boost 2.0** sur cette même table. |
| Campagnes | `BrandCampaign` (objectif DISCOVERY/ENGAGEMENT/CONVERSION, budget, impressions, clics, conversions, statut), `POST /api/growth/campaigns/{id}/event`, KPI `sponsoredCtr` | **Fusionner conceptuellement** avec Boost 2.0 (même moteur de diffusion et de facturation). |
| Engagement | `UserActivityDay`, `UserMissionProgress` (4 missions hebdo), `AccountBadge`, `RewardGrant`, `DailyChallenge`, classement par interactions, `ShipPointLedger` (vendeurs) | **Étendre en ShopStreak** ; corriger le classement (voir § 3). |
| Recommandations | CIS : `CisConsent`, `CisEvent`, `CisPreference`, `CisRecommendation` (score + raisons), flag de classement | **Réutiliser** : le moteur de règles existe, il manque la diffusion par notification. |
| Sécurité | `LoginSecurity`, `SecurityEvent`, alerte de connexion via `createAppNotice` | **Brancher** sur le push (catégorie Sécurité, non désactivable). |

### 2.3 Problèmes détectés

| # | Problème | Gravité | Où |
| --- | --- | --- | --- |
| P1 | Aucun push : rien n'arrive quand l'app est fermée | Bloquant | Mobile + backend |
| P2 | `POST /api/couriers/{id}/location` : si le livreur n'a pas de `userId`, **n'importe quel utilisateur connecté** peut déplacer sa position et déclencher l'alerte « à 100 m » chez le client | **Sécurité, haute** | `shop/src/app/api/couriers/[id]/location/route.ts` |
| P3 | Notifications « fire and forget » : une erreur réseau Infobip/Klambo = alerte perdue, sans trace exploitable | Haute | `notify.ts` et ses appelants |
| P4 | Aucune alerte de nouveau message pour le destinataire | Haute | `conversations/[id]` |
| P5 | Le départ (`/depart`) passe de `ASSIGNED` à `OUT_FOR_DELIVERY` sans étape « colis récupéré chez le vendeur » | Moyenne | `courier/jobs/[orderId]/depart` |
| P6 | Alerte de proximité uniquement à 100 m : trop tard pour que le client descende | Moyenne | route location |
| P7 | Compteurs `ShopBoost.impressions` / `clicks` : aucune écriture trouvée dans le code. Les statistiques boost sont probablement toujours à zéro | Moyenne (à confirmer) | `products/route.ts` |
| P8 | Le classement `loadLeaderboard` récompense le **nombre d'interactions** : il pousse aux clics répétitifs, à l'inverse de l'objectif | Moyenne | `growth/missions.ts` |
| P9 | Les templates par défaut disent « Chip Shop » au lieu de « Kwetu Shop » | Faible | `messaging/templates.ts`, `MessagingConfig.brandPrefix` |
| P10 | Deep links Android limités à `/product`, `/shop`, `/live` : `/orders`, `/messages` ne s'ouvrent pas depuis un lien https | Moyenne | `app.json` |
| P11 | Pas de fuseau horaire sur `User` (la RDC a deux fuseaux : Kinshasa UTC+1, Lubumbashi UTC+2) | Faible | schéma |
| P12 | Polling de 25 s permanent : coût batterie et données | Faible | `src/inbox.ts` |

---

## 3. Corrections apportées au cahier initial **[CORRIGÉ]**

| Idée du cahier | Problème | Correction retenue |
| --- | --- | --- |
| Push pour `MESSAGE_SENT`, `MESSAGE_READ` | Notifier l'expéditeur de son propre envoi ou d'une lecture = bruit | Ce sont des **événements internes** (synchro des non-lus, accusés de lecture). Seuls `MESSAGE_RECEIVED` et les étapes de négociation déclenchent un push. |
| « FCM + APNs + Expo Push, évaluer » | Trois intégrations à maintenir | **Expo Push Service** pour Android et iOS (EAS déjà en place, un seul format de jeton). Les clés FCM v1 et APNs sont déposées dans EAS, jamais dans le dépôt. Le serveur passe par une interface `PushProvider` pour pouvoir basculer en FCM/APNs direct plus tard. |
| Queue + DLQ + retry (sans précision) | Pas de Redis ni de worker aujourd'hui | **File dans Postgres** (`SELECT … FOR UPDATE SKIP LOCKED`) traitée par un **worker Node séparé** sur le VPS (pm2/systemd). Pas de nouvelle infrastructure. |
| « Considérer livré quand l'API accepte » interdit | Juste, mais il faut un mécanisme | Deux statuts distincts : `ACCEPTED` (ticket Expo) puis `DELIVERED_TO_PROVIDER` / `FAILED` (reçu Expo lu 15 min plus tard), puis `OPENED` (clic dans l'app). Seul `OPENED` prouve que l'utilisateur l'a vue. |
| Boost CPM, CPC, CPA dès le départ | Faible volume, risque de fraude au clic, facturation complexe | **Étape 1** : packs à prix fixe (existants) + budget journalier et rythme de diffusion. **Étape 2** : CPM facturé sur le portefeuille. **CPC/CPA** seulement après détection de fraude (clics dédupliqués par utilisateur et par jour) et attribution de commande fiable. |
| « Boost Notification sponsorisée » | Risque de spam et de contournement des préférences | Envoyée **seulement** aux utilisateurs ayant activé « Promotions sponsorisées », **compte dans la limite quotidienne**, maximum 1 par semaine et par utilisateur, modération obligatoire, mention « Sponsorisé ». |
| Alerte de proximité « plus proche de toi » | 100 m seul est trop tard | Trois paliers : **en route** (départ), **approche** (ETA ≤ 5 min ou ≤ 1 km), **arrivé** (≤ 100 m). Chacun une seule fois par commande. |
| ShopStreak « inspiré de Duolingo » | Les séries punitives créent de l'anxiété, ce que le cahier interdit | Pas de perte brutale : **gel automatique** (2 jours/semaine), série « hebdomadaire » plutôt que quotidienne, aucun message culpabilisant. |
| Missions basées sur actions | La mission « partager 1 produit » et le classement par interactions récompensent le volume | Missions de **découverte qualifiée** (produits distincts vus ≥ 5 s, boutiques différentes, achat confirmé). Classement par **jours actifs distincts**, pas par nombre de clics. |
| Tests A/B (outil complet) | Surdimensionné | Répartition déterministe par hachage de `userId` + table d'affectation. Pas de plateforme externe. |
| Phases 1→11 dans l'ordre | La livraison est la valeur la plus forte et la moins risquée | **Ordre revu** : socle push → livraison → messages → centre et préférences → boutiques suivies → Boost 2.0 → recos → ShopStreak → admin (§ 9). |
| Notifications « app fermée » avec données seules | iOS ne réveille pas l'app de façon fiable pour un message silencieux | Toujours envoyer un titre et un corps visibles. Les mises à jour silencieuses ne servent qu'au badge et à la synchro, sans garantie. |
| Heures silencieuses globales | Une alerte de sécurité ou « livreur arrivé » ne peut pas attendre 7 h | Priorités : **critique** (sécurité, livreur arrivé, paiement) ignore les heures silencieuses ; **haute** (messages, commande) s'envoie sans son ; **normale/basse** (boutiques, promos, recos, streak) est reportée au matin. |

---

## 4. Architecture cible

```
Endpoint métier (message, commande, boost…)
   │  emitEvent({ type, actorId, subjectId, … })      ← 1 ligne, dans la même transaction
   ▼
NotificationEvent (table, outbox transactionnelle)
   │  worker : fan-out des destinataires
   ▼
Règles : préférences · abonnement encore actif · consentement marketing ·
         limite de fréquence · heures silencieuses · déduplication · expiration
   ▼
NotificationJob (1 par destinataire, statut, tentatives, nextAttemptAt)
   ├─► AppNotice (centre in-app, toujours écrit sauf si expiré)
   ├─► Push (Expo Push → FCM / APNs) ─► PushDelivery (ticket, reçu)
   └─► WhatsApp / SMS / e-mail (existant, seulement les événements commande/portefeuille)
   ▼
Retry avec backoff (30 s, 2 min, 10 min, 1 h, 6 h) → DEAD (DLQ) après 5 échecs
```

Principes :

- Les routes métier n'appellent **jamais** directement un fournisseur de push. Elles écrivent un événement.
- L'écriture de l'événement se fait dans la **même transaction** que l'action (pas d'alerte pour une commande annulée par rollback).
- Le worker est idempotent : clé de déduplication unique par destinataire (`dedupeKey`).
- Si le worker tombe, les événements s'accumulent et repartent au redémarrage. Rien n'est perdu.

---

## 5. Modèle de données

Toutes les migrations sont **additives** (nouvelles tables ou colonnes nullables / avec défaut). Aucune migration existante n'est modifiée. Aucune donnée n'est supprimée.

### 5.1 Nouvelles tables

| Table | Rôle | Champs principaux |
| --- | --- | --- |
| `PushDevice` | Jetons d'appareils, multi-appareils | id, userId, expoToken (unique), platform (ios/android), deviceId, appVersion, locale, timezone, permission (granted/denied/provisional), enabled, lastSeenAt, disabledAt, disabledReason |
| `NotificationEvent` | Outbox des événements métier | id, type, actorUserId, payload (Json), dedupeKey (unique), status (PENDING/PROCESSED/DEAD), attempts, createdAt, processedAt |
| `NotificationJob` | Un envoi par destinataire | id, eventId, userId, category, priority, appNoticeId, dedupeKey (unique), status (QUEUED/DEFERRED/SENDING/SENT/SKIPPED/FAILED/DEAD), skipReason, attempts, nextAttemptAt, expiresAt, lastError |
| `PushDelivery` | Suivi par appareil | id, jobId, deviceId, ticketId, status (ACCEPTED/DELIVERED_TO_PROVIDER/FAILED/OPENED), errorCode, receiptCheckedAt, openedAt |
| `NotificationPreference` | Préférences globales (1 ligne par utilisateur) | userId (PK), messages, orders, delivery, followedShops, promotions, sponsored, recommendations, shopStreak (booléens), messagePreview, quietStart, quietEnd, timezone, dailyLimit (défaut 8), marketingConsentAt |
| `ShopNotificationPreference` | Réglages par boutique suivie | userId, shopId, newProducts, promotions, priceDrops, backInStock, events, muted (unique userId+shopId) |
| `BoostCampaign` *(si validé, § 8)* | Boost 2.0 multi-formats | voir § 8.3 |
| `StreakState` | ShopStreak | userId (PK), currentWeeks, bestWeeks, freezesLeft, lastQualifiedDay, updatedAt |
| `ExperimentAssignment` | Tests A/B | userId, experimentKey, variant (unique userId+experimentKey) |

### 5.2 Colonnes ajoutées

| Table existante | Colonnes ajoutées |
| --- | --- |
| `AppNotice` | category, eventType, data (Json : orderId, conversationId…), imageUrl, groupKey, priority, sponsored (bool), campaignId, dedupeKey (unique, nullable), expiresAt, deletedAt |
| `Order` | courierPickedUpAt, approachNotifiedAt (s'ajoute à `proximityNotifiedAt` existant), lastEtaNotifiedMinutes |
| `ShopBoost` | kind (PRODUCT par défaut), status (ACTIVE par défaut), dailyBudgetCents, spentCents, conversions, pausedAt, moderation, campaignId |
| `User` | timezone (défaut `Africa/Kinshasa`) |
| `MsgChannel` (enum) | `push` (pour que `NotificationLog` et les templates couvrent aussi le push) |

Les lignes `ShopBoost` existantes gardent leur comportement grâce aux valeurs par défaut.

---

## 6. Catalogue des événements

Priorité : **C** critique · **H** haute · **N** normale · **B** basse.

| Événement | Destinataire | Catégorie | Prio | Push | Deep link | Clé de déduplication |
| --- | --- | --- | --- | --- | --- | --- |
| `MESSAGE_RECEIVED` | autre partie de la conversation | Messages | H | oui, groupé par conversation | `/messages/{conversationId}` | `msg:{messageId}` |
| `NEGOTIATION_CREATED` | vendeur | Messages | H | oui | `/deal/{id}` | `deal:{id}:created` |
| `NEGOTIATION_COUNTERED` | autre partie | Messages | H | oui | `/deal/{id}` | `deal:{id}:{negotiationId}` |
| `NEGOTIATION_ACCEPTED` / `_REJECTED` | autre partie | Messages | H | oui | `/deal/{id}` | `deal:{id}:{status}` |
| `ORDER_PAID` | acheteur + vendeur | Commandes | H | oui | `/orders/{id}` | `order:{id}:paid` |
| `COURIER_ASSIGNED` | acheteur ; livreur (`COURIER_JOB`) | Livraison | H | oui | `/orders/{id}` ; `/courier` | `order:{id}:assigned:{courierId}` |
| `COURIER_PICKED_UP` **(nouveau)** | acheteur + vendeur | Livraison | H | oui | `/orders/{id}` | `order:{id}:picked` |
| `OUT_FOR_DELIVERY` | acheteur | Livraison | H | oui | `/orders/{id}` | `order:{id}:out` |
| `COURIER_APPROACHING` **(nouveau)** | acheteur | Livraison | H | oui | `/orders/{id}` | `order:{id}:approach` |
| `COURIER_ARRIVED` (= `COURIER_NEAR_100M`) | acheteur | Livraison | **C** | oui, son | `/orders/{id}` | `order:{id}:near` |
| `DELIVERY_DELAYED` **(nouveau)** | acheteur | Livraison | N | oui | `/orders/{id}` | `order:{id}:delay:{palier}` |
| `DELIVERED` / `AWAITING_CONFIRM` | acheteur | Commandes | H | oui | `/orders/{id}` | `order:{id}:delivered` |
| `PICKUP_READY` | acheteur | Commandes | H | oui | `/orders/{id}` | `order:{id}:ready` |
| `DELIVERY_FAILED` | acheteur + vendeur | Livraison | H | oui | `/orders/{id}` | `order:{id}:failed` |
| `PAYMENT_RECEIVED` / `WALLET_*` | concerné | Commandes | H | oui | `/wallet` | réutilise `NotifyOutbox` |
| `SHOP_NEW_PRODUCT` | abonnés de la boutique | Boutiques | N | groupé (max 1/boutique/jour) | `/product/{id}` | `shop:{shopId}:new:{jour}` |
| `SHOP_PROMOTION` | abonnés | Promotions | N | oui | `/product/{id}` | `promo:{promoId}` |
| `PRICE_DROP` | abonnés + utilisateurs ayant liké | Promotions | N | si baisse ≥ 10 % | `/product/{id}` | `price:{productId}:{prix}` |
| `BACK_IN_STOCK` | ayant liké / ajouté au panier | Boutiques | N | oui | `/product/{id}` | `stock:{productId}:{jour}` |
| `SHOP_LIVE_STARTED` | abonnés (existant `live-notify`) | Boutiques | H | oui | `/live/{id}` | `live:{id}` |
| `SPONSORED_PUSH` | ciblés + opt-in sponsorisé | Promotions | B | oui, « Sponsorisé » | selon campagne | `camp:{id}:{userId}` |
| `RECOMMENDATION` | utilisateur avec consentement CIS | Recos | B | max 1/jour | `/product/{id}` | `reco:{userId}:{jour}` |
| `STREAK_REMINDER` | utilisateur ShopStreak actif | ShopStreak | B | max 1/semaine | `/profile` | `streak:{userId}:{semaine}` |
| `SECURITY_LOGIN` / `_PASSWORD` | titulaire du compte | Sécurité | **C** | oui, non désactivable | `/profile` | `sec:{securityEventId}` |

Règles transverses :

- **Jamais** de push à l'auteur de l'action (expéditeur du message, vendeur qui publie).
- Si l'utilisateur ne suit plus la boutique, ou a coupé la catégorie, le job est marqué `SKIPPED` avec la raison.
- Produit supprimé, désactivé ou épuisé au moment de l'envoi → `SKIPPED` (`expired_subject`).
- Une campagne terminée ou suspendue n'envoie plus rien, même si des jobs étaient en file.
- Aperçu des messages : réglable (« Nouveau message de {boutique} » sans contenu si l'aperçu est désactivé).

---

## 7. Alertes de livraison (ajout demandé)

### 7.1 Parcours

```
PAID ─► ASSIGNED ─► [COLIS RÉCUPÉRÉ] ─► OUT_FOR_DELIVERY ─► [APPROCHE] ─► [ARRIVÉ ≤100 m] ─► DELIVERED / AWAITING_CONFIRM
          │              │                     │                  │                │
   « Un livreur    « Le livreur a      « Le livreur est    « Votre livreur   « Votre livreur
    est assigné »   récupéré votre      en route »          arrive dans       est devant chez
                    colis »                                  ~5 min »          vous »
```

### 7.2 Détail des étapes

| Étape | Déclencheur | Existant | À faire |
| --- | --- | --- | --- |
| Livreur assigné | `assign-courier`, `orders/{id}/events` | WhatsApp/SMS/e-mail | + push et `AppNotice` via le moteur |
| **Colis récupéré** | Le livreur **scanne le QR de remise de la boutique** (`ShopHandover`) ou touche « J'ai récupéré le colis » dans l'espace livreur | Rien | Nouvelle route `POST /api/courier/jobs/{orderId}/pickup` → `courierPickedUpAt`, `DeliveryEvent` (statut `FULFILLING`, note « Colis récupéré »), événement `COURIER_PICKED_UP`. Pas de nouvelle valeur dans l'enum `OrderStatus` pour ne pas casser les écrans web. |
| En route | `POST /api/courier/jobs/{orderId}/depart` | Statut + WhatsApp | Si `courierPickedUpAt` est vide, le départ l'enregistre aussi (compatibilité avec les livreurs qui n'utilisent pas encore l'étape). + push |
| **Approche** | MAJ GPS : ETA ≤ 5 min **ou** distance ≤ 1 km | Rien (seulement 100 m) | `approachNotifiedAt`, une seule fois par commande |
| Arrivé | MAJ GPS ≤ 100 m | `proximityNotifiedAt`, `COURIER_NEAR_100M` + `AppNotice` | + push critique avec son |
| **Retard** | ETA recalculé dépasse l'ETA annoncé de ≥ 15 min | Rien | Paliers +15 min, +45 min, maximum 2 alertes |
| Livré / à confirmer | `confirm-receipt`, `confirm-handover` | WhatsApp + `AppNotice` | + push |

Seuils (`APPROACH_ETA_MIN = 5`, `APPROACH_METERS = 1000`, `ARRIVED_METERS = 100`, `DELAY_STEP_MIN = 15`) dans une constante serveur, réglables sans migration.

### 7.3 Corrections obligatoires sur la livraison

1. **P2, sécurité** : `POST /api/couriers/{id}/location` doit exiger que `courier.userId === session.user.id`, ou que l'appelant gère la boutique du livreur. Un livreur sans compte ne peut plus être déplacé par un tiers.
2. Rejeter les positions aberrantes (vitesse implicite > 150 km/h entre deux points, horodatage futur) avant de déclencher une alerte.
3. Limiter les MAJ GPS à 1 toutes les 10 s par livreur (anti-flood, coût DB).
4. Écrire l'événement `COURIER_ARRIVED` dans la même transaction que `proximityNotifiedAt` (aujourd'hui deux `update` séparés hors transaction).

### 7.4 Côté application

- **Livreur** (`components/courier/CourierScreen.tsx`) : bouton « Colis récupéré » (ou scan du QR boutique) avant « Partir ». Envoi de la position pendant que l'écran est ouvert (comportement actuel). La position en arrière-plan (`expo-location` + `expo-task-manager`) est une **phase ultérieure** : elle demande une justification à l'App Store et l'autorisation « Toujours ».
- **Acheteur** (`app/orders/[id].tsx`, `components/orders/ParcelMap.tsx`) : frise des étapes avec heure, carte du livreur pendant `OUT_FOR_DELIVERY`, ETA. Ouverture directe depuis la notification.

---

## 8. Boost 2.0

### 8.1 Principe

Un seul système. `ShopBoost` reste la table des boosts produit et conserve son historique, ses packs et son paiement par portefeuille. `BrandCampaign` reste la table des campagnes de marque gérées par l'admin. Boost 2.0 ajoute **une couche commune de diffusion, de mesure et de facturation** utilisée par les deux.

### 8.2 Formats

| Format | Support | Base existante |
| --- | --- | --- |
| Boost Produit | Fil Pour toi, recherche | `ShopBoost` (inchangé) |
| Boost Boutique | Carte boutique dans Découvrir / Abonnements | `ShopBoost.kind = SHOP` (productId devient nullable) |
| Boost Publication / Catalogue | Plusieurs produits d'une boutique en rotation | `ShopBoost.kind = CATALOG` + liste de produits |
| Boost Promotion | Produit avec `ProductPromo` active, badge promo | `ShopBoost.kind = PROMO` lié à `promoId` |
| Notification sponsorisée | Push + cloche, règles du § 3 | `BrandCampaign.kind = PUSH` |

### 8.3 Ajouts

- **Statuts** : `PENDING_REVIEW → ACTIVE → PAUSED → ACTIVE → ENDED / REJECTED / EXHAUSTED`.
- **Budget** : total + plafond journalier, `spentCents`, arrêt automatique à épuisement, remboursement au prorata du budget non dépensé en cas de rejet ou de suspension par l'admin (écriture dans le grand livre existant).
- **Ciblage** : zones (existant), catégories d'intérêt (`CisPreference` agrégé, jamais au niveau individuel pour le vendeur), abonnés / non-abonnés.
- **Classement** : score = pertinence × qualité, pondéré par l'enchère. Le boost **augmente l'exposition** d'un produit pertinent, il ne remplace pas la pertinence. Plafond : 1 contenu sponsorisé sur 5 dans le fil.
- **Mesure** (corrige P7) : impressions comptées côté serveur quand l'app signale un affichage ≥ 1 s (lot via `POST /api/boosts/events`), clics dédupliqués par utilisateur et par jour, conversions = commande payée dans les 7 jours après un clic.
- **Transparence** : badge « Sponsorisé » partout, « Pourquoi je vois ça ? » (zone, catégorie).
- **Modération** : file admin, règles automatiques (produit actif, KYC valide pour les campagnes push, pas de prix barré trompeur).
- **Interdits** : aucun boost ne peut envoyer une notification à un utilisateur qui a désactivé les promotions sponsorisées, ni dépasser sa limite quotidienne.

### 8.4 Facturation

Phase A : packs fixes actuels + budget journalier (pas de changement de prix pour les vendeurs). Phase B : option CPM débitée chaque jour depuis le portefeuille, avec relevé dans « Mes boosts ». CPC/CPA : décision après 4 semaines de données de la phase B.

---

## 9. Plan de réalisation par phases

Chaque phase se termine par : fichiers créés/modifiés, migrations, API, tests exécutés, problèmes restants, non-régression (`npx tsc --noEmit`, `npx expo lint`, `pnpm typecheck`, `pnpm test:unit`). On ne passe à la suivante qu'après validation.

### Phase 1 — Socle push (Android + iOS)

**Mobile**
- `npx expo install expo-notifications` (+ `expo-device`) après lecture de la doc SDK 58 ; plugin dans `app.json` (icône et couleur de notification Android).
- Canaux Android : `messages`, `livraison`, `commandes`, `boutiques`, `promotions`, `securite` (l'utilisateur peut couper un canal depuis les réglages Android).
- `src/push.ts` : récupération du jeton Expo, enregistrement, renouvellement à chaque lancement, désinscription à la déconnexion.
- Gestion du tap (app ouverte, en arrière-plan, fermée) → `router.push(data.href)` après vérification que la route est connue.
- Badge iOS synchronisé avec le nombre de non-lus.
- Deep links Android : ajouter `/orders`, `/messages`, `/deal` aux `intentFilters`.
- Nouveau build de développement (module natif) : `eas build --profile development`.

**Backend**
- Migration : `PushDevice`, `NotificationEvent`, `NotificationJob`, `PushDelivery`, colonnes `AppNotice`, enum `MsgChannel.push`.
- `POST /api/push/devices` (enregistrer / mettre à jour), `DELETE /api/push/devices/{id}` (déconnexion).
- `src/lib/notify/` : `emitEvent()`, règles, `PushProvider` (Expo), worker `scripts/notify-worker.mts` (pm2), lecture des reçus Expo, désactivation des jetons `DeviceNotRegistered`.
- Route de secours `POST /api/notify/tick` protégée par secret, pour un cron si le worker n'est pas lancé.

**Critères d'acceptation** : un push de test arrive sur Android et iOS, app ouverte, en arrière-plan, fermée et verrouillée ; tap → bon écran ; jeton invalide désactivé ; déconnexion = plus aucun push sur cet appareil.

### Phase 2 — Onboarding de la permission

- Écran `app/onboarding/notifications.tsx` : bénéfices (messages, livraison, boutiques, promotions), bouton « Activer », bouton « Plus tard ».
- La demande native ne part qu'après le tap sur « Activer ». Affichage au premier lancement **après connexion**, puis rappel discret au plus une fois toutes les 14 jours depuis la cloche.
- Refus : explication et bouton vers les réglages système (`Linking.openSettings()`), aucune fonction bloquée.
- Statut envoyé au serveur (`PushDevice.permission`).

**Critères** : refus puis réactivation depuis les réglages détectés au retour dans l'app ; aucun écran bloquant.

### Phase 3 — Alertes de livraison

- Corrections § 7.3 (sécurité d'abord).
- `POST /api/courier/jobs/{orderId}/pickup`, paliers approche/arrivé/retard, migration `Order`.
- Brancher tous les `notifyOrderEvent` existants sur `emitEvent` (les canaux WhatsApp/SMS/e-mail continuent de partir comme avant).
- Écran livreur (étape « Colis récupéré »), frise de suivi côté acheteur.
- Correction de la marque « Chip Shop » → « Kwetu Shop » dans les templates par défaut (les templates personnalisés en base ne sont pas écrasés).

**Critères** : scénario complet assigné → récupéré → en route → approche → arrivé → livré, une seule alerte par étape même si le GPS est envoyé 50 fois ; tentative de MAJ GPS par un autre compte = 403.

### Phase 4 — Messagerie et négociation

- `MESSAGE_RECEIVED` émis à la création du message (pas à l'expéditeur).
- Pas de push si le destinataire a la conversation ouverte : l'app signale la conversation active (`POST /api/conversations/{id}/presence`, TTL 30 s).
- Regroupement : un push par conversation, mis à jour (« 3 nouveaux messages de {boutique} »), via `groupKey` et le `tag` Android / `threadId` iOS.
- Négociation ShipDeal : créée, contre-offre, acceptée, refusée.
- Réduction du polling : 25 s → 60 s quand le push est actif, rafraîchissement immédiat à la réception d'un push.

**Critères** : messages simultanés sans doublon, aperçu masqué si désactivé, compteur de non-lus cohérent entre push, badge et inbox.

### Phase 5 — Centre de notifications et préférences

- `GET /api/notices?category=&cursor=` (pagination), `POST /api/notices/read` (un, plusieurs, tous), `DELETE /api/notices/{id}` (suppression logique). La route actuelle garde son format par défaut pour le site web.
- `NotificationsSheet` évolue vers un écran `app/notifications/index.tsx` avec onglets : Toutes, Messages, Boutiques, Promotions, Recommandations, Commandes, Sécurité.
- `GET/PUT /api/notification-preferences` et `GET/PUT /api/shops/{slug}/notification-preferences`.
- Écran `app/profile/notifications.tsx` : catégories, aperçu, heures silencieuses, limite quotidienne, liste des boutiques suivies avec réglage individuel.

**Critères** : chaque interrupteur empêche réellement l'envoi (vérifié côté serveur par `skipReason`), sécurité non désactivable.

### Phase 6 — Boutiques suivies

- Événements produit : nouveau produit (à l'activation, pas au brouillon), promotion (`ProductPromo` créée), baisse de prix (comparaison avec `ProductPriceHistory`, seuil 10 %), retour en stock, live (existant), événement billetterie.
- Regroupement quotidien : « {boutique} a publié 4 nouveaux articles ».
- Suivre une boutique **ne coche pas** automatiquement les promotions : nouveaux produits et lives activés par défaut, le reste au choix.

**Critères** : désabonné = aucune alerte ; catégorie coupée = aucune alerte ; produit supprimé avant envoi = rien envoyé.

### Phase 7 — Boost 2.0

- Migration `ShopBoost` (colonnes § 5.2), compteurs réels, statuts, budget journalier, pause/reprise, modération.
- `GET /api/boosts` (mes boosts), `PATCH /api/boosts/{id}` (pause/reprise), `POST /api/boosts/events` (impressions/clics en lot), `GET /api/boosts/{id}/stats`.
- Écran vendeur « Mes boosts » : dépense, impressions, clics, conversions, coût par résultat.
- Notification sponsorisée via `BrandCampaign.kind = PUSH`, avec garde-fous § 3.

**Critères** : boost existant inchangé pour le vendeur ; impressions > 0 après affichage réel ; un utilisateur sans opt-in sponsorisé ne reçoit jamais de push sponsorisé, même avec un gros budget.

### Phase 8 — Recommandations par notification

- Réutiliser `CisRecommendation` (score + raisons). Pas de nouveau moteur.
- 1 recommandation par jour au maximum, seulement avec consentement CIS **et** préférence « Recommandations » active.
- Exclusions : produits déjà achetés, masqués (« Pas intéressé »), boutiques bloquées.
- « Pourquoi ? » affiché dans la notification ouverte (raisons CIS existantes).
- Test A/B : avec ou sans reco push, mesure du taux d'ouverture et des désactivations.

### Phase 9 — ShopStreak

- Semaine qualifiée = au moins **3 jours** avec une action réelle : voir ≥ 3 produits distincts (≥ 5 s), suivre une boutique, poser une question à un vendeur, acheter.
- Gel automatique : 2 par mois, sans action de l'utilisateur. Une série interrompue affiche « Nouvelle série » et non « Tu as perdu ».
- Missions hebdomadaires revues : « Découvre 3 boutiques que tu ne suis pas », « Explore 2 catégories nouvelles », « Termine un achat ». Suppression des missions récompensant le volume brut.
- Classement : jours actifs distincts (corrige P8).
- Récompenses : badges (`AccountBadge`), avantages via `RewardGrant` (ex. livraison offerte plafonnée), jamais d'argent pour des clics.
- Désactivable entièrement dans les préférences.

### Phase 10 — Administration et analytics

Dans l'admin existant (`/api/admin/*`, écrans `components/seller/admin/*` et web `shops/admin`) :
- Historique des notifications par utilisateur et par événement, jobs `DEAD` avec relance manuelle.
- Jetons invalides, taux de livraison par plateforme.
- Campagnes et boosts : modération, suspension, budget, abus (taux de masquage > 5 %, garde `adHideMax` existante).
- KPI : taux d'opt-in, d'ouverture par catégorie, de désactivation, délai événement → push, résultats A/B.
- Accès réservé aux rôles owner/admin, vérifié côté serveur, actions journalisées.

### Phase 11 — Tests et mise en production

Voir § 11.

---

## 10. Variables d'environnement (noms seulement)

| Variable | Où | Rôle |
| --- | --- | --- |
| `EXPO_ACCESS_TOKEN` | serveur `shop` | Facultatif. Authentifie les envois vers Expo Push si la sécurité renforcée est activée sur le projet EAS |
| `NOTIFY_WORKER_SECRET` | serveur | Obligatoire (16 caractères minimum). Protège `POST /api/notify/tick` (en-tête `x-notify-secret`) |
| `NOTIFY_PUSH_ENABLED` | serveur | Interrupteur général : `0` = cloche + WhatsApp/SMS seulement, aucun push |
| `NOTIFY_WORKER_BATCH` | serveur | Nombre de jobs pris par tour du worker (défaut 50) |
| `DELIVERY_PROXIMITY_METERS` | serveur | Seuils de proximité, en mètres (défaut `5000,2000,1000,300,100`) |
| `DELIVERY_PROXIMITY_PUSH_METERS` | serveur | Seuils qui déclenchent un push (défaut `1000,100`) ; les autres vont seulement dans la cloche |
| `DELIVERY_NEAR_STAGE_METERS` | serveur | Distance qui fait passer en `NEAR_DESTINATION` (défaut `1000`) |
| `DELIVERY_ARRIVE_MAX_METERS` | serveur | Distance maximale pour que le livreur puisse déclarer « arrivé » (défaut `300`) |
| `DELIVERY_GPS_RETENTION_DAYS` | serveur | Durée de conservation des points GPS (défaut `30`) |

Le fuseau par défaut (`Africa/Kinshasa`) est porté par la préférence de chaque utilisateur, pas par une variable.

Les clés **FCM v1** (compte de service) et **APNs** (.p8) sont déposées dans EAS (`eas credentials`), jamais dans un dépôt ni dans l'application. Aucune nouvelle variable côté mobile : le `projectId` EAS est déjà dans `app.json`. Le fichier `.env` existant n'est pas modifié ; les nouvelles variables sont documentées dans `DEPLOY.md`.

---

## 11. Tests

### 11.1 Automatisés (backend, `pnpm test:unit`)

- Règles : préférences, abonnement, heures silencieuses par fuseau, limite quotidienne, priorités.
- Déduplication : même événement émis 2 fois → 1 job.
- Retry/backoff et passage en DEAD.
- Paliers de livraison : séquence de positions GPS → exactement une alerte par palier.
- Autorisation : MAJ GPS par un tiers → 403 ; préférences d'un autre utilisateur → 403.
- Boost : budget épuisé → arrêt ; push sponsorisé sans opt-in → `SKIPPED`.

### 11.2 Manuels sur appareils réels (Android + iPhone)

| Cas | Android | iOS |
| --- | --- | --- |
| App ouverte / arrière-plan / fermée / téléphone verrouillé | ☐ | ☐ |
| Deux appareils sur le même compte | ☐ | ☐ |
| Jeton renouvelé (réinstallation) | ☐ | ☐ |
| Permission refusée puis activée dans les réglages | ☐ | ☐ |
| Utilisateur déconnecté = plus de push | ☐ | ☐ |
| Connexion instable (mode avion pendant l'envoi) | ☐ | ☐ |
| Messages simultanés, pas de doublon | ☐ | ☐ |
| Parcours livraison complet | ☐ | ☐ |
| Désabonnement d'une boutique | ☐ | ☐ |
| Produit supprimé avant l'envoi | ☐ | ☐ |
| Campagne terminée | ☐ | ☐ |
| Deep link depuis chaque type de notification | ☐ | ☐ |

### 11.3 Charge

Fan-out de 10 000 abonnés (nouveau produit d'une grosse boutique) : envoi par lots de 100 (limite Expo), temps total mesuré, aucun impact sur la latence des routes métier.

### 11.4 Non-régression

Fil Pour toi, panier, checkout CinetPay, portefeuille et `NotifyOutbox`, live, WhatsApp/SMS de livraison, cloche web : inchangés.

---

## 12. Annexe PDR — Interface et parcours (à fusionner dans `docs/PDR.md`)

### 12.1 Notifications

- **Onboarding** : écran plein, illustration, 4 bénéfices avec icônes, bouton principal « Activer les notifications », lien « Plus tard ». Après refus : carte dans la cloche « Notifications désactivées — Ouvrir les réglages ».
- **Cloche** (haut du fil, existante) : pastille = non-lus (messages + notifications). Un tap ouvre le centre de notifications.
- **Centre de notifications** : onglets horizontaux (Toutes, Messages, Boutiques, Promotions, Recos, Commandes, Sécurité) ; ligne = icône ou image, titre, texte sur 2 lignes, heure relative, point vert si non lu ; balayage vers la gauche pour supprimer ; « Tout marquer comme lu » en haut ; badge « Sponsorisé » sur les contenus payés ; pagination infinie.
- **Préférences** : Profil → Notifications. Interrupteurs par catégorie, aperçu des messages, heures silencieuses (début/fin), limite quotidienne (3, 8, 15, illimité), liste des boutiques suivies avec réglage individuel.

### 12.2 Suivi de livraison (acheteur)

Écran commande (`/orders/{id}`) :

1. Frise verticale : Payée → Livreur assigné → **Colis récupéré** → **En route** → **Approche** → Livrée. Chaque étape franchie affiche l'heure, l'étape en cours est animée.
2. Pendant « En route » : carte (`ParcelMap`) avec la position du livreur, ETA en grand (« Arrivée dans ~7 min »), bouton Appeler le livreur.
3. À l'approche : bandeau vert « Votre livreur arrive, préparez-vous ».
4. À l'arrivée : bandeau « Votre livreur est là » et QR de remise mis en avant.

Textes des notifications :

| Étape | Titre | Texte |
| --- | --- | --- |
| Assigné | Livreur assigné | {livreur} va livrer {produit}. |
| Colis récupéré | Colis récupéré | {livreur} a récupéré votre colis chez {boutique}. |
| En route | En route | {livreur} est en route. Arrivée estimée : ~{eta}. |
| Approche | Votre livreur approche | Arrivée dans ~{eta} min. Préparez-vous. |
| Arrivé | Votre livreur est là | {livreur} est à moins de 100 m. |
| Retard | Petit retard | Nouvelle arrivée estimée : ~{eta}. |
| Livré | Colis livré | Confirmez la réception de {produit}. |

### 12.3 Espace livreur

Carte de course : bouton « J'ai récupéré le colis » (ou « Scanner le QR boutique ») tant que le colis n'est pas récupéré, puis « Partir ». Rappel : laisser l'écran ouvert pendant la course pour que le client suive la position.

### 12.4 Vendeur — Mes boosts

Liste des boosts (actif, en pause, terminé, refusé), dépense / budget, impressions, clics, conversions, actions Pause / Reprendre / Prolonger. Création : choix du format, objectif, zone, durée, budget, aperçu avec la mention « Sponsorisé ».

### 12.5 ShopStreak

Carte dans Profil : semaines consécutives, jours qualifiés cette semaine (3 points), gels restants, missions de la semaine, badges. Jamais affichée si l'utilisateur l'a désactivée.

---

## 13. Annexe TDR — Contraintes et critères (à fusionner dans `docs/TDR.md`)

### 13.1 Stack

Ajouts : `expo-notifications`, `expo-device` (installés avec `npx expo install`, versions SDK 58). Plus tard, pour la position livreur en arrière-plan : `expo-task-manager`. Côté serveur : pas de nouveau service ; worker Node lancé par pm2 sur le VPS ; Expo Push Service comme passerelle vers FCM et APNs. **Interdit** : second backend, Redis obligatoire, clés FCM/APNs dans le dépôt ou le binaire.

### 13.2 Contraintes

- Toute notification passe par `emitEvent` ; aucun appel direct au fournisseur depuis une route métier.
- L'identité du destinataire est calculée côté serveur, jamais fournie par le client.
- Une notification n'est « livrée » qu'après lecture du reçu fournisseur ; « vue » seulement après ouverture.
- Les préférences et le consentement marketing sont vérifiés **au moment de l'envoi**, pas seulement à la création.
- Les contenus payés portent la mention « Sponsorisé » dans le fil, la cloche et le push.
- Migrations additives uniquement ; historique `ShopBoost`, `AppNotice`, `NotificationLog`, `NotifyOutbox` conservé.
- Respect des règles Android 13+ (permission `POST_NOTIFICATIONS`) et iOS (demande unique, puis réglages système).

### 13.3 Critères d'acceptation

1. Un acheteur reçoit sur son téléphone, app fermée, les 6 étapes de livraison, chacune une seule fois.
2. Un nouveau message génère un push chez le destinataire en moins de 10 s (p95), jamais chez l'expéditeur.
3. Couper une catégorie ou une boutique arrête immédiatement les envois correspondants.
4. Les heures silencieuses reportent les notifications normales et basses ; les critiques passent.
5. Un jeton invalide est désactivé après le premier reçu `DeviceNotRegistered`.
6. Un boost affiche des impressions, clics et conversions réels ; aucun budget ne permet de contourner les préférences.
7. La route de position livreur refuse tout appel d'un compte non autorisé.
8. Fil, panier, CinetPay, live, portefeuille et alertes WhatsApp/SMS fonctionnent comme avant.

### 13.4 Livrables

Migrations Prisma, `src/lib/notify/*`, worker, routes listées en § 9, module mobile `src/push.ts`, écrans onboarding / centre / préférences / suivi / Mes boosts / ShopStreak, admin, tests, procédure de déploiement (EAS credentials, variables, pm2, build de développement puis production).

---

## 14. Risques et dépendances

| Risque | Effet | Parade |
| --- | --- | --- |
| Clés APNs/FCM non configurées dans EAS | Aucun push en build | Étape 0 de la phase 1, vérifiée avant le code |
| Worker arrêté sur le VPS | Notifications en retard | pm2 avec redémarrage auto, alerte Sentry si la file dépasse 5 min, route `tick` de secours |
| Android des constructeurs (Tecno, Infinix, Xiaomi, très présents en RDC) tue les apps en arrière-plan | Push retardés | Les push FCM « haute priorité » passent quand même ; doc utilisateur pour exclure Kwetu Shop de l'optimisation batterie |
| Position livreur seulement écran ouvert | Paliers « approche » manqués | Rappel au livreur ; phase de localisation en arrière-plan ensuite |
| Fatigue de notification | Désinstallations | Limite quotidienne, regroupement, KPI de désactivation surveillé |
| Fraude aux clics boost | Facturation contestée | Pas de CPC avant détection d'abus |
| Nouvelles dépendances natives | Build de développement obligatoire, plus d'Expo Go | Prévu dans la phase 1 |

---

## 15. Décisions — adoptées par défaut

Le feu vert « exécuter le plan » a été donné sans réponse détaillée : les choix recommandés ci-dessous ont été appliqués. Ils restent modifiables.

1. **Expo Push Service** comme passerelle (recommandé) plutôt que FCM/APNs direct.
2. **Worker pm2** sur le VPS (recommandé) plutôt qu'un cron qui appelle une route.
3. Étape **« Colis récupéré »** : bouton livreur maintenant ; le QR boutique (`ShopHandover`) reste disponible et pourra devenir obligatoire.
4. Seuils de livraison : **5 km / 2 km / 1 km / 300 m / 100 m**, configurables ; push à **1 km** et **100 m**, les autres dans la cloche.
5. Boost : rester en **packs fixes + budget journalier** pour cette version, CPM ensuite.
6. ShopStreak **hebdomadaire** (3 jours actifs/semaine) au lieu d'une série quotidienne.
7. Ordre des phases du § 9 (livraison en phase 3, juste après le socle push).

---

## 16. Avancement — Delivery Tracking Engine (réalisé le 2 décembre 2026)

### 16.1 Étapes et compatibilité

La commande (`Order`) reste l'entité livraison : pas de table `deliveries` en double. Une colonne `deliveryStage` s'ajoute au `status` existant, et l'étape affichée est la plus avancée des deux, si bien que les écrans web et les anciennes routes continuent de fonctionner.

| Étape | Déclenchée par | `status` historique |
| --- | --- | --- |
| `PENDING` | paiement | `PAID` |
| `ASSIGNED` | affectation du livreur | `ASSIGNED` |
| `COURIER_ARRIVING_AT_STORE` | livreur : « Accepter » / « Je suis à la boutique » | inchangé |
| `PICKED_UP` | livreur : « Colis récupéré » | `FULFILLING` |
| `IN_TRANSIT` | livreur : « Démarrer le trajet » | `OUT_FOR_DELIVERY` |
| `NEAR_DESTINATION` | serveur, GPS ≤ 1 km | inchangé |
| `ARRIVED` | livreur + GPS ≤ 300 m (les deux sont exigés) | inchangé |
| `DELIVERED` | livreur, seulement après la remise par QR ou code client | `AWAITING_CONFIRM` puis `DELIVERED` (confirmation acheteur, libère le séquestre) |
| `DELIVERY_FAILED` / `RETURNED` | livreur, avec un motif d'incident | `FAILED` |
| `CANCELLED` | annulation ou remboursement | `CANCELLED` / `REFUNDED` |

Chaque transition est validée côté serveur (`src/lib/delivery/stages.ts`), écrite avec un contrôle de concurrence et historisée dans `DeliveryEvent` (étape précédente, nouvelle étape, position, horodatage).

### 16.2 GPS et proximité

- **Validation des points** : coordonnées hors limites, (0,0), date dans le futur ou trop ancienne, position simulée (mock), vitesse > 200 km/h. Un point rejeté est conservé pour l'audit mais ignoré pour les alertes.
- **Hystérésis** : 10 % du seuil (au minimum la moitié de la précision GPS, au plus 30 % du seuil). Le niveau de proximité ne redescend jamais, et une alerte est réservée par une mise à jour conditionnelle, ce qui donne **une seule alerte par seuil**.
- Si plusieurs seuils sont franchis d'un coup, seul le plus proche est notifié.
- **Retard** : alerte quand l'ETA dépasse la promesse de 15 minutes, 2 alertes au maximum par commande.
- **Côté téléphone du livreur** : suivi en arrière-plan (`expo-location` + `expo-task-manager`). La fréquence s'adapte à l'étape : 15 s vers la boutique, 6 s en route, 3 s à l'approche. Une notification « Course en cours » s'affiche sur Android. Les points sont mis en tampon SQLite hors ligne et le suivi s'arrête automatiquement en fin de course.
- **Honnêteté** : si l'utilisateur refuse la localisation « Toujours », l'app l'affiche (« Position partagée seulement écran ouvert ») au lieu de prétendre à un suivi continu.

### 16.3 Sécurité corrigée

- `POST /api/couriers/{id}/location` (P2) n'accepte plus que le compte du livreur lui-même. Avant, n'importe quel compte connecté pouvait déplacer n'importe quel livreur.
- `GET /api/orders/{id}` n'expose plus les pièces d'identité, l'e-mail ni l'adresse du livreur. L'acheteur ne voit la position que pendant la course.
- `GET /api/orders/{id}/tracking` répond 404 à toute personne qui n'est ni l'acheteur, ni le livreur, ni la boutique, ni un admin. La réponse n'est pas mise en cache (`private, no-store`).
- Le téléphone du livreur n'est visible que pendant la course ; la position disparaît dès la fin du suivi.
- Les liens contenus dans les notifications sont filtrés par une liste blanche dans l'app.
- Les photos de preuve passent par `/api/upload` ; seules les URL produites par notre propre upload sont acceptées.

### 16.4 Fichiers

**Backend (`Desktop/shop`)** :
- **Migration** : `prisma/migrations/20261202120000_delivery_tracking_push_engine`, uniquement des ajouts.
- **Livraison** : `src/lib/delivery/` (`stages`, `gps`, `proximity`, `messages`, `route`, `service`, `tracking`, tests).
- **Notifications** : `src/lib/notify/` (`rules`, `expo`, `engine`, tests).
- **Routes** :
  - `api/push/devices` et `api/push/opened` ;
  - `api/notify/tick` ;
  - `api/courier/jobs/[orderId]/stage` et `.../incident` ;
  - `api/orders/[id]/tracking` ;
  - routes réécrites : `couriers/[id]/location` et `courier/jobs/[orderId]/depart`.
- **Worker** : `scripts/notify-worker.mts`.

**Mobile (`Desktop/ShipShop`)** :
- **Logique** : `src/push.ts`, `src/courier-tracking.ts`, `src/tracking.ts`.
- **Composants** : `components/orders/DeliveryTrackingScreen.tsx`, `TrackingMap.tsx` (carte, trajet vert, recentrage, pincement) et `RiderMarker.tsx` (livreur à moto animé).
- **Écran livreur** : `components/courier/CourierScreen.tsx` réécrit (actions par étape, remise par code + photo, incidents, bandeau GPS).
- **Onboarding** : `app/notifications-onboarding.tsx`.
- **Configuration** : `app.json` (permissions arrière-plan, plugin `expo-notifications`).

**Vérifications** :
- backend : `pnpm test:unit` vert, `tsc` sans erreur, ESLint propre ;
- mobile : `tsc` et ESLint propres sur tous les fichiers modifiés. Les erreurs `tsc` restantes sont antérieures et concernent d'autres fichiers : `ai-app-cloner/`, `ThreadScreen`, `Sheets` et d'autres.

### 16.5 Mise en production — à faire dans cet ordre

1. **Sauvegarder la base** (`pg_dump`), puis `pnpm prisma migrate deploy` sur le VPS. La migration n'a été appliquée sur aucune base.
2. Ajouter `NOTIFY_WORKER_SECRET` (et au besoin les autres variables du § 10) dans l'environnement du serveur, sans toucher au `.env` versionné.
3. Lancer le worker : `pm2 start "pnpm exec tsx scripts/notify-worker.mts" --name shipshop-notify`, puis `pm2 save`.
4. EAS : déposer la clé **FCM v1** (Android) et la clé **APNs** (iOS) avec `eas credentials`.
5. **Construire un nouveau build** (`eas build`) : `expo-notifications`, `expo-task-manager` et la localisation en arrière-plan ne fonctionnent ni dans Expo Go ni dans une mise à jour OTA.
6. **Google Play** : remplir la déclaration « localisation en arrière-plan » (avec une vidéo du flux livreur). **App Store** : justifier le mode `location` en arrière-plan.
7. Tester sur de vrais téléphones Android et iPhone (§ 11.2) avant d'ouvrir à tous les livreurs.

### 16.6 Reste à faire

Phases 4 à 10 : messages et négociation en push, centre de notifications et préférences (écran mobile), boutiques suivies, Boost 2.0, recommandations, ShopStreak, administration.
