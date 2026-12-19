/**
 * Push Android / iOS (expo-notifications, SDK 58).
 *
 * - Canaux Android (push-channels.ts) créés AVANT de demander le jeton : sur
 *   Android 13+ c'est ce qui fait apparaître la demande d'autorisation.
 * - iOS : push Expo → APNs, instantané même app fermée.
 * - Android : ShipShop n'utilise pas Firebase, donc pas de jeton push. Le
 *   téléphone vient chercher ses notifications (push-inbox.ts) : immédiat app
 *   ouverte, différé (15 min au mieux) app fermée.
 * - La demande native n'est jamais faite au lancement : seulement après un
 *   geste explicite (`requestPushPermission`, écran d'onboarding).
 * - Jeton Expo envoyé au serveur (`/api/push/devices`) ; retiré à la
 *   déconnexion. Aucune clé FCM / APNs dans l'app.
 * - Tap sur une notification → écran ciblé (`data.href`, voir
 *   notification-links.ts), app ouverte, en arrière-plan ou fermée.
 * - Messages : boutons « Répondre » (réponse tapée dans la notification)
 *   et « Marquer comme lu ». Sur Android ils marchent même app fermée
 *   (tâche d'arrière-plan) ; sur iOS « Répondre » rouvre l'app.
 * - App ouverte : pas de bannière pour la conversation affichée à l'écran ;
 *   les données (inbox, fil) sont rafraîchies dès qu'une notification arrive.
 * - Pastille de l'icône = total non lu, remise à jour par l'app.
 *
 * Chaque notification porte le compte destinataire (`data.userId`) : celle
 * d'un autre compte resté sur le téléphone ne s'ouvre pas.
 */
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as IntentLauncher from "expo-intent-launcher";
import * as Notifications from "expo-notifications";
import { IosAuthorizationStatus } from "expo-notifications";
import { router, type Href } from "expo-router";
import * as SecureStore from "expo-secure-store";
import * as TaskManager from "expo-task-manager";
import { useEffect, useRef } from "react";
import { Linking, Platform } from "react-native";
import type { QueryClient } from "@tanstack/react-query";

import { api } from "@/src/api";
import { translate } from "@/src/i18n";
import { belongsToAccount, resolveNotificationHref } from "@/src/notification-links";
import { notificationShownClear } from "@/src/offline/db";
import { currentChannelId, ensureChannels } from "@/src/push-channels";
import {
  isPullActive,
  pullNotifications,
  pullToken,
  setPullActive,
  watchInbox,
} from "@/src/push-inbox";
import { usePrefs } from "@/src/prefs";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";

const TOKEN_KEY = "shipshop.pushToken";
const ASKED_KEY = "shipshop.pushAskedAt";
const BATTERY_KEY = "shipshop.batteryUnrestricted";
/** Compte qui reçoit les notifications de ce téléphone. */
const USER_KEY = "shipshop.pushUserId";

export type PushPermission = "granted" | "denied" | "undetermined" | "provisional";

/** Catégorie déclarée sur l'appareil (`categoryId` côté serveur). */
export const MESSAGE_CATEGORY = "message";
const ACTION_REPLY = "reply";
const ACTION_READ = "read";
export const BACKGROUND_NOTIFICATION_TASK = "shipshop-notification-actions";

let handlerInstalled = false;

/** Conversation affichée à l'écran (pas de bannière pour elle). */
let activeConversationId: string | null = null;

export function setActiveConversation(id: string | null) {
  activeConversationId = id;
}

function dataOf(notification: Notifications.Notification) {
  return (notification.request.content.data ?? {}) as Record<string, unknown>;
}

/** Comportement quand une notification arrive app ouverte. */
export function installNotificationHandler() {
  if (handlerInstalled || Platform.OS === "web") return;
  handlerInstalled = true;
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const data = dataOf(notification);
      const sameThread =
        activeConversationId != null && data.conversationId === activeConversationId;
      return {
        shouldShowBanner: !sameThread,
        shouldShowList: !sameThread,
        shouldPlaySound: !sameThread,
        shouldSetBadge: true,
      };
    },
  });
  void ensureCategories();
}

