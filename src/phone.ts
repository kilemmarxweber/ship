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
