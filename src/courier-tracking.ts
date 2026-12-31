/**
 * Suivi GPS du livreur, limité aux courses actives.
 *
 * - Tâche d'arrière-plan expo-task-manager + expo-location (SDK 58), avec
 *   service de premier plan Android (notification « Course en cours »).
 *   Définie au niveau module : ce fichier est importé en tête de
 *   `app/_layout.tsx`.
 * - Fréquence adaptative : vers la boutique (économe), en route (normal),
 *   près du client (rapide).
 * - Tampon hors ligne (SQLite kv) : les points sont renvoyés en lot au
 *   retour du réseau ; le serveur les horodate et les valide.
 * - Le serveur répond `tracking: false` quand plus aucune course n'est
 *   active : le suivi s'arrête tout seul.
 *
 * Limites honnêtes : Android (économiseurs constructeurs) et iOS peuvent
 * suspendre ou espacer les mises à jour ; si l'autorisation « Toujours »
 * est refusée, le suivi ne fonctionne qu'écran ouvert.
 */
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";

import { ApiError, api } from "@/src/api";
import { watchDeviceCoords } from "@/src/geo";
import { kvGet, kvSet, openOfflineDb } from "@/src/offline/db";
import { pullNotifications } from "@/src/push-inbox";
import { useSession } from "@/src/session";

export const COURIER_LOCATION_TASK = "shipshop-courier-location";

const BUFFER_KEY = "courier.gps.buffer";
const COURIER_KEY = "courier.gps.courierId";
const PROFILE_KEY = "courier.gps.profile";
const MAX_BUFFER = 300;
const BATCH = 50;

export type TrackingProfile = "to_store" | "in_transit" | "near";
export type TrackingMode = "background" | "foreground" | "off";

type BufferedPoint = {
  lat: number;
  lng: number;
  accuracy: number | null;
  speed: number | null;
  heading: number | null;
  timestamp: number;
  mocked: boolean | null;
};

const PROFILES: Record<
  TrackingProfile,
  { accuracy: Location.Accuracy; timeInterval: number; distanceInterval: number }
> = {
  to_store: { accuracy: Location.Accuracy.Balanced, timeInterval: 15_000, distanceInterval: 40 },
  in_transit: { accuracy: Location.Accuracy.High, timeInterval: 6_000, distanceInterval: 15 },
  near: { accuracy: Location.Accuracy.Highest, timeInterval: 3_000, distanceInterval: 6 },
};

