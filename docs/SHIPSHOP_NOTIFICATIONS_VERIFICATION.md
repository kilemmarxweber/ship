# Kuetu Shop — Vérification des alertes et notifications

Date : 2026-12-04 · App : `ShipShop/` (Expo SDK 58) · Serveur : `shop/` (Next.js, Prisma)

## 1. Ce qui ne marchait pas

| # | Constat | Effet pour l'utilisateur |
|---|---|---|
| 1 | Un message du chat ne créait **aucune** notification | App fermée, le vendeur ou l'acheteur n'était jamais prévenu |
| 2 | `createAppNotice` (cloche) n'envoyait pas de push : ShopDeal, offres « Recherché », alertes de sécurité, invitations live, lives des créateurs suivis | Visible seulement en ouvrant l'app |
| 3 | Aucune alerte « Nouvelle commande » au vendeur | Commande payée sans que la boutique le sache |
| 4 | Le serveur envoie `/shops/orders` au vendeur, mais l'app refusait tout lien `/shops/…` | Tap sur la notification : rien ne s'ouvre |
| 5 | `/shops/shipdeals`, `/auth/forgot-password`, `/discover`, `/(tabs)/…` n'existent pas dans l'app | Écran introuvable |
| 6 | La pastille de l'icône comptait les entrées de la cloche, que l'app n'affiche pas | Chiffre bloqué, impossible à faire baisser |
| 7 | App ouverte sur une conversation : bannière + son pour le message qu'on lit déjà | Bruit |
| 8 | Après « Plus tard », plus aucun moyen de réactiver les alertes | Alertes perdues définitivement |
| 9 | Base locale : migration `20261202120000_delivery_tracking_push_engine` **non appliquée** (tables `push_device`, `notification_job`… absentes, colonnes `app_notice` manquantes) | Sans migration, aucun push ne part |

## 2. Corrections

### Serveur (`shop/`)
- `src/lib/notify/message-push.ts` (nouveau) : push à chaque message du chat. L'acheteur est prévenu si la boutique écrit ; sinon, le propriétaire et les collègues invités. Jamais l'expéditeur. Une notification par conversation sur l'appareil, et le dernier message remplace le précédent. Bouton « Répondre ». Un signalement de commande part en **critique**.
  - Branché dans `POST /api/conversations` (1er message), `POST /api/conversations/[id]` et `POST /api/orders/[id]/issues`.
- `src/lib/app-notice.ts` : la cloche passe par le moteur (push + préférences + heures silencieuses + limite du jour). La catégorie est déduite du lien. **Repli** : si la base n'est pas migrée, la cloche est écrite comme avant.
- `src/lib/notify/engine.ts` :
  - option `notice: false` (push sans cloche) ;
  - `categoryId` pour les boutons ;
  - `enqueueNotificationMany` (envoi groupé, sans doublon) ;
  - pastille = conversations non lues, le même chiffre que l'app.
- `src/lib/delivery/service.ts` : `notifyShopNewOrder`. Branché dans les 3 routes de paiement. Idempotent.
- Anti-bruit :
  - pendant un live, seules « Invitation sur scène » et « Demande de monter » envoient un push (le reste : cloche seulement) ;
  - « Livreur à 100 m » et « Confirmer la réception » ne sont plus envoyés deux fois.
- `src/lib/notify/routing.ts` + `routing.test.ts` (ajouté à `pnpm test:unit`).

### App (`ShipShop/`)
- `src/notification-links.ts` (nouveau) : lien → écran de l'app.
  - Alias pour les liens web.
  - Domaine `shipshop.klambocore.com` accepté.
  - Liens externes, `//`, `..` et routes inconnues refusés.
- `src/push.ts` :
  - pas de bannière pour la conversation ouverte ;
  - données rafraîchies dès qu'une notification arrive ;
  - boutons **Répondre** (réponse tapée dans la notification) et **Marquer comme lu** ;
  - pastille de l'icône synchronisée ;
  - réessai si l'app n'est pas encore prête au tap (app fermée) ;
  - notification de test ;
  - accès au réglage batterie Android.
