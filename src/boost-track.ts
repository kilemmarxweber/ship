/**
 * Suivi ShipBoost dans l'app : impressions visibles, temps visible, clics,
 * visites de boutique des cartes sponsorisées.
 *
 * - Impression : la carte est la carte affichée du fil (plein écran, donc
 *   100 % visible), app au premier plan, pendant au moins `minMs` (règle
 *   envoyée par le serveur avec chaque jeton, 1 s par défaut). Une simple
 *   réception de la carte n'envoie rien.
 * - Chaque événement porte le jeton signé du placement : le serveur vérifie
 *   tout et déduplique. L'app n'envoie aucun compteur.
 * - Hors ligne : file conservée sur le téléphone, envoyée au retour du réseau
 *   (les jetons expirent après 24 h côté serveur).
 */
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { api } from "@/src/api";
import { kvGet, kvSet } from "@/src/offline/db";

export type BoostSlot = {
  id: string;
  token: string;
  minMs?: number;
  minRatioPct?: number;
};

type TrackKind = "impression" | "dwell" | "click" | "shop_visit";

type QueuedEvent = {
  t: string;
  k: TrackKind;
  ms?: number;
  r?: number;
  at: number;
};

const KEY = "boost.track.queue.v1";
const MAX_QUEUE = 200;
const MAX_AGE_MS = 23 * 3_600_000;
const FLUSH_DELAY_MS = 4000;
const BATCH = 30;

let queue: QueuedEvent[] | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let timerDue = 0;
let flushing = false;
/** Une impression et un clic au plus par placement, côté app aussi. */
const sent = new Set<string>();

function load(): QueuedEvent[] {
  if (queue) return queue;
  try {
    const raw = kvGet(KEY);
    const parsed = raw ? (JSON.parse(raw) as QueuedEvent[]) : [];
    queue = Array.isArray(parsed) ? parsed : [];
  } catch {
    queue = [];
  }
  return queue;
}

function save() {
  try {
    kvSet(KEY, JSON.stringify((queue ?? []).slice(-MAX_QUEUE)));
  } catch {
    /* stockage plein : la file reste en mémoire */
  }
}

function schedule(delay = FLUSH_DELAY_MS) {
  const due = Date.now() + delay;
  if (timer) {
    if (timerDue <= due) return;
    clearTimeout(timer);
  }
  timerDue = due;
  timer = setTimeout(() => {
    timer = null;
    void flushBoostEvents();
  }, delay);
}

export async function flushBoostEvents() {
  if (flushing) return;
  const list = load();
  const now = Date.now();
  queue = list.filter((e) => now - e.at < MAX_AGE_MS);
  if (!queue.length) {
    save();
    return;
  }
  flushing = true;
  try {
    while (queue.length) {
      const batch = queue.slice(0, BATCH);
      await api("/api/boost/track", {
        method: "POST",
        body: JSON.stringify({ events: batch }),
      });
      queue = queue.slice(batch.length);
      save();
    }
  } catch {
    // Hors ligne ou serveur indisponible : nouvel essai plus tard.
    save();
    schedule(30_000);
  } finally {
    flushing = false;
  }
}

export function trackBoost(
  slot: BoostSlot | null | undefined,
  kind: TrackKind,
  extra: { ms?: number; r?: number } = {},
) {
  if (!slot?.token) return;
  if (kind !== "dwell") {
    const key = `${kind}:${slot.token}`;
    if (sent.has(key)) return;
    sent.add(key);
    if (sent.size > 2000) sent.clear();
  }
  load().push({ t: slot.token, k: kind, at: Date.now(), ...extra });
  save();
  // Clic / visite : envoi rapide (l'écran suivant peut couper l'app).
  schedule(kind === "click" || kind === "shop_visit" ? 600 : FLUSH_DELAY_MS);
}

let appStateHooked = false;
function hookAppState() {
  if (appStateHooked) return;
  appStateHooked = true;
  AppState.addEventListener("change", (state) => {
    if (state !== "active") void flushBoostEvents();
  });
  // Événements restés en file depuis la dernière session.
  if (load().length) schedule(2000);
}

/**
 * Impression visible d'une carte sponsorisée.
 * @param visible la carte est celle affichée (≥ 50 % à l'écran) et rien ne la couvre
 */
export function useBoostImpression(slot: BoostSlot | null | undefined, visible: boolean) {
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const token = slot?.token ?? null;
  const minMs = Math.max(500, slot?.minMs ?? 1000);
  // Carte du fil en plein écran : 100 % visible quand elle est affichée.
  const ratio = 100;
  const slotRef = useRef(slot);
  useEffect(() => {
    slotRef.current = slot;
  });

  useEffect(() => {
    hookAppState();
    const sub = AppState.addEventListener("change", (state) => {
      setForeground(state === "active");
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!token || !visible || !foreground) return;
    const since = Date.now();
    let counted = false;
    const timeout = setTimeout(() => {
      counted = true;
      trackBoost(slotRef.current, "impression", { ms: Date.now() - since, r: ratio });
    }, minMs);
    return () => {
      clearTimeout(timeout);
      const ms = Date.now() - since;
      // Temps visible total, envoyé à la sortie (une fois l'impression comptée).
      if (counted && ms > minMs + 500) {
        trackBoost(slotRef.current, "dwell", { ms: Math.min(ms, 120_000), r: ratio });
      }
    };
  }, [token, visible, foreground, minMs]);
}
