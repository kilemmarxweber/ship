/**
 * Bibliothèque de modèles par tranche d'âge + « Smart Match ».
 *
 * Plan : docs/PLAN-ESSAYAGE-IA-TRANCHES-AGE.md (§3 et §4).
 *
 * - Grille : tranche d'âge × genre × teint × pose.
 * - Les photos sont des personnes SYNTHÉTIQUES (générées par IA, pas de
 *   droit à l'image). Une case sans photo reste « en préparation ».
 * - `smartMatch()` choisit les meilleurs modèles pour un produit donné
 *   (fonction pure, testée dans `model-library.test.ts`).
 */

/** Source d'image locale (`require()`), compatible expo-image. */
export type ModelSource = number;

export type AgeBand =
  | "bebe"
  | "enfant"
  | "ado"
  | "jeune"
  | "adulte"
  | "adulte_plus"
  | "senior";

export type ModelGender = "femme" | "homme" | "neutre";
export type SkinTone = "fonce" | "medium" | "clair";
/** full = corps entier · half = buste · face = portrait serré */
export type ModelPose = "full" | "half" | "face";

export const AGE_BANDS: {
  id: AgeBand;
  label: string;
  range: string;
  /** Âge médian utilisé dans les prompts de génération. */
  promptAge: string;
  /** Le maquillage / la beauté est-il autorisé pour cette tranche ? */
  beauty: "oui" | "soin" | "non";
}[] = [
  { id: "bebe", label: "Bébé", range: "0–2 ans", promptAge: "1 year old baby", beauty: "non" },
  { id: "enfant", label: "Enfant", range: "3–12 ans", promptAge: "8 year old child", beauty: "non" },
  { id: "ado", label: "Ado", range: "13–17 ans", promptAge: "15 year old teenager", beauty: "soin" },
  { id: "jeune", label: "Jeune", range: "18–25 ans", promptAge: "22 year old young adult", beauty: "oui" },
  { id: "adulte", label: "Adulte", range: "26–45 ans", promptAge: "35 year old adult", beauty: "oui" },
  { id: "adulte_plus", label: "Adulte+", range: "46–60 ans", promptAge: "52 year old adult", beauty: "oui" },
  { id: "senior", label: "Senior", range: "60+ ans", promptAge: "68 year old senior", beauty: "oui" },
];

export const SKIN_TONES: { id: SkinTone; prompt: string }[] = [
  { id: "fonce", prompt: "deep dark brown skin, Central African features" },
  { id: "medium", prompt: "medium brown skin" },
  { id: "clair", prompt: "light skin" },
];

export const MODEL_POSES: { id: ModelPose; prompt: string }[] = [
  {
    id: "full",
    prompt:
      "full body, standing straight facing camera, arms relaxed slightly away from the body, feet visible",
  },
  { id: "half", prompt: "waist-up shot, facing camera, arms relaxed" },
  {
    id: "face",
    prompt:
      "tight head and shoulders portrait, facing camera, neutral expression, hair pulled back, bare natural skin without makeup, eyes open",
  },
];

/** Zones du visage normalisées 0–1 (calculées par scripts/annotate-faces.mjs). */
export type FaceZones = {
  lipsOuter: [number, number][];
  lipsInner: [number, number][];
  leftLid: [number, number][];
  rightLid: [number, number][];
  leftCheek: { x: number; y: number; r: number };
  rightCheek: { x: number; y: number; r: number };
  faceOval: [number, number][];
};

export type LibraryModel = {
  id: string;
  age: AgeBand;
  gender: ModelGender;
  tone: SkinTone;
  pose: ModelPose;
  /** null = case de la grille sans photo (en préparation). */
  source: ModelSource | null;
  /** Ratio largeur/hauteur de la photo (pour le dessin des zones). */
  ratio?: number;
  faceZones?: FaceZones;
  /** Fond sombre ? (évite habit noir sur fond noir) */
  darkBackground?: boolean;
};

/** Identifiant stable d'une case : `adulte-femme-fonce-full`. */
export function modelId(
  age: AgeBand,
  gender: ModelGender,
  tone: SkinTone,
  pose: ModelPose,
) {
  return `${age}-${gender}-${tone}-${pose}`;
}

export function gendersFor(age: AgeBand): ModelGender[] {
  return age === "bebe" ? ["neutre"] : ["femme", "homme"];
}

/**
 * Toutes les cases de la grille (avec ou sans photo).
 * `assets` : id → require() ; `faces` : id → zones visage.
 */
