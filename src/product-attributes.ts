import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { api } from "@/src/api";

/**
 * Attributs d'article selon la catégorie (marque, RAM, matière…), définis par
 * l'équipe côté serveur (/api/catalog/attributes). Le serveur contrôle tout ;
 * ici on prépare la saisie et on signale ce qui manque avant l'envoi.
 */
export type AttributeType = "text" | "textarea" | "number" | "measure" | "choice" | "multi" | "toggle" | "date";

export type AttributeField = {
  key: string;
  label: string;
  type: AttributeType;
  required?: boolean;
  hint?: string;
  placeholder?: string;
  options?: string[];
  custom?: boolean;
  unit?: string;
  units?: string[];
  min?: number;
  max?: number;
  maxLength?: number;
  maxItems?: number;
  default?: AttributeValue;
};

export type SizeConfig = {
  label: string;
  one: string;
  presets: string[];
  custom: boolean;
  dimension?: boolean;
};

export type CategorySchema = {
  category: string;
  version: number;
  fields: AttributeField[];
  sizes: SizeConfig | null;
  colors: boolean;
};

export type AttributeValue = string | number | boolean | string[] | { amount: number | string; unit: string };
export type AttributeLine = { key: string; label: string; text: string };

/** Saisie en cours : textes tels que tapés, jamais convertis avant l'envoi. */
export type DraftValue = string | string[] | boolean | { amount: string; unit: string };
export type AttributeDraft = Record<string, DraftValue>;

/** Même limite que l'API articles pour une taille ou une dimension. */
export const SIZE_MAX_LENGTH = 20;
export const SIZES_MAX = 20;

const EMPTY: CategorySchema[] = [];

/** Schémas de toutes les catégories, rangés par catégorie. */
export function useCategorySchemas() {
  const query = useQuery({
    queryKey: ["category-attributes"],
    staleTime: 5 * 60_000,
    queryFn: () => api<{ schemas?: CategorySchema[] }>("/api/catalog/attributes"),
  });
  const schemas = query.data?.schemas ?? EMPTY;
  const byCategory = useMemo(() => new Map(schemas.map((item) => [item.category, item])), [schemas]);
  return { byCategory, loaded: query.isSuccess };
}

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const numberText = (n: number | string) => String(n).replace(".", ",");

function isoToDay(iso: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : iso;
}

/** « 31/12/2027 » → « 2027-12-31 » ; null si la date n'est pas complète. */
export function dayToIso(text: string) {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (!match) return null;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Saisie « JJ/MM/AAAA » : chiffres seulement, barres posées toutes seules. */
export function maskDay(raw: string) {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean).join("/");
}

/** Valeur enregistrée → saisie (modification d'un article). */
function toDraft(field: AttributeField, value: AttributeValue | undefined): DraftValue | undefined {
  if (value === undefined || value === null) return undefined;
  switch (field.type) {
    case "number":
      return typeof value === "number" || typeof value === "string" ? numberText(value) : undefined;
    case "measure":
      return typeof value === "object" && !Array.isArray(value)
        ? { amount: numberText(value.amount), unit: value.unit }
        : undefined;
    case "multi":
      return Array.isArray(value) ? value : undefined;
    case "toggle":
      return value === true;
    case "date":
      return typeof value === "string" ? isoToDay(value) : undefined;
    default:
      return typeof value === "string" ? value : undefined;
  }
}

/** Saisie de départ : valeurs de l'article, sinon valeurs par défaut (nouvel article). */
export function initialDraft(fields: AttributeField[], values?: Record<string, AttributeValue> | null): AttributeDraft {
  const draft: AttributeDraft = {};
  for (const field of fields) {
    const value = values ? values[field.key] : field.default;
    const next = toDraft(field, value);
    if (next !== undefined) draft[field.key] = next;
  }
  return draft;
}

function fitsField(field: AttributeField, value: DraftValue) {
  const allowed = (text: string) => field.custom || (field.options ?? []).some((item) => fold(item) === fold(text));
  switch (field.type) {
    case "choice":
      return typeof value === "string" && allowed(value);
    case "multi":
      return Array.isArray(value) && value.every(allowed);
    case "measure":
      return typeof value === "object" && !Array.isArray(value) && (field.units ?? []).includes(value.unit);
    case "toggle":
      return typeof value === "boolean";
    default:
      return typeof value === "string";
  }
}

