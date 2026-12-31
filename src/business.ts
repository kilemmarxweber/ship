/**
 * Types de Business (« Devenir Business ») : lus sur le serveur, modifiables
 * par l'équipe depuis l'admin. Les contrôles ici ne font qu'aider la saisie ;
 * le serveur (shop/src/lib/business) reste seul juge.
 */
import { useQuery } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import type { Ionicons } from "@expo/vector-icons";

import { api } from "@/src/api";

export type IconName = ComponentProps<typeof Ionicons>["name"];

export type BusinessSectorId = "COMMERCE" | "FOOD" | "HEALTH" | "OTHER";

export type BusinessField = {
  key: string;
  label: string;
  type: "text" | "textarea" | "choice" | "multi" | "toggle" | "photo";
  required?: boolean;
  options?: string[];
  placeholder?: string;
  hint?: string;
  max?: number;
  private?: boolean;
};

export type BusinessType = {
  id: string;
  sector: BusinessSectorId;
  label: string;
  description: string | null;
  icon: string;
  keywords: string[];
  sortOrder: number;
  popular: boolean;
  isActive: boolean;
  requiresVerification: boolean;
  fields: BusinessField[];
  defaultCategories: string[];
};

export type BusinessInfo = Record<string, string | string[] | boolean>;

export type BusinessStatus = "ACTIVE" | "PENDING_VERIFICATION" | "REJECTED" | "SUSPENDED";

/** Champs Business joints à une boutique par `/api/shops?mine=1`. */
export type ShopBusiness = {
  businessType?: {
    id: string;
    sector: BusinessSectorId;
    label: string;
    icon: string;
    requiresVerification: boolean;
    fields?: BusinessField[];
  } | null;
  businessInfo?: BusinessInfo;
  businessStatus?: BusinessStatus;
  /** Type de commerce désactivé par l'équipe : invisible des acheteurs. */
  typeDisabled?: boolean;
  verificationNote?: string | null;
  coverUrl?: string | null;
  mainCategories?: string[];
};

export const SECTOR_LABEL: Record<BusinessSectorId, string> = {
  COMMERCE: "Commerce",
  FOOD: "Restauration et alimentation",
  HEALTH: "Santé",
  OTHER: "Autres commerces",
};

/** Libellé court des filtres. */
export const SECTOR_SHORT: Record<BusinessSectorId, string> = {
  COMMERCE: "Commerce",
  FOOD: "Restauration",
  HEALTH: "Santé",
  OTHER: "Autres",
};

export const SECTOR_ORDER: BusinessSectorId[] = ["COMMERCE", "FOOD", "HEALTH", "OTHER"];

/** Un nom d'icône inconnu de cette version de l'app ne casse rien. */
export function businessIcon(name: string | null | undefined, glyphs: Record<string, number>): IconName {
  return (name && name in glyphs ? name : "storefront-outline") as IconName;
}

export function useBusinessTypes() {
  return useQuery({
    queryKey: ["business-types"],
    staleTime: 5 * 60_000,
    queryFn: () => api<{ types?: BusinessType[] }>("/api/business-types"),
    select: (data) => data.types ?? [],
  });
}

/** Minuscules sans accents : « Pâtisserie » se trouve en tapant « patis ». */
export function searchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/** Chaque mot tapé doit se trouver dans le nom, la description ou les mots-clés. */
export function matchesType(type: Pick<BusinessType, "label" | "description" | "keywords">, query: string) {
  const words = searchText(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const haystack = searchText([type.label, type.description ?? "", ...type.keywords].join(" "));
  return words.every((word) => haystack.includes(word));
}

/** Champ obligatoire encore vide : même règle que le serveur. */
export function fieldMissing(field: BusinessField, value: BusinessInfo[string] | undefined) {
  if (!field.required) return false;
  if (field.type === "toggle") return value !== true;
  if (field.type === "multi") return !Array.isArray(value) || value.length === 0;
  return typeof value !== "string" || !value.trim();
}

/** Erreurs de saisie par clé (obligatoires et longueurs). */
export function businessInfoErrors(fields: BusinessField[], info: BusinessInfo) {
  const errors: Record<string, string> = {};
  for (const field of fields) {
    const value = info[field.key];
    if (fieldMissing(field, value)) {
      errors[field.key] =
        field.type === "photo"
          ? "Ajoute la photo"
          : field.type === "multi"
            ? "Choisis au moins une réponse"
            : field.type === "choice"
              ? "Fais un choix"
              : "Champ obligatoire";
      continue;
    }
    const max = field.max ?? (field.type === "textarea" ? 600 : 120);
    if ((field.type === "text" || field.type === "textarea") && typeof value === "string" && value.trim().length > max) {
      errors[field.key] = `${max} caractères au plus`;
    }
  }
  return errors;
}

/** Réponses gardées pour un type : on retire celles qu'il ne demande pas. */
export function infoForType(fields: BusinessField[], info: BusinessInfo): BusinessInfo {
  const kept: BusinessInfo = {};
  for (const field of fields) {
    const value = info[field.key];
    if (value === undefined) continue;
    if (field.type === "text" || field.type === "textarea" || field.type === "photo") {
      if (typeof value === "string" && value.trim()) kept[field.key] = value.trim();
    } else if (field.type === "choice") {
      if (typeof value === "string" && field.options?.includes(value)) kept[field.key] = value;
    } else if (field.type === "multi") {
      const list = Array.isArray(value) ? value.filter((item) => field.options?.includes(item)) : [];
      if (list.length) kept[field.key] = list;
    } else if (typeof value === "boolean") {
      kept[field.key] = value;
    }
  }
  return kept;
}

/** Réponse lisible (récapitulatif, fiche admin). */
export function infoText(field: BusinessField, value: BusinessInfo[string] | undefined) {
  if (value === undefined || value === "") return "";
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "boolean") return value ? "Oui" : "Non";
  return field.type === "photo" ? "Photo ajoutée" : value;
}

export const STATUS_LOOK: Record<BusinessStatus, { label: string; icon: IconName; tone: "ok" | "wait" | "bad" }> = {
  ACTIVE: { label: "En ligne", icon: "checkmark-circle", tone: "ok" },
  PENDING_VERIFICATION: { label: "En attente de vérification", icon: "time-outline", tone: "wait" },
  REJECTED: { label: "Vérification refusée", icon: "alert-circle", tone: "bad" },
  SUSPENDED: { label: "Hors ligne", icon: "pause-circle", tone: "bad" },
};
