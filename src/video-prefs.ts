/**
 * Économiseur de données vidéo (réglage du profil, gardé dans SQLite) :
 * vidéos en 480p même en Wi-Fi.
 */
import { useSyncExternalStore } from "react";
import { kvGet, kvSet } from "@/src/offline/db";

const KEY = "video.dataSaver";
const listeners = new Set<() => void>();

export function dataSaverOn() {
  return kvGet(KEY) === "1";
}

export function setDataSaver(on: boolean) {
  kvSet(KEY, on ? "1" : "0");
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useDataSaver() {
  return useSyncExternalStore(subscribe, dataSaverOn, dataSaverOn);
}
