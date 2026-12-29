# MISSION MAJEURE : MISE À JOUR DU PROJET EXISTANT KWETU SHOP VERS KWETU SHOP 3.0

## 1. CONTEXTE DU PROJET

Tu interviens sur un projet existant nommé KWETU SHOP.

Ta mission est de faire évoluer l'application actuelle en ajoutant une nouvelle version majeure appelée KWETU SHOP 3.0.

Cette mise à jour introduit un écosystème de connexion sociale et d'importation multicanale appelé SHIPCONNECT.

L'objectif est de permettre aux utilisateurs de se connecter à Kwetu Shop avec leurs comptes existants et aux vendeurs de connecter leurs boutiques externes pour récupérer leurs produits et contenus professionnels autorisés.

IMPORTANT :
Il ne s'agit PAS de créer une nouvelle application.
Il faut mettre à jour le projet existant en conservant son architecture, ses données, ses fonctionnalités et son identité visuelle.

## 2. RÈGLES ABSOLUES

Avant toute modification :

- Examiner intégralement le projet existant.
- Identifier les technologies frontend et backend.
- Examiner la structure de la base de données.
- Examiner le système d'authentification.
- Examiner les rôles et permissions.
- Examiner les boutiques et les produits.
- Examiner les publications et vidéos.
- Examiner les commandes et paiements.
- Identifier les modules déjà opérationnels.

Ne jamais :

- Reconstruire le projet depuis zéro.
- Supprimer une fonctionnalité opérationnelle.
- Dupliquer les modules existants.
- Créer un deuxième système d'authentification.
- Créer un deuxième catalogue produit.
- Remplacer arbitrairement les technologies.
- Modifier les données existantes sans migration sécurisée.
- Simuler une API externe non accessible.
- Utiliser du scraping pour contourner les restrictions des plateformes.

Réutiliser au maximum les services, composants, modèles et API existants.

## 3. NOUVEAU MODULE : SHIPCONNECT

Créer un module centralisé appelé SHIPCONNECT.

Il doit comporter deux grandes fonctionnalités indépendantes :

A. SOCIAL LOGIN : connexion et liaison des comptes sociaux.

B. SOCIAL COMMERCE IMPORT : connexion des boutiques externes, importation des produits et synchronisation des catalogues.

Ces deux fonctionnalités doivent être indépendantes.

Un utilisateur peut se connecter avec Google sans connecter Google Merchant Center.

Un utilisateur peut utiliser Facebook pour se connecter et connecter séparément une boutique TikTok Shop.

Un vendeur peut connecter plusieurs plateformes à un même compte Kwetu Shop.

## 4. SOCIAL LOGIN : CONNEXION AVEC GOOGLE, TIKTOK ET FACEBOOK

Ajouter trois options de connexion :

- Continuer avec Google.
- Continuer avec TikTok.
- Continuer avec Facebook.

Utiliser les mécanismes officiels :

GOOGLE :

- OpenID Connect.
- OAuth 2.0.
- Vérification du token.
- Récupération des informations de profil autorisées.

TIKTOK :

- TikTok Login Kit.
- OAuth officiel.
- Récupération du profil autorisé.

FACEBOOK :

- Facebook Login.
- Meta OAuth.
- Récupération des informations autorisées.

### Gestion des identités

Un compte Kwetu Shop doit pouvoir associer plusieurs identités sociales.

Exemple :

Compte Kwetu Shop :

- E-mail : utilisateur@example.com.
- Identité Google : associée.
- Identité TikTok : associée.
- Identité Facebook : associée.

L'utilisateur peut ensuite se connecter avec n'importe quelle identité associée.

### Gestion des comptes existants

Si l'utilisateur possède déjà un compte Kwetu Shop :

- Identifier son compte existant.
- Proposer une liaison sécurisée.
- Vérifier la propriété des deux identités.
- Ne pas créer automatiquement un deuxième compte.
- Ne pas fusionner deux comptes sur la seule base d'une adresse e-mail identique.

