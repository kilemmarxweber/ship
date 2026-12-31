import {
  ConnectionQuality,
  Room,
  RoomEvent,
  Track,
  type LocalVideoTrack,
} from "livekit-client";
import { Platform } from "react-native";

import {
  layerEncodings,
  LIVE_QUALITY_PROFILES,
  lowestProfile,
  nextNetworkStep,
  qualityCeiling,
  type LiveQualityChoice,
  type LiveQualityProfileId,
  type LiveQualityStatsSnapshot,
  type NetworkStep,
} from "@/src/live-quality";

const STATS_INTERVAL_MS = 3_000;
/** iPhone : toutes les tailles doivent garder la même cadence. */
const KEYS =
  Platform.OS === "ios"
    ? (["maxBitrate", "scaleResolutionDownBy"] as const)
    : (["maxBitrate", "maxFramerate", "scaleResolutionDownBy"] as const);
/** Contrôles de suite où le téléphone peine avant de baisser d'un cran. */
const CPU_STRIKES = 3;

function targetFromQuality(quality: ConnectionQuality): LiveQualityProfileId | null {
  if (quality === ConnectionQuality.Lost || quality === ConnectionQuality.Poor) return "economy";
  if (quality === ConnectionQuality.Good) return "standard";
  if (quality === ConnectionQuality.Excellent) return "high";
  return null;
}

function cameraTrack(room: Room) {
  const pub = room.localParticipant.getTrackPublication(Track.Source.Camera);
  if (!pub || pub.isMuted) return null;
  return (pub.track as LocalVideoTrack | undefined) ?? null;
}

/** Taille réelle de la caméra (null tant qu'elle ne filme pas). */
function captureSize(track: LocalVideoTrack | null) {
  const settings = track?.mediaStreamTrack?.getSettings?.();
  return typeof settings?.width === "number" && typeof settings.height === "number" && settings.width > 0
    ? { width: settings.width, height: settings.height }
    : null;
}

/**
 * Règle ce qui est envoyé, sans jamais toucher à la caméra : restartTrack /
 * setCameraEnabled en plein live ferme la session Android dès que le réseau
 * vacille. Renvoie true si quelque chose a changé.
 */
async function applyToSender(
  track: LocalVideoTrack,
  profileId: LiveQualityProfileId,
  shortSide: number | null,
) {
  const sender = track.sender;
  if (!sender || typeof sender.getParameters !== "function") return false;
  // Copie : l'objet rendu est la mémoire interne du module natif. Le modifier
  // ferait croire que le réglage est passé même quand le téléphone le refuse.
  const params = JSON.parse(JSON.stringify(sender.getParameters())) as RTCRtpSendParameters;
  const list = params.encodings;
  if (!list?.length) return false;
  const wanted = layerEncodings(profileId, list.length, shortSide);
  let changed = false;
  list.forEach((encoding, index) => {
    for (const key of KEYS) {
      const next = wanted[index]?.[key];
      if (next == null) continue;
      const now = encoding[key] ?? (key === "scaleResolutionDownBy" ? 1 : null);
      if (now != null && Math.abs(now - next) < 0.01) continue;
      encoding[key] = next;
      changed = true;
    }
  });
  if (changed) await sender.setParameters(params);
  return changed;
}

export type LiveQualityLimits = { choice: LiveQualityChoice; wifi: boolean };

export type LiveQualityManager = {
  stop: () => void;
  setLimits: (limits: LiveQualityLimits) => void;
  /** Après une rotation de caméra : LiveKit a remis ses réglages d'origine. */
  refresh: () => void;
  getProfile: () => LiveQualityProfileId;
  getStats: () => LiveQualityStatsSnapshot;
  subscribe: (listener: () => void) => () => void;
};

/**
 * Suit le réseau, le choix du diffuseur et la fatigue du téléphone, et règle
 * l'envoi en conséquence. Ne déconnecte jamais la salle.
 */