export function buildLibrary(
  assets: Record<string, ModelSource>,
  meta: Record<string, Partial<Pick<LibraryModel, "ratio" | "faceZones" | "darkBackground">>> = {},
): LibraryModel[] {
  const out: LibraryModel[] = [];
  for (const band of AGE_BANDS) {
    for (const gender of gendersFor(band.id)) {
      for (const tone of SKIN_TONES) {
        for (const pose of MODEL_POSES) {
          const id = modelId(band.id, gender, tone.id, pose.id);
          out.push({
            id,
            age: band.id,
            gender,
            tone: tone.id,
            pose: pose.id,
            source: assets[id] ?? null,
            ...meta[id],
          });
        }
      }
    }
  }
  return out;
}

/** Prompt de génération d'une case (bibliothèque synthétique, §3). */
export function buildModelPrompt(m: Pick<LibraryModel, "age" | "gender" | "tone" | "pose">) {
  const band = AGE_BANDS.find((b) => b.id === m.age)!;
  const tone = SKIN_TONES.find((t) => t.id === m.tone)!;
  const pose = MODEL_POSES.find((p) => p.id === m.pose)!;
  const who =
    m.gender === "neutre"
      ? band.promptAge
      : `${band.promptAge} ${m.gender === "femme" ? (m.age === "enfant" || m.age === "ado" ? "girl" : "woman") : m.age === "enfant" || m.age === "ado" ? "boy" : "man"}`;
  const outfit =
    m.age === "bebe"
      ? "wearing a plain white cotton bodysuit"
      : m.age === "enfant" || m.age === "ado"
        ? "wearing a plain fitted white crew-neck t-shirt and plain grey trousers, modest clothing"
        : "wearing a plain fitted white crew-neck t-shirt and plain black slim trousers";
  return [
    `Photorealistic studio fashion catalog photo of a fictional ${who}, ${tone.prompt}.`,
    `${pose.prompt}.`,
    `${outfit}, no logo, no text, no accessories.`,
    "Plain light grey seamless studio background, soft even front lighting, sharp focus, natural proportions.",
    "Vertical 3:4 framing, subject centered, entire subject inside the frame.",
  ].join(" ");
}

// ---------------------------------------------------------------------------
// Analyse produit
// ---------------------------------------------------------------------------

export type ProductFamily = "mode" | "beaute" | "autre";

export type ModeItem =
  | "robe"
  | "jupe"
  | "haut"
  | "veste"
  | "bas"
  | "ensemble"
  | "chaussure"
  | "tete" // lunettes, chapeau, boucles d'oreilles
  | "accessoire";

export type BeautyItem =
  | "levres"
  | "yeux"
  | "teint"
  | "joues"
  | "ongles"
  | "soin"
  | "parfum"
  | "cheveux";

export type ProductProfile = {
  family: ProductFamily;
  modeItem: ModeItem | null;
  beautyItem: BeautyItem | null;
  /** Tranches suggérées par le titre / les tailles (vide = toutes). */
  ageHints: AgeBand[];
  genderHint: ModelGender | null;
  /** Article sombre (noir, marine…) → éviter les fonds sombres. */
  darkItem: boolean;
};

