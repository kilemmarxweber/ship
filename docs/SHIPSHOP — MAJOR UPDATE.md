# KUETU SHOP — MAJOR UPDATE

# SMART NOTIFICATION ENGINE + BOOST 2.0 + SHOPSTREAK + INTELLIGENT COMMERCE ENGAGEMENT

Tu es un Principal Software Architect, Senior React Native Engineer, Senior Backend Engineer et Product Engineer spécialisé dans les marketplaces commerciales.

Tu dois intervenir directement dans mon projet existant KUETU SHOP.

## CONTEXTE DU PROJET

Kuetu Shop est une application marketplace développée en React Native pour Android et iOS.

Le projet possède déjà des fonctionnalités métier, notamment :

- Comptes utilisateurs.
- Boutiques et vendeurs.
- Abonnements aux boutiques.
- Produits et publications.
- Messagerie et négociation commerciale.
- Commandes et paiements.
- Favoris.
- Un système de boostage existant.

IMPORTANT : il s'agit d'une évolution majeure de l'existant et non d'une reconstruction de l'application.

Tu dois conserver les fonctionnalités, les données, les routes API, les règles métier et les interfaces existantes lorsque cela est possible.

## OBJECTIF PRINCIPAL

Développer un système centralisé de notifications intelligentes, d'alertes commerciales, de fidélisation et de campagnes sponsorisées.

Le système doit fonctionner sur Android et iOS, y compris lorsque l'application est en arrière-plan ou fermée.

Il doit être capable d'envoyer :

- Les notifications de messages.
- Les alertes de négociation.
- Les notifications de commandes et paiements.
- Les nouveautés des boutiques suivies.
- Les alertes de nouveaux produits.
- Les alertes de baisse de prix.
- Les promotions.
- Les campagnes de boutiques boostées.
- Les recommandations personnalisées.
- Les rappels de fidélisation.
- Les alertes de sécurité.

## PHASE 0 — AUDIT OBLIGATOIRE

Avant toute modification du code, effectue un audit complet.

Analyse :

1. Architecture React Native.
2. Utilisation éventuelle d'Expo et configuration EAS.
3. Backend existant.
4. Base de données et ORM.
5. Authentification.
6. Messagerie.
7. Abonnements aux boutiques.
8. Favoris et produits.
9. Commandes et paiements.
10. Système de boost existant.
11. Système de notifications existant, même partiel.
12. Gestion des variables d'environnement.
13. Gestion des permissions Android et iOS.
14. Packages installés.
15. Workers, queues et tâches programmées.

Identifie les composants à conserver, corriger, étendre ou remplacer.

Ne crée pas une nouvelle table, route ou fonctionnalité avant d'avoir vérifié si elle existe déjà.

Produis :

- Un rapport d'audit.
- Une cartographie de l'architecture.
- Une liste des problèmes existants.
- Un plan de migration.
- Un plan de réalisation par phase.
- Les risques et dépendances.

## PHASE 1 — NOTIFICATION INFRASTRUCTURE

Implémente une architecture compatible Android et iOS.

Évaluer et utiliser selon l'architecture existante :

- expo-notifications.
- Firebase Cloud Messaging.
- Apple Push Notification service.
- Expo Push Service si adapté.

Configurer :

- Permissions natives.
- Enregistrement des tokens.
- Gestion multi-appareils.
- Renouvellement des tokens.
- Désactivation des tokens invalides.
- Gestion des utilisateurs déconnectés.
- Gestion des erreurs.
- Notifications en arrière-plan.
- Notifications lorsque l'application est fermée.
- Deep links.

Ne jamais exposer les secrets FCM, APNs ou les clés privées dans l'application mobile.

## PHASE 2 — FIRST LAUNCH PERMISSION ONBOARDING

Créer un écran de bienvenue dédié à l'activation des notifications.

Expliquer les bénéfices :

- Messages.
- Nouveautés des boutiques.
- Promotions.
- Alertes de commandes.
- Offres personnalisées.

Déclencher la demande native après une action explicite de l'utilisateur.

Enregistrer le statut d'autorisation.

En cas de refus :

- Expliquer comment activer les notifications dans les paramètres du système.
- Ne pas contourner les règles Android ou iOS.
- Ne pas bloquer l'accès aux fonctions essentielles.
- Proposer une activation ultérieure.