Conserver les utilisateurs, leurs rôles, boutiques, commandes et données existantes.

### Gestion des connexions

Prévoir :

- Ajouter un compte social.
- Supprimer une connexion.
- Changer le compte associé.
- Consulter les connexions actives.
- Révoquer les autorisations.
- Gérer les erreurs d'authentification.
- Gérer les sessions.

## 5. CENTRE DE CONNEXION SHIPCONNECT

Créer une nouvelle interface dans l'espace utilisateur et vendeur.

Nom : MES COMPTES CONNECTÉS.

Afficher les plateformes :

- Google.
- TikTok.
- TikTok Shop.
- Facebook.
- Facebook Business.
- Instagram Business.

Chaque plateforme doit avoir :

- Son logo.
- Son nom.
- Une description.
- Son statut de connexion.
- Le compte connecté.
- La date de connexion.
- Les permissions accordées.
- La dernière synchronisation.
- Un bouton Connecter.
- Un bouton Synchroniser.
- Un bouton Déconnecter.

Prévoir les statuts :

- Non connecté.
- Connexion en attente.
- Connecté.
- Autorisation expirée.
- Autorisation révoquée.
- Synchronisation en cours.
- Erreur de synchronisation.

Distinguer les identités de connexion des connexions commerciales.

## 6. CONNECTEUR TIKTOK DISPLAY API

Intégrer TikTok Login Kit et Display API.

Permettre aux utilisateurs autorisés de récupérer :

- Identifiant du compte.
- Nom d'utilisateur.
- Nom d'affichage.
- Photo de profil.
- Biographie.
- Vidéos accessibles.
- Identifiants des vidéos.
- Métadonnées autorisées.
- Informations de publication disponibles.

Prévoir :

- Sélection des vidéos.
- Prévisualisation.
- Association à un profil Kwetu Shop.
- Association à des produits existants.
- Création de publications Kwetu Shop lorsque les autorisations et droits le permettent.

Ne pas confondre TikTok Display API avec TikTok Shop API.

Ne pas prétendre récupérer les produits d'une boutique commerciale avec les seules autorisations TikTok Login.

## 7. CONNECTEUR TIKTOK SHOP PARTNER API

Créer une intégration professionnelle distincte pour les vendeurs TikTok Shop.

Objectif : permettre à un commerçant qui possède déjà une boutique TikTok Shop de retrouver ses produits dans Kwetu Shop sans les saisir manuellement.

Fonctionnalités :

### Connexion

- Autorisation du vendeur.
- Identification de la boutique.
- Gestion des autorisations.
- Gestion des tokens.
- Gestion des renouvellements.
- Déconnexion sécurisée.

### Découverte de la boutique

- Récupération des boutiques autorisées.
- Affichage du nom.
- Identifiant externe.
- Informations accessibles.
- Sélection de la boutique à importer.

### Importation des produits

- Identifiant produit externe.
- Nom.
- Description.
- Images.
- Prix.
- Devise.
- SKU.
- Variantes.
- Couleurs.
- Tailles.
- Stocks disponibles si autorisés.
- Statut du produit.
- Informations commerciales disponibles.

### Gestion

- Importer tous les produits accessibles.
- Importer certains produits.
- Prévisualiser avant importation.
- Détecter les doublons.
- Actualiser les produits.
- Consulter l'historique.
- Gérer les erreurs.

Respecter les scopes, les marchés disponibles, les conditions d'accès et les approbations TikTok Shop.

Ne pas supposer que toutes les boutiques ou tous les marchés disposent des mêmes API.

## 8. CONNECTEUR FACEBOOK BUSINESS ET META GRAPH API

Développer une intégration professionnelle avec Meta.

Permettre au vendeur de connecter son compte Facebook et de sélectionner les ressources professionnelles auxquelles il a accès.

### Ressources

- Pages Facebook autorisées.
- Comptes Business accessibles.
- Catalogues de produits.
- Produits.
- Images.
- Descriptions.
- Prix.
- Identifiants.
- SKU.
- Variantes disponibles.

