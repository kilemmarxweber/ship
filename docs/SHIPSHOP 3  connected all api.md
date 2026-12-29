# KWETU SHOP 3.0 — MODULE SHIPCONNECT

## Connexion sociale, liaison des comptes et importation des boutiques externes

### OBJECTIF

Développer un module SHIPCONNECT dans le projet existant Kwetu Shop.

Ce module doit permettre aux utilisateurs de connecter leurs comptes Google, TikTok et Facebook, puis aux vendeurs d'importer leurs produits et contenus professionnels depuis les plateformes externes lorsqu'une API officielle autorise cet accès.

Ne pas reconstruire le projet. Examiner et réutiliser l'architecture existante.

# MODULE 1 — SOCIAL LOGIN

Implémenter :

- Connexion avec Google via OpenID Connect.
- Connexion avec TikTok via Login Kit.
- Connexion avec Facebook via Facebook Login.
- Inscription simplifiée.
- Liaison de plusieurs identités sociales à un seul compte Kwetu Shop.
- Déconnexion d'un fournisseur.
- Gestion des comptes déjà existants.
- Gestion des erreurs OAuth.
- Gestion des sessions.

RÈGLE :
Ne jamais créer deux comptes Kwetu Shop automatiquement lorsqu'un utilisateur possède déjà un compte.

Si une identité sociale correspond à un compte existant, proposer une liaison sécurisée après vérification de la propriété du compte.

Ne jamais fusionner deux comptes uniquement parce que leurs adresses e-mail sont identiques sans procédure de vérification.

# MODULE 2 — CENTRE SHIPCONNECT

Créer une interface dans les paramètres du compte vendeur :

« Mes comptes connectés »

Afficher :

- Google.
- TikTok.
- TikTok Shop.
- Facebook.
- Facebook Business.
- Instagram Business.

Pour chaque connexion afficher :

- Statut.
- Nom du compte externe.
- Identifiant externe.
- Date de connexion.
- Autorisations accordées.
- Dernière synchronisation.
- Bouton connecter.
- Bouton synchroniser.
- Bouton déconnecter.

Distinguer clairement les comptes personnels des comptes professionnels.

# MODULE 3 — TIKTOK

Intégrer TikTok Login Kit et Display API pour les profils et vidéos autorisés.

Prévoir :

- Récupération du profil.
- Récupération des vidéos publiques autorisées.
- Métadonnées des vidéos.
- Importation des informations autorisées.
- Association des vidéos à un profil Kwetu Shop.
- Possibilité de sélectionner les vidéos à afficher.

Créer un connecteur TikTok Shop Partner API distinct.

Pour les vendeurs TikTok Shop :

- Autorisation de leur Seller Center.
- Identification de la boutique.
- Récupération des boutiques autorisées.
- Recherche et importation des produits.
- Récupération des SKU.
- Images.
- Descriptions.
- Prix.
- Variantes.
- Stocks et informations disponibles.
- Gestion de la pagination.
- Synchronisation des produits.

Ne pas confondre les vidéos TikTok ordinaires avec les produits du catalogue TikTok Shop.

Ne pas supposer que TikTok Login Kit autorise l'accès aux produits d'une boutique.

Vérifier les conditions d'accès, les scopes et l'approbation de l'application TikTok Shop Partner Center.

# MODULE 4 — FACEBOOK ET META BUSINESS

Intégrer Facebook Login et Meta Graph API.

Permettre au vendeur de :

- Sélectionner ses Pages professionnelles autorisées.
- Identifier ses Business Assets.
- Consulter les catalogues accessibles.
- Sélectionner un catalogue.
- Importer les produits autorisés.
- Récupérer les identifiants.
- Récupérer les noms.
- Récupérer les descriptions.
- Récupérer les images.
- Récupérer les prix.
- Récupérer les références SKU et variantes disponibles.

Utiliser les permissions Meta nécessaires et soumettre l'application à App Review lorsque cela est requis.

Prévoir une intégration Instagram Business séparée pour les données professionnelles accessibles.

Ne pas prétendre importer toutes les publications personnelles Facebook.

# MODULE 5 — IMPORTATION DES PRODUITS

Créer un moteur universel d'importation.

Chaque produit importé doit conserver :

