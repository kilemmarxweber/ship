/**
 * Mot de passe saisi à la dernière connexion, gardé en mémoire seulement
 * (jamais écrit sur le téléphone) : si le compte doit changer son mot de passe
 * provisoire, l'écran de changement n'a pas à le redemander. Effacé dès qu'il
 * a servi, et au plus tard 10 minutes après la connexion.
 */
let secret: { value: string; at: number } | null = null;
const TTL_MS = 10 * 60_000;

export function rememberSignInPassword(value: string) {
  secret = { value, at: Date.now() };
}

/** Lu une seule fois. */
export function takeSignInPassword() {
  const current = secret;
  secret = null;
  return current && Date.now() - current.at < TTL_MS ? current.value : "";
}