### Fonctionnalités

- Connexion Facebook Business.
- Sélection de la Page.
- Sélection du catalogue.
- Prévisualisation des produits.
- Importation individuelle.
- Importation en masse.
- Détection des doublons.
- Synchronisation.
- Historique.

Utiliser les permissions Meta nécessaires.

Prévoir l'App Review et les validations professionnelles requises.

Ne pas considérer une connexion à un profil personnel Facebook comme un accès automatique aux catalogues professionnels.

## 9. CONNECTEUR INSTAGRAM BUSINESS

Prévoir une intégration professionnelle distincte.

Selon les autorisations officielles disponibles :

- Identifier les comptes professionnels accessibles.
- Récupérer les informations de profil autorisées.
- Consulter les médias accessibles.
- Prévisualiser les contenus.
- Associer des médias aux produits Kwetu Shop.
- Permettre leur utilisation dans Ship It lorsque les droits le permettent.

Ne pas promettre l'importation automatique de tous les produits ou publications Instagram.

## 10. GOOGLE MERCHANT CENTER

Prévoir une intégration commerciale distincte de Google Login.

Étudier l'utilisation de Google Merchant API pour :

- Connecter un compte Merchant Center.
- Identifier les comptes accessibles.
- Récupérer les produits autorisés.
- Importer les informations produit.
- Synchroniser les catalogues.

Cette intégration doit rester indépendante de l'authentification Google.

## 11. MOTEUR UNIVERSEL D'IMPORTATION

Créer un moteur commun pour toutes les plateformes.

Toutes les données importées doivent être normalisées au format interne de Kwetu Shop.

Pour chaque produit, conserver :

- Identifiant Kwetu Shop.
- Identifiant externe.
- Plateforme source.
- Boutique source.
- SKU.
- Nom.
- Description.
- Images.
- Prix.
- Devise.
- Variantes.
- Informations de stock.
- Statut.
- Date d'importation.
- Date de dernière synchronisation.

Prévoir les opérations :

- Importation individuelle.
- Importation en masse.
- Sélection multiple.
- Prévisualisation.
- Validation avant importation.
- Détection des doublons.
- Mise à jour des produits.
- Historique des opérations.

### Gestion des doublons

Un même produit peut exister sur TikTok Shop et Facebook.

Ne pas créer automatiquement deux produits identiques sans contrôle.

Prévoir une correspondance entre produits externes et produits Kwetu Shop.

Permettre au vendeur de :

- Associer deux références au même produit Kwetu Shop.
- Garder deux produits séparés.
- Vérifier les différences de prix.
- Vérifier les différences de variantes.

Ne pas fusionner automatiquement des produits différents sur la seule base de leur nom.

## 12. SYNCHRONISATION DES PRODUITS

Proposer trois modes :

1. Importation unique.
2. Synchronisation automatique.
3. Synchronisation manuelle.

La synchronisation automatique doit utiliser les webhooks officiels lorsqu'ils sont disponibles.

Sinon, utiliser des tâches périodiques respectant les quotas et limites des plateformes.

Détecter :

- Modifications des prix.
- Modifications des descriptions.
- Changements d'images.
- Modifications de variantes.
- Changements de stock.
- Désactivation d'un produit.
- Suppression d'un produit.

### Règles de priorité

Ne jamais écraser aveuglément les modifications locales.

Prévoir un système de propriété des champs.

Exemple :

- Prix géré par Kwetu Shop.
- Description synchronisée depuis TikTok.
- Images synchronisées depuis Facebook.
- Stock géré depuis le système principal du vendeur.

Permettre de choisir la source de vérité pour les champs synchronisés.

Lorsqu'une synchronisation échoue, conserver les données existantes.

## 13. IMPORTATION ET RÉUTILISATION DES VIDÉOS

Créer un espace de gestion des vidéos externes autorisées.

Permettre :