- Son identifiant Kwetu Shop.
- Son identifiant externe.
- Sa plateforme source.
- Son identifiant de boutique externe.
- Son SKU.
- Son nom.
- Sa description.
- Ses images.
- Son prix.
- Sa devise.
- Ses variantes.
- Ses données de stock lorsqu'elles sont accessibles.
- Sa date d'importation.
- Sa date de dernière synchronisation.

Permettre :

- Importer tous les produits.
- Importer certains produits.
- Prévisualiser avant importation.
- Sélectionner ou désélectionner.
- Détecter les doublons.
- Actualiser les données.
- Consulter l'historique.

# MODULE 6 — SYNCHRONISATION

Créer trois modes :

1. Importation unique.
2. Synchronisation automatique.
3. Synchronisation manuelle.

Utiliser les webhooks officiels lorsqu'ils existent et sont accessibles.

Sinon, utiliser des tâches périodiques respectant les limites API.

Détecter :

- Modifications de prix.
- Modifications de description.
- Changements d'images.
- Changements de stock.
- Produits désactivés.
- Produits supprimés.

Ne jamais écraser automatiquement une modification locale sans appliquer une règle de priorité clairement définie.

# MODULE 7 — IMPORTATION DES VIDÉOS

Créer un espace permettant au vendeur ou créateur de consulter ses vidéos autorisées.

Permettre :

- Prévisualisation.
- Sélection.
- Importation des métadonnées.
- Association avec les produits Kwetu Shop.
- Création de publications Kwetu Shop lorsque les droits et autorisations le permettent.

Ne pas télécharger ou republier automatiquement les vidéos externes sans vérifier les droits, les autorisations et les conditions de la plateforme.

Privilégier l'intégration et l'affichage via les mécanismes officiels lorsqu'ils sont disponibles.

# MODULE 8 — SÉCURITÉ

- Chiffrer les tokens au repos.
- Conserver les secrets uniquement sur le backend.
- Implémenter OAuth state et PKCE selon les exigences des fournisseurs.
- Renouveler les tokens correctement.
- Gérer les tokens expirés.
- Gérer la révocation.
- Permettre la suppression des connexions.
- Respecter le consentement de l'utilisateur.
- Vérifier les permissions à chaque opération.
- Enregistrer les journaux d'importation.
- Respecter les quotas et les limites des API.

# MODULE 9 — BASE DE DONNÉES

Analyser le schéma existant avant toute migration.

Prévoir les entités nécessaires :

- SocialIdentity.
- ExternalConnection.
- ExternalShop.
- ExternalCatalog.
- ExternalProduct.
- ExternalMedia.
- ImportJob.
- SyncJob.
- SyncHistory.
- OAuthPermission.

Ne pas dupliquer les utilisateurs, boutiques et produits déjà présents.

Prévoir les contraintes d'unicité sur les identifiants externes appropriés.

# MODULE 10 — INTERFACE UX/UI

Créer :

- Écran de connexion sociale.
- Écran de liaison des comptes.
- Centre ShopConnect.
- Sélection des boutiques.
- Sélection des catalogues.
- Prévisualisation des produits.
- Importation en masse.
- Historique des importations.
- Tableau de bord de synchronisation.
- Gestion des autorisations.

Respecter le design system Kwetu Shop : fond sombre, vert principal, orange secondaire et interface moderne responsive.

# MODULE 11 — TESTS

Tester :

- Connexion Google.
- Connexion TikTok.
- Connexion Facebook.
- Liaison d'identités.
- Prévention des comptes dupliqués.
- Autorisation des boutiques.
- Importation des produits.
- Pagination.
- Détection des doublons.
- Synchronisation des prix.
- Expiration des tokens.
- Révocation.
- Gestion des erreurs API.
- Isolation des données entre vendeurs.

# LIVRABLE

Fournir :

- Rapport d'audit.
- Architecture.
- Migrations.
- Connecteurs API.
- Interfaces frontend.
- Services backend.
- Documentation.
- Tests automatisés.
- Guide de configuration des applications développeur Google, TikTok et Meta.

IMPORTANT :
Commencer par l'audit du projet existant et identifier les API réellement accessibles avant d'implémenter les fonctionnalités.

Ne jamais simuler un accès API non approuvé et ne jamais utiliser de scraping pour contourner les restrictions d'une plateforme.

Développer progressivement et livrer chaque module fonctionnellement testé.