async function ensureCategories() {
  if (Platform.OS === "web") return;
  await Notifications.setNotificationCategoryAsync(MESSAGE_CATEGORY, [
    {
      identifier: ACTION_REPLY,
      buttonTitle: translate("notifReply"),
      textInput: {
        submitButtonTitle: translate("notifSend"),
        placeholder: translate("notifReplyPlaceholder"),
      },
      // Android : envoi sans ouvrir l'app (tâche ci-dessous). iOS : la tâche
      // ne reçoit pas les boutons, l'app s'ouvre et envoie la réponse.
      options: { opensAppToForeground: Platform.OS === "ios" },
    },
    {
      identifier: ACTION_READ,
      buttonTitle: translate("notifMarkRead"),
      options: { opensAppToForeground: false },
    },
  ]).catch(() => null);
}

function toPermission(
  status: Notifications.NotificationPermissionsStatus,
): PushPermission {
  if (Platform.OS === "ios" && status.ios) {
    switch (status.ios.status) {
      case IosAuthorizationStatus.AUTHORIZED:
      case IosAuthorizationStatus.EPHEMERAL:
        return "granted";
      case IosAuthorizationStatus.PROVISIONAL:
        return "provisional";
      case IosAuthorizationStatus.DENIED:
        return "denied";
      default:
        return "undetermined";
    }
  }
  if (status.granted) return "granted";
  return status.status === "denied" ? "denied" : "undetermined";
}

export async function getPushPermission(): Promise<PushPermission> {
  if (Platform.OS === "web") return "denied";
  return toPermission(await Notifications.getPermissionsAsync());
}

export async function canAskPushAgain() {
  if (Platform.OS === "web") return false;
  const status = await Notifications.getPermissionsAsync();
  return status.canAskAgain;
}

/** Réglages de ShipShop changés : canaux Android recréés tout de suite. */
export { ensureChannels as applyAlertSettings } from "@/src/push-channels";
/** Téléphone sans push (Android sans Firebase) : alertes différées app fermée. */
export { isPullActive as isDelayedDelivery } from "@/src/push-inbox";

function projectId() {
  return (
    Constants.easConfig?.projectId ??
    (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)
      ?.eas?.projectId
  );
}

/**
 * Enregistre l'appareil si l'autorisation est déjà accordée.
 * Ne déclenche jamais la demande native.
 */
export async function syncPushRegistration(): Promise<PushPermission> {
  if (Platform.OS === "web" || !Device.isDevice) return "denied";
  if (!useSession.getState().token) return "undetermined";
  await ensureChannels();
  const permission = await getPushPermission();
  if (permission !== "granted" && permission !== "provisional") {
    // Autorisation retirée dans les réglages : le serveur arrête d'envoyer.
    const previous =
      (await SecureStore.getItemAsync(TOKEN_KEY)) ?? (await knownPullToken());
    if (previous) await registerToken(previous, permission).catch(() => undefined);
    await setPullActive(false);
    return permission;
  }
  const token = await expoToken();
  if (token) {
    await registerToken(token, permission);
    await SecureStore.setItemAsync(TOKEN_KEY, token);
    // Vrai push disponible : le téléphone n'a plus à venir chercher.
    const pull = await knownPullToken();
    if (pull) await removeDevice(pull);
    await setPullActive(false);
    return permission;
  }
  await registerToken(await pullToken(), permission);
  await setPullActive(true);
  void pullNotifications();
  return permission;
}

/** Jeton push Expo, ou null si ce téléphone n'en aura pas (Android sans Firebase). */
async function expoToken() {
  const id = projectId();
  if (!id) return null;
  try {
    return (await Notifications.getExpoPushTokenAsync({ projectId: id })).data;
  } catch (error) {
    // Il en a déjà eu un : panne passagère (réseau). Passer en retrait ferait
    // arriver chaque notification deux fois.
    if (await SecureStore.getItemAsync(TOKEN_KEY)) throw error;
    return null;
  }
}

