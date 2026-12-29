# PLAN — Essayage IA par tranche d'âge (Mode & Beauté)

> Objectif : le vendeur uploade **une seule photo produit**. Kwetu Shop génère
> automatiquement des photos réalistes de ce produit **porté** (mode) ou
> **appliqué** (beauté) par des personnes de différentes tranches d'âge et
> genres — homme, femme, enfant, jeune, adulte, senior — sans séance photo.
> On garde le thème actuel (noir `#000`, surfaces `#1A1A1A`, accent `#8A5CF5`,
> écran « Filtres produits »).

---

## 1. Constat (état actuel du code)

| Élément | Aujourd'hui | Limite |
|---|---|---|
| Chips âge (`AUDIENCE_CHIPS`) | Tous, Homme, Femme, Enfant, Adulte+, Jeune, Senior | Enfant / Jeune / Senior **retombent sur des adultes** (`avatars.ts` → `mannequinsForAudience`) |
| Mannequins (`assets/mannequins`) | 23 photos homme/femme adultes | Pas d'enfant, pas de senior, peu de diversité |
| Mode (`virtual-try-on.ts`) | Superposition 2D de l'image produit sur le torse | Ne ressemble pas à un vrai porté |
| Beauté (`MakeupPanel`) | Teinte l'image produit | Aucun visage maquillé |
| Contrat (`tryon-types.ts`) | Provider `client-preview` ; `hosted` prévu | Backend pas encore branché |
| Backend `shop` | `sharp`, `@mediapipe/tasks-vision` déjà installés | Aucun fournisseur d'image IA |

---

## 2. Principe : 3 moteurs selon la catégorie

```
Photo produit ──► Analyse produit ──► Catégorie ?
                                     ├─ MODE (habits, chaussures, sacs, lunettes)
                                     │     └─► Moteur A : Essayage virtuel génératif (VTON)
                                     ├─ BEAUTÉ couleur (rouge à lèvres, fard, vernis, fond de teint)
                                     │     └─► Moteur B : Maquillage appliqué (MediaPipe, local, gratuit)
                                     └─ BEAUTÉ soin / parfum / coiffure
                                           └─► Moteur C : Mise en scène IA (personne + produit)
```

- **Moteur A — Mode (VTON)** : un modèle spécialisé « virtual try-on » prend
  la photo de l'habit (à plat ou sur cintre) + la photo d'un modèle de la
  tranche d'âge choisie → photo du modèle **portant** l'habit (plis, ombres,
  coupe respectés).
- **Moteur B — Maquillage appliqué** : pas d'IA générative. On extrait la
  **couleur exacte** du produit (teinte du rouge à lèvres, du fard…), on
  détecte les points du visage (lèvres, paupières, joues) avec MediaPipe Face
  Landmarker, puis on applique la teinte avec un masque doux. Résultat
  **fidèle à la vraie couleur** (important pour la vente), instantané et
  gratuit.
- **Moteur C — Mise en scène** : pour les crèmes, sérums, parfums, produits
  capillaires : image générée de la personne **tenant / utilisant** le
  produit, en gardant l'emballage identique (édition d'image multi-références).

---

## 3. La bibliothèque de modèles (la base de tout)

Au lieu de générer une nouvelle personne à chaque essai (lent, cher,
incohérent), on crée **une fois** une bibliothèque de modèles **synthétiques**
(personnes qui n'existent pas → pas de droit à l'image), éclairage studio
homogène, vêtements neutres.

### Tranches d'âge

| Id | Libellé (chip) | Âge | Mode | Beauté |
|---|---|---|---|---|
| `bebe` | Bébé | 0–2 | ✅ | ❌ |
| `enfant` | Enfant | 3–12 | ✅ | ❌ (voir §7) |
| `ado` | Ado | 13–17 | ✅ | soin uniquement |
| `jeune` | Jeune | 18–25 | ✅ | ✅ |
| `adulte` | Adulte | 26–45 | ✅ | ✅ |
| `adulte_plus` | Adulte+ | 46–60 | ✅ | ✅ |
| `senior` | Senior | 60+ | ✅ | ✅ |

### Grille de la bibliothèque

`tranche × genre × teint × pose`

- **Genres** : femme, homme (+ « neutre » pour bébé/enfant).
- **Teints** : 3 minimum (foncé, médium, clair) — marché principal Afrique
  francophone/lusophone → majorité de teints foncés et médiums.