export function startLiveQualityManager(room: Room, limits: LiveQualityLimits): LiveQualityManager {
  let current = limits;
  let network: NetworkStep = { profile: "high", betterSince: null };
  let cpuCap: LiveQualityProfileId = "high";
  let strikes = 0;
  let applying = false;
  let again = false;
  let stopped = false;
  const listeners = new Set<() => void>();

  const shortSide = () => {
    const size = captureSize(cameraTrack(room));
    return size ? Math.min(size.width, size.height) : null;
  };
  const wanted = () =>
    lowestProfile(
      qualityCeiling({ ...current, captureShortSide: shortSide() }),
      network.profile,
      cpuCap,
    );

  let stats: LiveQualityStatsSnapshot = {
    profileId: wanted(),
    connectionQuality: ConnectionQuality.Unknown,
    captureWidth: null,
    captureHeight: null,
    sentWidth: null,
    sentHeight: null,
    bitrateBps: null,
    framesPerSecond: null,
    packetsLost: null,
    updatedAt: Date.now(),
  };

  const publish = (patch: Partial<LiveQualityStatsSnapshot>) => {
    stats = { ...stats, ...patch, updatedAt: Date.now() };
    for (const listener of listeners) listener();
  };

  /** Remet l'envoi au bon réglage (aussi après une publication ou une rotation). */
  const sync = async () => {
    if (stopped) return;
    if (applying) {
      again = true;
      return;
    }
    applying = true;
    try {
      do {
        again = false;
        const track = cameraTrack(room);
        const profileId = wanted();
        if (track) {
          const changed = await applyToSender(track, profileId, shortSide());
          if (changed && __DEV__) console.info(`[live-quality] → ${profileId}`);
        }
        if (profileId !== stats.profileId) publish({ profileId });
      } while (again && !stopped);
    } catch (error) {
      // Encodeur non réglable à chaud : le prochain contrôle réessaie.
      if (__DEV__) console.warn("[live-quality]", error);
    } finally {
      applying = false;
    }
  };

  const readNetwork = () => {
    const quality = room.localParticipant.connectionQuality;
    network = nextNetworkStep(network, targetFromQuality(quality), Date.now());
    if (quality !== stats.connectionQuality) publish({ connectionQuality: quality });
  };

  const onQuality = () => {
    if (stopped) return;
    readNetwork();
    void sync();
  };

  const pullStats = async () => {
    const track = cameraTrack(room);
    const capture = captureSize(track);
    if (!track || typeof track.getSenderStats !== "function") {
      strikes = 0;
      if (stats.captureWidth) {
        publish({ captureWidth: null, captureHeight: null, sentWidth: null, sentHeight: null });
      }
      return;
    }
    const rows = await track.getSenderStats();
    if (stopped) return;
    // Lignes triées de la plus grande image à la plus petite.
    const sending = rows.filter((row) => (row.framesPerSecond ?? 0) > 0);
    const top = sending[0];
    publish({
      captureWidth: capture?.width ?? null,
      captureHeight: capture?.height ?? null,
      sentWidth: top?.frameWidth || null,
      sentHeight: top?.frameHeight || null,
      bitrateBps: rows.reduce((max, row) => Math.max(max, row.targetBitrate ?? 0), 0) || null,
      framesPerSecond: top?.framesPerSecond ?? null,
      packetsLost: rows.reduce((sum, row) => sum + (row.packetsLost ?? 0), 0),
    });
    // Seulement quand l'encodeur dit manquer de puissance : dans le noir (un
    // concert), la caméra ralentit toute seule et ce n'est pas une panne.
    strikes = rows.some((row) => row.qualityLimitationReason === "cpu") ? strikes + 1 : 0;
    if (strikes >= CPU_STRIKES) {
      strikes = 0;
      const now = wanted();
      if (now !== "economy") cpuCap = now === "high" ? "standard" : "economy";
    }
  };

  const tick = async () => {
    if (stopped) return;
    readNetwork();
    await pullStats().catch(() => undefined);
    await sync();
  };

  const onPublished = () => void sync();
  room.on(RoomEvent.ConnectionQualityChanged, onQuality);
  room.on(RoomEvent.LocalTrackPublished, onPublished);
  const timer = setInterval(() => void tick(), STATS_INTERVAL_MS);
  void tick();

  return {
    stop: () => {
      stopped = true;
      room.off(RoomEvent.ConnectionQualityChanged, onQuality);
      room.off(RoomEvent.LocalTrackPublished, onPublished);
      clearInterval(timer);
      listeners.clear();
    },
    setLimits: (next) => {
      // Choix fait à la main : on redonne sa chance au téléphone.
      if (next.choice !== current.choice) cpuCap = "high";
      current = next;
      void sync();
    },
    refresh: () => void sync(),
    getProfile: () => stats.profileId,
    getStats: () => stats,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function formatLiveQualityStats(snapshot: LiveQualityStatsSnapshot) {
  const size = (width: number | null, height: number | null) => (width && height ? `${width}×${height}` : "—");
  const kbps = snapshot.bitrateBps != null ? `${Math.round(snapshot.bitrateBps / 1000)} kb/s` : "—";
  const fps = snapshot.framesPerSecond != null ? `${snapshot.framesPerSecond.toFixed(0)} i/s` : "—";
  return `${LIVE_QUALITY_PROFILES[snapshot.profileId].label} · caméra ${size(snapshot.captureWidth, snapshot.captureHeight)} · envoi ${size(snapshot.sentWidth, snapshot.sentHeight)} · ${fps} · ${kbps} · ${snapshot.connectionQuality}`;
}
