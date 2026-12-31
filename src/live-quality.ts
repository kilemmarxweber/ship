import { AudioPresets, VideoPreset, type VideoCaptureOptions } from "livekit-client";

/** Profils portrait 9:16 du live (taille envoyée aux spectateurs). */
export type LiveQualityProfileId = "economy" | "standard" | "high";

export type LiveQualityProfile = {
  id: LiveQualityProfileId;
  label: string;
  /** Largeur × hauteur portrait envoyées. */
  width: number;
  height: number;
  frameRate: number;
  maxBitrate: number;
  /** Part gardée des couches basses (économie : on coupe aussi là). */
  lowLayers: number;
};

/** Couches simulcast additionnelles (base = capture). Portrait 9:16. */
export const PORTRAIT_SIMULCAST_LOW = new VideoPreset(360, 640, 500_000, 24);
export const PORTRAIT_SIMULCAST_MID = new VideoPreset(540, 960, 1_200_000, 30);
/** Couche du milieu d'un live Full HD : la HD des spectateurs en données mobiles. */
export const PORTRAIT_SIMULCAST_HD = new VideoPreset(720, 1280, 2_000_000, 30);

export const LIVE_QUALITY_PROFILES: Record<
  LiveQualityProfileId,
  LiveQualityProfile
> = {
  economy: {
    id: "economy",
    label: "Économie",
    width: 720,
    height: 1280,
    frameRate: 24,
    maxBitrate: 1_000_000,
    lowLayers: 0.5,
  },
  standard: {
    id: "standard",
    label: "HD",
    width: 720,
    height: 1280,
    frameRate: 30,
    maxBitrate: 2_200_000,
    lowLayers: 1,
  },
  high: {
    id: "high",
    label: "Full HD",
    width: 1080,
    height: 1920,
    frameRate: 30,
    maxBitrate: 3_500_000,
    lowLayers: 1,
  },
};

/** Avant de connaître le téléphone et le réseau. */
export const DEFAULT_LIVE_QUALITY: LiveQualityProfileId = "standard";

const RANK: Record<LiveQualityProfileId, number> = { economy: 0, standard: 1, high: 2 };

export function lowestProfile(...ids: LiveQualityProfileId[]): LiveQualityProfileId {
  return ids.reduce((low, id) => (RANK[id] < RANK[low] ? id : low), "high" as LiveQualityProfileId);
}

// --- Caméra -------------------------------------------------------------------

export type LiveFacing = "user" | "environment";

/** Un téléphone de 4 Go annonce un peu moins (mémoire réservée au système). */
const FULL_HD_MIN_MEMORY = 3.4 * 1024 ** 3;

/**
 * Taille à filmer : le meilleur que le téléphone encode sans peiner. Mémoire
 * inconnue (iPhone compris) : Full HD, la caméra prend sinon au plus près.
 */
export function captureProfileForDevice(memoryBytes: number | null | undefined): LiveQualityProfileId {
  if (!memoryBytes || memoryBytes <= 0) return "high";
  return memoryBytes >= FULL_HD_MIN_MEMORY ? "high" : "standard";
}

/**
 * Taille demandée à la caméra, toujours en **paysage** : Android et iOS
 * comparent la demande aux formats du capteur, qui sont en paysage, puis
 * tournent l'image. Une demande en portrait (720×1280) leur faisait choisir un
 * format presque carré (800×600…), donc une image floue une fois recadrée.
 */
export function captureOptionsForProfile(
  profileId: LiveQualityProfileId,
  facing: LiveFacing = "user",
): VideoCaptureOptions {
  const profile = LIVE_QUALITY_PROFILES[profileId];
  return {
    facingMode: facing,
    resolution: {
      width: profile.height,
      height: profile.width,
      // La capture reste à 30 i/s : l'économie se fait à l'envoi.
      frameRate: 30,
    },
  };
}

// --- Plafond et réseau --------------------------------------------------------

export type LiveQualityChoice = "auto" | LiveQualityProfileId;

/**
 * Qualité à ne pas dépasser. Automatique : Full HD en Wi-Fi, HD en données
 * mobiles (le forfait du diffuseur). Une caméra HD n'envoie jamais « Full HD ».
 */
export function qualityCeiling(input: {
  choice: LiveQualityChoice;
  wifi: boolean;
  /** Petit côté réellement filmé, si connu. */
  captureShortSide?: number | null;
}): LiveQualityProfileId {
  const wanted: LiveQualityProfileId =
    input.choice === "auto" ? (input.wifi ? "high" : "standard") : input.choice;
  const short = input.captureShortSide;
  if (short && short < 900) return lowestProfile(wanted, "standard");
  return wanted;
}

const UPGRADE_STABLE_MS = 10_000;

export type NetworkStep = {
  profile: LiveQualityProfileId;
  /** Depuis quand le réseau permet mieux (null : pas en attente). */
  betterSince: number | null;
};

/** Descente immédiate ; remontée après 10 s de réseau stable. */
export function nextNetworkStep(
  current: NetworkStep,
  target: LiveQualityProfileId | null,
  now: number,
): NetworkStep {
  if (!target || target === current.profile) {
    return current.betterSince == null ? current : { ...current, betterSince: null };
  }
  if (RANK[target] < RANK[current.profile]) return { profile: target, betterSince: null };
  const since = current.betterSince ?? now;
  if (now - since >= UPGRADE_STABLE_MS) return { profile: target, betterSince: null };
  return since === current.betterSince ? current : { ...current, betterSince: since };
}

