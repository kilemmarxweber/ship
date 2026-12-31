/**
 * Options d'un article (accompagnements, suppléments…) : mêmes règles que le
 * serveur (`src/lib/options/options.ts` du site), qui reste seul juge au
 * paiement. Ici : affichage, prix et messages avant l'envoi.
 */

export type ProductOption = {
  id: string;
  name: string;
  priceCents: number;
  isAvailable: boolean;
  position: number;
};

export type ProductOptionGroup = {
  id: string;
  name: string;
  required: boolean;
  minSelect: number;
  maxSelect: number;
  position: number;
  options: ProductOption[];
};

/** Option figée sur une ligne de panier ou une commande. */
export type ChosenOption = { name: string; priceCents: number };

export const OPTION_GROUPS_MAX = 10;
export const OPTIONS_PER_GROUP_MAX = 20;
export const OPTION_NAME_MAX = 60;
export const BUYER_NOTE_MAX = 300;

const byPosition = <T extends { position: number }>(a: T, b: T) => a.position - b.position;

/** Clé d'une ligne de panier : mêmes options = même ligne, dans n'importe quel ordre. */
export function optionsKeyOf(ids: readonly string[] | null | undefined) {
  return [...new Set(ids ?? [])].sort().join(",");
}

export function sortedGroups(groups: readonly ProductOptionGroup[] | null | undefined) {
  return [...(groups ?? [])]
    .sort(byPosition)
    .map((group) => ({ ...group, options: [...group.options].sort(byPosition) }));
}

/** Supplément par unité et premier choix qui manque (null : prêt à acheter). */
export function optionsState(groups: readonly ProductOptionGroup[] | null | undefined, ids: readonly string[]) {
  const chosen = new Set(ids);
  let optionsCents = 0;
  let problem: string | null = null;
  for (const group of sortedGroups(groups)) {
    const picked = group.options.filter((option) => chosen.has(option.id));
    for (const option of picked) {
      optionsCents += option.priceCents;
      if (!option.isAvailable && !problem) problem = `« ${option.name} » n’est plus disponible`;
    }
    const min = group.required ? Math.max(1, group.minSelect) : 0;
    if (picked.length < min && !problem) {
      problem = min > 1 ? `Choisis au moins ${min} options pour « ${group.name} »` : `Choisis une option pour « ${group.name} »`;
    }
    if (picked.length > group.maxSelect && !problem) {
      problem = group.maxSelect === 1 ? `« ${group.name} » : un seul choix` : `« ${group.name} » : ${group.maxSelect} choix au plus`;
    }
  }
  return { optionsCents, problem };
}

/** Au moins un groupe obligatoire : l'article ne s'achète pas sans choisir. */
export function needsOptions(groups: readonly ProductOptionGroup[] | null | undefined) {
  return Boolean(groups?.some((group) => group.required));
}

/** Prochain choix : un seul par groupe à choix unique, sinon ajout ou retrait. */
export function toggleOption(ids: readonly string[], group: ProductOptionGroup, optionId: string): string[] {
  const inGroup = new Set(group.options.map((option) => option.id));
  const mine = ids.filter((id) => inGroup.has(id));
  const others = ids.filter((id) => !inGroup.has(id));
  if (mine.includes(optionId)) {
    // Choix unique obligatoire : on ne le décoche pas, on en choisit un autre.
    if (group.maxSelect === 1 && group.required) return [...ids];
    return [...others, ...mine.filter((id) => id !== optionId)];
  }
  if (group.maxSelect === 1) return [...others, optionId];
  if (mine.length >= group.maxSelect) return [...ids];
  return [...others, ...mine, optionId];
}

/** « Obligatoire · 1 choix », « Facultatif · 2 choix au plus »… */
export function groupHint(group: Pick<ProductOptionGroup, "required" | "minSelect" | "maxSelect">) {
  if (group.required) {
    return group.maxSelect === 1
      ? "Obligatoire · 1 choix"
      : `Obligatoire · ${Math.max(1, group.minSelect)} à ${group.maxSelect} choix`;
  }
  return group.maxSelect === 1 ? "Facultatif · 1 choix" : `Facultatif · ${group.maxSelect} choix au plus`;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

const cents = (value: unknown) => (Number.isSafeInteger(value) ? Math.max(0, value as number) : 0);

/** Groupes reçus de l'API, relus sans faire confiance au contenu. */
export function parseOptionGroups(value: unknown): ProductOptionGroup[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry, index) => {
    const row = asRecord(entry);
    if (!row || typeof row.id !== "string" || typeof row.name !== "string") return [];
    const options = (Array.isArray(row.options) ? row.options : []).flatMap((item, position) => {
      const option = asRecord(item);
      if (!option || typeof option.id !== "string" || typeof option.name !== "string") return [];
      return [
        {
          id: option.id,
          name: option.name,
          priceCents: cents(option.priceCents),
          isAvailable: option.isAvailable !== false,
          position: typeof option.position === "number" ? option.position : position,
        },
      ];
    });
    if (!options.length) return [];
    const maxSelect = Math.max(1, Number(row.maxSelect) || 1);
    return [
      {
        id: row.id,
        name: row.name,
        required: row.required === true,
        minSelect: Math.max(0, Number(row.minSelect) || 0),
        maxSelect,
        position: typeof row.position === "number" ? row.position : index,
        options,
      },
    ];
  });
}