function norm(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

const MODE_WORDS: [ModeItem, RegExp][] = [
  ["robe", /\b(robe|dress|vestido|boubou|kaftan|caftan)\b/],
  ["jupe", /\b(jupe|skirt|saia|pagne)\b/],
  ["veste", /\b(veste|blouson|manteau|jacket|coat|casaco|blazer|hoodie|sweat)\b/],
  ["ensemble", /\b(ensemble|tenue|survetement|costume|tailleur|pyjama|combinaison|set)\b/],
  ["chaussure", /\b(chaussures?|baskets?|sneakers?|sandales?|talons?|bottes?|shoes?|sapatos?|tenis)\b/],
  ["tete", /\b(lunettes|casquette|chapeau|bonnet|boucles? d.oreilles|glasses|cap|hat|oculos|chapeu)\b/],
  ["bas", /\b(pantalon|jean|short|legging|jogging|trousers|pants|calca)\b/],
  ["haut", /\b(t-?shirt|tee|chemise|polo|top|debardeur|pull|maillot|shirt|camisa|blouse|chemisier|body)\b/],
  ["accessoire", /\b(sac|ceinture|montre|bijou|collier|bracelet|bag|belt|watch|bolsa)\b/],
];

const BEAUTY_WORDS: [BeautyItem, RegExp][] = [
  ["levres", /\b(rouge a levres|lipstick|gloss|levres?|lip|batom|baume a levres)\b/],
  ["yeux", /\b(fard|ombre a paupieres|eyeshadow|mascara|eye-?liner|crayon yeux|sombra|palette)\b/],
  ["joues", /\b(blush|fard a joues|highlighter|enlumineur|bronzer|blush)\b/],
  ["teint", /\b(fond de teint|foundation|correcteur|concealer|poudre|bb cream|cc cream|base)\b/],
  ["ongles", /\b(vernis|nail|ongles?|unhas)\b/],
  ["parfum", /\b(parfum|perfume|eau de (toilette|parfum)|fragrance|deodorant)\b/],
  ["cheveux", /\b(perruque|wig|meche|tissage|shampo+ing|shampoo|cheveux|hair|tresse|extension)\b/],
  ["soin", /\b(creme|serum|lotion|savon|gel douche|huile|soin|beurre de karite|masque|cream|soap|oil)\b/],
];

const AGE_WORDS: [AgeBand, RegExp][] = [
  ["bebe", /\b(bebe|baby|nourrisson|naissance|layette|[0-9]{1,2} ?mois|0-?[0-9]{1,2} ?m)\b/],
  ["enfant", /\b(enfant|enfants|kids?|fille|garcon|fillette|junior|ecolier|crianca|[2-9] ?ans|1[0-2] ?ans|[2-9]a|1[0-2]a)\b/],
  ["ado", /\b(ado|adolescent|teen|1[3-7] ?ans)\b/],
  ["senior", /\b(senior|grand-?(pere|mere)|papy|mamie|3e age)\b/],
];

const DARK_WORDS = /\b(noir|black|preto|marine|navy|anthracite|charbon|bordeaux fonce|chocolat)\b/;

export function analyzeProduct(input: {
  title?: string | null;
  description?: string | null;
  category?: string | null;
  sizes?: string[] | null;
}): ProductProfile {
  const text = norm(
    [input.title, input.description, input.category, ...(input.sizes ?? [])]
      .filter(Boolean)
      .join(" "),
  );
  const cat = norm(input.category ?? "");

  const beautyItem = BEAUTY_WORDS.find(([, re]) => re.test(text))?.[0] ?? null;
  const modeItem = MODE_WORDS.find(([, re]) => re.test(text))?.[0] ?? null;

  let family: ProductFamily;
  if (/beaut|cosmet|maquill|coiffure|soin/.test(cat)) family = "beaute";
  else if (/mode|vetement|habit|fashion|chaussure|accessoire/.test(cat)) family = "mode";
  else if (beautyItem && !modeItem) family = "beaute";
  else if (modeItem) family = "mode";
  else family = "autre";

  const ageHints = AGE_WORDS.filter(([, re]) => re.test(text)).map(([a]) => a);
  // Tailles adultes explicites → pas d'enfant.
  const adultSizes = (input.sizes ?? []).some((s) =>
    /^(xxs|xs|s|m|l|xl|xxl|[2-5]xl|3[6-9]|4[0-9])$/i.test(s.trim()),
  );
  if (adultSizes && ageHints.length === 0) {
    ageHints.push("jeune", "adulte", "adulte_plus", "senior");
  }

  let genderHint: ModelGender | null = null;
  if (/\b(femme|women|woman|dame|mulher|fille|girl|feminin)\b/.test(text)) genderHint = "femme";
  else if (/\b(homme|men|man|monsieur|homem|garcon|boy|masculin)\b/.test(text)) genderHint = "homme";
  if (/\bunisexe|unisex\b/.test(text)) genderHint = null;

  return {
    family,
    modeItem: family === "mode" ? (modeItem ?? "haut") : null,
    beautyItem: family === "beaute" ? (beautyItem ?? "soin") : null,
    ageHints,
    genderHint,
    darkItem: DARK_WORDS.test(text),
  };
}

// ---------------------------------------------------------------------------
// Smart Match
// ---------------------------------------------------------------------------

/** Pose(s) utilisables selon l'article, par ordre de préférence. */
export function posesFor(profile: ProductProfile): ModelPose[] {
  if (profile.family === "beaute") {
    if (profile.beautyItem === "ongles") return ["half", "face"];
    if (profile.beautyItem === "parfum" || profile.beautyItem === "soin") {
      return ["half", "face"];
    }
    // Maquillage : portrait serré idéal, buste accepté (zoom visage).
    return ["face", "half"];
  }
  switch (profile.modeItem) {
    case "robe":
    case "jupe":
    case "bas":
    case "ensemble":
    case "chaussure":
      return ["full"];
    case "tete":
      return ["face", "half"];
    case "haut":
    case "veste":
      return ["half", "full"];
    default:
      return ["full", "half"];
  }
}

/** La tranche peut-elle recevoir ce produit ? (règles §7) */
export function ageAllowed(age: AgeBand, profile: ProductProfile): boolean {
  if (profile.family !== "beaute") return true;
  const rule = AGE_BANDS.find((b) => b.id === age)!.beauty;
  if (rule === "non") return false;
  if (rule === "soin") {
    return profile.beautyItem === "soin" || profile.beautyItem === "cheveux";
  }
  return true;
}

export type MatchFilter = {
  /** Tranche imposée par la chip (sinon : diversité automatique). */
  age?: AgeBand | null;
  gender?: Exclude<ModelGender, "neutre"> | null;
};

export type ScoredModel = { model: LibraryModel; score: number; reasons: string[] };

const DEFAULT_SPREAD: AgeBand[] = ["adulte", "jeune", "enfant", "senior", "adulte_plus", "ado", "bebe"];

/**
 * Score d'un modèle pour un produit (§4 étape 3).
 * 40 tranche · 25 pose · 15 genre · 10 contraste (la diversité est
 * appliquée ensuite par `smartMatch`).
 */
export function scoreModel(
  model: LibraryModel,
  profile: ProductProfile,
  filter: MatchFilter = {},
): ScoredModel | null {
  if (!ageAllowed(model.age, profile)) return null;
  if (filter.age && model.age !== filter.age) return null;
  if (filter.gender && model.gender !== filter.gender && model.gender !== "neutre") {
    return null;
  }
  const poses = posesFor(profile);
  const poseRank = poses.indexOf(model.pose);
  if (poseRank < 0) return null;

  const reasons: string[] = [];
  let score = 0;

  if (profile.ageHints.length === 0) {
    score += 20;
  } else if (profile.ageHints.includes(model.age)) {
    score += 40;
    reasons.push("tranche");
  } else {
    return null; // produit clairement destiné à une autre tranche
  }

  score += poseRank === 0 ? 25 : 12;
  if (poseRank === 0) reasons.push("pose");

  // Robe / jupe : pas sur un homme, sauf si le vendeur choisit la chip Homme.
  const skirtLike = profile.modeItem === "robe" || profile.modeItem === "jupe";
  if (skirtLike && model.gender === "homme" && filter.gender !== "homme") {
    return null;
  }
  if (!profile.genderHint || model.gender === "neutre" || model.gender === profile.genderHint) {
    score += 15;
    if (profile.genderHint) reasons.push("genre");
  }

  if (!(profile.darkItem && model.darkBackground)) score += 10;
  return { model, score, reasons };
}

/**
 * Choisit `count` modèles (avec photo) pour le produit, en forçant la
 * diversité : tranches différentes d'abord, puis genres et teints.
 */
export function smartMatch(
  library: LibraryModel[],
  profile: ProductProfile,
  filter: MatchFilter = {},
  count = 4,
): ScoredModel[] {
  const scored = library
    .filter((m) => m.source !== null)
    .map((m) => scoreModel(m, profile, filter))
    .filter((s): s is ScoredModel => s !== null)
    .sort((a, b) => b.score - a.score || a.model.id.localeCompare(b.model.id));

  const picked: ScoredModel[] = [];
  const usedGenders = new Map<AgeBand, Set<ModelGender>>();
  const usedTones = new Set<SkinTone>();

  const order = filter.age
    ? [filter.age]
    : profile.ageHints.length
      ? profile.ageHints
      : DEFAULT_SPREAD;

  // Passe 1 : une personne par tranche (ordre de diversité), genre alterné.
  let wantFemme = profile.genderHint !== "homme";
  for (const age of order) {
    if (picked.length >= count) break;
    const pool = scored.filter((s) => s.model.age === age && !picked.includes(s));
    const best =
      pool.find(
        (s) =>
          (s.model.gender === (wantFemme ? "femme" : "homme") || s.model.gender === "neutre") &&
          !usedTones.has(s.model.tone),
      ) ??
      pool.find((s) => s.model.gender === (wantFemme ? "femme" : "homme")) ??
      pool[0];
    if (!best) continue;
    picked.push(best);
    usedTones.add(best.model.tone);
    usedGenders.set(age, new Set([best.model.gender]));
    if (!profile.genderHint && !filter.gender) wantFemme = !wantFemme;
  }

  // Passe 2 : compléter (autre genre / autre teint) jusqu'à `count`.
  for (const s of scored) {
    if (picked.length >= count) break;
    if (picked.includes(s)) continue;
    const genders = usedGenders.get(s.model.age);
    const newGender = !genders?.has(s.model.gender);
    const newTone = !usedTones.has(s.model.tone);
    if (newGender || newTone || picked.length + 1 >= count) {
      picked.push(s);
      usedTones.add(s.model.tone);
      usedGenders.set(s.model.age, new Set([...(genders ?? []), s.model.gender]));
    }
  }
  for (const s of scored) {
    if (picked.length >= count) break;
    if (!picked.includes(s)) picked.push(s);
  }
  return picked.slice(0, count);
}

/** Cases encore sans photo pour une tranche (pour l'état « en préparation »). */
export function missingSlots(library: LibraryModel[], age: AgeBand) {
  return library.filter((m) => m.age === age && m.source === null);
}
