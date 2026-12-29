# MISSION : MISE À JOUR GLOBALE DU PROJET KWETU SHOP VERS LA VERSION 2.0

Tu interviens sur un projet existant nommé KWETU SHOP.

L'objectif est de faire évoluer l'application vers un réseau social commercial réunissant quatre acteurs : ACHETEURS, VENDEURS, CRÉATEURS et ARTISTES.

Référence fonctionnelle : les trois images fournies présentant :

1. Les quatre acteurs dans un seul réseau.
2. ShipNeeds : l'acheteur publie son besoin et les vendeurs répondent.
3. Ship It : acheter un produit directement depuis une vidéo grâce à une ShipCard.

## RÈGLE ABSOLUE

NE PAS RECONSTRUIRE LE PROJET DEPUIS ZÉRO.

Ne pas supprimer les fonctionnalités existantes.
Ne pas remplacer arbitrairement les technologies.
Ne pas dupliquer les modules déjà opérationnels.
Conserver les données existantes.
Respecter le design system existant.
Analyser le code avant chaque modification importante.

## ÉTAPE 1 : AUDIT

Analyser :

- Frontend mobile et web.
- Backend et API.
- Base de données.
- Authentification.
- Gestion des rôles.
- Profils utilisateurs.
- Boutiques et produits.
- Publications et vidéos.
- Messagerie.
- Commandes et paiements.
- Notifications.
- Système de livraison.

Créer un rapport indiquant :

- Fonctionnalités existantes et opérationnelles.
- Fonctionnalités existantes mais incomplètes.
- Fonctionnalités absentes.
- Problèmes techniques.
- Tables et relations à adapter.

Ne pas réimplémenter une fonctionnalité déjà opérationnelle.

## ÉTAPE 2 : LES QUATRE ACTEURS

Mettre en place les quatre espaces :

- Acheteur.
- Vendeur.
- Créateur.
- Artiste.

Autoriser un compte à posséder plusieurs rôles.

Centraliser les autorisations sans multiplier inutilement les comptes utilisateurs.

## ÉTAPE 3 : SHIPNEEDS

Développer le système de demandes d'achats :

- Création de demandes.
- Texte et images de référence.
- Produit recherché.
- Budget.
- Quantité.
- Taille et couleur.
- Localisation.
- Date d'expiration.
- Matching intelligent des vendeurs.
- Notifications.
- Offres des vendeurs.
- Comparaison des offres.
- Discussions.
- Réservation et achat.

Prévoir une architecture permettant d'ajouter une IA pour comprendre les demandes en langage naturel.

## ÉTAPE 4 : SHIP IT

Développer le commerce vidéo :

- Flux vidéo vertical.
- Publication de vidéos.
- Association de plusieurs produits.
- Vendeur identifié.
- ShipCard intégrée.
- Bouton Ship It.
- Discuter, Réserver et Acheter.
- Gestion des disponibilités.
- Statistiques des vidéos.

## ÉTAPE 5 : SHIPCARD

Créer un composant commercial universel réutilisable dans :

- Vidéos.
- Publications.
- Profils.
- Boutiques.
- ShipNeeds.
- Recommandations des créateurs.

La carte doit afficher les informations produit, le prix, la disponibilité, le vendeur, la localisation et les actions commerciales.

## ÉTAPE 6 : SHIPAFFILIATE

Créer le système de collaboration vendeur-créateur :

- Partenariats.
- Produits affiliables.
- Liens et codes de suivi.
- Attribution des ventes.
- Calcul des commissions.
- Validation des commissions.
- Gestion des remboursements.
- Historique et retraits.

Assurer la traçabilité financière.

## ÉTAPE 7 : SHIPMUSIC

Créer l'espace artistes :

- Profils.
- Musiques.
- Albums.
- Singles.
- Clips.
- Lecteur audio.
- Abonnés.
- Communautés.
- Playlists.
- Soutien financier.
- Produits dérivés.
- Événements.

Respecter les licences et droits d'auteur.

## ÉTAPE 8 : SERVICES COMMUNS

Améliorer :

- Commandes.
- Panier.
- Paiements.
- Mobile Money.
- Multidevise.
- Livraison.
- Réservation.
- Notifications.
- Messagerie.
- Modération.
- Sécurité.
- Gestion des litiges.

Ne pas créer un deuxième système de paiement ou de commande si un système fiable existe déjà.

## ÉTAPE 9 : DESIGN UX/UI

Conserver l'identité visuelle Kwetu Shop — **3 couleurs de base uniquement** :

| Rôle   | HEX                                       | Usage                               |
| ------ | ----------------------------------------- | ----------------------------------- |
| Noir   | `#000000`                                 | Fond, texte sur CTA, pills ink      |
| Vert   | `#00C853` (deep `#00855A` sur fond clair) | Confiance, prix, succès, CTA sac    |
| Orange | `#FF6600` → `#FF7A00`                     | CTA action, « Shop », swipe Suivant |

Règles composants :

- Boutons orange / verts : **texte noir** (contraste AA).
- ShipCard blanche : fond `#FFFFFF`, pills noires à check blanc.
- Cartes sombres (ShipNeed) : `#121212` + bordure légère.
- Composants réutilisables : `ShipButton`, `ShipCard`, `ShipTrustPill`.
- Pas de rose / violet / glow hors palette.

Autres :

- Interface mobile-first, navigation intuitive, animations fluides.
- Vidéos verticales + ShipCards cohérentes.
- Interfaces adaptées aux quatre acteurs.

Utiliser les captures fournies comme références visuelles et fonctionnelles.

## ÉTAPE 10 : QUALITÉ ET TESTS

Tester :

- Inscription des quatre acteurs.
- Cumul des rôles.
- Publication ShipNeeds.
- Matching et réponses des vendeurs.
- Vidéos Ship It.
- Affichage des ShipCards.
- Réservation et commande.
- Calcul des commissions.
- Publication musicale.
- Paiements.
- Notifications.
- Sécurité des accès.

Ajouter des tests automatisés et vérifier la compatibilité mobile et web.

## MÉTHODE DE TRAVAIL

Travailler phase par phase.

Pour chaque phase :

1. Analyser le code existant.
2. Identifier les fichiers concernés.
3. Proposer les modifications.
4. Implémenter réellement les fonctionnalités.
5. Créer les migrations nécessaires.
6. Tester les fonctionnalités.
7. Corriger les régressions.
8. Mettre à jour la documentation.

Ne pas passer à une phase suivante si la phase précédente comporte des erreurs critiques non résolues.

## LIVRABLE FINAL

Fournir :

- Rapport d'audit.
- Architecture mise à jour.
- Modules fonctionnels.
- Migrations de base de données.
- Documentation API.
- Tests automatisés.
- Guide d'installation.
- Liste des fonctionnalités terminées et restantes.

IMPORTANT : Commencer uniquement par l'audit complet du projet. Ne modifier aucun fichier avant d'avoir identifié précisément l'architecture et les fonctionnalités existantes.
