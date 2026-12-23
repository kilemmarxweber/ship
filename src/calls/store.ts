import { create } from "zustand";

/**
 * État des appels audio, tel que l'interface l'affiche.
 *
 * Pour l'instant seul l'aperçu existe : il simule les étapes d'un appel
 * (sonnerie, connexion, en cours) pour régler le design. Le moteur
 * WebRTC remplacera ces minuteries sans changer l'interface.
 */

/** Bouton « Appeler » visible : aperçu en développement seulement. */
export const CALLS_PREVIEW = __DEV__;

export type CallPhase =
  | "outgoing"
  | "ringing"
  | "incoming"
  | "connecting"
  | "active"
  | "reconnecting"
  | "ended";

export type CallEnd =
  | "hangup"
  | "cancelled"
  | "no-answer"
  | "declined"
  | "missed"
  | "busy"
  | "failed"
  | "unreachable"
  | "mic-denied";

export type AudioRoute = "earpiece" | "speaker" | "bluetooth";

export type CallPeer = {
  name: string;
  image?: string | null;
  /** Sous le nom : « Boutique », « Client » ou l'article discuté. */
  context?: string | null;
  conversationId?: string | null;
};

export type ActiveCall = {
  id: string;
  direction: "out" | "in";
  peer: CallPeer;
  phase: CallPhase;
  end: CallEnd | null;
  /** Début du son (horloge locale, ms) : base du chrono. */
  connectedAt: number | null;
  /** Durée figée à la fin de l'appel. */
  durationSec: number | null;
  muted: boolean;
  route: AudioRoute;
  /** Un casque ou une enceinte Bluetooth est connecté. */
  bluetooth: boolean;
  /** Réseau faible : le son peut couper. */
  weak: boolean;
  /** Code de sécurité (6 chiffres), une fois le chiffrement vérifié. */
  code: string | null;
  preview: boolean;
};

/** Fins d'appel qui ferment l'écran toutes seules. */
export const AUTO_CLOSE_ENDS: ReadonlySet<CallEnd> = new Set([
  "hangup",
  "cancelled",
]);

type CallStore = {
  call: ActiveCall | null;
  startCall: (peer: CallPeer) => string;
  receiveCall: (peer: CallPeer) => string;
  accept: () => void;
  decline: () => void;
  hangup: () => void;
  toggleMute: () => void;
  setRoute: (route: AudioRoute) => void;
  /** Aperçu : forcer un état pour voir son design. */
  preview: (patch: Partial<ActiveCall>) => void;
  dismiss: () => void;
};

let timers: ReturnType<typeof setTimeout>[] = [];
let counter = 0;

function clearTimers() {
  for (const timer of timers) clearTimeout(timer);
  timers = [];
}

function later(ms: number, run: () => void) {
  timers.push(setTimeout(run, ms));
}

export function clockMs() {
  return Date.now();
}

function previewCode() {
  return String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0");
}

function fresh(direction: "out" | "in", peer: CallPeer): ActiveCall {
  counter += 1;
  return {
    id: `preview-${counter}`,
    direction,
    peer,
    phase: direction === "out" ? "outgoing" : "incoming",
    end: null,
    connectedAt: null,
    durationSec: null,
    muted: false,
    route: "earpiece",
    bluetooth: false,
    weak: false,
    code: null,
    preview: true,
  };
}

export function elapsedSeconds(connectedAt: number | null, at = clockMs()) {
  if (connectedAt == null) return 0;
  return Math.max(0, Math.floor((at - connectedAt) / 1000));
}

export const useCall = create<CallStore>((set, get) => {
  const patch = (next: Partial<ActiveCall>) =>
    set((state) => (state.call ? { call: { ...state.call, ...next } } : state));

  const connect = () => {
    patch({ phase: "connecting" });
    later(1_100, () =>
      patch({ phase: "active", connectedAt: clockMs(), code: previewCode() }),
    );
  };

  const finish = (end: CallEnd) => {
    clearTimers();
    const call = get().call;
    if (!call) return;
    patch({
      phase: "ended",
      end,
      durationSec:
        call.connectedAt == null ? null : elapsedSeconds(call.connectedAt),
    });
  };

  return {
    call: null,

    startCall: (peer) => {
      clearTimers();
      const call = fresh("out", peer);
      set({ call });
      later(1_200, () => patch({ phase: "ringing" }));
      later(4_400, connect);
      return call.id;
    },

    receiveCall: (peer) => {
      clearTimers();
      const call = fresh("in", peer);
      set({ call });
      later(45_000, () => finish("missed"));
      return call.id;
    },

    accept: () => {
      clearTimers();
      if (get().call?.phase === "incoming") connect();
    },

    decline: () => finish("declined"),

    hangup: () => {
      const phase = get().call?.phase;
      if (!phase || phase === "ended") return;
      finish(
        phase === "active" || phase === "reconnecting" ? "hangup" : "cancelled",
      );
    },

    toggleMute: () => {
      const call = get().call;
      if (call) patch({ muted: !call.muted });
    },

    setRoute: (route) => patch({ route }),

    preview: (next) => {
      clearTimers();
      const call = get().call;
      if (!call) return;
      const merged = { ...call, ...next };
      if (
        (merged.phase === "active" || merged.phase === "reconnecting") &&
        merged.connectedAt == null
      ) {
        merged.connectedAt = clockMs() - 83_000;
        merged.code = merged.code ?? previewCode();
      }
      if (merged.phase === "ended" && merged.durationSec == null) {
        merged.durationSec =
          merged.connectedAt == null ? null : elapsedSeconds(merged.connectedAt);
      }
      set({ call: merged });
    },

    dismiss: () => {
      clearTimers();
      set({ call: null });
    },
  };
});

/** Lance un appel, ou ramène celui déjà en cours. Renvoie son id. */
export function startOrResumeCall(peer: CallPeer) {
  const { call, startCall } = useCall.getState();
  if (call && call.phase !== "ended") return call.id;
  return startCall(peer);
}

/** « 02:13 » ou « 1:02:13 ». */
export function formatClock(totalSec: number) {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor(totalSec / 60) % 60;
  const s = totalSec % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** « 2 min 13 s », « 45 s », « 1 h 02 min ». */
export function formatDuration(totalSec: number) {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor(totalSec / 60) % 60;
  const s = totalSec % 60;
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")} min`;
  if (m > 0) return s > 0 ? `${m} min ${s} s` : `${m} min`;
  return `${s} s`;
}

/** Code de sécurité lisible à voix haute : « 48 21 07 ». */
export function groupCode(code: string) {
  return code.replace(/(\d{2})(?=\d)/g, "$1 ");
}