- **Poses** :
  - `full` corps entier de face (habits, chaussures, robes)
  - `half` buste (hauts, vestes, bijoux)
  - `face` portrait serré (maquillage, lunettes, boucles d'oreilles, coiffure)

≈ 7 tranches × 2 genres × 3 teints × 3 poses ≈ **120 photos**, générées une
fois, vérifiées à la main, stockées sur le CDN (`/media/models/…`) avec un
fichier `models.json` (id, tranche, genre, teint, pose, zones utiles).

---

## 4. L'algorithme de choix automatique (« Smart Match »)

Quand le vendeur uploade un produit, Kwetu Shop choisit seul les **4 meilleurs
modèles** (la colonne de droite de l'écran actuel) :

### Étape 1 — Comprendre le produit
Sources combinées (déjà en partie dans `product-image-intel.ts` et
`virtual-try-on.ts → detectGarment`) :
- catégorie choisie par le vendeur (mode / beauté / …)
- titre & description : mots-clés (`enfant`, `bébé`, `2 ans`, `femme`,
  `homme`, `senior`, `unisexe`, `robe`, `rouge à lèvres`…)
- tailles déclarées (`2A`, `4A`, `XS…XXL`, pointure) → tranche probable
- image : type d'article (haut / bas / robe / chaussure / accessoire),
  photo « à plat » ou « portée », couleur dominante

### Étape 2 — Déduire les contraintes
| Article | Pose requise | Genres compatibles |
|---|---|---|
| Robe / jupe | `full` | femme (homme si le vendeur force) |
| Haut / t-shirt / veste | `half` ou `full` | tous |
| Pantalon / short | `full` | tous |
| Chaussures | `full` (pieds visibles) | selon modèle |
| Lunettes / chapeau / boucles | `face` | tous |
| Maquillage | `face` | selon §2 tranches autorisées |

### Étape 3 — Score de chaque modèle
```
score = 40 × tranche_correspond (mot-clé / taille)
      + 25 × pose_compatible
      + 15 × genre_compatible
      + 10 × diversité (teint/genre pas encore choisi)
      + 10 × contraste couleur (habit noir → pas sur fond sombre)
```
- On prend les 4 meilleurs **en forçant la diversité** : par défaut
  homme adulte, femme adulte, enfant (si autorisé), senior — exactement comme
  la colonne de la capture.
- Si le produit est clairement « enfant » (mots-clés / tailles), les 4 sont
  des enfants de genres et teints différents.

### Étape 4 — Génération progressive
1. **Aperçu immédiat** : l'aperçu 2D actuel s'affiche (0 s, gratuit).
2. **Génération IA** des 4 en parallèle, basse résolution (~10–20 s).
3. Le vendeur choisit → génération **HD** de celles retenues uniquement.
4. « Ajouter aux photos du produit » → les images rejoignent la galerie
   produit, marquées « Image générée par IA ».

### Étape 5 — Contrôle qualité automatique
- Visage détecté et unique (MediaPipe) ; sinon on régénère une fois.
- Couleur de l'article conservée (écart de teinte < seuil entre l'article
  source et la zone portée).
- Échec répété → on garde l'aperçu 2D et on affiche un message clair
  (cf. `src/errors.ts`).

---

## 5. Architecture technique

### App Expo (`Kwetu Shop`)
- `src/product-filters.ts` : nouvelles tranches (`bebe`, `ado`,
  `adulte_plus`) + chips.
- `src/model-library.ts` : chargement de `models.json` + **Smart Match**
  (fonction pure, testable).
- `src/tryon-types.ts` : activer le provider `hosted` ; `POST /api/tryons`,
  polling `GET /api/tryons/:id`.
- `ProductFiltersScreen.tsx` : colonne de droite = résultats par tranche
  (shimmer pendant la génération, badge ✓), bouton « Générer pour toutes les
  tranches », « Ajouter aux photos ».
- `MakeupPanel` : vrai visage maquillé (moteur B) au lieu de l'image teintée.

### Backend (`shop`)
- `POST /api/tryons` (lot de 1–4 modèles) → crée des jobs `TryOnJob` (Prisma).
- Worker : file d'attente simple en base (statuts `queued → processing →
  completed / failed`), appels au fournisseur, stockage du résultat.
- **Adaptateur fournisseur** (`lib/tryon/providers/*.ts`) : une interface,
  plusieurs implémentations → on peut changer de fournisseur sans toucher
  l'app.
- Moteur B (maquillage) : `@mediapipe/tasks-vision` + `sharp` côté serveur
  (ou côté app pour l'instantané).
- **Cache** : clé = `hash(image produit) + modelId + moteur + version` → le
  même essai n'est jamais payé deux fois.
- **Quotas** : X générations / jour / vendeur (gratuites), au-delà
  ShipRewards / abonnement.

---

## 6. Choix du fournisseur IA (à valider — prix à vérifier au moment du choix)

| Option | Points forts | Limites |
|---|---|---|
| **API spécialisée VTON** (ex. FASHN) | Très fidèle pour les habits (coupe, motifs, logos), accepte photo à plat | Mode uniquement, coût par image |
| **Modèle d'édition d'image généraliste** (ex. Gemini image, FLUX Kontext) | Un seul fournisseur pour mode + beauté + mises en scène | Moins fidèle sur les vêtements complexes |
| **Modèles open source hébergés** (ex. IDM-VTON via fal.ai / Replicate) | Moins cher, contrôle | Qualité variable, plus de réglages |

**Recommandation** : VTON spécialisé pour la Mode (c'est là que la fidélité
fait vendre), modèle généraliste pour la mise en scène Beauté, et MediaPipe
(gratuit) pour le maquillage couleur. Grâce à l'adaptateur, on peut démarrer
avec un seul fournisseur et en ajouter un plus tard.

---

## 7. Règles de sécurité & éthique (obligatoires)

- **Enfants / bébés** : uniquement vêtements, poses neutres, jamais de
  maquillage, jamais de maillot/sous-vêtement généré ; modèles 100 %
  synthétiques.
- Modèles synthétiques uniquement : **pas de photo de vraie personne**
  envoyée par le vendeur dans cette fonctionnalité (évite l'usurpation).
- Mention « Image générée par IA » sur chaque image produite (galerie +
  fiche produit).
- Modération : refus des produits interdits (le flux de modération existant
  s'applique).

---

## 8. Phases de réalisation

| Phase | Contenu | Coût IA | Dépend de |
|---|---|---|---|
| **P1** | Nouvelles tranches + bibliothèque de modèles (assets) + Smart Match + colonne de résultats dans l'écran actuel (aperçu 2D) | 0 (hors création de la bibliothèque) | — |
| **P2** | Moteur B : maquillage appliqué réel (MediaPipe) dans le panneau Makeup | 0 | P1 |
| **P3** | Backend `/api/tryons` + adaptateur fournisseur + cache + quotas → Moteur A (Mode) | par image | choix fournisseur + clé API |
| **P4** | Moteur C (mise en scène beauté) + « Ajouter aux photos du produit » + mention IA | par image | P3 |
| **P5** | Qualité auto, analytics (quelles tranches convertissent le mieux), A/B test sur les fiches produit | — | P4 |

---

## 9. Statut (2026-12-03)

Décisions prises : fournisseur **VTON spécialisé** pour la Mode (P3),
démarrage **P1 + P2**, bibliothèque **générée par IA**.

| Phase | État |
|---|---|
| P1 | ✅ Code livré — tranches Bébé/Ado/Adulte+ ajoutées, `src/model-library.ts` (grille 117 cases, analyse produit, Smart Match), colonne de modèles dans l'écran. **Photos à générer.** |
| P2 | ✅ Code livré — `src/makeup.ts` + `MakeupFace.tsx` (teinte exacte sur lèvres / paupières / joues / teint), zones visage MediaPipe. |
| P3–P5 | À faire (clé API VTON nécessaire). |

### Ajouter les photos de la bibliothèque
1. `node scripts/models-sync.mjs --prompts` → `assets/models/PROMPTS.md`
   (117 prompts, un par case, avec le nom de fichier attendu).
2. Générer chaque image (3:4) et l'enregistrer sous `assets/models/<id>.jpg`.
3. `node scripts/models-sync.mjs` → détecte les photos, calcule les zones du
   visage (MediaPipe dans Chrome) et régénère `src/model-library-assets.ts`.
   Une photo avec 0 ou 2 visages est signalée et n'est pas utilisée pour le
   maquillage.
4. `node scripts/model-library.test.mjs` → tests Smart Match / maquillage.

En attendant, `assets/models/aliases.json` réutilise 3 photos adultes
existantes (remplacées automatiquement par les vraies photos).

## 10. Décisions restantes

1. Fournisseur IA pour la Mode (et budget mensuel max).
2. Création de la bibliothèque de modèles : générée par IA (recommandé) ou
   photos achetées (banque d'images avec licence commerciale).
3. Quota gratuit par vendeur et par jour.
4. Ordre : commencer par P1 + P2 (gratuits, visibles tout de suite) puis
   P3 dès que la clé API est prête.