async function knownPullToken() {
  return (await isPullActive()) ? pullToken() : null;
}

async function removeDevice(token: string) {
  await api("/api/push/devices", {
    method: "DELETE",
    body: JSON.stringify({ token }),
  }).catch(() => undefined);
}

async function registerToken(token: string, permission: PushPermission) {
  const { userId } = await api<{ userId?: string }>("/api/push/devices", {
    method: "POST",
    body: JSON.stringify({
      token,
      platform: Platform.OS === "ios" ? "ios" : "android",
      permission,
      deviceName: Device.modelName ?? null,
      appVersion: Constants.expoConfig?.version ?? null,
      locale: Intl.DateTimeFormat().resolvedOptions().locale ?? null,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? null,
    }),
  });
  if (!userId) return;
  const previous = await SecureStore.getItemAsync(USER_KEY).catch(() => null);
  // Autre compte sur ce téléphone : les alertes du précédent disparaissent.
  if (previous && previous !== userId) await clearShownNotifications();
  await SecureStore.setItemAsync(USER_KEY, userId).catch(() => undefined);
}

async function clearShownNotifications() {
  await Notifications.dismissAllNotificationsAsync().catch(() => undefined);
  notificationShownClear();
}

/** Après un tap explicite sur « Activer les notifications ». */
export async function requestPushPermission(): Promise<PushPermission> {
  if (Platform.OS === "web" || !Device.isDevice) return "denied";
  await ensureChannels();
  await SecureStore.setItemAsync(ASKED_KEY, String(Date.now()));
  const current = await Notifications.getPermissionsAsync();
  if (toPermission(current) === "granted") return syncPushRegistration();
  if (!current.canAskAgain) return "denied";
  const result = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: true, allowSound: true },
  });
  const permission = toPermission(result);
  if (permission === "granted" || permission === "provisional") {
    return syncPushRegistration();
  }
  return permission;
}

export async function pushAskedAt() {
  const raw = await SecureStore.getItemAsync(ASKED_KEY).catch(() => null);
  return raw ? Number(raw) : null;
}

/** « Plus tard » : l'écran d'explication ne revient pas tout seul. */
export async function markPushAsked() {
  await SecureStore.setItemAsync(ASKED_KEY, String(Date.now())).catch(() => undefined);
}

/** Page « Notifications » de ShipShop dans les réglages du téléphone. */
export async function openNotificationSettings() {
  const pkg = Constants.expoConfig?.android?.package;
  if (Platform.OS === "android" && pkg) {
    try {
      await IntentLauncher.startActivityAsync(
        IntentLauncher.ActivityAction.APP_NOTIFICATION_SETTINGS,
        { extra: { "android.provider.extra.APP_PACKAGE": pkg } },
      );
      return;
    } catch {
      // Écran absent sur ce téléphone : réglages généraux de l'app.
    }
  }
  await Linking.openSettings();
}

/**
 * Android : sortir ShipShop de l'« optimisation de la batterie ». Sur beaucoup
 * de téléphones (Tecno, Infinix, itel, Xiaomi…) le système coupe les apps
 * fermées et retarde leurs notifications tant que ShipShop n'y est pas exclu.
 *
 * Ouvre directement la fenêtre système « Autoriser ShipShop à toujours
 * fonctionner en arrière-plan ? » (un seul tap sur « Autoriser »).
 * Si le téléphone ne la propose pas : liste des apps, puis réglages de l'app.
 *
 * Renvoie true si l'utilisateur a accepté dans la fenêtre système (le choix
 * est retenu pour afficher « Actif » dans les réglages).
 */
