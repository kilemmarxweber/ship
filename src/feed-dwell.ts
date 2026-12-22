/**
 * Temps passé à regarder un produit du fil (pour le classement « Pour toi »).
 *
 * Envoie au serveur des tranches de 10 s tant que la carte est à l'écran,
 * l'app au premier plan. Au-delà de 30 s cumulées, le serveur compte le
 * produit comme un vrai centre d'intérêt (proche d'un like).
 *
 * `useSheetDwell` fait pareil pour la fiche produit : le serveur compte ces
 * visites et leur durée à part (rapport ShipBoost du vendeur).
 */
import { useEffect, useState } from "react";
import { AppState } from "react-native";

import { api } from "@/src/api";
import { useSession } from "@/src/session";

const TICK_MS = 10_000;
const MIN_MS = 1_000;
const MAX_MS = 20_000;

type DwellSource = "feed" | "product";

function sendDwell(productId: string, ms: number, source: DwellSource) {
  if (ms < MIN_MS) return;
  void api(`/api/products/${encodeURIComponent(productId)}/dwell`, {
    method: "POST",
    body: JSON.stringify({
      deltaMs: Math.min(MAX_MS, Math.round(ms)),
      source,
    }),
  }).catch(() => {
    /* hors ligne : signal perdu, sans gravité */
  });
}

function useDwell(
  productId: string | null,
  watching: boolean,
  source: DwellSource,
) {
  const token = useSession((state) => state.token);
  const [foreground, setForeground] = useState(
    AppState.currentState !== "background",
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      setForeground(state === "active");
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!productId || !watching || !foreground || !token) return;
    let since = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      sendDwell(productId, now - since, source);
      since = now;
    }, TICK_MS);
    return () => {
      clearInterval(timer);
      sendDwell(productId, Date.now() - since, source);
    };
  }, [productId, watching, foreground, token, source]);
}

/** Article affiché dans le fil. */
export function useFeedDwell(productId: string | null, watching: boolean) {
  useDwell(productId, watching, "feed");
}

/** Fiche produit ouverte (page article ou feuille d'achat du fil). */
export function useSheetDwell(productId: string | null, watching: boolean) {
  useDwell(productId, watching, "product");
}
