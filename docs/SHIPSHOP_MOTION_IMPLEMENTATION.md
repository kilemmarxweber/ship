# Kuetu Shop — Implémentation du motion system

## 1. Architecture

```
src/animations/
  motion.tokens.ts        durées, ressorts, échelles, cascade (source unique)
  motion.config.ts        useMotionSettings (animations / haptique) + useMotionEnabled()
  motion.presets.ts       entrées/sorties Reanimated (fadeInUp, zoomIn, bubbleIn…) + staggerDelay
  haptics.ts              haptic("tap" | "select" | "success" | "error"…) — chargement paresseux
  usePressAnimation.ts    scale + opacité au toucher, ressort au relâchement (thread UI)
  useFavoriteAnimation.ts pop du cœur + progression des particules
  useCartAnimation.ts     useBumpOnIncrease / useCartAnimation (rebond quand un compteur monte)
  useEntranceAnimation.ts cascade bornée, uniquement au premier affichage

components/motion/
  PressableScale.tsx      brique de base (= AnimatedButton)
  AnimatedIconButton.tsx  bouton icône accessible (≥ 44 px de zone tactile)
  FavoriteButton.tsx      cœur : pop, contour → plein, anneau + 6 particules, haptique
  AddToCartButton.tsx     appui → chargement → coche « Ajouté » (succès réel uniquement)
  AnimatedCounter.tsx     nombre qui glisse vers le haut / bas
  AnimatedTabIcon.tsx     icône d'onglet active + rebond du badge
  SkeletonShimmer.tsx     SkeletonShimmer, ProductGridSkeleton, ListSkeleton
```

Adaptations aux conventions du projet :
- Pas de `MotionProvider` : Reanimated applique déjà `ReduceMotion.System` à toutes les animations ; le réglage applicatif est un store zustand (`useMotionSettings`), comme `useToast` / `useCart`.
- Pas de `feedback/ToastProvider` séparé : le toast existant (`src/toast.ts` + `components/Toast.tsx`) est étendu, son API `showToast()` reste identique (90+ appels inchangés).
- `AnimatedButton` = `ShipButton` existant enrichi (pas de doublon).

## 2. Comportements

| Élément | Animation | Règles |
|---|---|---|
| Boutons (`ShipButton`) | scale 0.96 + ressort | états normal / pressed / busy / **success** / disabled, `accessibilityState`, haptique optionnelle |
| Cartes (`DiscoverCard`, `ShipCard`) | scale 0.97 + ressort | produit en rupture : visuel atténué (0.72) |
| Grille Découvrir | FadeInUp en cascade | 8 premiers éléments, délai ≤ 320 ms, fenêtre 900 ms après l'arrivée des données ; pagination / recyclage FlashList non animés |
| Favoris | pop 1.28 → ressort, anneau, 6 particules | état = cache réel (aucun état local), requêtes en double ignorées tant que la promesse n'est pas finie, rollback existant conservé, toast d'erreur si échec |
| Ajout au sac | chargement → coche « Ajouté » 1,4 s | double tap ignoré ; rupture / quantité max / réseau gérés par la logique existante ; **succès seulement si `saveCartLine` a réussi** ; toast `cart` |
| Onglets | icône active +8 % et -1,5 px (ressort) ; rebond quand panier / non lus augmentent ; fondu entre onglets ; haptique « select » | |
| Navigation | `ios_from_right` (glissement + fondu, retour au geste) ; détail produit `fade_from_bottom` ; modale `fade` transparente | `none` si animations réduites |
| Toasts | FadeInDown / FadeOutUp, glisser vers le haut ou sur le côté pour fermer, bouton ✕ | 8 types, durée configurable, dédup (même texte = minuteur relancé), pile de 3 (2 visibles, celle de derrière réduite) |
| Chat | bulle FadeInUp ressort pour les nouveaux messages uniquement ; bouton d'envoi scale + haptique | historique affiché sans animation |
| Livraison | étape qui change d'état → zoomIn | marqueur déjà interpolé entre positions réelles (inchangé) |
| Chargements | reflet balayant (1 animation / bloc, arrêtée au démontage) | Découvrir, boutique, profil, messagerie, commandes, conversation |

## 3. Fichiers

### Créés
- `src/animations/` : `motion.tokens.ts`, `motion.config.ts`, `motion.presets.ts`, `haptics.ts`, `usePressAnimation.ts`, `useFavoriteAnimation.ts`, `useCartAnimation.ts`, `useEntranceAnimation.ts`
- `components/motion/` : `PressableScale.tsx`, `AnimatedIconButton.tsx`, `FavoriteButton.tsx`, `AddToCartButton.tsx`, `AnimatedCounter.tsx`, `AnimatedTabIcon.tsx`, `SkeletonShimmer.tsx`
- `docs/SHIPSHOP_MOTION_AUDIT.md`, `docs/SHIPSHOP_MOTION_IMPLEMENTATION.md`, `docs/SHIPSHOP_MOTION_TESTS.md`

### Modifiés
- `src/toast.ts`, `components/Toast.tsx` — toast global
- `components/ui/ShipButton.tsx`, `ShipCard.tsx`, `IconBackButton.tsx`
- `app/_layout.tsx` (transitions), `app/(tabs)/_layout.tsx` (onglets)
- `components/discover/DiscoverCard.tsx`, `DiscoverScreen.tsx`
- `app/product/[id].tsx` (cœur, ajout au sac, quantité)
- `components/feed/FeedScreen.tsx`, `BuySheet.tsx`, `components/shop/ShopReel.tsx`, `ShopPublicScreen.tsx`
- `components/messages/ThreadScreen.tsx`, `InboxScreen.tsx`
- `components/orders/OrdersListScreen.tsx`, `DeliveryTrackingScreen.tsx`
- `components/profile/ProfileScreen.tsx`
- `package.json` (+ `expo-haptics ~58.0.8`), `pnpm-lock.yaml`

### Dépendance ajoutée
`expo-haptics ~58.0.8` (version SDK 58). Sur Android, `performAndroidHapticsAsync` (pas de permission VIBRATE). Chargé paresseusement : un build installé avant cet ajout ne plante pas, il n'a simplement pas de vibration. **Un nouveau build de dev / EAS est nécessaire pour le retour tactile.**

## 4. Utilisation

```tsx
import { PressableScale } from "@/components/motion/PressableScale";
<PressableScale onPress={open} scaleTo={SCALE.card} haptic="tap">…</PressableScale>

const enter = useEntranceAnimation({ ready: !query.isLoading });
<Animated.View entering={enter(index)}>…</Animated.View>

<FavoriteButton liked={p.likedByMe} onToggle={() => toggleProductLike(qc, p, "src")} />
<AddToCartButton onAdd={addToBag /* Promise<boolean> */} outOfStock={!inStock} />
showToast("Votre livreur est en route.", "delivery", null, { duration: 6000 });
```

Désactiver toutes les animations (tests, appareils très lents) :
`useMotionSettings.getState().setAnimations(false)` ; la vibration : `setHaptics(false)`.
