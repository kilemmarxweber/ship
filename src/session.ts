import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { create } from "zustand";

const KEY = "shipshop.token";

async function readToken() {
  if (Platform.OS === "web")
    return globalThis.localStorage?.getItem(KEY) ?? null;
  return SecureStore.getItemAsync(KEY);
}

async function writeToken(token: string | null) {
  if (Platform.OS === "web") {
    if (token) globalThis.localStorage?.setItem(KEY, token);
    else globalThis.localStorage?.removeItem(KEY);
    return;
  }
  if (token) await SecureStore.setItemAsync(KEY, token);
  else await SecureStore.deleteItemAsync(KEY);
}

/** Page « Compte créé ! » affichée juste après l'inscription (pas un toast). */
export type Welcome = {
  name: string;
  /** Inscrit sans numéro : rappel d'ajouter son vrai WhatsApp. */
  noPhone: boolean;
};

type SessionState = {
  token: string | null;
  ready: boolean;
  authOpen: boolean;
  welcome: Welcome | null;
  hydrate: () => Promise<void>;
  setToken: (token: string | null) => Promise<void>;
  logout: () => Promise<void>;
  openAuth: () => void;
  closeAuth: () => void;
  showWelcome: (welcome: Welcome) => void;
  closeWelcome: () => void;
};

export const useSession = create<SessionState>((set) => ({
  token: null,
  ready: false,
  authOpen: false,
  welcome: null,
  hydrate: async () => {
    try {
      const token = await readToken();
      set({ token, ready: true });
    } catch {
      set({ token: null, ready: true });
    }
  },
  setToken: async (token) => {
    await writeToken(token);
    set({ token, authOpen: false });
  },
  logout: async () => {
    // Avant d'effacer le jeton : le serveur coupe le push sur cet appareil.
    await import("@/src/push")
      .then(({ unregisterPush }) => unregisterPush())
      .catch(() => undefined);
    await import("@/src/courier-tracking")
      .then(({ stopCourierTracking }) => stopCourierTracking())
      .catch(() => undefined);
    await writeToken(null);
    const { wipeUserCache } = await import("@/src/offline/db");
    wipeUserCache();
    set({ token: null, authOpen: true, welcome: null });
  },
  openAuth: () => set({ authOpen: true }),
  closeAuth: () => set({ authOpen: false }),
  showWelcome: (welcome) => set({ welcome }),
  closeWelcome: () => set({ welcome: null }),
}));