export async function openBatteryOptimizationSettings(): Promise<boolean> {
  if (Platform.OS !== "android") {
    await openNotificationSettings();
    return false;
  }
  const pkg = Constants.expoConfig?.android?.package;
  try {
    if (!pkg) throw new Error("package inconnu");
    const result = await IntentLauncher.startActivityAsync(
      IntentLauncher.ActivityAction.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
      { data: `package:${pkg}` },
    );
    const allowed = result.resultCode === IntentLauncher.ResultCode.Success;
    if (allowed) {
      await SecureStore.setItemAsync(BATTERY_KEY, "1").catch(() => undefined);
    }
    return allowed;
  } catch {
    // Fenêtre directe indisponible (surcouche constructeur) : écran général.
  }
  try {
    await IntentLauncher.startActivityAsync(
      IntentLauncher.ActivityAction.IGNORE_BATTERY_OPTIMIZATION_SETTINGS,
    );
  } catch {
    await Linking.openSettings();
  }
  return false;
}

/** true si l'utilisateur a déjà accepté la fenêtre « arrière-plan » (Android). */
export async function isBatteryUnrestricted() {
  if (Platform.OS !== "android") return true;
  const raw = await SecureStore.getItemAsync(BATTERY_KEY).catch(() => null);
  return raw === "1";
}

/** Notification locale dans 3 s : vérifie son, bannière, badge et ouverture. */
export async function sendTestNotification() {
  if (Platform.OS === "web") return false;
  await ensureChannels();
  installNotificationHandler();
  await Notifications.scheduleNotificationAsync({
    content: {
      title: translate("notifTestTitle"),
      body: translate("notifTestBody"),
      data: { href: "/messages", test: true },
      sound: "default",
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 3,
      channelId: await currentChannelId("messages"),
    },
  });
  return true;
}

/**
 * Déconnexion : ce téléphone ne reçoit plus rien pour ce compte, et les
 * notifications déjà affichées (noms, messages) quittent l'écran.
 */
export async function unregisterPush() {
  if (Platform.OS === "web") return;
  const expo = await SecureStore.getItemAsync(TOKEN_KEY).catch(() => null);
  const pull = await knownPullToken().catch(() => null);
  await setPullActive(false);
  await Promise.all([expo, pull].flatMap((token) => (token ? [removeDevice(token)] : [])));
  await SecureStore.deleteItemAsync(USER_KEY).catch(() => undefined);
  pendingOpen = null;
  await clearShownNotifications();
  syncAppBadge(0);
}

/** Réponses déjà traitées (la tâche et l'écouteur peuvent voir la même). */
const handledActions = new Set<string>();

function responseKey(id: string, action: string) {
  return `${id}|${action}`;
}

/** Garantit le jeton de session, y compris dans une tâche sans interface. */
async function ensureSession() {
  const state = useSession.getState();
  if (!state.ready) await state.hydrate();
  return useSession.getState().token;
}

async function sendReply(conversationId: string, text: string) {
  const body = text.trim().slice(0, 2000);
  if (!body || !(await ensureSession())) return false;
  await api(`/api/conversations/${encodeURIComponent(conversationId)}`, {
    method: "POST",
    body: JSON.stringify({ body }),
  });
  return true;
}

async function markRead(conversationId: string) {
  if (!(await ensureSession())) return;
  const path = `/api/conversations/${encodeURIComponent(conversationId)}`;
  await api(`${path}/read`, { method: "POST", body: "{}" }).catch(() =>
    api(path, { method: "GET" }),
  );
}

/** Retire de la barre de notifications celles d'une conversation. */
export async function dismissConversationNotifications(conversationId: string) {
  if (Platform.OS === "web") return;
  const presented = await Notifications.getPresentedNotificationsAsync().catch(() => []);
  await Promise.all(
    presented
      .filter((n) => dataOf(n).conversationId === conversationId)
      .map((n) => Notifications.dismissNotificationAsync(n.request.identifier).catch(() => undefined)),
  );
}

/** Pastille de l'icône (lanceurs Android compatibles, iOS). */
let lastBadge = -1;
export function syncAppBadge(count: number) {
  if (Platform.OS === "web") return;
  const next = Math.max(0, Math.min(999, Math.floor(count)));
  if (next === lastBadge) return;
  lastBadge = next;
  void Notifications.setBadgeCountAsync(next).catch(() => false);
}

