import {
  countries,
  defaultCountry,
  digitsOnly,
  type CountryDial,
} from "@/src/countries";

/** Pays « principal » quand plusieurs pays partagent un indicatif (+1, +7…). */
const MAIN_FOR_DIAL: Record<string, string> = {
  "1": "US",
  "7": "RU",
  "39": "IT",
  "44": "GB",
  "47": "NO",
  "61": "AU",
  "212": "MA",
  "262": "RE",
  "290": "SH",
  "358": "FI",
  "590": "GP",
  "599": "CW",
};

const byDialLength = [...countries].sort(
  (a, b) => b.dial.length - a.dial.length,
);

export function countryByIso(iso: string | null | undefined) {
  if (!iso) return null;
  const code = iso.toUpperCase();
  return countries.find((item) => item.iso === code) ?? null;
}

/**
 * Sépare « +243812345678 » en pays + numéro national. `hintIso` départage les
 * indicatifs partagés (+1 Canada / États-Unis…) : le pays déjà choisi gagne.
 */
export function splitPhone(
  phone: string,
  hintIso?: string | null,
): { country: CountryDial; national: string } {
  const digits = digitsOnly(phone);
  const hint = countryByIso(hintIso);
  if (hint && digits.startsWith(hint.dial)) {
    return { country: hint, national: digits.slice(hint.dial.length) };
  }
  const first = byDialLength.find((item) => digits.startsWith(item.dial));
  if (first) {
    const main = countryByIso(MAIN_FOR_DIAL[first.dial]) ?? first;
    return { country: main, national: digits.slice(main.dial.length) };
  }
  return { country: hint ?? defaultCountry, national: digits };
}

/**
 * Pays où le 0 initial fait partie du numéro (Côte d'Ivoire « 07… »,
 * Congo-Brazzaville « 06… »). Même liste que `lib/phone.ts` côté serveur.
 */
const KEEPS_LEADING_ZERO = new Set(["225", "242"]);

export function keepsLeadingZero(country: CountryDial) {
  return KEEPS_LEADING_ZERO.has(country.dial);
}

/**
 * Saisie libre → pays + numéro national. Accepte « 0812345678 »,
 * « 243812345678 » ou un « +243 81… » collé / rempli automatiquement : sans
 * ça, le 0 comptait comme un chiffre et le dernier du vrai numéro sautait.
 */
export function parsePhoneInput(
  value: string,
  current: CountryDial,
): { country: CountryDial; national: string } {
  const typed = value.trim();
  let country = current;
  let digits = digitsOnly(typed);
  if (/^(\+|00)/.test(typed) && digits.length > 7) {
    const parts = splitPhone(digits.replace(/^00/, ""), current.iso);
    country = parts.country;
    digits = parts.national;
  } else if (digits.length > current.max && digits.startsWith(current.dial)) {
    digits = digits.slice(current.dial.length);
  }
  if (!keepsLeadingZero(country)) digits = digits.replace(/^0+/, "");
  return { country, national: digits.slice(0, country.max) };
}

export function composePhone(dial: string, national: string) {
  return `+${digitsOnly(dial)}${digitsOnly(national)}`;
}

/** Longueur du numéro national conforme au pays (min / max du pays). */
export function isValidNational(country: CountryDial, national: string) {
  const n = digitsOnly(national).length;
  return n >= country.min && n <= country.max;
}

export function isValidContactPhone(phone: string, hintIso?: string | null) {
  if (!digitsOnly(phone)) return false;
  const { country, national } = splitPhone(phone, hintIso);
  return isValidNational(country, national);
}