- `index.ts` (nouveau point d'entrée, `package.json` → `"main": "./index.ts"`) : la tâche d'arrière-plan est définie avant tout le reste, comme le demande la doc SDK 58. Sur Android, elle traite « Répondre » et « Marquer comme lu » **app fermée**.
- `ThreadScreen` : la conversation ouverte efface ses notifications de la barre système.
- `(tabs)/_layout` : la pastille de l'icône suit le total non lu.
- `notifications-onboarding` : sur Android, une 2e étape après l'accord :
  - « Autoriser en arrière-plan » (optimisation batterie : Tecno, Infinix, itel, Xiaomi…) ;
  - « Envoyer une notification de test ».
- `NotificationsSheet` : bandeau « Alertes désactivées → Activer » tant que l'autorisation manque.

### Pourquoi pas de service « en écoute » permanent
App fermée, c'est le système (FCM sur Android, APNs sur iOS) qui reçoit la notification et l'affiche, sans faire tourner l'app. Un service maison qui tournerait en continu viderait la batterie et serait tué par Android. Le seul réglage utile est l'exclusion de l'optimisation batterie, proposée à l'utilisateur.

## 3. Simulation sur les données actuelles (base locale, lecture seule)

Volume :
- 512 comptes
- 509 boutiques
- 30 commandes
- 15 conversations
- 34 messages, dont 18 non lus
- 80 entrées de cloche

Rejouées comme si elles arrivaient maintenant :

| Mesure | Résultat |
|---|---|
| Notifications générées | 127 (20 messages, 28 nouvelles commandes, 80 cloche dont 74 lives), 7 destinataires |
| Avant correction | **0 push** pour les messages, les commandes vendeur et la cloche |
| Canaux Android | messages 20 · orders 31 · shops 74 · security 2 |
| Liens | 25 formes testées : **toutes ouvrent un écran existant** ; 4 liens piégés refusés |
| Conversation avec soi-même (14 messages du compte plateforme) | aucun push (correct) |
| Charge utile > 4 Ko (limite Expo) | 0 |
| Lots Expo | 2 lots de 100 ; ×100 de volume = 127 lots, sans changement de code |
| File, réglages par défaut, tout rejoué le même jour | 69 envoyés, 58 retenus par la **limite de 8 / jour** (catégories non prioritaires : lives) |
| Heures silencieuses 22:00–07:00 | 20 reportées au matin ; messages, commandes et sécurité partent quand même |
| Messages coupés par l'utilisateur | 20 messages non envoyés, le reste intact |

Script : `…/scratchpad/notif/simulate.mts`, lancé depuis `shop/` avec `node --import tsx`.

## 4. Vérifications automatiques
- Serveur :
  - `tsc` sans erreur ;
  - ESLint propre, sauf un avertissement antérieur dans `lives/[id]` ;
  - `rules.test.ts` et `routing.test.ts` OK.
- App :
  - ESLint propre ;
  - `tsc` : 42 erreurs, toutes antérieures (même total) ;
  - démarrage web avec le nouveau `index.ts` sans erreur de page ;
  - `/messages`, `/shops/orders`, `/orders`, `/boutique` et `/notifications-onboarding` s'ouvrent.

## 4 bis. Langues (fr / en / pt)

Les nouveautés passent par les systèmes de traduction existants. Aucun système ne s'ajoute.

- **App** : `src/i18n.ts` (`useT()` dans les écrans, `translate()` hors composant).
  - 55 clés, présentes dans les 3 langues.
  - Notifications : canaux Android, boutons « Répondre » / « Marquer comme lu », notification de test. Canaux et boutons sont réenregistrés au changement de langue.
  - Écran d'activation et bandeau « Alertes désactivées ».
  - Animations : favoris, bouton « Ajouter au sac » / « Ajouté », chargements, toasts du sac, fermeture des toasts.
- **Serveur** :
  - `src/lib/i18n/dictionaries.ts` : nouvelle section `push` (nouvelle commande, « Un client », « Nouveau message »).
  - `src/lib/delivery/messages.ts` : les alertes de livraison n'existaient qu'en français ; l'anglais et le portugais sont ajoutés, avec le délai, la distance et le motif d'échec.
  - Le texte suit la langue de **chaque destinataire** (`User.locale`, via `normalizeUserLocale`) : client, vendeur, livreur.
  - Tests : `routing.test.ts` vérifie les 15 alertes × 3 langues, sans variable non remplacée.
- **Pas encore traduit** : les textes de cloche écrits directement par les routes, en français, avant ce travail (ShopDeal, offres « Recherché », sécurité, lives).

## 5. À faire avant la mise en production
1. **Appliquer la migration** sur la base du VPS (sauvegarde `pg_dump` d'abord) : `pnpm prisma migrate deploy`. La base locale a aussi 5 migrations anciennes marquées inachevées : à régler avant.
2. Vérifier `NOTIFY_PUSH_ENABLED` (pas à `0`) et lancer le worker (`scripts/notify-worker.mts`, pm2). Les reçus Expo ne sont lus que par le worker.
3. Clé FCM v1 déposée dans EAS (`eas credentials`), sinon aucun push Android.
4. **Nouveau build** (`eas build`) : nouveau point d'entrée, boutons d'action et tâche d'arrière-plan. Une mise à jour OTA ne suffit pas.

## 6. Tests sur téléphone (build de dev ou EAS)

| # | Scénario | Attendu |
|---|---|---|
| 1 | 1er lancement, connecté | Écran d'explication après 4 s ; Android 13+ : demande système ; puis étape batterie |
| 2 | « Envoyer une notification de test », app fermée | Bannière + son en 3 s ; tap → Messages |
| 3 | A écrit à B, B a l'app **fermée** (balayée) | Notification « A · Boutique » + aperçu ; tap → la conversation |
| 4 | 3 messages de suite | Une seule notification pour la conversation, mise à jour avec le dernier message |
| 5 | « Répondre » dans la notification (Android, app fermée) | Message envoyé sans ouvrir l'app, notification retirée |
| 6 | « Marquer comme lu » | Compteur Messages baisse à la prochaine ouverture |
| 7 | B a la conversation ouverte | Pas de bannière ; message affiché aussitôt |
| 8 | B ouvre la conversation | Ses notifications disparaissent de la barre |
| 9 | Commande payée | Vendeur : « Nouvelle commande » → Commandes boutique |
| 10 | Livraison (livreur assigné, à 1 km, arrivé) | Canal Livraison, priorité max ; tap → suivi de la commande |
| 11 | Pastille de l'icône (lanceur compatible) | = conversations non lues ; 0 après lecture |
| 12 | Autorisation refusée | Bandeau « Alertes désactivées » dans Notifications → réglages |
| 13 | Déconnexion | Plus aucun push sur ce téléphone |
| 14 | Mode avion puis retour | Notifications reçues au retour (durée de vie 24 h, 2 j pour un message) |