function readBuffer(): BufferedPoint[] {
  try {
    const raw = kvGet(BUFFER_KEY);
    const list = raw ? (JSON.parse(raw) as BufferedPoint[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writeBuffer(points: BufferedPoint[]) {
  kvSet(BUFFER_KEY, JSON.stringify(points.slice(-MAX_BUFFER)));
}

function toPoint(location: Location.LocationObject): BufferedPoint {
  const c = location.coords;
  const clean = (v: number | null | undefined) =>
    typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
  return {
    lat: c.latitude,
    lng: c.longitude,
    accuracy: clean(c.accuracy),
    speed: clean(c.speed),
    heading: clean(c.heading),
    timestamp: Math.round(location.timestamp || Date.now()),
    mocked: location.mocked ?? null,
  };
}

let flushing: Promise<void> | null = null;

/** Envoie le tampon au serveur (lots de 50). */
export function flushCourierPoints(): Promise<void> {
  if (flushing) return flushing;
  flushing = (async () => {
    await openOfflineDb();
    const courierId = kvGet(COURIER_KEY);
    if (!courierId) return;
    if (!useSession.getState().ready) await useSession.getState().hydrate();
    if (!useSession.getState().token) return;
    let buffer = readBuffer();
    while (buffer.length) {
      const batch = buffer.slice(0, BATCH);
      try {
        const res = await api<{ tracking?: boolean }>(
          `/api/couriers/${courierId}/location`,
          { method: "POST", body: JSON.stringify({ points: batch }) },
        );
        buffer = buffer.slice(batch.length);
        writeBuffer(buffer);
        if (res.tracking === false) {
          writeBuffer([]);
          await stopCourierTracking();
          return;
        }
      } catch (error) {
        if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
          writeBuffer([]);
          await stopCourierTracking();
        }
        // Réseau absent : on garde le tampon pour plus tard.
        return;
      }
    }
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

function enqueue(locations: Location.LocationObject[]) {
  if (!locations.length) return;
  const buffer = readBuffer();
  buffer.push(...locations.map(toPoint));
  writeBuffer(buffer);
}

// ─── Tâche d'arrière-plan (niveau module, obligatoire) ──────────────
if (Platform.OS !== "web") {
  try {
    TaskManager.defineTask<{ locations?: Location.LocationObject[] }>(
      COURIER_LOCATION_TASK,
      async ({ data, error }) => {
        if (error) return;
        await openOfflineDb();
        enqueue(data?.locations ?? []);
        await flushCourierPoints();
        // Le téléphone est déjà réveillé : le livreur reçoit aussi ses alertes.
        await pullNotifications({ minGapMs: 45_000 });
      },
    );
  } catch {
    // Expo Go / module absent : repli au suivi premier plan.
  }
}

async function backgroundAvailable() {
  if (Platform.OS === "web") return false;
  try {
    return await TaskManager.isAvailableAsync();
  } catch {
    return false;
  }
}

export async function isBackgroundTrackingRunning() {
  if (!(await backgroundAvailable())) return false;
  try {
    return await Location.hasStartedLocationUpdatesAsync(COURIER_LOCATION_TASK);
  } catch {
    return false;
  }
}

export type PermissionState = {
  foreground: boolean;
  background: boolean;
  servicesEnabled: boolean;
};

export async function courierLocationPermissions(): Promise<PermissionState> {
  if (Platform.OS === "web") return { foreground: true, background: false, servicesEnabled: true };
  const [fg, bg, services] = await Promise.all([
    Location.getForegroundPermissionsAsync(),
    Location.getBackgroundPermissionsAsync().catch(() => ({ granted: false })),
    Location.hasServicesEnabledAsync().catch(() => false),
  ]);
  return { foreground: fg.granted, background: bg.granted, servicesEnabled: services };
}

/**
 * Demande les autorisations (après explication à l'écran).
 * L'arrière-plan exige d'abord le premier plan.
 */
export async function requestCourierLocationPermissions(): Promise<PermissionState> {
  if (Platform.OS === "web") return courierLocationPermissions();
  const fg = await Location.requestForegroundPermissionsAsync();
  if (!fg.granted) return courierLocationPermissions();
  await Location.requestBackgroundPermissionsAsync().catch(() => null);
  return courierLocationPermissions();
}

/**
 * Démarre (ou ajuste) le suivi pour une course active.
 * Renvoie le mode réellement obtenu.
 */
export async function startCourierTracking(
  courierId: string,
  profile: TrackingProfile,
): Promise<TrackingMode> {
  await openOfflineDb();
  kvSet(COURIER_KEY, courierId);
  const perms = await courierLocationPermissions();
  if (!perms.foreground || !perms.servicesEnabled) return "off";
  if (!perms.background || !(await backgroundAvailable())) return "foreground";

  const running = await isBackgroundTrackingRunning();
  if (running && kvGet(PROFILE_KEY) === profile) return "background";
  const options = PROFILES[profile];
  await Location.startLocationUpdatesAsync(COURIER_LOCATION_TASK, {
    accuracy: options.accuracy,
    timeInterval: options.timeInterval,
    distanceInterval: options.distanceInterval,
    deferredUpdatesInterval: options.timeInterval,
    pausesUpdatesAutomatically: false,
    activityType: Location.ActivityType.OtherNavigation,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: "Course en cours",
      notificationBody:
        "Kuetu Shop partage ta position avec le client jusqu’à la livraison.",
      notificationColor: "#00D68F",
      killServiceOnDestroy: false,
    },
  });
  kvSet(PROFILE_KEY, profile);
  return "background";
}

export async function stopCourierTracking() {
  try {
    if (await isBackgroundTrackingRunning()) {
      await Location.stopLocationUpdatesAsync(COURIER_LOCATION_TASK);
    }
  } catch {
    // déjà arrêté
  }
  kvSet(PROFILE_KEY, "");
  kvSet(COURIER_KEY, "");
}

/**
 * Repli écran ouvert (autorisation « Toujours » refusée, Expo Go, web).
 */
export function watchCourierForeground(courierId: string) {
  void openOfflineDb().then(() => kvSet(COURIER_KEY, courierId));
  const stop = watchDeviceCoords((coords) => {
    const buffer = readBuffer();
    buffer.push({
      lat: coords.latitude,
      lng: coords.longitude,
      accuracy: coords.accuracy,
      speed: null,
      heading: null,
      timestamp: Date.now(),
      mocked: null,
    });
    writeBuffer(buffer);
    void flushCourierPoints();
  });
  return stop;
}

export function profileForStage(stage: string | null | undefined): TrackingProfile {
  if (stage === "NEAR_DESTINATION" || stage === "ARRIVED") return "near";
  if (stage === "IN_TRANSIT" || stage === "PICKED_UP") return "in_transit";
  return "to_store";
}

export function pendingPointCount() {
  return readBuffer().length;
}