/**
 * Catégorie changée : on garde ce qui a un sens dans la nouvelle (même clé,
 * même type, valeur permise) et on ajoute ses valeurs par défaut.
 */
export function carryDraft(previous: AttributeDraft, from: AttributeField[], to: AttributeField[]): AttributeDraft {
  const next = initialDraft(to);
  for (const field of to) {
    const old = from.find((item) => item.key === field.key);
    const value = previous[field.key];
    if (old?.type === field.type && value !== undefined && fitsField(field, value)) next[field.key] = value;
  }
  return next;
}

const isEmpty = (value: DraftValue | undefined) =>
  value === undefined ||
  value === false ||
  (typeof value === "string" && !value.trim()) ||
  (Array.isArray(value) && !value.length) ||
  (typeof value === "object" && !Array.isArray(value) && !value.amount.trim());

const NUMBER = /^-?\d+([.,]\d+)?$/;

/** Premier problème à signaler avant l'envoi, ou null. Le serveur revérifie tout. */
export function attributeIssue(fields: AttributeField[], draft: AttributeDraft): string | null {
  for (const field of fields) {
    const value = draft[field.key];
    if (isEmpty(value)) {
      if (field.required) return `Indique : ${field.label}`;
      continue;
    }
    if (field.type === "number" && typeof value === "string" && !NUMBER.test(value.replace(/\s/g, ""))) {
      return `${field.label} : nombre attendu`;
    }
    if (field.type === "measure" && typeof value === "object" && !Array.isArray(value)) {
      if (!NUMBER.test(value.amount.replace(/\s/g, ""))) return `${field.label} : nombre attendu`;
    }
    if (field.type === "date" && typeof value === "string" && !dayToIso(value)) {
      return `${field.label} : date au format JJ/MM/AAAA`;
    }
  }
  return null;
}

/** Ce que l'API reçoit (les champs vides ne sont pas envoyés). */
export function attributePayload(fields: AttributeField[], draft: AttributeDraft) {
  const payload: Record<string, unknown> = {};
  for (const field of fields) {
    const value = draft[field.key];
    if (isEmpty(value)) continue;
    if (field.type === "date" && typeof value === "string") payload[field.key] = dayToIso(value) ?? value;
    else if (typeof value === "string") payload[field.key] = value.trim();
    else payload[field.key] = value;
  }
  return payload;
}

/** Aperçu avant publication : mêmes textes que la fiche. */
export function draftLines(fields: AttributeField[], draft: AttributeDraft): AttributeLine[] {
  const lines: AttributeLine[] = [];
  for (const field of fields) {
    const value = draft[field.key];
    if (isEmpty(value) || value === undefined) continue;
    let text = "";
    if (Array.isArray(value)) text = value.join(", ");
    else if (value === true) text = "Oui";
    else if (typeof value === "object") text = `${value.amount.trim()} ${value.unit}`;
    else if (typeof value === "string") text = field.type === "number" && field.unit ? `${value.trim()} ${field.unit}` : value.trim();
    if (text) lines.push({ key: field.key, label: field.label, text });
  }
  return lines;
}

/** « 160 × 200 cm » à partir de la largeur, de la longueur et (si donnée) de la hauteur. */
export function dimensionText(sides: string[], unit: string) {
  const clean = sides.map((side) => side.trim().replace(".", ",")).filter(Boolean);
  return clean.length >= 2 ? `${clean.join(" × ")} ${unit}` : "";
}

/** Taille ajoutée à la main : espaces nettoyés, sans doublon (casse ignorée). */
export function addSize(list: string[], raw: string) {
  const size = raw.trim().replace(/\s+/g, " ");
  if (!size) return { list, error: null };
  if (size.length > SIZE_MAX_LENGTH) return { list, error: `${SIZE_MAX_LENGTH} caractères au plus` };
  if (list.some((item) => fold(item) === fold(size))) return { list, error: null };
  if (list.length >= SIZES_MAX) return { list, error: `${SIZES_MAX} tailles au plus` };
  return { list: [...list, size], error: null };
}