## PHASE 3 — CENTRAL NOTIFICATION ENGINE

Créer un moteur centralisé basé sur les événements métier.

Il doit gérer :

- Génération des notifications.
- Priorités.
- Templates.
- Déduplication.
- Idempotence.
- Files d'attente.
- Retry avec backoff.
- Dead Letter Queue.
- Expiration.
- Historique.
- Statut de livraison.
- Groupement.
- Limites de fréquence.
- Fuseaux horaires.
- Heures silencieuses.

Ne pas coupler directement chaque endpoint métier à l'envoi push.

## PHASE 4 — MESSAGING NOTIFICATIONS

Intégrer les notifications dans la messagerie existante.

Événements :

- MESSAGE_RECEIVED.
- MESSAGE_SENT.
- MESSAGE_READ.
- MESSAGE_REPLIED.
- NEGOTIATION_CREATED.
- NEGOTIATION_ACCEPTED.
- NEGOTIATION_REJECTED.

Règles :

- Notifications rapides pour les nouveaux messages.
- Aucun push de nouveau message à son propre expéditeur.
- Gestion des conversations ouvertes.
- Groupement des messages.
- Synchronisation des non-lus.
- Aperçu configurable.
- Deep link vers la conversation.
- Respect de la confidentialité.

## PHASE 5 — FOLLOWED STORES NOTIFICATIONS

Développer les alertes des boutiques suivies.

Événements :

- Nouveau produit.
- Nouvelle publication.
- Nouvelle collection.
- Nouvelle promotion.
- Baisse de prix.
- Retour en stock.
- Événement commercial.

Créer des préférences par boutique.

Permettre de suivre une boutique sans nécessairement accepter toutes ses notifications.

Ne pas envoyer une notification si l'utilisateur n'est plus abonné ou a désactivé la catégorie correspondante.

## PHASE 6 — BOOST 2.0

AUDIT OBLIGATOIRE DU SYSTÈME DE BOOST EXISTANT.

Ne pas créer un deuxième système de boost indépendant.

Améliorer le système existant avec :

- Boost Produit.
- Boost Boutique.
- Boost Publication.
- Boost Catalogue.
- Boost Promotion.
- Boost Notification sponsorisée.

Ajouter :

- Objectifs de campagne.
- Segmentation.
- Budget.
- Durée.
- Calendrier.
- CPM.
- CPC.
- CPA si adapté.
- Ciblage géographique.
- Catégories d'intérêt.
- Classement par pertinence.
- Modération.
- Paiement.
- Historique.
- Statistiques.
- Impressions.
- Clics.
- Conversions.
- Facturation.
- Suspension.
- Reprise.
- Expiration.

Chaque publicité doit être identifiée comme sponsorisée.

Le système doit respecter le consentement marketing et les limites de fréquence.

Une boutique ne peut pas acheter le droit de contourner les préférences de notification des utilisateurs.

Préserver les données historiques et les transactions existantes.

## PHASE 7 — SHOPSTREAK / DUOLINGO-INSPIRED ENGAGEMENT

Créer un système de fidélisation facultatif.

Fonctionnalités :

- ShopStreak.
- Objectifs quotidiens.
- Objectifs hebdomadaires.
- Missions.
- Badges.
- Récompenses.
- Historique.
- Progression.
- Rappels personnalisés.

Les missions doivent encourager la découverte réelle du commerce.

Éviter les récompenses basées sur des clics artificiels ou répétitifs.

Ne pas punir les utilisateurs inactifs.

## PHASE 8 — INTELLIGENT RECOMMENDATION ENGINE

Développer un moteur de recommandations progressif.

Utiliser uniquement les données autorisées et nécessaires :

- Boutiques suivies.
- Produits favoris.
- Catégories consultées.
- Interactions.
- Préférences déclarées.
- Historique d'achats lorsque pertinent et autorisé.

Recommander :

- Nouveaux produits.
- Boutiques pertinentes.
- Promotions.
- Collections.
- Produits similaires.

Prévoir :

- Score de pertinence.
- Explication des recommandations.
- Exclusion des contenus rejetés.
- Contrôle de la personnalisation.
- Tests A/B.
- Suivi des performances.

Commencer avec un moteur de règles explicable avant d'introduire du machine learning.

