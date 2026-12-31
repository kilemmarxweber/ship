import {
    buildLiveRoomOptions,
    captureOptionsForProfile,
    captureProfileForDevice,
    DEFAULT_LIVE_QUALITY,
    micCaptureFor,
    micPublishFor,
    MOBILE_DATA_VIEW,
    SCREEN_SHARE_QUALITY,
    simulcastLayersFor,
    type LiveFacing,
    type LiveQualityChoice,
    type LiveSoundMode,
} from "@/src/live-quality";
import {
    followLiveOutputs,
    liveAudioConfig,
    startLiveAudio,
    stopLiveAudio,
} from "@/src/live-audio";
import {
    formatLiveQualityStats,
    startLiveQualityManager,
    type LiveQualityManager,
} from "@/src/live-quality-manager";
import { useMediaHold } from "@/src/media-hold";
import { useMe } from "@/src/me";
import { watchWifi } from "@/src/offline/network";
import { Ionicons } from "@expo/vector-icons";
import {
    AudioDeviceModule,
    AudioEngineMuteMode,
    AudioSession,
    isTrackReference,
    registerGlobals,
    RoomContext,
    useConnectionState,
    useDataChannel,
    useLocalParticipant,
    useRoomContext,
    useTracks,
    VideoTrack,
} from "@livekit/react-native";
import * as Device from "expo-device";
import {
    ConnectionQuality,
    ConnectionState,
    Room,
    RoomEvent,
    Track,
    VideoQuality,
    type LocalParticipant,
    type LocalVideoTrack,
    type RemoteTrackPublication,
    type ScreenShareCaptureOptions,
} from "livekit-client";
import {
    Component,
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
    type ErrorInfo,
    type ReactNode,
} from "react";
import {
    AppState,
    Platform,
    Pressable,
    StyleSheet,
    Text,
    useWindowDimensions,
    View,
} from "react-native";
import { ScrollView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LiveCameraSheet } from "@/components/live/LiveCameraSheet";
import { LiveFilterOverlay } from "@/components/live/LiveFilterOverlay";
import {
    LiveScreenShareSheet,
    type LiveScreenShareMode,
} from "@/components/live/LiveScreenShareSheet";
import { LiveWaiting } from "@/components/live/LiveWaiting";
import {
    AR_FILTERS,
    filterNeedsFacePose,
    isArFilterId,
} from "@/src/live-ar-filters";
import {
    decodeFacePose,
    encodeFacePose,
    parseFacePosePayload,
    type FacePose,
} from "@/src/live-face-tracking";
import { isLiveLookId } from "@/src/live-look";
import {
    demanderMicro,
    ensureCameraPermission,
    isLiveRtcAvailable,
    requestLiveAvPermissions,
    requestNotificationPermission,
} from "@/src/live-rtc";
import {
    getActiveScreenShareLiveId,
    setActiveScreenShareLiveId,
} from "@/src/live-share-session";
import {
    normalizeStageLayout,
    type LiveStageLayoutId,
} from "@/src/live-stage-layout";
import { showToast } from "@/src/toast";
import {
    getFacePose,
    publishFacePose,
    retainIdleFacePose,
} from "@/src/use-live-face-pose";

if (isLiveRtcAvailable()) {
registerGlobals();
}

/** Le meilleur que ce téléphone filme pour le live. */
const DEVICE_CAPTURE = captureProfileForDevice(Device.totalMemory);

const SCREEN_SHARE_RESOLUTION = {
  width: SCREEN_SHARE_QUALITY.width,
  height: SCREEN_SHARE_QUALITY.height,
  frameRate: SCREEN_SHARE_QUALITY.frameRate,
};

async function enableLiveCamera(
  localParticipant: LocalParticipant,
  on: boolean,
  { facing, isHost }: { facing: LiveFacing; isHost: boolean },
) {
  if (!on) {
    await localParticipant.setCameraEnabled(false);
    return;
  }
  // Invité : petite vignette, la HD suffit.
  const profileId = isHost ? DEVICE_CAPTURE : "standard";
  try {
    await localParticipant.setCameraEnabled(
      true,
      captureOptionsForProfile(profileId, facing),
      { videoSimulcastLayers: simulcastLayersFor(profileId) },
    );
  } catch (error) {
    if (profileId === "standard") throw error;
    await localParticipant.setCameraEnabled(
      true,
      captureOptionsForProfile("standard", facing),
    );
  }
  const media = localParticipant.getTrackPublication(Track.Source.Camera)?.track
    ?.mediaStreamTrack;
  if (media && "contentHint" in media) {
    media.contentHint = "detail";
  }
}

function androidApiLevel() {
  if (Platform.OS !== "android") return 0;
  const raw = Platform.Version;
  return typeof raw === "number" ? raw : Number.parseInt(String(raw), 10) || 0;
}

function screenShareCaptureOptions(
  mode: LiveScreenShareMode,
): ScreenShareCaptureOptions {
  if (mode === "app") {
    return {
      audio: false,
      preferCurrentTab: true,
      contentHint: "detail",
      video: { displaySurface: "window" },
      resolution: SCREEN_SHARE_RESOLUTION,
    };
  }
  return {
    audio: false,
    contentHint: "detail",
    video: { displaySurface: "monitor" },
    resolution: SCREEN_SHARE_RESOLUTION,
  };
}

function liveCameraTrack(localParticipant: LocalParticipant) {
  const pub = localParticipant.getTrackPublication(Track.Source.Camera);
  if (!pub || pub.isMuted) return null;
  return (pub.track as LocalVideoTrack | undefined) ?? null;
}

/**
 * Passe à l'autre caméra, à la demande du diffuseur seulement. Si elle ne
 * s'ouvre pas, on revient à celle d'avant. Renvoie la caméra vraiment ouverte.
 */
async function switchLiveCamera(
  track: LocalVideoTrack,
  from: LiveFacing,
  isHost: boolean,
): Promise<LiveFacing> {
  const profileId = isHost ? DEVICE_CAPTURE : "standard";
  const to: LiveFacing = from === "user" ? "environment" : "user";
  try {
    await track.restartTrack(captureOptionsForProfile(profileId, to));
  } catch {
    await track.restartTrack(captureOptionsForProfile("standard", from));
    return from;
  }
  // Sans caméra arrière, le téléphone rouvre la première qu'il trouve.
  const facing = track.mediaStreamTrack.getSettings?.().facingMode;
  return facing === "user" || facing === "environment" ? facing : to;
}

const MAX_STAGE_PIPS = 8;
const CONNECT_OPTIONS = { autoSubscribe: true };