/**
 * Bouton d'action (Répondre / Marquer comme lu). Renvoie true si traité.
 * Appelé par l'écouteur (app vivante) et par la tâche (Android, app fermée).
 */
async function handleAction(input: {
  notificationId: string;
  actionIdentifier: string;
  userText?: string | null;
  data: Record<string, unknown>;
}) {
  const { actionIdentifier: action } = input;
  if (action !== ACTION_REPLY && action !== ACTION_READ) return false;
  const conversationId =
    typeof input.data.conversationId === "string" ? input.data.conversationId : null;
  if (!conversationId) return false;
  const key = responseKey(input.notificationId, action);
  if (handledActions.has(key)) return true;
  handledActions.add(key);
  try {
    if (action === ACTION_REPLY) {
      const sent = await sendReply(conversationId, input.userText ?? "");
      if (!sent) handledActions.delete(key);
    } else {
      await markRead(conversationId);
    }
  } catch {
    handledActions.delete(key);
  }
  await Notifications.dismissNotificationAsync(input.notificationId).catch(() => undefined);
  return true;
}

/** Ouvre l'écran ; réessaie si le navigateur n'est pas encore monté. */
function navigateTo(href: string, attempt = 0) {
  try {
    router.push(href as Href);
  } catch {
    if (attempt < 6) setTimeout(() => navigateTo(href, attempt + 1), 250);
  }
}

/** Notification touchée sans être connecté : écran ouvert après la connexion. */
let pendingOpen: { data: Record<string, unknown>; at: number } | null = null;
const PENDING_OPEN_MS = 15 * 60_000;

async function openTarget(data: Record<string, unknown>) {
  const href = resolveNotificationHref(data);
  if (!href) return;
  if (!useSession.getState().token) {
    pendingOpen = { data, at: Date.now() };
    useSession.getState().openAuth();
    return;
  }
  const account = await SecureStore.getItemAsync(USER_KEY).catch(() => null);
  if (!belongsToAccount(data, account)) {
    showToast(translate("notifOtherAccount"), "info");
    return;
  }
  navigateTo(href);
}

/** Après connexion (compte connu) : reprend la notification touchée avant. */
function openPending() {
  const pending = pendingOpen;
  pendingOpen = null;
  if (pending && Date.now() - pending.at < PENDING_OPEN_MS) void openTarget(pending.data);
}

function trackOpened(data: Record<string, unknown>) {
  const jobId = typeof data.jobId === "string" ? data.jobId : null;
  if (jobId && useSession.getState().token) {
    void api("/api/push/opened", {
      method: "POST",
      body: JSON.stringify({ jobId }),
    }).catch(() => undefined);
  }
}

function handleResponse(response: Notifications.NotificationResponse) {
  const notification = response.notification;
  const data = dataOf(notification);
  if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) {
    void handleAction({
      notificationId: notification.request.identifier,
      actionIdentifier: response.actionIdentifier,
      userText: response.userText,
      data,
    }).then((handled) => {
      // iOS : « Répondre » a rouvert l'app → afficher la conversation.
      if (handled && Platform.OS === "ios" && response.actionIdentifier === ACTION_REPLY) {
        void openTarget(data);
      }
    });
    return;
  }
  trackOpened(data);
  void openTarget(data);
}

/** Charge utile de la tâche : réponse (bouton) ou notification reçue. */
function parseTaskPayload(raw: unknown) {
  if (!raw || typeof raw !== "object") return null;
  const payload = raw as Record<string, unknown>;
  const actionIdentifier =
    typeof payload.actionIdentifier === "string" ? payload.actionIdentifier : null;
  if (!actionIdentifier) return null;
  const notification = payload.notification as Notifications.Notification | undefined;
  let data: Record<string, unknown> = notification ? dataOf(notification) : {};
  if (!Object.keys(data).length && typeof payload.dataString === "string") {
    try {
      data = JSON.parse(payload.dataString) as Record<string, unknown>;
    } catch {
      data = {};
    }
  }
  return {
    notificationId: notification?.request?.identifier ?? String(data.messageId ?? ""),
    actionIdentifier,
    userText: typeof payload.userText === "string" ? payload.userText : null,
    data,
  };
}

