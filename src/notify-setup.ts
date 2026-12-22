/**
 * Accueil des notifications, une fois par compte sur ce téléphone :
 * autorisation du téléphone, puis choix des alertes. Ensuite, tout se règle
 * dans Paramètres › Notifications.
 */
import * as SecureStore from "expo-secure-store";

const key = (userId: string) =>
  `shipshop.notifySetup.${userId.replace(/[^\w.-]/g, "_")}`;

/** Ce compte a déjà autorisé ou refusé (sur ce téléphone). */
export async function notifySetupDone(userId: string) {
  const raw = await SecureStore.getItemAsync(key(userId)).catch(() => null);
  return Boolean(raw);
}

/** Choix fait (autoriser ou refuser) : l'écran ne revient plus tout seul. */
export async function markNotifySetupDone(userId: string) {
  await SecureStore.setItemAsync(key(userId), String(Date.now())).catch(
    () => undefined,
  );
}
