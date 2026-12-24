/**
 * Qualité des vidéos courtes : 480p en données mobiles (ou économiseur
 * activé), 720p en Wi-Fi. Le serveur ne donne des versions que si elles sont
 * prêtes ; sinon, et hors ligne, la vidéo d'origine est lue comme avant.
 *
 * Les demandes des cartes affichées en même temps partent en une requête.
 */
import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { api } from "@/src/api";
import { playbackSource } from "@/src/offline/media-cache";
import { dataSaverOn } from "@/src/video-prefs";

export type VideoSourceSet = {
  durationMs: number | null;
  width: number | null;
  height: number | null;
  posterUrl: string | null;
  mp4: { label: string; width: number; height: number; url: string; kbps: number }[];
};

/** null : pas de versions (vidéo ancienne, externe, ou pas encore prête). */
const known = new Map<string, { set: VideoSourceSet | null; at: number }>();
const waiting = new Map<string, ((set: VideoSourceSet | null) => void)[]>();
let timer: ReturnType<typeof setTimeout> | null = null;
/** « pas de versions » revérifié après 10 min (la préparation peut finir). */
const MISS_TTL_MS = 10 * 60_000;

function eligible(uri: string) {
  return /\/uploads\/[^?#]+\.(mp4|mov|webm|m4v)(\?|#|$)/i.test(uri);
}

function cached(uri: string) {
  const hit = known.get(uri);
  if (!hit) return undefined;
  if (!hit.set && Date.now() - hit.at > MISS_TTL_MS) return undefined;
  return hit.set;
}

async function flush() {
  timer = null;
  const urls = [...waiting.keys()].slice(0, 100);
  const callbacks = urls.map((u) => [u, waiting.get(u) ?? []] as const);
  for (const u of urls) waiting.delete(u);
  let sources: Record<string, VideoSourceSet> = {};
  try {
    const res = await api<{ sources?: Record<string, VideoSourceSet> }>("/api/videos/sources", {
      method: "POST",
      body: JSON.stringify({ urls }),
    });
    sources = res.sources ?? {};
  } catch {
    // Hors ligne ou serveur ancien : vidéo d'origine.
  }
  for (const [u, cbs] of callbacks) {
    const set = sources[u]?.mp4?.length ? sources[u] : null;
    known.set(u, { set, at: Date.now() });
    for (const cb of cbs) cb(set);
  }
  if (waiting.size) timer = setTimeout(() => void flush(), 30);
}

export function fetchVideoSources(uri: string): Promise<VideoSourceSet | null> {
  const hit = cached(uri);
  if (hit !== undefined) return Promise.resolve(hit);
  return new Promise((resolve) => {
    const list = waiting.get(uri) ?? [];
    list.push(resolve);
    waiting.set(uri, list);
    timer ??= setTimeout(() => void flush(), 30);
  });
}

// --- Réseau -------------------------------------------------------------------

let fast = Platform.OS === "web";
let watching = false;

function watchConnection() {
  if (watching) return;
  watching = true;
  if (Platform.OS === "web") {
    const conn = (globalThis.navigator as Navigator & {
      connection?: { effectiveType?: string; saveData?: boolean };
    })?.connection;
    // Sans information (Safari, Firefox) : connexion jugée rapide.
    fast = !conn || (conn.effectiveType === "4g" && !conn.saveData);
    return;
  }
  void import("expo-network")
    .then(async (Network) => {
      const isFast = (type?: unknown) =>
        type === Network.NetworkStateType.WIFI || type === Network.NetworkStateType.ETHERNET;
      fast = isFast((await Network.getNetworkStateAsync()).type);
      Network.addNetworkStateListener((state) => {
        fast = isFast(state.type);
      });
    })
    .catch(() => undefined);
}

/** Version à lire : 480p (mobile, économiseur), 720p (Wi-Fi), au plus près sinon. */
export function pickRendition(set: VideoSourceSet | null, wantHigh: boolean) {
  if (!set?.mp4.length) return null;
  const list = set.mp4;
  const target = wantHigh ? "720p" : "480p";
  const exact = list.find((r) => r.label === target);
  if (exact) return exact.url;
  return (wantHigh ? list[list.length - 1] : list[0]).url;
}

function choose(uri: string, set: VideoSourceSet | null) {
  // Déjà sur le téléphone (gardée, téléchargée d'avance) : pas de réseau.
  // (Sur le web, playbackSource renvoie toujours l'adresse : rien en local.)
  if (Platform.OS !== "web" && typeof playbackSource(uri) === "string") return uri;
  return pickRendition(set, fast && !dataSaverOn()) ?? uri;
}

function initialChoice(uri: string) {
  watchConnection();
  const hit = eligible(uri) ? cached(uri) : null;
  return hit ? choose(uri, hit) : uri;
}

/** Délai pendant lequel on peut encore changer de source après le début. */
const SWITCH_GRACE_MS = 1500;

/**
 * URL à lire pour une vidéo. Ne change plus 1,5 s après le début de la lecture
 * (`started`) : plus tard, changer de source couperait la vidéo.
 */
export function usePlayableVideoUri(uri: string, started: boolean) {
  const [state, setState] = useState(() => ({ uri, chosen: initialChoice(uri) }));
  const startedAt = useRef<number | null>(null);
  useEffect(() => {
    if (started && startedAt.current === null) startedAt.current = Date.now();
  }, [started, uri]);

  useEffect(() => {
    if (!eligible(uri)) return;
    let alive = true;
    void fetchVideoSources(uri).then((set) => {
      if (!alive) return;
      const at = startedAt.current;
      const locked = at !== null && Date.now() - at > SWITCH_GRACE_MS;
      setState((prev) => {
        if (!locked) return { uri, chosen: choose(uri, set) };
        // Adresse changée sur un lecteur déjà monté : on garde l'original qui
        // joue, au lieu de passer à une autre version en pleine lecture.
        return prev.uri === uri ? prev : { uri, chosen: uri };
      });
    });
    return () => {
      alive = false;
      startedAt.current = null;
    };
  }, [uri]);

  return state.uri === uri ? state.chosen : initialChoice(uri);
}