async function setDeviceMicOpen(open: boolean) {
  // Android : le mode audio suit le rôle (startLiveAudio), pas chaque
  // coupure du micro — changer de mode ici faisait sauter le haut-parleur.
  if (Platform.OS === "ios") {
    try {
      await AudioSession.configureAudio(liveAudioConfig(open));
    } catch {
      /* session déjà active */
    }
  }
  try {
    await AudioSession.setAppleAudioConfiguration(
      open
        ? {
            audioCategory: "playAndRecord",
            audioMode: "videoChat",
            audioCategoryOptions: [
              "allowBluetooth",
              "defaultToSpeaker",
              "mixWithOthers",
            ],
          }
        : {
            audioCategory: "playback",
            audioMode: "moviePlayback",
            audioCategoryOptions: ["mixWithOthers"],
          },
    );
  } catch {
    /* Android / session absente */
  }
  try {
    await AudioDeviceModule.setMuteMode(AudioEngineMuteMode.RestartEngine);
  } catch {
    /* Android */
  }
  try {
    await AudioDeviceModule.setMicrophoneMuted(!open);
  } catch {
    /* Android / non supporté */
  }
  try {
    if (open) await AudioDeviceModule.startLocalRecording();
    else {
      await AudioDeviceModule.stopLocalRecording();
      await AudioDeviceModule.stopRecording();
    }
  } catch {
    /* Android / non supporté */
  }
}

async function releaseLocalMicHardware(localParticipant: LocalParticipant) {
  const pubs = [
    localParticipant.getTrackPublication(Track.Source.Microphone),
    ...localParticipant.audioTrackPublications.values(),
  ];
  const seen = new Set<unknown>();
  for (const pub of pubs) {
    const track = pub?.track;
    if (!track || seen.has(track)) continue;
    seen.add(track);
    try {
      track.mediaStreamTrack.enabled = false;
    } catch {
      /* ignore */
    }
    try {
      await localParticipant.unpublishTrack(track, true);
    } catch {
      /* déjà dépublié */
    }
    try {
      track.stop();
    } catch {
      /* ignore */
    }
    try {
      track.mediaStreamTrack.stop();
    } catch {
      /* ignore */
    }
  }
}

let micGate: Promise<void> = Promise.resolve();

function setLiveMicrophone(
  localParticipant: LocalParticipant,
  on: boolean,
  sound: LiveSoundMode,
) {
  const run = async () => {
    if (on) {
      await setDeviceMicOpen(true);
      await localParticipant.setMicrophoneEnabled(
        true,
        micCaptureFor(sound),
        micPublishFor(sound),
      );
      try {
        await AudioDeviceModule.setMicrophoneMuted(false);
      } catch {
        /* ignore */
      }
      return;
    }
    try {
      await localParticipant.setMicrophoneEnabled(
        false,
        undefined,
        micPublishFor(sound),
      );
    } catch {
      /* ignore */
    }
    await releaseLocalMicHardware(localParticipant);
    await setDeviceMicOpen(false);
  };
  const next = micGate.then(run, run);
  micGate = next.catch(() => undefined);
  return next;
}

function onLiveError(error: Error) {
  showToast(error.message || "Live vidéo interrompu", "error");
}

const AvCtx = createContext<{
  setMicOk: (ok: boolean) => void;
  setCamOk: (ok: boolean) => void;
}>({
  setMicOk: () => undefined,
  setCamOk: () => undefined,
});

type CaptureSettings = {
  facing: LiveFacing;
  choice: LiveQualityChoice;
  sound: LiveSoundMode;
};
const CAPTURE_START: CaptureSettings = {
  facing: "user",
  choice: "auto",
  sound: "voice",
};

/** Réglages caméra et son du diffuseur, le temps du live. */
const CaptureCtx = createContext<{
  settings: CaptureSettings;
  change: (patch: Partial<CaptureSettings>) => void;
}>({ settings: CAPTURE_START, change: () => undefined });

const LookCtx = createContext<{
  look: string;
  pick: (id: string) => void;
  isHost: boolean;
  pose: FacePose | null;
}>({
  look: "studio",
  pick: () => undefined,
  isHost: false,
  pose: null,
});

const ScreenShareCtx = createContext<{
  mode: LiveScreenShareMode | null;
  setMode: (mode: LiveScreenShareMode | null) => void;
}>({
  mode: null,
  setMode: () => undefined,
});

const QualityManagerCtx = createContext<LiveQualityManager | null>(null);

function useLiveRoomOrNull() {
  return useContext(RoomContext) ?? null;
}

function LiveLookProvider({
  isHost,
  children,
}: {
  isHost: boolean;
  children: ReactNode;
}) {
  const [localLook, setLocalLook] = useState("studio");
  const { send, message } = useDataChannel("ss-filter");
  const faceChannel = useDataChannel("ss-face");

  const remoteLook = useMemo(() => {
    if (!message?.payload) return null;
    const next = new TextDecoder().decode(message.payload);
    return isLiveLookId(next) || isArFilterId(next) ? next : null;
  }, [message]);
  const look = !isHost && remoteLook ? remoteLook : localLook;

  const sendFace = faceChannel.send;
  useEffect(() => {
    if (!isHost || !filterNeedsFacePose(look)) return;
    let lastSent = 0;
    const stop = retainIdleFacePose();
    const pump = setInterval(() => {
      const now = Date.now();
      if (now - lastSent < 250) return;
      lastSent = now;
      const payload = JSON.stringify(encodeFacePose(getFacePose()));
      void sendFace(new TextEncoder().encode(payload), { reliable: false });
    }, 250);
    return () => {
      clearInterval(pump);
      stop();
    };
  }, [isHost, look, sendFace]);

  useEffect(() => {
    if (isHost || !faceChannel.message?.payload) return;
    const raw = new TextDecoder().decode(faceChannel.message.payload);
    const packet = parseFacePosePayload(raw);
    if (!packet) return;
    publishFacePose(decodeFacePose(packet));
  }, [faceChannel.message, isHost]);

  const pick = useCallback(
    (id: string) => {
      setLocalLook(id);
      if (isHost) void send(new TextEncoder().encode(id), { reliable: true });
    },
    [isHost, send],
  );

  const lookValue = useMemo(
    () => ({ look, pick, isHost, pose: null as FacePose | null }),
    [isHost, look, pick],
  );

  return <LookCtx.Provider value={lookValue}>{children}</LookCtx.Provider>;
}

function MainStageVideoQuality({
  publication,
}: {
  publication?: RemoteTrackPublication;
}) {
  // Wi-Fi : la meilleure image. Données mobiles : HD au plus.
  const [wifi, setWifi] = useState(false);
  useEffect(() => watchWifi(setWifi), []);
  const track = publication?.track;
  useEffect(() => {
    if (!publication || typeof publication.setVideoQuality !== "function") {
      return;
    }
    if (!wifi && track && publication.source === Track.Source.Camera) {
      publication.setVideoDimensions(MOBILE_DATA_VIEW);
    } else {
      publication.setVideoQuality(VideoQuality.HIGH);
    }
  }, [publication, track, wifi]);
  return null;
}

function PipVideoQuality({
  publication,
  width,
  height,
}: {
  publication?: RemoteTrackPublication;
  width: number;
  height: number;
}) {
  useEffect(() => {
    if (!publication || typeof publication.setVideoQuality !== "function") {
      return;
    }
    publication.setVideoQuality(VideoQuality.LOW);
    if (typeof publication.setVideoDimensions === "function") {
      publication.setVideoDimensions({ width, height });
    }
  }, [height, publication, width]);
  return null;
}