- Consulter les vidéos accessibles.
- Prévisualiser.
- Sélectionner.
- Consulter les métadonnées.
- Associer une vidéo à un produit.
- Créer une publication Kwetu Shop lorsque les conditions le permettent.

Respecter :

- Les droits d'auteur.
- Les conditions d'utilisation.
- Les autorisations de téléchargement.
- Les droits de republication.
- Les règles des API.

Ne jamais télécharger ou republier automatiquement des vidéos sans autorisation.

Lorsque le téléchargement ou la republication n'est pas permis, utiliser les mécanismes officiels d'intégration ou d'affichage.

## 14. INTÉGRATION AVEC SHIP IT ET SHIPCARD

Connecter les données importées aux modules commerciaux existants.

Un produit importé doit pouvoir :

- Apparaître dans la boutique Kwetu Shop.
- Être associé à une ShipCard.
- Être associé à une vidéo Ship It.
- Être présenté dans une publication.
- Être utilisé dans une demande ShipNeeds.
- Être proposé par un créateur affilié.

Un produit ne doit pas être publié automatiquement dans Kwetu Shop sans validation du vendeur, sauf si celui-ci a explicitement activé une règle d'importation et de publication automatique.

Conserver la provenance du contenu et du produit.

## 15. MODÈLE DE DONNÉES

Examiner le schéma actuel avant de créer les migrations.

Prévoir les entités nécessaires, en réutilisant les modèles existants :

- SocialIdentity.
- ExternalConnection.
- ExternalAccount.
- ExternalShop.
- ExternalCatalog.
- ExternalProduct.
- ExternalMedia.
- ProductExternalMapping.
- ImportJob.
- ImportJobItem.
- SyncJob.
- SyncHistory.
- OAuthPermission.
- ExternalWebhookEvent.

Créer des relations adaptées aux utilisateurs, vendeurs, boutiques, produits, vidéos et publications existants.

Prévoir :

- Contraintes d'unicité.
- Index.
- Transactions.
- Gestion des erreurs.
- Historique des opérations.

Utiliser des types financiers adaptés pour les prix et les devises.

## 16. SÉCURITÉ

Implémenter :

- OAuth state.
- PKCE lorsque requis.
- Vérification des signatures et tokens.
- Chiffrement des tokens au repos.
- Stockage des secrets côté serveur.
- Renouvellement sécurisé.
- Gestion de l'expiration.
- Révocation.
- Contrôle des permissions.
- Isolation des données par vendeur.
- Protection contre les accès non autorisés.
- Journalisation des opérations sensibles.
- Protection contre les abus de synchronisation.

Ne jamais exposer un access token ou client secret dans le frontend.

Respecter les politiques de confidentialité et les demandes de suppression des données.

## 17. DESIGN UX/UI

Conserver l'identité visuelle existante de Kwetu Shop.

Utiliser :

- Fond sombre.
- Vert comme couleur principale.
- Orange comme couleur secondaire.
- Cartes modernes.
- Interface responsive.
- Navigation simple.
- Icônes cohérentes.
- États de chargement.
- Messages d'erreur explicites.
- Confirmations d'importation.

Créer les interfaces suivantes :

1. Connexion sociale.
2. Liaison des comptes.
3. Centre ShipConnect.
4. Liste des plateformes.
5. Sélection des boutiques.
6. Sélection des catalogues.
7. Prévisualisation des produits.
8. Importation en masse.
9. Historique des importations.
10. Gestion des synchronisations.
11. Gestion des autorisations.
12. Gestion des erreurs.

## 18. API BACKEND

Créer ou compléter les endpoints nécessaires.

Prévoir des groupes d'API pour :

- Authentification sociale.
- Liaison des identités.
- Gestion des connexions.
- Découverte des boutiques.
- Importation des catalogues.
- Importation des produits.
- Importation des médias.
- Synchronisation.
- Historique.
- Révocation des connexions.

Respecter les conventions API existantes du projet.

Valider les données côté backend.

Ne jamais faire confiance aux montants, identifiants ou permissions fournis directement par le frontend.

