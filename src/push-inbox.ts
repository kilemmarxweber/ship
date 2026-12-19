/**
 * Notifications natives SANS service push (Android sans Firebase).
 *
 * Le serveur garde les alertes du téléphone (`/api/push/inbox`) ; l'app vient
 * les chercher et les affiche elle-même dans la barre du système : bannière,
 * son, écran verrouillé, pastille, ouverture de l'écran visé.
 *
 * Quand l'app vient-elle les chercher ?
 * - app ouverte : toutes les 20 s, et dès qu'elle revient au premier plan ;
 * - course en cours (livreur) : avec les envois de position, écran éteint ;
 * - app en arrière-plan ou fermée : tâche expo-background-task (WorkManager),
 *   AU MIEUX toutes les 15 min. Android décide du moment : plus tard si le
 *   téléphone dort, jamais après un « Forcer l'arrêt ».
 *
 * SQLite (`notification_shown`) retient ce qui est déjà affiché : une même
 * notification ne sonne pas deux fois, même si l'accusé s'est perdu.
 *
 * Dès qu'un vrai jeton push existe (iOS/APNs), ce mode est coupé.
 */
import { requireOptionalNativeModule } from "expo";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import * as TaskManager from "expo-task-manager";
import { AppState, Platform } from "react-native";

import { api } from "@/src/api";
import {
  kvGet,
  kvSet,
  notificationAcked,
  notificationAcksPending,
  notificationRemember,
  notificationShown,
  openOfflineDb,
} from "@/src/offline/db";
import { usePrefs } from "@/src/prefs";
import { ensureChannels, type AlertSettings } from "@/src/push-channels";
import { useSession } from "@/src/session";

const PULL_TOKEN_KEY = "shipshop.pullToken";
const ACTIVE_KEY = "push.pull";
export const INBOX_TASK = "shipshop-notification-inbox";

const FOREGROUND_MS = 20_000;
/** Minimum accepté par Android pour une tâche périodique. */
const BACKGROUND_MINUTES = 15;
const KEEP_SHOWN_MS = 7 * 24 * 3600_000;
/** Une page affichée est accusée par la demande suivante. */
const MAX_PAGES = 4;

type InboxNotification = {
  deliveryId: string;
  jobId: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  groupKey: string | null;
  categoryId: string | null;
  channelId: string;
  sound: boolean;
};

type InboxResponse =
  | { registered: false }
  | {
      registered: true;
      badge: number;
      hasMore: boolean;
      settings: AlertSettings & { enabled: boolean };
      notifications: InboxNotification[];
    };

/**
 * Le module natif manque dans les apps installées avant son ajout : une mise
 * à jour à distance (EAS Update) ne doit pas les faire planter.
 */
const BackgroundTask: typeof import("expo-background-task") | null =
  Platform.OS !== "web" && requireOptionalNativeModule("ExpoBackgroundTask")
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require("expo-background-task") as typeof import("expo-background-task"))
    : null;

function uuid4() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () =>
    Math.floor(Math.random() * 16).toString(16),
  );
}

/** Identifiant de ce téléphone. Seul, il ne donne accès à rien (session exigée). */
export async function pullToken() {
  const known = await SecureStore.getItemAsync(PULL_TOKEN_KEY).catch(() => null);
  if (known) return known;
  const token = `pull:${uuid4()}`;
  await SecureStore.setItemAsync(PULL_TOKEN_KEY, token);
  return token;
}

export async function isPullActive() {
  await openOfflineDb();
  return kvGet(ACTIVE_KEY) === "1";
}

export async function setPullActive(active: boolean) {
  await openOfflineDb();
  kvSet(ACTIVE_KEY, active ? "1" : "0");
  if (!BackgroundTask) return;
  try {
    const registered = await TaskManager.isTaskRegisteredAsync(INBOX_TASK);
    if (active && !registered) {
      await BackgroundTask.registerTaskAsync(INBOX_TASK, {
        minimumInterval: BACKGROUND_MINUTES,
      });
    } else if (!active && registered) {
      await BackgroundTask.unregisterTaskAsync(INBOX_TASK);
    }
  } catch {
    // Tâche refusée par le système : il reste le retrait app ouverte.
  }
}

