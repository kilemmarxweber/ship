# Kwetu Shop — Tests du motion system

## 1. Automatiques (exécutés le 2026-12-04)

| Vérification | Résultat |
|---|---|
| `npx tsc --noEmit` | 42 erreurs, **toutes antérieures** (même total qu'avant ; aucune dans les fichiers créés) |
| `npx eslint` sur tous les fichiers créés / modifiés | 0 erreur, 0 avertissement |
| Web (Chrome, 390×844, API coupée) — accueil, Découvrir, feuille d'achat | 0 erreur de page |
| Squelette Découvrir | 2 colonnes, reflet animé |
| Cœur sans session | ouvre la connexion (pas de faux « J'aime ») |
| Toast : 3 × la même erreur | 1 seul toast (dédup) |
| Toast : message différent | empilé, la carte de derrière dépasse sans texte |
| Toast : bouton ✕ | ferme le toast de devant |

## 2. À faire sur appareil Android (build de dev requis pour expo-haptics)

| # | Parcours | Attendu |
|---|---|---|
| 1 | Pages principales (Accueil, Découvrir, Messages, Panier, Profil) | icône d'onglet qui s'anime, fondu entre onglets, vibration légère |
| 2 | Cartes produits Découvrir | cascade à l'ouverture uniquement ; scale au toucher ; défilement fluide |
| 3 | Favoris (fil, fiche, feuille d'achat, ShopReel) | pop + particules ; mode avion → retour à l'état initial + toast d'erreur |
| 4 | Ajout au sac (fiche) | chargement → « Ajouté » ; rebond de l'onglet Panier ; double tap = 1 seul ajout |
| 5 | Achat immédiat (feuille d'achat) | bouton « Acheter » scale ; navigation vers le panier |
| 6 | Négociation / ShopDeal | bulle animée à l'envoi |
| 7 | Notifications | badge Messages qui rebondit quand il augmente |
| 8 | Messages | historique sans animation, nouveaux messages animés |
| 9 | Commandes | squelette puis liste |
| 10 | Suivi livraison | marqueur qui glisse, étape qui « pop » au changement |
| 11 | Listes paginées | aucune animation sur les pages suivantes |
| 12 | Erreurs réseau | toasts traduits, empilés, dédupliqués |
| 13 | Mode sombre / clair | squelettes adaptés au thème |
| 14 | Android entrée de gamme | 60 fps au défilement (Profiler GPU) |
| 15 | « Supprimer les animations » (Accessibilité) | aucune animation, navigation intacte |
| 16 | TalkBack | « Ajouter aux favoris » / « Retirer des favoris », état sélectionné, toasts annoncés |