function LiveConnectionQualityBadge({ isHost }: { isHost: boolean }) {
  const room = useLiveRoomOrNull();
  const quality = useSyncExternalStore(
    (onStoreChange) => {
      if (!room || !isHost) return () => undefined;
      const onQuality = (
        _next: ConnectionQuality,
        participant: { isLocal: boolean },
      ) => {
        if (participant.isLocal) onStoreChange();
      };
      room.on(RoomEvent.ConnectionQualityChanged, onQuality);
      return () => {
        room.off(RoomEvent.ConnectionQualityChanged, onQuality);
      };
    },
    () => room?.localParticipant.connectionQuality ?? ConnectionQuality.Unknown,
    () => ConnectionQuality.Unknown,
  );

  if (!isHost || quality === ConnectionQuality.Unknown) return null;

  const label =
    quality === ConnectionQuality.Excellent
      ? "HD"
      : quality === ConnectionQuality.Good
        ? "Bon"
        : quality === ConnectionQuality.Poor
          ? "Réseau faible"
          : "Connexion perdue";
  const tone =
    quality === ConnectionQuality.Excellent ||
    quality === ConnectionQuality.Good
      ? styles.qualityOk
      : styles.qualityWarn;

  return (
    <View style={[styles.qualityBadge, tone]} pointerEvents="none">
      <View
        style={[
          styles.qualityDot,
          quality === ConnectionQuality.Poor ||
          quality === ConnectionQuality.Lost
            ? styles.qualityDotWarn
            : styles.qualityDotOk,
        ]}
      />
      <Text style={styles.qualityText}>{label}</Text>
    </View>
  );
}

export function LiveCatalogSync(props: {
  isHost: boolean;
  open: boolean;
  presentedProductId?: string | null;
  scrollY?: number;
  onRemote: (next: {
    open: boolean;
    presentedProductId: string | null;
    scrollY?: number;
  }) => void;
}) {
  const room = useLiveRoomOrNull();
  if (!room) return null;
  return <LiveCatalogSyncInner {...props} />;
}

function LiveCatalogSyncInner({
  isHost,
  open,
  presentedProductId,
  scrollY = 0,
  onRemote,
}: {
  isHost: boolean;
  open: boolean;
  presentedProductId?: string | null;
  scrollY?: number;
  onRemote: (next: {
    open: boolean;
    presentedProductId: string | null;
    scrollY?: number;
  }) => void;
}) {
  const { send, message } = useDataChannel("ss-catalog");
  const lastOpen = useRef("");
  const lastScroll = useRef("");
  const scrollRef = useRef(scrollY);

  useEffect(() => {
    scrollRef.current = scrollY;
  }, [scrollY]);

  useEffect(() => {
    if (!isHost) return;
    const payload = JSON.stringify({
      open,
      presentedProductId: presentedProductId ?? null,
    });
    if (payload === lastOpen.current) return;
    lastOpen.current = payload;
    void send(
      new TextEncoder().encode(
        JSON.stringify({
          open,
          presentedProductId: presentedProductId ?? null,
          scrollY: scrollRef.current,
        }),
      ),
      { reliable: true },
    );
  }, [isHost, open, presentedProductId, send]);

  useEffect(() => {
    if (!isHost) return;
    const key = scrollY.toFixed(3);
    if (key === lastScroll.current) return;
    lastScroll.current = key;
    void send(
      new TextEncoder().encode(
        JSON.stringify({
          open,
          presentedProductId: presentedProductId ?? null,
          scrollY,
        }),
      ),
      { reliable: false },
    );
  }, [isHost, open, presentedProductId, scrollY, send]);

  useEffect(() => {
    if (isHost || !message?.payload) return;
    try {
      const next = JSON.parse(new TextDecoder().decode(message.payload)) as {
        open?: boolean;
        presentedProductId?: string | null;
        scrollY?: number;
      };
      onRemote({
        open: Boolean(next.open),
        presentedProductId:
          typeof next.presentedProductId === "string" && next.presentedProductId
            ? next.presentedProductId
            : null,
        ...(typeof next.scrollY === "number" && Number.isFinite(next.scrollY)
          ? { scrollY: Math.min(1, Math.max(0, next.scrollY)) }
          : {}),
      });
    } catch {
      /* ignore */
    }
  }, [isHost, message, onRemote]);

  return null;
}

class TrackSafe extends Component<
  { children: ReactNode; fallback: ReactNode },
  { broken: boolean }
> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  componentDidCatch(_error: Error, _info: ErrorInfo) {}
  render() {
    if (this.state.broken) return this.props.fallback;
    return this.props.children;
  }
}

