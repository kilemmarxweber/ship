/**
 * Discussion d'une livraison : l'acheteur et le livreur de la course
 * s'écrivent ; la société du livreur lit sans écrire.
 */
import { onlineManager, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking } from "react-native";

import { api } from "@/src/api";
import { useSession } from "@/src/session";

export type ChatRole = "buyer" | "courier" | "company";

export type DeliveryChatMessage = {
  id: string;
  body: string;
  from: "buyer" | "courier";
  mine: boolean;
  readAt: string | null;
  createdAt: string;
};

export type DeliveryChat = {
  role: ChatRole;
  /** Change à chaque nouveau message, lecture ou fermeture de la course. */
  version: string;
  canWrite: boolean;
  /** Course en cours (de l'attribution à l'arrivée du livreur). */
  open: boolean;
  order: { id: string; title: string; image: string | null };
  buyer: { name: string; image: string | null };
  courier: {
    name: string | null;
    image: string | null;
    /** Le livreur a l'app : la discussion lui arrive. */
    inApp: boolean;
    /** Numéro, pour l'acheteur pendant la course seulement. */
    phone: string | null;
  } | null;
  messages: DeliveryChatMessage[];
};

export type DeliveryChatThread = {
  orderId: string;
  role: ChatRole;
  title: string;
  image: string | null;
  name: string;
  last: { body: string; from: "buyer" | "courier"; createdAt: string } | null;
  unread: number;
  open: boolean;
};

export const deliveryChatKey = (token: string | null, orderId: string) =>
  ["delivery-chat", token ?? "guest", orderId] as const;

export function useDeliveryChat(orderId: string) {
  const token = useSession((state) => state.token);
  return useQuery({
    queryKey: deliveryChatKey(token, orderId),
    enabled: Boolean(token && orderId),
    queryFn: () => api<DeliveryChat>(`/api/orders/${encodeURIComponent(orderId)}/chat`),
  });
}

type WaitResult = DeliveryChat | { unchanged: true; version: string; retryMs?: number };

/** Pause interrompue dès que l'écran se ferme. */
function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

/**
 * Écoute la discussion au lieu de la relire à intervalle fixe : une requête
 * reste ouverte et le serveur la libère dès qu'un message arrive ou est lu
 * (25 s au plus). Rien ne tourne si l'écran est fermé, l'app en arrière-plan
 * ou le téléphone hors ligne.
 */
export function useDeliveryChatLive(orderId: string, version: string | undefined) {
  const token = useSession((state) => state.token);
  const queryClient = useQueryClient();
  const known = useRef(version);
  useEffect(() => {
    known.current = version;
  }, [version]);
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const [online, setOnline] = useState(onlineManager.isOnline());
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => setForeground(state === "active"));
    const unsubscribe = onlineManager.subscribe(setOnline);
    return () => {
      sub.remove();
      unsubscribe();
    };
  }, []);
  const ready = Boolean(version);

  useFocusEffect(
    useCallback(() => {
      if (!token || !orderId || !foreground || !online || !ready) return;
      const stop = new AbortController();
      const key = deliveryChatKey(token, orderId);
      const url = `/api/orders/${encodeURIComponent(orderId)}/chat`;
      void (async () => {
        let failures = 0;
        while (!stop.signal.aborted) {
          const since = known.current;
          if (!since) break;
          const started = Date.now();
          try {
            const res = await api<WaitResult>(`${url}?wait=${encodeURIComponent(since)}`, {
              signal: stop.signal,
            });
            failures = 0;
            if ("unchanged" in res) {
              // Réponse anormalement rapide (serveur occupé) : on souffle.
              const rest = res.retryMs ?? (Date.now() - started < 2_000 ? 3_000 : 0);
              if (rest) await pause(rest, stop.signal);
              continue;
            }
            known.current = res.version;
            queryClient.setQueryData(key, res);
          } catch {
            if (stop.signal.aborted) break;
            failures += 1;
            await pause(Math.min(30_000, 1_000 * 2 ** failures), stop.signal);
          }
        }
      })();
      return () => stop.abort();
    }, [token, orderId, foreground, online, ready, queryClient]),
  );
}

export function sendDeliveryMessage(orderId: string, body: string) {
  return api<{ message: DeliveryChatMessage }>(
    `/api/orders/${encodeURIComponent(orderId)}/chat`,
    { method: "POST", body: JSON.stringify({ body }) },
  );
}

/** Discussions de livraison du compte (acheteur, livreur ou société). */
export function useDeliveryChats() {
  const token = useSession((state) => state.token);
  return useQuery({
    queryKey: ["delivery-chats", token ?? "guest"],
    enabled: Boolean(token),
    // Relue à l'ouverture des écrans (pas de relecture à intervalle fixe).
    queryFn: () => api<{ threads: DeliveryChatThread[]; unread: number }>("/api/delivery-chats"),
  });
}

/** Chiffres seulement, pour wa.me (« +243 81… » → « 24381… »). */
export function whatsappNumber(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 8 ? digits : null;
}

/**
 * Ouvre WhatsApp sur le numéro du livreur. WhatsApp ne laisse pas une autre
 * app lancer un appel : la discussion s'ouvre, l'appel y est à un toucher.
 */
export async function openWhatsApp(phone: string, text?: string) {
  const number = whatsappNumber(phone);
  if (!number) return false;
  const query = text ? `?text=${encodeURIComponent(text)}` : "";
  try {
    await Linking.openURL(`https://wa.me/${number}${query}`);
    return true;
  } catch {
    return false;
  }
}

export async function callPhone(phone: string) {
  try {
    await Linking.openURL(`tel:${phone.replace(/[^\d+]/g, "")}`);
    return true;
  } catch {
    return false;
  }
}