## PHASE 9 — NOTIFICATION CENTER & SETTINGS

Créer ou améliorer le centre de notifications.

Onglets :

- Toutes.
- Messages.
- Boutiques.
- Promotions.
- Recommandations.
- Commandes.
- Sécurité.

Ajouter :

- Badge non lu.
- Filtres.
- Pagination.
- Tout marquer comme lu.
- Suppression.
- Navigation directe.

Créer un écran de préférences :

- Messages.
- Commandes.
- Boutiques suivies.
- Promotions.
- Boost.
- Recommandations.
- ShopStreak.
- Heures silencieuses.
- Limite quotidienne.
- Gestion individuelle des boutiques.

Respecter les autorisations natives et les préférences utilisateur.

## PHASE 10 — ADMINISTRATION ET ANALYTICS

Créer les outils d'administration nécessaires.

Fonctionnalités :

- Historique des notifications.
- Campagnes.
- Segmentation.
- Modération.
- Statistiques.
- Échecs d'envoi.
- Gestion des tokens invalides.
- Gestion des campagnes abusives.
- Suivi du budget boost.
- KPI.
- Tests A/B.

Protéger les fonctionnalités administrateur par des permissions strictes.

## PHASE 11 — TESTS ET VALIDATION

Tester obligatoirement :

- Android.
- iOS.
- App ouverte.
- App en arrière-plan.
- App fermée.
- Téléphone verrouillé.
- Plusieurs appareils.
- Token renouvelé.
- Permission refusée.
- Utilisateur déconnecté.
- Réinstallation.
- Connexion instable.
- Doublons.
- Messages simultanés.
- Campagnes terminées.
- Utilisateur désabonné.
- Produit supprimé ou indisponible.
- Charge importante.

Vérifier les deep links, les permissions, la sécurité et les migrations.

Ne jamais considérer une notification comme livrée uniquement parce que l'API d'envoi a accepté la requête.

## RÈGLES STRICTES DE DÉVELOPPEMENT

1. Travailler dans le projet existant.
2. Respecter l'architecture actuelle.
3. Ne pas supprimer de fonctionnalités métier.
4. Ne pas écraser les migrations existantes.
5. Ne pas supprimer les données historiques.
6. Ne pas modifier les secrets .env.
7. Ne pas créer de doublons de tables ou de routes.
8. Utiliser TypeScript correctement.
9. Réutiliser les composants UI existants.
10. Respecter Android et iOS.
11. Protéger les endpoints.
12. Documenter chaque nouvelle variable d'environnement sans publier sa valeur.
13. Ajouter les tests nécessaires.
14. Corriger les erreurs avant de passer à la phase suivante.

## MODE D'EXÉCUTION

Ne réalise pas une modification massive et non contrôlée.

Travaille par phases validées.

À la fin de chaque phase :

- Présente les fichiers créés et modifiés.
- Présente les migrations.
- Présente les API ajoutées.
- Présente les tests exécutés.
- Signale les problèmes restants.
- Vérifie que les anciennes fonctionnalités fonctionnent toujours.

Ne passe à la phase suivante qu'après avoir vérifié les critères d'acceptation de la phase actuelle.

## LIVRABLE FINAL

Je veux un système Kuetu Shop complet, évolutif, sécurisé, documenté et opérationnel sur Android et iOS.

Le résultat doit comprendre :

- Notification Engine.
- Push Android et iOS.
- Centre de notifications.
- Messagerie avec alertes.
- Alertes des boutiques suivies.
- Boost 2.0.
- ShopStreak.
- Recommandations.
- Gestion des préférences.
- Analytics.
- Administration.
- Tests.
- Documentation.
- Procédure de déploiement.

CRITÈRE FINAL DE RÉUSSITE :

Un utilisateur doit pouvoir recevoir une notification pertinente sur son téléphone lorsque Kuetu Shop détecte un événement qui le concerne, même lorsque l'application est fermée, sous réserve des permissions et conditions de livraison du système.

Un vendeur doit pouvoir promouvoir ses produits et sa boutique grâce à un système Boost mesurable, transparent et respectueux des préférences des acheteurs.

Ne termine pas le travail avec une simple interface visuelle ou des données simulées. Toutes les fonctionnalités annoncées doivent être reliées au backend réel et testées.