function PublishLocalAv({
  enabled,
  isHost,
  cameraOn,
  micOn,
}: {
  enabled: boolean;
  isHost: boolean;
  cameraOn: boolean;
  micOn: boolean;
}) {
  const connection = useConnectionState();
  const { isScreenShareEnabled, localParticipant } = useLocalParticipant();
  // WhatsApp-style : pendant le partage, seule l’écran est publié.
  const wantCamera = cameraOn && !isScreenShareEnabled;

  const applied = useRef({ camera: false, mic: false });
  const lastConn = useRef(connection);
  // Réglages lus à l'ouverture (reconnexion comprise) : en changer ne relance
  // rien ici, les boutons s'en chargent.
  const { settings } = useContext(CaptureCtx);
  const capture = useRef(settings);
  useEffect(() => {
    capture.current = settings;
  }, [settings]);

  useEffect(() => {
    const becameConnected =
      lastConn.current !== ConnectionState.Connected &&
      connection === ConnectionState.Connected;
    lastConn.current = connection;
    if (!enabled) return;
    if (
      connection === ConnectionState.Reconnecting ||
      connection === ConnectionState.SignalReconnecting
    ) {
      return;
    }
    if (connection === ConnectionState.Disconnected) {
      applied.current = { camera: false, mic: false };
      return;
    }
    if (connection !== ConnectionState.Connected) return;
    if (
      !becameConnected &&
      applied.current.camera === wantCamera &&
      applied.current.mic === micOn
    ) {
      return;
    }
    applied.current = { camera: wantCamera, mic: micOn };
    let cancelled = false;
    void (async () => {
      try {
        await enableLiveCamera(localParticipant, wantCamera, {
          facing: capture.current.facing,
          isHost,
        });
      } catch {
        if (!cancelled)
          showToast("Caméra indisponible sur cet appareil", "error");
      }
      try {
        await setLiveMicrophone(localParticipant, micOn, capture.current.sound);
      } catch {
        if (!cancelled) showToast("Micro indisponible", "error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [connection, enabled, isHost, localParticipant, micOn, wantCamera]);

  return null;
}

function SubscribeRemoteVideo({ hostUserId }: { hostUserId?: string }) {
  const room = useRoomContext();
  useEffect(() => {
    const pull = () => {
      for (const participant of room.remoteParticipants.values()) {
        const isMainStage = !hostUserId || participant.identity === hostUserId;
        for (const pub of participant.trackPublications.values()) {
          const video =
            pub.source === Track.Source.Camera ||
            pub.source === Track.Source.ScreenShare ||
            pub.kind === Track.Kind.Video;
          const audio =
            pub.source === Track.Source.Microphone ||
            pub.source === Track.Source.ScreenShareAudio ||
            pub.kind === Track.Kind.Audio;
          if (!video && !audio) continue;
          if (!pub.isSubscribed) pub.setSubscribed(true);
          // PiP guests : couche basse ; écran partagé : haute. La scène du
          // diffuseur se règle dans MainStageVideoQuality.
          if (
            video &&
            !isMainStage &&
            pub.source === Track.Source.Camera &&
            typeof (pub as RemoteTrackPublication).setVideoQuality ===
              "function"
          ) {
            (pub as RemoteTrackPublication).setVideoQuality(
              VideoQuality.LOW,
            );
          } else if (
            video &&
            pub.source === Track.Source.ScreenShare &&
            typeof (pub as RemoteTrackPublication).setVideoQuality ===
              "function"
          ) {
            (pub as RemoteTrackPublication).setVideoQuality(VideoQuality.HIGH);
          }
        }
      }
    };
    pull();
    room.on(RoomEvent.Connected, pull);
    room.on(RoomEvent.ParticipantConnected, pull);
    room.on(RoomEvent.TrackPublished, pull);
    return () => {
      room.off(RoomEvent.Connected, pull);
      room.off(RoomEvent.ParticipantConnected, pull);
      room.off(RoomEvent.TrackPublished, pull);
    };
  }, [hostUserId, room]);
  return null;
}

function LiveQualityHostController({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
  const room = useRoomContext();
  const connection = useConnectionState();
  const [manager, setManager] = useState<LiveQualityManager | null>(null);
  const { choice } = useContext(CaptureCtx).settings;
  const [wifi, setWifi] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    return watchWifi(setWifi);
  }, [enabled]);

  useEffect(() => {
    manager?.setLimits({ choice, wifi });
  }, [choice, manager, wifi]);

  useEffect(() => {
    let alive = true;

    if (!enabled || connection !== ConnectionState.Connected) {
      queueMicrotask(() => {
        if (alive) setManager(null);
      });
      return () => {
        alive = false;
      };
    }

    // Choix et réseau réels posés juste après, par l'effet du dessus.
    const next = startLiveQualityManager(room, { choice: "auto", wifi: false });
    queueMicrotask(() => {
      if (alive) setManager(next);
    });
    return () => {
      alive = false;
      next.stop();
      queueMicrotask(() => {
        setManager((current) => (current === next ? null : current));
      });
    };
  }, [connection, enabled, room]);

  return (
    <QualityManagerCtx.Provider value={manager}>
      {children}
    </QualityManagerCtx.Provider>
  );
}

function LiveQualityStatsOverlay({ isHost }: { isHost: boolean }) {
  const manager = useContext(QualityManagerCtx);
  const { data: me } = useMe();
  const isAdmin = Boolean(me?.roles?.includes("ADMIN"));
  const [, bump] = useState(0);

  useEffect(() => {
    if (!manager || !isHost) return;
    return manager.subscribe(() => bump((n) => n + 1));
  }, [isHost, manager]);

  const show = isHost && Boolean(manager) && (__DEV__ || isAdmin);
  if (!show || !manager) return null;

  return (
    <View style={styles.qualityStats} pointerEvents="none">
      <Text style={styles.qualityStatsText}>
        {formatLiveQualityStats(manager.getStats())}
      </Text>
    </View>
  );
}

export function LiveKitRoomGate({
  url,
  token,
  canPublish,
  isHost = canPublish,
  hostUserId,
  connect,
  paused,
  cameraOn = true,
  micOn = true,
  children,
}: {
  url: string;
  token: string;
  canPublish: boolean;
  isHost?: boolean;
  hostUserId?: string;
  connect: boolean;
  paused?: boolean;
  cameraOn?: boolean;
  micOn?: boolean;
  children: ReactNode;
}) {
  const [audioOn, setAudioOn] = useState(false);
  const [av, setAv] = useState({
    camera: !canPublish,
    microphone: !canPublish,
  });
  const [room] = useState(
    () => new Room(buildLiveRoomOptions(DEFAULT_LIVE_QUALITY)),
  );
  const [settings, setSettings] = useState(CAPTURE_START);
  const captureApi = useMemo(
    () => ({
      settings,
      change: (patch: Partial<CaptureSettings>) =>
        setSettings((cur) => ({ ...cur, ...patch })),
    }),
    [settings],
  );
  const avApi = useMemo(
    () => ({
      setCamOk: (ok: boolean) => setAv((cur) => ({ ...cur, camera: ok })),
      setMicOk: (ok: boolean) => setAv((cur) => ({ ...cur, microphone: ok })),
    }),
    [],
  );
  const [screenShareMode, setScreenShareMode] =
    useState<LiveScreenShareMode | null>(null);
  const screenShareApi = useMemo(
    () => ({ mode: screenShareMode, setMode: setScreenShareMode }),
    [screenShareMode],
  );

  useEffect(() => {
    const instance = room;
    return () => {
      // Keep the room while screen-sharing so viewers still see the phone
      // after the host leaves Kwetu Shop (FGS + MediaProjection).
      if (getActiveScreenShareLiveId()) return;
      void instance?.disconnect();
    };
  }, [room]);

  const audioStarted = useRef(false);
  useEffect(() => {
    let stop = false;
    let unfollow: (() => void) | undefined;
    void (async () => {
      const permissionTask = canPublish
        ? requestLiveAvPermissions()
        : Promise.resolve({
            camera: true,
            microphone: true,
            notifications: true,
          });
      try {
        // 1er passage : démarrage. Ensuite (monté / descendu de scène) :
        // redémarrage dans le bon mode, son sur le haut-parleur.
        const restart = audioStarted.current;
        audioStarted.current = true;
        await startLiveAudio(canPublish, restart);
        if (stop) return;
        // Spectateur : Android suit seul les branchements.
        if (canPublish) unfollow = followLiveOutputs();
        const access = await permissionTask;
        if (stop) return;
        if (canPublish) {
          setAv({ camera: access.camera, microphone: access.microphone });
        }
        setAudioOn(true);
      } catch {
        if (!stop) {
          showToast("Audio live indisponible", "error");
        }
      }
    })();
    return () => {
      stop = true;
      unfollow?.();
    };
  }, [canPublish]);

  useEffect(() => {
    return () => {
      if (getActiveScreenShareLiveId()) return;
      void stopLiveAudio();
    };
  }, []);

  // Connexion / inscription ouverte : le son du live se coupe, sans quitter
  // la salle (image et reprise immédiates). Les arrivants suivent la règle.
  const held = useMediaHold();
  useEffect(() => {
    const volume = held ? 0 : 1;
    const apply = () => {
      room.remoteParticipants.forEach((participant) => {
        participant.setVolume(volume, Track.Source.Microphone);
        participant.setVolume(volume, Track.Source.ScreenShareAudio);
      });
    };
    apply();
    room.on(RoomEvent.ParticipantConnected, apply);
    room.on(RoomEvent.TrackSubscribed, apply);
    return () => {
      room.off(RoomEvent.ParticipantConnected, apply);
      room.off(RoomEvent.TrackSubscribed, apply);
    };
  }, [held, room]);

  const shouldConnect =
    connect && (audioOn || !canPublish) && !(paused && !canPublish);
  const joined = useRef({ url: "", token: "" });
  const connectGen = useRef(0);

  useEffect(() => {
    const instance = room;
    if (!instance) return;
    const my = ++connectGen.current;

    void (async () => {
      if (!shouldConnect) {
        const sharing =
          Boolean(getActiveScreenShareLiveId()) ||
          instance.localParticipant.isScreenShareEnabled;
        if (sharing) return;
        if (!joined.current.url) return;
        joined.current = { url: "", token: "" };
        if (my !== connectGen.current) return;
        if (instance.state !== ConnectionState.Disconnected) {
          await instance.disconnect();
        }
        return;
      }
      const already =
        instance.state !== ConnectionState.Disconnected &&
        joined.current.url === url &&
        (joined.current.token === token || isHost);
      if (already) return;
      try {
        if (instance.state !== ConnectionState.Disconnected) {
          await instance.disconnect();
        }
        if (my !== connectGen.current) return;
        await instance.connect(url, token, CONNECT_OPTIONS);
        if (my !== connectGen.current) return;
        joined.current = { url, token };
      } catch (error) {
        if (my === connectGen.current) onLiveError(error as Error);
      }
    })();
  }, [isHost, room, shouldConnect, token, url]);

  return (
    <AvCtx.Provider value={avApi}>
      <CaptureCtx.Provider value={captureApi}>
      <ScreenShareCtx.Provider value={screenShareApi}>
        <RoomContext.Provider value={room}>
          <LiveLookProvider isHost={isHost}>
            <LiveQualityHostController enabled={canPublish && isHost}>
      <PublishLocalAv
                enabled={canPublish && audioOn}
                isHost={isHost}
                cameraOn={cameraOn && av.camera}
                micOn={micOn && av.microphone}
              />
              <SubscribeRemoteVideo hostUserId={hostUserId} />
      {children}
            </LiveQualityHostController>
          </LiveLookProvider>
        </RoomContext.Provider>
      </ScreenShareCtx.Provider>
      </CaptureCtx.Provider>
    </AvCtx.Provider>
  );
}

export function LiveKitVideo(props: {
  isHost: boolean;
  hostUserId?: string;
  cameraOn?: boolean;
  hostAvatar?: string | null;
  ended: boolean;
  paused: boolean;
  stageLayout?: string | null;
  onKickPlayback?: () => void;
}) {
  const room = useLiveRoomOrNull();
  if (!room) {
    return (
      <LiveWaiting
        avatar={props.hostAvatar}
        isHost={props.isHost}
        onRetry={props.onKickPlayback}
      />
    );
  }
  return <LiveKitVideoInner {...props} />;
}

function LiveKitVideoInner({
  isHost,
  hostUserId,
  cameraOn = true,
  hostAvatar,
  ended,
  paused,
  stageLayout,
  onKickPlayback,
}: {
  isHost: boolean;
  hostUserId?: string;
  cameraOn?: boolean;
  hostAvatar?: string | null;
  ended: boolean;
  paused: boolean;
  stageLayout?: string | null;
  onKickPlayback?: () => void;
}) {
  const { facing } = useContext(CaptureCtx).settings;
  const tracks = useTracks([Track.Source.Camera, Track.Source.ScreenShare], {
    onlySubscribed: false,
  });
  const cameraTracks = tracks.filter(
    (row) => isTrackReference(row) && row.source === Track.Source.Camera,
  );
  const screenTracks = tracks.filter(
    (row) => isTrackReference(row) && row.source === Track.Source.ScreenShare,
  );
  const remotes = cameraTracks.filter(
    (row) => isTrackReference(row) && !row.participant.isLocal,
  );
  const hostCamera =
    remotes.find((row) => row.participant.identity === hostUserId) ??
    remotes[0];
  const localCamera = cameraTracks.find(
    (row) => isTrackReference(row) && row.participant.isLocal,
  );
  const hostScreen =
    screenTracks.find(
    (row) =>
      isTrackReference(row) &&
        (isHost
          ? row.participant.isLocal
          : !hostUserId || row.participant.identity === hostUserId),
    ) ??
    screenTracks.find(
      (row) => isTrackReference(row) && !row.participant.isLocal,
    ) ??
    (isHost
      ? screenTracks.find(
    (row) => isTrackReference(row) && row.participant.isLocal,
        )
      : undefined);
  const sharing = isTrackReference(hostScreen);
  // Host local : placeholder (évite le miroir infini) — viewers voient l’écran.
  const shown = sharing
    ? isHost
      ? undefined
      : hostScreen
    : isHost
      ? localCamera
      : hostCamera;
  const hasVideo =
    isTrackReference(shown) && (sharing || isHost || cameraOn !== false);
  const { look } = useContext(LookCtx);

  // Invités sur scène (1…N) : cameras distants sauf le host.
  const guestRemotes = remotes.filter(
    (row) =>
      isTrackReference(row) &&
      (!hostUserId || row.participant.identity !== hostUserId),
  );
  // Invité local aussi visible en PIP (comme le rail web).
  const stageSlots = [
    ...(!isHost && isTrackReference(localCamera) ? [localCamera] : []),
    ...guestRemotes,
  ]
    .filter(isTrackReference)
    .slice(0, MAX_STAGE_PIPS);

  const layout: LiveStageLayoutId = normalizeStageLayout(stageLayout);
  const pipCount = stageSlots.length;
  const gridish = layout === "board" || layout === "split";
  const pipH = gridish ? (pipCount > 4 ? 96 : 120) : pipCount > 4 ? 104 : 148;
  const pipW = gridish ? (pipCount > 4 ? 72 : 96) : pipCount > 4 ? 76 : 108;
  const pipGap = gridish ? 6 : 8;
  const hostStageStyle =
    layout === "split" && pipCount > 0 && !sharing
      ? styles.hostStageSplit
      : styles.stageVideo;
  const guestRailStyle =
    layout === "board"
      ? styles.guestBoard
      : layout === "split"
        ? styles.guestSplit
        : styles.guestRail;

  return (
    <View style={styles.fill}>
      <View style={hostStageStyle}>
        {sharing && isHost ? (
          <View style={[styles.fill, styles.shareLocalStage]}>
            <View style={styles.shareLocalIcon}>
              <Ionicons name="phone-portrait" size={36} color="#7dffb3" />
            </View>
            <Text style={styles.shareLocalTitle}>Partage d’écran</Text>
            <Text style={styles.shareLocalBody}>
              Les spectateurs voient ton bureau Android — caméra coupée
            </Text>
          </View>
        ) : hasVideo && isTrackReference(shown) ? (
          <TrackSafe fallback={null}>
            <MainStageVideoQuality
              publication={
                !shown.participant.isLocal
                  ? (shown.publication as RemoteTrackPublication)
                  : undefined
              }
            />
        <VideoTrack
          trackRef={shown}
              style={styles.fill}
              objectFit={sharing ? "contain" : "cover"}
              zOrder={0}
              // Miroir seulement en selfie : à l'arrière, un texte filmé
              // doit rester lisible.
              mirror={
                !sharing &&
                facing === "user" &&
                Boolean(isHost || shown.participant.isLocal)
              }
            />
          </TrackSafe>
        ) : ended || paused ? (
          <View style={[styles.fill, styles.endedStage]} />
        ) : (
          <LiveWaiting
            avatar={hostAvatar}
            isHost={isHost}
            onRetry={onKickPlayback}
          />
        )}
        {/* Filtre plein cadre = même surface que la vidéo (peau + décor) */}
        {hasVideo && !sharing ? (
          <View style={styles.filterLayer} pointerEvents="none">
            <LiveFilterOverlay look={look} />
          </View>
        ) : null}
        <LiveConnectionQualityBadge isHost={isHost} />
        <LiveQualityStatsOverlay isHost={isHost} />
      </View>

      {stageSlots.length > 0 ? (
        <View style={guestRailStyle} pointerEvents="box-none">
          {stageSlots.map((row, index) => {
            const pipPos =
              layout === "board"
                ? {
                    left: 12 + (index % 2) * (pipW + pipGap),
                    bottom: 132 + Math.floor(index / 2) * (pipH + pipGap),
                    width: pipW,
                    height: pipH,
                  }
                : layout === "split"
                  ? {
                      top: 88 + index * (pipH + pipGap),
                      right: 10,
                      width: pipW,
                      height: pipH,
                    }
                  : {
                      top: 88 + index * (pipH + pipGap),
                      right: 12,
                      width: pipW,
                      height: pipH,
                    };
            // Caméra coupée (piste en sourdine) : carte « caméra off » —
            // la vidéo n'est pas rendue (une SurfaceView passerait dessus).
            const camOff = Boolean(row.publication?.isMuted);
            const who = row.participant.isLocal
              ? "Toi"
              : row.participant.name?.trim() || "Invité";
            return (
              <View
                key={row.participant.sid || row.participant.identity}
                style={[styles.guestPip, pipPos]}
              >
                <PipVideoQuality
                  publication={
                    !row.participant.isLocal
                      ? (row.publication as RemoteTrackPublication)
                      : undefined
                  }
                  width={pipW}
                  height={pipH}
                />
                {camOff ? (
                  <View
                    style={[styles.fill, styles.pipOff]}
                    accessibilityLabel={`${who}, caméra coupée`}
                  >
                    <Ionicons
                      name="videocam-off"
                      size={20}
                      color="rgba(255,255,255,0.75)"
                    />
                    <Text style={styles.pipOffText} numberOfLines={1}>
                      {who}
                    </Text>
                  </View>
                ) : (
                  <TrackSafe fallback={null}>
                    <VideoTrack
                      trackRef={row}
                      style={styles.fill}
                      objectFit="cover"
                      zOrder={3 + index}
                      mirror={row.participant.isLocal && facing === "user"}
                    />
                  </TrackSafe>
                )}
                {hasVideo && !camOff ? (
                  <LiveFilterOverlay look={look} intensity="pip" />
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}

      {!isHost && !sharing && cameraOn === false && !ended && hostCamera ? (
        <View style={styles.wait} pointerEvents="none">
          <Text style={styles.waitTitle}>Caméra du diffuseur coupée</Text>
          <Text style={styles.waitBody}>
            Le live continue — le son est actif
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** Icônes looks historiques ; les AR overlays utilisent l’emoji du catalogue. */
const FILTER_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  none: "close-circle-outline",
  naturel: "sunny-outline",
  studio: "sparkles-outline",
  doux: "flower-outline",
  vivid: "flash-outline",
  cinema: "film-outline",
  noir: "moon-outline",
};

export function LiveFilterBar() {
  const { look, pick, isHost } = useContext(LookCtx);
  const { width } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  if (!isHost) return null;
  const menuWidth = Math.max(200, Math.min(width - 100, 340));

  return (
    <View style={styles.studioWrap} collapsable={false}>
      {open ? (
        <View
          style={[styles.studioMenuShell, { width: menuWidth }]}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          collapsable={false}
        >
          <ScrollView
            horizontal
            nestedScrollEnabled
            directionalLockEnabled
            disableIntervalMomentum
            keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator
            bounces
            overScrollMode="always"
            style={styles.studioMenuScroll}
            contentContainerStyle={styles.studioMenu}
          >
            {AR_FILTERS.map((item) => {
              const on = look === item.id;
              const icon = FILTER_ICONS[item.id];
              return (
                <Pressable
                  key={item.id}
                  accessibilityLabel={item.name}
                  onPress={() => pick(item.id)}
                  style={[styles.filterChip, on && styles.filterChipOn]}
                >
                  {icon ? (
                    <Ionicons
                      name={icon}
                      size={18}
                      color={on ? "#05140F" : "#fff"}
                    />
                  ) : (
                    <Text style={styles.filterEmoji}>{item.emoji}</Text>
                  )}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
      <Pressable
        style={[styles.avBtn, open && styles.studioBtnOn]}
        onPress={() => setOpen((value) => !value)}
        accessibilityLabel="Galerie filtres"
      >
        <Ionicons name="color-filter" size={20} color="#fff" />
      </Pressable>
    </View>
  );
}

export function LiveScreenShareHost({
  enabled,
  liveId,
}: {
  enabled: boolean;
  liveId?: string;
}) {
  const room = useLiveRoomOrNull();
  if (!enabled || !room) return null;
  return <LiveScreenShareHostInner liveId={liveId} />;
}

function LiveScreenShareHostInner({ liveId }: { liveId?: string }) {
  const { isScreenShareEnabled, localParticipant } = useLocalParticipant();
  const { mode, setMode } = useContext(ScreenShareCtx);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isScreenShareEnabled) {
      setMode(null);
      setActiveScreenShareLiveId(null);
      return;
    }
    if (liveId) setActiveScreenShareLiveId(liveId);
  }, [isScreenShareEnabled, liveId, setMode]);

  useEffect(() => {
    if (!isScreenShareEnabled) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      // Re-assert session after returning from another app — keep viewers on screen.
      if (liveId) setActiveScreenShareLiveId(liveId);
      void AudioSession.startAudioSession().catch(() => undefined);
    });
    return () => sub.remove();
  }, [isScreenShareEnabled, liveId]);

  const startShare = (requested: LiveScreenShareMode) => {
    void (async () => {
      if (Platform.OS !== "android") {
        showToast("Partage d’écran bientôt sur iPhone", "info");
        setOpen(false);
        return;
      }
      let nextMode = requested;
      if (requested === "app" && androidApiLevel() < 34) {
        showToast(
          "Écran actif nécessite Android 14 — Tout l’écran lancé",
          "info",
        );
        nextMode = "full";
      }
      setBusy(true);
      try {
        // Notification FGS obligatoire — sinon Android tue l’app hors Kwetu Shop.
        await requestNotificationPermission();
        try {
          await AudioSession.startAudioSession();
        } catch {
          /* déjà active */
        }
        if (liveId) setActiveScreenShareLiveId(liveId);
        // Coupe la caméra avant le share (WhatsApp) — PublishLocalAv la garde off.
        try {
          await localParticipant.setCameraEnabled(false);
        } catch {
          /* déjà off */
        }
        await localParticipant.setScreenShareEnabled(
          true,
          screenShareCaptureOptions(nextMode),
        );
        setMode(nextMode);
        setOpen(false);
        showToast(
          nextMode === "full"
            ? "Diffusion écran — le bandeau rouge reste hors de l’app"
            : "Écran actif partagé — bandeau rouge actif",
          "info",
        );
      } catch {
        setActiveScreenShareLiveId(null);
        showToast(
          "Partage impossible — autorise la notif puis réessaie",
          "error",
        );
      } finally {
        setBusy(false);
      }
    })();
  };

  const stopShare = () => {
    void (async () => {
      setBusy(true);
      try {
        await localParticipant.setScreenShareEnabled(false);
        setMode(null);
        setActiveScreenShareLiveId(null);
        setOpen(false);
      } catch {
        showToast("Arrêt du partage impossible", "error");
      } finally {
        setBusy(false);
      }
    })();
  };

  return (
    <>
      <Pressable
        style={[styles.avBtn, isScreenShareEnabled && styles.studioBtnOn]}
        onPress={() => setOpen(true)}
        accessibilityLabel="Partage d’écran"
      >
        <Ionicons
          name={
            isScreenShareEnabled ? "phone-portrait" : "phone-portrait-outline"
          }
          size={20}
          color="#fff"
        />
      </Pressable>
      <LiveScreenShareSheet
        open={open}
        sharing={isScreenShareEnabled}
        mode={mode}
        busy={busy}
        onClose={() => setOpen(false)}
        onStart={startShare}
        onStop={stopShare}
      />
    </>
  );
}

export function LiveScreenShareBanner({
  enabled,
  liveId,
}: {
  enabled: boolean;
  liveId?: string;
}) {
  const room = useLiveRoomOrNull();
  if (!enabled || !room) return null;
  return <LiveScreenShareBannerInner liveId={liveId} />;
}

function LiveScreenShareBannerInner({ liveId }: { liveId?: string }) {
  const insets = useSafeAreaInsets();
  const { isScreenShareEnabled, localParticipant } = useLocalParticipant();
  const { mode, setMode } = useContext(ScreenShareCtx);
  if (!isScreenShareEnabled) return null;
  const full = mode !== "app";

  return (
    <View
      style={[styles.shareBanner, { paddingTop: Math.max(insets.top, 10) }]}
      pointerEvents="box-none"
      accessibilityLabel="Partage d’écran en cours"
    >
      <View style={styles.shareBannerRow}>
        <View style={styles.shareBannerPulse} />
        <View style={styles.shareBannerCopy}>
          <Text style={styles.shareBannerText} numberOfLines={1}>
            {full
              ? "Vous partagez tout l’écran"
              : "Vous partagez l’écran actif"}
          </Text>
          <Text style={styles.shareBannerHint} numberOfLines={1}>
            Les viewers voient ton téléphone en direct
          </Text>
        </View>
        {liveId ? (
          <Pressable
            style={styles.shareBannerReturn}
            hitSlop={8}
            onPress={() => {
              showToast("Tu es déjà sur le live", "info");
            }}
            accessibilityLabel="Revenir au live"
          >
            <Text style={styles.shareBannerReturnText}>Live</Text>
          </Pressable>
        ) : null}
        <Pressable
          style={styles.shareBannerStop}
          hitSlop={8}
          onPress={() => {
            void (async () => {
              try {
                await localParticipant.setScreenShareEnabled(false);
                setMode(null);
                setActiveScreenShareLiveId(null);
                showToast("Partage d’écran arrêté", "info");
              } catch {
                showToast("Arrêt du partage impossible", "error");
              }
            })();
          }}
          accessibilityLabel="Arrêter le partage d’écran"
        >
          <Text style={styles.shareBannerStopText}>Arrêter</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function LiveHostAvButtons(props: {
  onCamera: (enabled: boolean) => void;
  onMic: (enabled: boolean) => void;
  micLocked?: boolean;
  onMicLocked?: () => void;
}) {
  const room = useLiveRoomOrNull();
  if (!room) return null;
  return <LiveHostAvButtonsInner {...props} />;
}

function LiveHostAvButtonsInner({
  onCamera,
  onMic,
  micLocked = false,
  onMicLocked,
}: {
  onCamera: (enabled: boolean) => void;
  onMic: (enabled: boolean) => void;
  micLocked?: boolean;
  onMicLocked?: () => void;
}) {
  const {
    isCameraEnabled,
    isMicrophoneEnabled,
    isScreenShareEnabled,
    localParticipant,
  } = useLocalParticipant();
  const av = useContext(AvCtx);
  const { isHost } = useContext(LookCtx);
  const manager = useContext(QualityManagerCtx);
  const { settings, change } = useContext(CaptureCtx);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [, bump] = useState(0);

  // Chiffres réels de la feuille, rafraîchis seulement quand elle est ouverte.
  useEffect(() => {
    if (!manager || !sheetOpen) return;
    return manager.subscribe(() => bump((n) => n + 1));
  }, [manager, sheetOpen]);

  const flip = () => {
    const track = liveCameraTrack(localParticipant);
    if (busy) return;
    if (!track || isScreenShareEnabled) {
      showToast("Allume la caméra pour la retourner", "info");
      return;
    }
    setBusy(true);
    void (async () => {
      try {
        const facing = await switchLiveCamera(track, settings.facing, isHost);
        if (facing === settings.facing) {
          showToast("L’autre caméra ne s’ouvre pas", "info");
        }
        change({ facing });
        manager?.refresh();
      } catch {
        showToast("Caméra indisponible sur cet appareil", "error");
      } finally {
        setBusy(false);
      }
    })();
  };

  const pickSound = (sound: LiveSoundMode) => {
    if (busy || sound === settings.sound) return;
    change({ sound });
    // Micro coupé : le réglage servira quand il se rallume.
    if (!isMicrophoneEnabled) return;
    setBusy(true);
    void (async () => {
      try {
        await setLiveMicrophone(localParticipant, false, sound);
        await setLiveMicrophone(localParticipant, true, sound);
      } catch {
        showToast("Micro indisponible", "error");
      } finally {
        setBusy(false);
      }
    })();
  };

  return (
    <>
      <View style={styles.avPair}>
        <Pressable
          style={[styles.avBtn, styles.avBtnSide, busy && styles.avBtnBusy]}
          onPress={flip}
          accessibilityRole="button"
          accessibilityLabel={
            settings.facing === "user"
              ? "Passer à la caméra arrière"
              : "Passer à la caméra avant"
          }
          accessibilityState={{ disabled: busy }}
        >
          <Ionicons name="camera-reverse" size={21} color="#fff" />
        </Pressable>
      <Pressable
        style={[
          styles.avBtn,
          (isScreenShareEnabled || !isCameraEnabled) && styles.avBtnOff,
        ]}
        accessibilityRole="button"
        accessibilityLabel={
          isCameraEnabled ? "Couper la caméra" : "Allumer la caméra"
        }
        onPress={() => {
          if (isScreenShareEnabled) {
            showToast(
              "Arrête le partage d’écran pour réactiver la caméra",
              "info",
            );
            return;
          }
          const next = !isCameraEnabled;
          void (async () => {
            if (next && !(await ensureCameraPermission())) {
              showToast("Autorise la caméra pour filmer", "info");
              return;
            }
            try {
              await enableLiveCamera(localParticipant, next, {
                facing: settings.facing,
                isHost,
              });
              if (next) av.setCamOk(true);
          onCamera(next);
            } catch {
              showToast("Caméra indisponible sur cet appareil", "error");
            }
          })();
        }}
      >
        <Ionicons
          name={
            isScreenShareEnabled || !isCameraEnabled
              ? "videocam-off"
              : "videocam"
          }
          size={20}
          color={isScreenShareEnabled || !isCameraEnabled ? "#FBBF24" : "#fff"}
        />
      </Pressable>
      </View>
      <View style={styles.avPair}>
        {isHost ? (
          <Pressable
            style={[styles.avBtn, styles.avBtnSide]}
            onPress={() => setSheetOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Qualité de l’image et son"
          >
            <Ionicons name="options" size={20} color="#fff" />
          </Pressable>
        ) : null}
      <Pressable
        style={[styles.avBtn, !isMicrophoneEnabled && styles.avBtnOff]}
        accessibilityRole="button"
        accessibilityLabel={
          isMicrophoneEnabled
            ? "Couper le micro"
            : micLocked
              ? "Lever la main pour parler"
              : "Allumer le micro"
        }
        onPress={() => {
          const next = !isMicrophoneEnabled;
          if (next && micLocked) {
            // Plusieurs invités : le vendeur donne la parole.
            onMicLocked?.();
            return;
          }
          void (async () => {
            if (next) {
              const ok = await demanderMicro();
              if (!ok) return;
            }
            try {
              await setLiveMicrophone(localParticipant, next, settings.sound);
              av.setMicOk(next);
          onMic(next);
            } catch {
              showToast("Micro indisponible", "error");
            }
          })();
        }}
      >
        <Ionicons
          name={
            isMicrophoneEnabled ? "mic" : micLocked ? "hand-left" : "mic-off"
          }
          size={20}
          color={isMicrophoneEnabled ? "#fff" : "#FBBF24"}
        />
      </Pressable>
      </View>
      <LiveFilterBar />
      {isHost ? (
        <LiveCameraSheet
          open={sheetOpen}
          choice={settings.choice}
          sound={settings.sound}
          stats={isCameraEnabled ? (manager?.getStats() ?? null) : null}
          busy={busy}
          onChoice={(choice) => change({ choice })}
          onSound={pickSound}
          onClose={() => setSheetOpen(false)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill },
  stageVideo: {
    ...StyleSheet.absoluteFill,
    overflow: "hidden",
  },
  hostStageSplit: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    right: "38%",
    overflow: "hidden",
  },
  filterLayer: {
    ...StyleSheet.absoluteFill,
    zIndex: 2,
    elevation: 2,
  },
  qualityBadge: {
    position: "absolute",
    top: 12,
    left: 12,
    zIndex: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  qualityOk: {
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  qualityWarn: {
    backgroundColor: "rgba(120,40,10,0.72)",
  },
  qualityDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  qualityDotOk: { backgroundColor: "#00D68F" },
  qualityDotWarn: { backgroundColor: "#FBBF24" },
  qualityText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "800",
  },
  qualityStats: {
    position: "absolute",
    bottom: 120,
    left: 10,
    right: 10,
    zIndex: 20,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  qualityStatsText: {
    color: "#B8F5D4",
    fontSize: 10,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  guestRail: {
    ...StyleSheet.absoluteFill,
    zIndex: 4,
  },
  guestSplit: {
    position: "absolute",
    top: 0,
    bottom: 0,
    right: 0,
    width: "38%",
    zIndex: 4,
  },
  guestBoard: {
    ...StyleSheet.absoluteFill,
    zIndex: 4,
  },
  guestPip: {
    position: "absolute",
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: "#111",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.28)",
  },
  pipOff: {
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 6,
    backgroundColor: "#16161f",
  },
  pipOffText: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 11,
    fontWeight: "700",
    textAlign: "center",
  },
  shareLocalStage: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#07070C",
    gap: 10,
    paddingHorizontal: 36,
  },
  shareLocalIcon: {
    width: 72,
    height: 72,
    borderRadius: 22,
    backgroundColor: "rgba(0,214,143,0.14)",
    borderWidth: 1,
    borderColor: "rgba(0,214,143,0.35)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  shareLocalTitle: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 18,
  },
  shareLocalBody: {
    color: "rgba(255,255,255,0.58)",
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
    lineHeight: 18,
  },
  shareBanner: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    zIndex: 40,
    elevation: 40,
    backgroundColor: "#DC2626",
    paddingBottom: 10,
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(0,0,0,0.2)",
  },
  shareBannerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 40,
  },
  shareBannerCopy: {
    flex: 1,
    gap: 1,
    minWidth: 0,
  },
  shareBannerPulse: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: "#fff",
  },
  shareBannerText: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 13,
  },
  shareBannerHint: {
    color: "rgba(255,255,255,0.88)",
    fontWeight: "600",
    fontSize: 11,
  },
  shareBannerReturn: {
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  shareBannerReturnText: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 12,
  },
  shareBannerStop: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#fff",
  },
  shareBannerStopText: {
    color: "#B91C1C",
    fontWeight: "800",
    fontSize: 13,
  },
  endedStage: { backgroundColor: "#050508" },
  wait: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.35)",
    gap: 8,
    paddingHorizontal: 28,
  },
  waitTitle: { color: "#fff", fontWeight: "800", fontSize: 15 },
  waitBody: {
    color: "rgba(255,255,255,0.65)",
    fontSize: 12,
    textAlign: "center",
  },
  avBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  /** Deuxième bouton à gauche : la colonne garde sa hauteur sur petit écran. */
  avPair: { width: 44, height: 44, overflow: "visible" },
  avBtnSide: { position: "absolute", right: 54, top: 0 },
  avBtnBusy: { opacity: 0.5 },
  avBtnOff: {
    borderColor: "rgba(251,191,36,0.55)",
    backgroundColor: "rgba(251,191,36,0.16)",
  },
  studioWrap: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "visible",
    zIndex: 20,
  },
  studioBtnOn: {
    borderColor: "#00D68F",
    backgroundColor: "rgba(0,214,143,0.22)",
  },
  studioMenuShell: {
    position: "absolute",
    right: 52,
    bottom: 0,
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
    overflow: "hidden",
    zIndex: 30,
  },
  studioMenuScroll: {
    flexGrow: 0,
    height: 48,
  },
  studioMenu: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 8,
    paddingRight: 10,
    minHeight: 48,
  },
  filterChip: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  filterChipOn: {
    backgroundColor: "#00D68F",
    borderColor: "#00D68F",
  },
  filterEmoji: { fontSize: 16 },
});