## 19. TESTS OBLIGATOIRES

Tester :

AUTHENTIFICATION :

- Connexion Google.
- Connexion TikTok.
- Connexion Facebook.
- Liaison des identités.
- Prévention des comptes dupliqués.
- Révocation.

IMPORTATION :

- Connexion TikTok Shop.
- Connexion Meta Business.
- Découverte des boutiques.
- Sélection des catalogues.
- Importation des produits.
- Importation en masse.
- Détection des doublons.
- Gestion des variantes.

SYNCHRONISATION :

- Actualisation des prix.
- Actualisation des images.
- Actualisation des stocks.
- Gestion des produits supprimés.
- Gestion des erreurs.
- Expiration des tokens.
- Révocation des permissions.

SÉCURITÉ :

- Isolation des vendeurs.
- Protection des tokens.
- Refus des accès non autorisés.
- Protection des webhooks.
- Prévention des importations multiples accidentelles.

## 20. DÉPLOIEMENT ET CONFIGURATION

Préparer la documentation de configuration des applications développeur :

- Google Cloud Console.
- TikTok Developer Portal.
- TikTok Shop Partner Center.
- Meta for Developers.
- Meta Business.

Documenter :

- Client IDs.
- Client Secrets.
- Redirect URIs.
- Scopes.
- Permissions.
- Webhooks.
- App Review.
- Variables d'environnement.
- URLs de production.

Ne jamais inventer des identifiants ou secrets.

Prévoir un mode sandbox ou développement lorsque les fournisseurs le permettent.

Les fonctionnalités non approuvées doivent afficher clairement leur statut et ne doivent pas être présentées comme opérationnelles.

## 21. MÉTHODE DE DÉVELOPPEMENT

Procéder par étapes :

PHASE A : Audit complet du projet.

PHASE B : Architecture et plan de migration.

PHASE C : Social Login.

PHASE D : Centre ShipConnect.

PHASE E : TikTok Display API et TikTok Shop.

PHASE F : Facebook Business et Meta Graph API.

PHASE G : Google Merchant Center et Instagram Business.

PHASE H : Moteur universel d'importation.

PHASE I : Synchronisation.

PHASE J : Intégration Ship It et ShipCard.

PHASE K : Tests et sécurisation.

PHASE L : Documentation et déploiement.

Pour chaque phase :

1. Examiner le code existant.
2. Identifier les fichiers concernés.
3. Présenter les modifications.
4. Implémenter.
5. Tester.
6. Corriger.
7. Documenter.

Ne pas passer à la phase suivante en laissant des erreurs critiques non résolues.

## 22. LIVRABLE FINAL

Fournir :

- Rapport d'audit.
- Architecture mise à jour.
- Modules fonctionnels.
- Migrations.
- API documentées.
- Interfaces frontend.
- Connecteurs officiels.
- Moteur d'importation.
- Synchronisation.
- Tests automatisés.
- Documentation des autorisations.
- Guide d'installation.
- Guide de déploiement.
- Liste des fonctionnalités opérationnelles.
- Liste des fonctionnalités en attente d'approbation externe.

## DIRECTIVE FINALE

KWETU SHOP 3.0 doit permettre à un utilisateur de rejoindre Kwetu Shop avec son compte Google, TikTok ou Facebook.

Un vendeur doit pouvoir connecter ses boutiques TikTok Shop et Facebook Business, sélectionner ses catalogues et importer ses produits dans Kwetu Shop.

Ces produits doivent ensuite pouvoir être utilisés dans les boutiques, ShipCard, Ship It, ShipNeeds et les autres modules commerciaux existants.

L'objectif est de faire de Kwetu Shop un réseau commercial multicanal où les vendeurs retrouvent leur catalogue existant sans ressaisir manuellement leurs produits.

COMMENCER PAR L'AUDIT DU PROJET EXISTANT.

Ne modifier aucun fichier avant d'avoir identifié l'architecture, les fonctionnalités déjà présentes, les dépendances et les migrations nécessaires.
