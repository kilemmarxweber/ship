import { useQuery } from "@tanstack/react-query";

import { api } from "@/src/api";
import { kvGet, kvSet } from "@/src/offline/db";
import { useSession } from "@/src/session";

/**
 * Date de naissance saisie « JJ/MM/AAAA » (champ texte : pas de module natif
 * de calendrier à ajouter). Aucune date pré-remplie ni âge minimum affiché :
 * on ne souffle pas la « bonne » réponse.
 */

/** Saisie libre → « 12/04/1999 » ; la barre n'apparaît qu'avec le chiffre suivant. */
export function formatBirthDateInput(text: string) {
  const digits = text.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** « 12/04/1999 » → « 1999-04-12 » si la date existe et est passée, sinon null. */
export function birthDateIso(text: string, now = new Date()) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  if (!match) return null;
  const [day, month, year] = match.slice(1).map(Number) as [
    number,
    number,
    number,
  ];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day ||
    date.getTime() > now.getTime()
  ) {
    return null;
  }
  const age = ageOn(date, now);
  return age <= 120 ? date.toISOString().slice(0, 10) : null;
}

function ageOn(birth: Date, now: Date) {
  const years = now.getUTCFullYear() - birth.getUTCFullYear();
  const before =
    now.getUTCMonth() < birth.getUTCMonth() ||
    (now.getUTCMonth() === birth.getUTCMonth() &&
      now.getUTCDate() < birth.getUTCDate());
  return before ? years - 1 : years;
}

/** Âge pour « 1999-04-12 », affiché pour vérifier la saisie. */
export function ageFromIso(iso: string, now = new Date()) {
  return ageOn(new Date(`${iso}T00:00:00Z`), now);
}

/** « 1999-04-12 » → « 12/04/1999 ». */
export function birthDateLabel(iso: string) {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

/** Texte sous le champ : âge calculé, ou ce qui manque. */
export function birthDateHint(text: string) {
  const iso = birthDateIso(text);
  if (iso) {
    const age = ageFromIso(iso);
    return `${age} an${age > 1 ? "s" : ""} · vérifie bien : elle sert aux règles d’âge.`;
  }
  return text.length === 10
    ? "Cette date n’existe pas."
    : "Comme sur ta pièce d’identité. Les autres ne la voient pas.";
}

// Après un refus d'âge, l'inscription reste fermée sur cet appareil 24 h :
// on ne laisse pas « réessayer avec une autre date » tout de suite.
const REFUSED_KEY = "signup.ageRefusedUntil";
const REFUSED_MS = 24 * 60 * 60 * 1000;

export function blockSignUpAfterAgeRefusal() {
  kvSet(REFUSED_KEY, String(Date.now() + REFUSED_MS));
}

/** Lève le verrou (build de dev seulement : tests d'inscription). */
export function clearSignUpAgeBlock() {
  kvSet(REFUSED_KEY, "0");
}

export function signUpBlockedByAge() {
  const until = Number(kvGet(REFUSED_KEY) ?? "0");
  return Number.isFinite(until) && until > Date.now();
}

export const AGE_TOO_YOUNG_TEXT =
  "Tu ne peux pas encore utiliser un compte Kuetu Shop.";

export function saveBirthDate(dateOfBirth: string, country: string) {
  return api<{ ok: boolean }>("/api/account/birth-date", {
    method: "POST",
    body: JSON.stringify({ dateOfBirth, country }),
  });
}

export type SellerAgeStatus = "OK" | "BIRTHDATE_REQUIRED" | "SELLER_UNDERAGE";

/** Champs d'âge de GET /api/profile. */
export type ProfileAge = {
  /** Question obligatoire à poser (ancien compte, réseau social). */
  needsBirthDate?: boolean;
  user?: {
    birthDate?: string | null;
    age?: number | null;
    sellerMinAge?: number;
    sellerStatus?: SellerAgeStatus;
  };
};

/** Le compte peut-il vendre ? (le serveur décide ; ceci évite un formulaire inutile). */
export function useSellerAge() {
  const token = useSession((state) => state.token);
  const profile = useQuery({
    queryKey: ["profile", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<ProfileAge>("/api/profile"),
  });
  const user = profile.data?.user;
  return {
    underage: user?.sellerStatus === "SELLER_UNDERAGE",
    minAge: user?.sellerMinAge ?? 18,
  };
}