async function present(item: InboxNotification, badge: number) {
  await Notifications.scheduleNotificationAsync({
    // Même conversation / commande : la nouvelle remplace l'ancienne.
    identifier: item.groupKey ?? item.jobId,
    content: {
      title: item.title,
      body: item.body,
      data: item.data,
      sound: item.sound ? "default" : false,
      badge,
      ...(item.categoryId ? { categoryIdentifier: item.categoryId } : {}),
    },
    trigger: Platform.OS === "android" ? { channelId: item.channelId } : null,
  });
}

let running: Promise<void> | null = null;
let lastPullAt = 0;

/** Va chercher et affiche les notifications en attente. Ne lève jamais. */
export function pullNotifications(opts: { minGapMs?: number } = {}): Promise<void> {
  if (Platform.OS === "web") return Promise.resolve();
  if (running) return running;
  if (opts.minGapMs && Date.now() - lastPullAt < opts.minGapMs) return Promise.resolve();
  lastPullAt = Date.now();
  running = pullOnce()
    .catch(() => undefined)
    .finally(() => {
      running = null;
    });
  return running;
}

async function pullOnce() {
  if (!(await isPullActive())) return;
  if (!useSession.getState().ready) await useSession.getState().hydrate();
  // App réveillée sans écran : langue des canaux pas encore chargée.
  if (!usePrefs.getState().ready) await usePrefs.getState().hydrate();
  const session = useSession.getState().token;
  if (!session) return;
  const token = await pullToken();

  for (let page = 0; page < MAX_PAGES; page++) {
    const ack = notificationAcksPending();
    const res = await api<InboxResponse>("/api/push/inbox", {
      method: "POST",
      body: JSON.stringify({ token, ack }),
    });
    // Déconnexion pendant la requête : ne rien afficher de l'ancien compte.
    if (useSession.getState().token !== session) return;
    if (!res.registered) {
      const { syncPushRegistration } = await import("@/src/push");
      await syncPushRegistration();
      return;
    }
    notificationAcked(ack);
    await ensureChannels(res.settings);
    for (const item of res.notifications) {
      if (!notificationShown(item.jobId)) await present(item, res.badge);
      notificationRemember(
        { jobId: item.jobId, deliveryId: item.deliveryId, shownAt: Date.now() },
        KEEP_SHOWN_MS,
      );
    }
    // App ouverte : la pastille suit l'inbox (messages + commentaires).
    if (AppState.currentState !== "active") {
      await Notifications.setBadgeCountAsync(res.badge).catch(() => false);
    }
    if (!res.notifications.length) return;
  }
}

/** App ouverte : retrait régulier. Renvoie la fonction d'arrêt. */
export function watchInbox() {
  if (Platform.OS === "web") return () => undefined;
  let timer: ReturnType<typeof setInterval> | null = null;
  const start = () => {
    if (timer) return;
    void pullNotifications();
    timer = setInterval(() => void pullNotifications(), FOREGROUND_MS);
  };
  const stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };
  if (AppState.currentState === "active") start();
  const sub = AppState.addEventListener("change", (state) => {
    if (state === "active") start();
    else if (state === "background") stop();
  });
  return () => {
    stop();
    sub.remove();
  };
}

// Définie au chargement du module : Android peut réveiller l'app sans écran.
if (BackgroundTask && !TaskManager.isTaskDefined(INBOX_TASK)) {
  const { BackgroundTaskResult } = BackgroundTask;
  TaskManager.defineTask(INBOX_TASK, async () => {
    await pullNotifications();
    return BackgroundTaskResult.Success;
  });
}
