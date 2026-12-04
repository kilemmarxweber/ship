import type { Href } from "expo-router";
import { create } from "zustand";

import { haptic } from "@/src/animations/haptics";
import { friendlyError, isTechnicalMessage } from "@/src/errors";

export type ToastKind =
  | "success"
  | "error"
  | "info"
  | "warning"
  | "cart"
  | "favorite"
  | "delivery"
  | "message";

export type ToastAction = {
  href: Href;
  label?: string;
  image?: string | null;
};

export type ToastOptions = {
  /** Durée d'affichage en ms (défaut : 4200, 8000 avec une action). */
  duration?: number;
};

export type ToastItem = {
  id: number;
  message: string;
  kind: ToastKind;
  action: ToastAction | null;
  duration: number;
  /** Incrémenté quand le même message revient : relance le minuteur. */
  repeat: number;
};

/** Au plus 3 toasts en mémoire, 2 visibles (le plus récent devant). */
const MAX_TOASTS = 3;

type ToastState = {
  items: ToastItem[];
  /** Compat : dernier toast affiché. */
  id: number;
  message: string | null;
  kind: ToastKind;
  action: ToastAction | null;
  show: (
    message: string,
    kind?: ToastKind,
    action?: ToastAction | null,
    options?: ToastOptions,
  ) => void;
  dismiss: (id: number) => void;
  hide: () => void;
};

let nextId = 1;

function latest(items: ToastItem[]) {
  const top = items[items.length - 1];
  return {
    id: top?.id ?? 0,
    message: top?.message ?? null,
    kind: top?.kind ?? ("info" as ToastKind),
    action: top?.action ?? null,
  };
}

export const useToast = create<ToastState>((set) => ({
  items: [],
  id: 0,
  message: null,
  kind: "info",
  action: null,
  show: (raw, kind = "info", action = null, options) =>
    set((state) => {
      // Jamais de message système brut (fetch, TypeError…) à l'écran.
      const message =
        kind === "error" && isTechnicalMessage(raw) ? friendlyError(raw) : raw;
      const duration = options?.duration ?? (action ? 8000 : 4200);
      // Déduplication : même texte déjà affiché → on prolonge, sans empiler.
      const same = state.items.find(
        (item) => item.message === message && item.kind === kind,
      );
      let items: ToastItem[];
      if (same) {
        items = [
          ...state.items.filter((item) => item !== same),
          { ...same, action: action ?? same.action, duration, repeat: same.repeat + 1 },
        ];
      } else {
        items = [
          ...state.items,
          { id: nextId++, message, kind, action: action ?? null, duration, repeat: 0 },
        ].slice(-MAX_TOASTS);
        if (kind === "error") haptic("error");
        else if (kind === "warning") haptic("warning");
      }
      return { items, ...latest(items) };
    }),
  dismiss: (id) =>
    set((state) => {
      const items = state.items.filter((item) => item.id !== id);
      return { items, ...latest(items) };
    }),
  hide: () =>
    set({ items: [], id: 0, message: null, action: null }),
}));

export function showToast(
  message: string,
  kind: ToastKind = "info",
  action?: ToastAction | null,
  options?: ToastOptions,
) {
  useToast.getState().show(message, kind, action, options);
}

/** Toast d'erreur à partir de n'importe quelle erreur (message traduit). */
export function showErrorToast(error: unknown, fallback?: string) {
  useToast.getState().show(friendlyError(error, fallback), "error");
}
