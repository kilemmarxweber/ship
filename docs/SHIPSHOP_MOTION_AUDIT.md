# Kuetu Shop — Audit mouvement & micro-interactions

Date : 2026-12-04 · Périmètre : application Expo (`app/`, `components/`, `src/`).

## 1. Socle technique

| Élément | Version | Statut |
|---|---|---|
| Expo SDK | ~58.0.22 | ✔ |
| React Native | 0.88.1 | ✔ |
| React | 19.3.0 | ✔ |
| react-native-reanimated | 4.7.1 (+ worklets 0.13) | ✔ déjà installé, utilisé dans 21 fichiers |
| react-native-gesture-handler | ~3.3.0 | ✔ `GestureHandlerRootView` à la racine, API `Gesture.*` |
| Navigation | Expo Router 58 (native-stack + bottom-tabs intégrés) | ✔ |
| @shopify/flash-list | 2.3.2 | ✔ (Découvrir, fil) |
| expo-haptics | — | ✘ absent → **ajouté** (~58.0.8) |
| Lottie / Moti | — | non nécessaires (Reanimated couvre tout) |

Aucune bibliothèque d'animation en double. React Native `Animated` (ancien) : 1 seul fichier.

## 2. Composants existants

### Cartes produits
| Composant | Rôle | Pages |
|---|---|---|
| `components/discover/DiscoverCard.tsx` | **Carte produit principale** (mur Découvrir, bandeaux) | `DiscoverScreen` (grille FlashList + bandeaux horizontaux) |
| `components/ui/ShipCard.tsx` | Carte générique (ShopNeed, offres) | 6 fichiers |
| `components/profile/CatalogListRow.tsx` | Ligne catalogue vendeur | Profil |
| Tuiles internes de `ShopPublicScreen` / `ProfileScreen` | Grilles 3 colonnes | Boutique, profil |
| `components/discover/DiscoverEventCard.tsx`, `growth/ChallengeCard.tsx`, `messages/ShipDealCard.tsx` | Cartes spécialisées | Découvrir, fil, messages |

→ Pas de 2e ProductCard créée : `DiscoverCard` est améliorée.

### Boutons
| Composant | Rôle |
|---|---|
| `components/ui/ShipButton.tsx` | **Bouton principal** (orange, green, white, ink, ghost) — 11 usages |
| `components/ui/IconBackButton.tsx` | Retour — 82 usages |
| `RailButton` (FeedScreen, ShopReel), `ChromeIcon` (BuySheet) | Boutons icône locaux |
| ~625 `<Pressable>` ad hoc | Dispersés dans les écrans |

Doublons constatés : `RailButton` existe en 2 versions (fil, ShopReel) ; boutons « cœur » réimplémentés dans 4 écrans (fil, fiche produit, feuille d'achat, ShopReel).

### Favoris & panier
- J'aime : `src/product-like.ts` (`toggleProductLike`, optimiste + rollback) et une copie locale dans `FeedScreen.toggleLike` et `BuySheet.toggleLike`.
- Panier : `src/offline/writes.ts` (`saveCartLine`, file hors-ligne) ; compteur `useCart` (zustand) ; badge sur l'onglet Panier.

### Feedback
- Toast : `src/toast.ts` (zustand, 3 types, 1 seul toast à la fois) + `components/Toast.tsx` (FadeInDown/FadeOutUp).
- Modales/feuilles : `ConfirmDialog`, `AuthSheet`, `BuySheet`, `NotificationsSheet`, `SheetReduce`.
- Chargement : `SoftSpinner` + `ActivityIndicator` partout (aucun squelette).

## 3. Animations déjà présentes
- Bouton Publier animé (`app/(tabs)/_layout.tsx`).
- Toast FadeInDown / FadeOutUp.
- `RiderMarker` (pulsation) + `TrackingMap` : déplacement fluide du livreur entre positions serveur (interpolation 1,2 s).
- `LiveLikeRise`, `StoryViewer`, `ReelPager`, zoom pinch `BuySheet`, studios de publication.
- Pressed state : simple opacité (0.75–0.92) ou scale statique, sans ressort.

## 4. À améliorer (constat)
1. Aucun scale/ressort au toucher sur boutons et cartes.
2. Cœur des favoris : bascule sèche contour/plein.
3. Panier : pas de confirmation visuelle dans le bouton, badge statique.
4. Toast : pas de dédup, pas d'empilement, pas de fermeture manuelle, 3 types seulement.
5. Navigation : transitions par défaut, aucune différenciation détail/modale.
6. Onglets : pas d'indicateur animé.
7. Chargements : spinners, pas de squelette.
8. Chat : bulles qui apparaissent sèchement.
9. Pas de prise en compte explicite de « Supprimer les animations ».

## 5. Fichiers modifiés (prévision → réalisé)
Voir `SHIPSHOP_MOTION_IMPLEMENTATION.md` §3.