// --- Envoi --------------------------------------------------------------------

export function encodingForProfile(profileId: LiveQualityProfileId) {
  const profile = LIVE_QUALITY_PROFILES[profileId];
  return {
    maxBitrate: profile.maxBitrate,
    maxFramerate: profile.frameRate,
    priority: "high" as const,
  };
}

/** Images plus petites envoyées à côté de la grande. */
export function simulcastLayersFor(profileId: LiveQualityProfileId) {
  return [PORTRAIT_SIMULCAST_LOW, profileId === "high" ? PORTRAIT_SIMULCAST_HD : PORTRAIT_SIMULCAST_MID];
}

/** Plus grande image reçue en données mobiles, pour le forfait du spectateur. */
export const MOBILE_DATA_VIEW = { width: 720, height: 1280 } as const;

export type LayerEncoding = {
  maxBitrate?: number | null;
  maxFramerate?: number | null;
  scaleResolutionDownBy?: number | null;
};

/**
 * Réglage de chaque couche envoyée (de la plus petite à la plus grande) pour un
 * profil. Réduire ici suffit : la caméra continue de filmer, sans coupure.
 */
export function layerEncodings(
  profileId: LiveQualityProfileId,
  layers: number,
  captureShortSide: number | null,
): LayerEncoding[] {
  const profile = LIVE_QUALITY_PROFILES[profileId];
  const scaleTo = (width: number) => Math.max(1, (captureShortSide ?? profile.width) / width);
  const top: LayerEncoding = {
    maxBitrate: profile.maxBitrate,
    maxFramerate: profile.frameRate,
    scaleResolutionDownBy: scaleTo(profile.width),
  };
  const low = simulcastLayersFor(profileId)
    .slice(0, Math.max(0, layers - 1))
    .map((preset) => ({
      maxBitrate: Math.round(preset.encoding.maxBitrate * profile.lowLayers),
      scaleResolutionDownBy: scaleTo(preset.width),
    }));
  return [...low, top];
}

/** Données envoyées par heure, au plus (toutes les tailles regardées). */
export function uploadGbPerHour(profileId: LiveQualityProfileId) {
  const bits = layerEncodings(profileId, 3, null).reduce((sum, row) => sum + (row.maxBitrate ?? 0), 0);
  return (bits * 3600) / 8 / 1e9;
}

// --- Son ----------------------------------------------------------------------

export type LiveSoundMode = "voice" | "concert";

/**
 * Voix : bruits de fond et écho retirés. Concert : son brut, car ces
 * traitements écrasent la musique (basses coupées, volume qui pompe).
 */
export function micCaptureFor(mode: LiveSoundMode) {
  const voice = mode === "voice";
  return {
    echoCancellation: voice,
    noiseSuppression: voice,
    autoGainControl: voice,
    // Lu par le module natif, absent des types LiveKit.
    highpassFilter: voice,
  };
}

export function micPublishFor(mode: LiveSoundMode) {
  return mode === "voice"
    ? { stopMicTrackOnMute: true }
    : { stopMicTrackOnMute: true, dtx: false, audioPreset: AudioPresets.musicHighQuality };
}

// --- Salle --------------------------------------------------------------------

export const SCREEN_SHARE_QUALITY = {
  width: 720,
  height: 1280,
  frameRate: 15,
  maxBitrate: 2_000_000,
} as const;

/** Options Room LiveKit — netteté portrait + adaptive stream densités écran. */
export function buildLiveRoomOptions(
  profileId: LiveQualityProfileId = DEFAULT_LIVE_QUALITY,
) {
  return {
    adaptiveStream: { pixelDensity: "screen" as const },
    dynacast: true,
    stopLocalTrackOnUnpublish: true,
    videoCaptureDefaults: captureOptionsForProfile(profileId),
    audioCaptureDefaults: micCaptureFor("voice"),
    publishDefaults: {
      simulcast: true,
      stopMicTrackOnMute: true,
      degradationPreference: "maintain-resolution" as const,
      videoEncoding: encodingForProfile(profileId),
      videoSimulcastLayers: simulcastLayersFor(profileId),
      screenShareEncoding: {
        maxBitrate: SCREEN_SHARE_QUALITY.maxBitrate,
        maxFramerate: SCREEN_SHARE_QUALITY.frameRate,
      },
      screenShareSimulcastLayers: [
        new VideoPreset(360, 640, 400_000, 10),
        new VideoPreset(540, 960, 900_000, 15),
      ],
    },
  };
}

export type LiveQualityStatsSnapshot = {
  profileId: LiveQualityProfileId;
  connectionQuality: string;
  /** Ce que la caméra donne vraiment. */
  captureWidth: number | null;
  captureHeight: number | null;
  /** La plus grande image envoyée. */
  sentWidth: number | null;
  sentHeight: number | null;
  bitrateBps: number | null;
  framesPerSecond: number | null;
  packetsLost: number | null;
  updatedAt: number;
};