/** Options figées (panier ou commande) : noms et prix, rien d'autre. */
export function parseChosenOptions(value: unknown): ChosenOption[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const row = asRecord(entry);
    if (!row || typeof row.name !== "string" || !row.name) return [];
    return [{ name: row.name, priceCents: cents(row.priceCents) }];
  });
}

/** « Frites, Fromage » */
export function chosenLabel(options: readonly ChosenOption[] | null | undefined) {
  return (options ?? []).map((option) => option.name).join(", ");
}

// ─── Saisie du vendeur ────────────────────────────────────────────────────

export type OptionDraft = { key: string; id?: string; name: string; price: string; isAvailable: boolean };
export type OptionGroupDraft = {
  key: string;
  id?: string;
  name: string;
  required: boolean;
  maxSelect: number;
  options: OptionDraft[];
};

let draftSeq = 0;
const draftKey = () => `d${Date.now().toString(36)}${(draftSeq += 1)}`;

export const newOptionDraft = (name = ""): OptionDraft => ({ key: draftKey(), name, price: "", isAvailable: true });
export const newGroupDraft = (name = ""): OptionGroupDraft => ({
  key: draftKey(),
  name,
  required: false,
  maxSelect: 1,
  options: [newOptionDraft()],
});

const priceText = (cents: number) => (cents > 0 ? String(cents / 100) : "");
const toCents = (text: string) => {
  const n = Number.parseFloat(text.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
};
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

/** Groupes enregistrés → saisie (les identifiants sont gardés : paniers en cours valables). */
export function draftsFromGroups(groups: readonly ProductOptionGroup[] | null | undefined): OptionGroupDraft[] {
  return sortedGroups(parseOptionGroups(groups)).map((group) => ({
    key: group.id,
    id: group.id,
    name: group.name,
    required: group.required,
    maxSelect: group.maxSelect,
    options: group.options.map((option) => ({
      key: option.id,
      id: option.id,
      name: option.name,
      price: priceText(option.priceCents),
      isAvailable: option.isAvailable,
    })),
  }));
}

/** Lignes vides retirées : un groupe sans nom ni option n'est pas envoyé. */
function filled(drafts: readonly OptionGroupDraft[]) {
  return drafts
    .map((group) => ({ ...group, options: group.options.filter((option) => option.name.trim()) }))
    .filter((group) => group.name.trim() || group.options.length);
}

/** Premier problème de la saisie, en clair ; null : prêt à envoyer. */
export function optionDraftIssue(drafts: readonly OptionGroupDraft[]): string | null {
  const groups = filled(drafts);
  if (groups.length > OPTION_GROUPS_MAX) return `${OPTION_GROUPS_MAX} groupes d’options au plus`;
  const names = new Set<string>();
  for (const group of groups) {
    const label = group.name.trim();
    if (!label) return "Donne un nom à chaque groupe d’options (ex. : Accompagnement)";
    if (names.has(fold(label))) return `Deux groupes s’appellent « ${label} »`;
    names.add(fold(label));
    if (!group.options.length) return `« ${label} » : ajoute au moins une option`;
    if (group.options.length > OPTIONS_PER_GROUP_MAX) return `« ${label} » : ${OPTIONS_PER_GROUP_MAX} options au plus`;
    const optionNames = new Set<string>();
    for (const option of group.options) {
      const name = option.name.trim();
      if (optionNames.has(fold(name))) return `« ${label} » : deux options s’appellent « ${name} »`;
      optionNames.add(fold(name));
    }
    if (group.maxSelect > group.options.length) {
      return `« ${label} » : pas plus de choix (${group.maxSelect}) que d’options (${group.options.length})`;
    }
  }
  return null;
}

/** Saisie → corps attendu par l'API (`optionGroups`). */
export function optionDraftPayload(drafts: readonly OptionGroupDraft[]) {
  return filled(drafts).map((group) => ({
    ...(group.id ? { id: group.id } : {}),
    name: group.name.trim().slice(0, OPTION_NAME_MAX),
    required: group.required,
    ...(group.required ? { minSelect: 1 } : {}),
    maxSelect: Math.max(1, Math.min(group.maxSelect, group.options.length)),
    options: group.options.map((option) => ({
      ...(option.id ? { id: option.id } : {}),
      name: option.name.trim().slice(0, OPTION_NAME_MAX),
      priceCents: toCents(option.price),
      isAvailable: option.isAvailable,
    })),
  }));
}
