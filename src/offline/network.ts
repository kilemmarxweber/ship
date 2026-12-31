import { useEffect, useState } from "react";

let cachedOnline = true;

export function lastOnline() {
  return cachedOnline;
}

export function useOnline() {
  const [online, setOnline] = useState(cachedOnline);
  useEffect(() => {
    let stop: (() => void) | undefined;
    void watchNetwork(setOnline).then((unsub) => {
      stop = unsub;
    });
    return () => stop?.();
  }, []);
  return online;
}

function readOnline(state: {
  isConnected?: boolean | null;
  isInternetReachable?: boolean | null;
}) {
  // Android often reports isInternetReachable=null; treat that as online when connected.
  if (state.isConnected === false) return false;
  if (state.isInternetReachable === false) return false;
  return true;
}

export async function isOnline() {
  try {
    const Network = await import("expo-network");
    const state = await Network.getNetworkStateAsync();
    cachedOnline = readOnline(state);
    return cachedOnline;
  } catch {
    cachedOnline = true;
    return true;
  }
}

/** Wi-Fi ou câble : on peut télécharger d'avance sans user le forfait mobile. */
export async function onWifi() {
  try {
    const Network = await import("expo-network");
    const { type } = await Network.getNetworkStateAsync();
    return (
      type === Network.NetworkStateType.WIFI ||
      type === Network.NetworkStateType.ETHERNET
    );
  } catch {
    return false;
  }
}

/** Suit le passage Wi-Fi / câble ↔ données mobiles. Renvoie l'arrêt. */
export function watchWifi(onChange: (wifi: boolean) => void) {
  let stopped = false;
  let remove: (() => void) | undefined;
  void import("expo-network")
    .then(async (Network) => {
      const read = (type?: unknown) =>
        onChange(
          type === Network.NetworkStateType.WIFI ||
            type === Network.NetworkStateType.ETHERNET,
        );
      const { type } = await Network.getNetworkStateAsync();
      if (stopped) return;
      read(type);
      const sub = Network.addNetworkStateListener((state) => read(state.type));
      remove = () => sub.remove();
    })
    .catch(() => undefined);
  return () => {
    stopped = true;
    remove?.();
  };
}

export async function watchNetwork(onChange: (online: boolean) => void) {
  try {
    const Network = await import("expo-network");
    const current = await Network.getNetworkStateAsync();
    cachedOnline = readOnline(current);
    onChange(cachedOnline);
    const sub = Network.addNetworkStateListener((state) => {
      const online = readOnline(state);
      if (online === cachedOnline) return;
      cachedOnline = online;
      onChange(online);
    });
    return () => sub.remove();
  } catch {
    cachedOnline = true;
    onChange(true);
    return () => undefined;
  }
}
