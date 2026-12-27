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

/** Coordonnées du compte connecté, pour changer son mot de passe. */
type PasswordFor = { email: string; phone: string };

type SessionState = {
  token: string | null;
  ready: boolean;
  authOpen: boolean;
  /** Fenêtre de connexion ouverte depuis le compte, sur « nouveau mot de passe ». */
  passwordFor: PasswordFor | null;
  welcome: Welcome | null;
  hydrate: () => Promise<void>;
  setToken: (token: string | null) => Promise<void>;
  logout: () => Promise<void>;
  openAuth: () => void;
  openPasswordChange: (contact: PasswordFor) => void;
  closeAuth: () => void;
  showWelcome: (welcome: Welcome) => void;
  closeWelcome: () => void;
};

export const useSession = create<SessionState>((set) => ({
  token: null,
  ready: false,
  authOpen: false,
  passwordFor: null,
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
    set({ token, authOpen: false, passwordFor: null });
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
    set({ token: null, authOpen: true, passwordFor: null, welcome: null });
  },
  openAuth: () => set({ authOpen: true, passwordFor: null }),
  openPasswordChange: (contact) => set({ authOpen: true, passwordFor: contact }),
  closeAuth: () => set({ authOpen: false, passwordFor: null }),
  showWelcome: (welcome) => set({ welcome }),
  closeWelcome: () => set({ welcome: null }),
}));
