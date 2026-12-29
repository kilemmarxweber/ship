/**
 * Canaux Android des notifications (l'utilisateur peut aussi les régler un
 * par un dans les paramètres du téléphone).
 *
 * Un canal est figé dès sa création : seuls son nom et sa description
 * changent ensuite. Deux conséquences :
 * - ids versionnés (`messages_v2`) : nouvelle version si l'importance change ;
 * - couper le son ou la vibration dans Kwetu Shop = utiliser une variante du
 *   canal (`_snd` son seul, `_vib` vibration seule, `_off` silencieux). Seules
 *   les variantes utiles existent, les autres sont retirées.
 *
 * Le serveur choisit l'id envoyé (`androidChannel`, lib/notify/rules.ts) :
 * garder la version et les suffixes en phase des deux côtés.
 */
import * as Notifications from "expo-notifications";
import { AndroidImportance, AndroidNotificationVisibility } from "expo-notifications";
import { Platform } from "react-native";

import { translate, type MsgKey } from "@/src/i18n";
import { kvGet, kvSet, openOfflineDb } from "@/src/offline/db";

const CHANNEL_VERSION = "v2";
/** Canaux d'avant les versions : réglages figés, parfois muets. */
const LEGACY_CHANNEL_IDS = [
  "delivery",
  "messages",
  "orders",
  "security",
  "shops",
  "promotions",
  "default",
];
const SUFFIXES = ["", "_snd", "_vib", "_off"] as const;
type Suffix = (typeof SUFFIXES)[number];

export type AlertSettings = {
  sound: boolean;
  vibration: boolean;
  /** Heures silencieuses activées : canaux muets nécessaires en plus. */
  quiet: boolean;
};

const DEFAULT_ALERTS: AlertSettings = { sound: true, vibration: true, quiet: false };
const SETTINGS_KEY = "notify.alerts";

/**
 * MAX / HIGH = bannière en haut de l'écran + son du téléphone, même
 * téléphone verrouillé.
 */
const CHANNELS: {
  id: string;
  name: MsgKey;
  importance: AndroidImportance;
  description: MsgKey;
  /** Texte visible sur l'écran verrouillé (sauf sécurité : codes, connexions). */
  lockscreen: AndroidNotificationVisibility;
  sound: boolean;
}[] = [
  { id: "delivery", name: "chDelivery", importance: AndroidImportance.MAX, description: "chDeliveryDesc", lockscreen: AndroidNotificationVisibility.PUBLIC, sound: true },
  { id: "messages", name: "chMessages", importance: AndroidImportance.MAX, description: "chMessagesDesc", lockscreen: AndroidNotificationVisibility.PUBLIC, sound: true },
  { id: "orders", name: "chOrders", importance: AndroidImportance.MAX, description: "chOrdersDesc", lockscreen: AndroidNotificationVisibility.PUBLIC, sound: true },
  { id: "security", name: "chSecurity", importance: AndroidImportance.HIGH, description: "chSecurityDesc", lockscreen: AndroidNotificationVisibility.PRIVATE, sound: true },
  { id: "shops", name: "chShops", importance: AndroidImportance.HIGH, description: "chShopsDesc", lockscreen: AndroidNotificationVisibility.PUBLIC, sound: true },
  { id: "promotions", name: "chPromotions", importance: AndroidImportance.DEFAULT, description: "chPromotionsDesc", lockscreen: AndroidNotificationVisibility.PUBLIC, sound: false },
  { id: "default", name: "chDefault", importance: AndroidImportance.HIGH, description: "chDefaultDesc", lockscreen: AndroidNotificationVisibility.PUBLIC, sound: true },
];

function suffixFor(sound: boolean, vibration: boolean): Suffix {
  if (sound) return vibration ? "" : "_snd";
  return vibration ? "_vib" : "_off";
}

async function readAlerts(): Promise<AlertSettings> {
  await openOfflineDb();
  try {
    const raw = kvGet(SETTINGS_KEY);
    return raw ? { ...DEFAULT_ALERTS, ...(JSON.parse(raw) as AlertSettings) } : DEFAULT_ALERTS;
  } catch {
    return DEFAULT_ALERTS;
  }
}

/** Canal à utiliser pour une notification créée par l'app elle-même. */
export async function currentChannelId(base: string) {
  const alerts = await readAlerts();
  return `${base}_${CHANNEL_VERSION}${suffixFor(alerts.sound, alerts.vibration)}`;
}

/** Dernier état appliqué : évite de refaire les appels natifs à chaque retrait. */
let applied = "";

/**
 * Crée les canaux correspondant aux réglages (les derniers connus si absents)
 * et retire les variantes inutiles. Appelé aussi quand la langue change.
 */
export async function ensureChannels(next?: AlertSettings) {
  if (Platform.OS !== "android") return;
  const alerts = next ?? (await readAlerts());
  if (next) {
    await openOfflineDb();
    kvSet(
      SETTINGS_KEY,
      JSON.stringify({ sound: next.sound, vibration: next.vibration, quiet: next.quiet }),
    );
  }
  const main = suffixFor(alerts.sound, alerts.vibration);
  const signature = `${main}|${alerts.quiet}|${translate("chMessages")}`;
  if (signature === applied) return;

  const wanted = new Set<Suffix>([main, ...(alerts.quiet ? (["_off"] as const) : [])]);
  const silentLabel = translate("chSilent");
  await Promise.all(
    CHANNELS.flatMap((channel) =>
      [...wanted].map((suffix) => {
        const sound = channel.sound && (suffix === "" || suffix === "_snd");
        const vibrate = channel.sound && (suffix === "" || suffix === "_vib");
        const name = translate(channel.name);
        return Notifications.setNotificationChannelAsync(
          `${channel.id}_${CHANNEL_VERSION}${suffix}`,
          {
            // Deux canaux côte à côte (heures silencieuses) : noms distincts.
            name: suffix === "_off" && main !== "_off" ? `${name} (${silentLabel})` : name,
            description: translate(channel.description),
            importance: channel.importance,
            // Son de notification par défaut du téléphone (pas de fichier perso).
            sound: sound ? "default" : null,
            enableVibrate: vibrate,
            vibrationPattern: vibrate ? [0, 250, 150, 250] : null,
            showBadge: true,
            enableLights: true,
            lightColor: "#00D68F",
            lockscreenVisibility: channel.lockscreen,
          },
        ).catch(() => null);
      }),
    ),
  );
  const unused = CHANNELS.flatMap((channel) =>
    SUFFIXES.filter((suffix) => !wanted.has(suffix)).map(
      (suffix) => `${channel.id}_${CHANNEL_VERSION}${suffix}`,
    ),
  );
  await Promise.all(
    [...LEGACY_CHANNEL_IDS, ...unused].map((id) =>
      Notifications.deleteNotificationChannelAsync(id).catch(() => null),
    ),
  );
  applied = signature;
}