// Tâche définie au chargement du module (doc SDK 58) : sur Android elle
// reçoit aussi les boutons d'action quand l'app est en arrière-plan / fermée.
if (Platform.OS !== "web" && !TaskManager.isTaskDefined(BACKGROUND_NOTIFICATION_TASK)) {
  TaskManager.defineTask(BACKGROUND_NOTIFICATION_TASK, async ({ data }) => {
    const parsed = parseTaskPayload(data);
    if (parsed) await handleAction(parsed).catch(() => undefined);
    return Notifications.BackgroundNotificationTaskResult.NewData;
  });
  void Notifications.registerTaskAsync(BACKGROUND_NOTIFICATION_TASK).catch(() => null);
}

// Le module natif n'existe pas sur web : choisi une fois au chargement
// (Platform.OS ne change jamais), donc l'ordre des hooks reste stable.
const useLastResponse: () => Notifications.NotificationResponse | null | undefined =
  Platform.OS === "web" ? () => null : Notifications.useLastNotificationResponse;

/**
 * À monter une fois dans le layout racine : enregistrement, renouvellement
 * du jeton, ouverture depuis une notification (y compris app fermée).
 */
export function usePushNotifications(queryClient?: QueryClient) {
  const token = useSession((state) => state.token);
  const ready = useSession((state) => state.ready);
  const lastResponse = useLastResponse();
  const handledCold = useRef<string | null>(null);

  // Langue de l'app changée → noms des canaux et des boutons traduits.
  const locale = usePrefs((state) => state.locale);
  const prefsReady = usePrefs((state) => state.ready);
  useEffect(() => {
    if (Platform.OS === "web" || !prefsReady) return;
    void ensureChannels();
    void ensureCategories();
  }, [locale, prefsReady]);

  // Notification reçue app ouverte → données à jour sans attendre le polling.
  useEffect(() => {
    if (Platform.OS === "web" || !queryClient) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const sub = Notifications.addNotificationReceivedListener(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        void queryClient.invalidateQueries({ type: "active" });
      }, 300);
    });
    return () => {
      if (timer) clearTimeout(timer);
      sub.remove();
    };
  }, [queryClient]);

  useEffect(() => {
    installNotificationHandler();
  }, []);

  useEffect(() => {
    if (!ready || !token || Platform.OS === "web") return;
    let onboarding: ReturnType<typeof setTimeout> | null = null;
    void syncPushRegistration()
      .finally(openPending)
      .then(async (permission) => {
        // Écran d'explication une seule fois, jamais la demande native à froid.
        if (permission !== "undetermined" || (await pushAskedAt())) return;
        onboarding = setTimeout(() => router.push("/notifications-onboarding" as Href), 4000);
      })
      .catch(() => undefined);
    const sub = Notifications.addPushTokenListener(() => {
      void syncPushRegistration().catch(() => undefined);
    });
    const stopInbox = watchInbox();
    return () => {
      if (onboarding) clearTimeout(onboarding);
      sub.remove();
      stopInbox();
    };
  }, [ready, token]);

  // App ouverte ou en arrière-plan
  useEffect(() => {
    if (Platform.OS === "web") return;
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      handledCold.current = responseKey(
        response.notification.request.identifier,
        response.actionIdentifier,
      );
      handleResponse(response);
    });
    return () => sub.remove();
  }, []);

  // App lancée depuis une notification (fermée)
  useEffect(() => {
    if (!ready || !lastResponse) return;
    const id = responseKey(
      lastResponse.notification.request.identifier,
      lastResponse.actionIdentifier,
    );
    if (handledCold.current === id) return;
    handledCold.current = id;
    handleResponse(lastResponse);
    void Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
  }, [ready, lastResponse]);
}
