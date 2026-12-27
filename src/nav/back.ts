/**
 * Retour, une seule porte pour toute l'app : la flèche Retour, le geste depuis
 * le bord gauche (`SwipeBack`) et le Retour du téléphone passent par `goBack()`.
 *
 * Dans l'ordre : fermer la dernière fenêtre ouverte, revenir à l'étape d'avant
 * dans l'écran, revenir à l'écran précédent, sinon aller à l'écran de secours.
 * Une saisie non enregistrée est confirmée, un paiement en cours n'est jamais
 * interrompu.
 */
import {
  router,
  useNavigation,
  usePreventRemove,
  type Href,
} from "expo-router";
import { NavigationContext } from "expo-router/build/react-navigation/core/NavigationContext";
import { IsFocusedContext } from "expo-router/build/react-navigation/core/useIsFocused";
import { use, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { BackHandler, Platform } from "react-native";

import { askConfirm } from "@/src/confirm";
import { safeBack } from "@/src/nav";
import { createBackLevels, sameStep, type BackStep, type LeaveState } from "@/src/nav/back-levels";
import { SWIPE_BACK } from "@/src/nav/swipe-rules";
import { showToast } from "@/src/toast";

export const backLevels = createBackLevels(Date.now, SWIPE_BACK.pause);

/** Question commune à toutes les saisies non enregistrées. */
export function askLeave() {
  return askConfirm({
    title: "Quitter sans enregistrer ?",
    message: "Tes modifications ne sont pas enregistrées. Si tu quittes, elles seront perdues.",
    confirmLabel: "Quitter",
    cancelLabel: "Rester",
  });
}

export function sayBusy() {
  showToast("Opération en cours, patiente un instant…", "info");
}

/**
 * Revient d'un niveau. `fallback` : écran de secours sans historique. Pour
 * quitter un écran après un enregistrement, utiliser `safeBack` : il ne regarde
 * ni les fenêtres ni les étapes.
 */
export function goBack(fallback?: Href) {
  if (!backLevels.take()) return;
  const step = backLevels.next();
  if (step.kind === "level") {
    step.level.close();
    return;
  }
  if (backLevels.pageState().busy) {
    sayBusy();
    return;
  }
  if (step.kind === "page") step.onBack();
  // La saisie en cours est confirmée par `useLeaveGuard`, quel que soit le départ.
  else safeBack(fallback ?? (step.fallback as Href | undefined));
}

/** Ce que « Retour » faisait quand le doigt s'est posé. */
let swiped: BackStep | null = null;

export function startSwipe() {
  swiped = backLevels.next();
}

/** Fin d'un geste valable : abandonné si une fenêtre s'est ouverte entre-temps. */
export function endSwipe() {
  const step = swiped;
  swiped = null;
  if (step && sameStep(step, backLevels.next())) goBack();
}

/** L'écran est-il devant ? Hors d'un écran (fenêtres de la racine) : oui. */
export function useScreenFront() {
  return use(IsFocusedContext) ?? true;
}

/** Relit les niveaux ouverts à chaque changement. */
export function useBackStep() {
  useSyncExternalStore(backLevels.subscribe, backLevels.version, backLevels.version);
  return backLevels.next();
}

type NativeSwipe = {
  setOptions: (options: { gestureEnabled: boolean }) => void;
  getParent: () => NativeSwipe | undefined;
};

/**
 * iPhone : quand « Retour » ferme une étape, le geste natif quitterait tout
 * l'écran. On le coupe le temps de l'étape, le nôtre prend le relais.
 */
function useOwnSwipe(active: boolean) {
  const navigation = use(NavigationContext) as unknown as NativeSwipe | undefined;
  useEffect(() => {
    if (Platform.OS !== "ios" || !active || !navigation) return;
    const allow = (gestureEnabled: boolean) => {
      for (let nav: NativeSwipe | undefined = navigation; nav; nav = nav.getParent()) {
        nav.setOptions({ gestureEnabled });
      }
    };
    allow(false);
    return () => allow(true);
  }, [active, navigation]);
}

/**
 * Bouton Retour de l'écran : `onBack` (étape précédente) ou, sans lui, écran
 * précédent puis `fallback`. Ne compte que tant que l'écran est devant.
 */
export function usePageBack(onBack?: () => void, fallback?: Href) {
  const front = useScreenFront();
  const latest = useRef(onBack);
  useEffect(() => {
    latest.current = onBack;
  });
  const custom = Boolean(onBack);
  const to = typeof fallback === "string" ? fallback : undefined;
  useOwnSwipe(front && custom);
  useEffect(() => {
    if (!front || (!custom && !to)) return;
    return backLevels.setPage({
      onBack: custom ? () => latest.current?.() : undefined,
      fallback: to,
    });
  }, [front, custom, to]);
}

/**
 * Fermeture qui demande avant de perdre une saisie et refuse pendant une
 * opération : à donner à la croix, au fond et à `onRequestClose`.
 */
export function useGuardedClose(onClose: () => void, state: LeaveState = {}) {
  const latest = useRef({ onClose, state });
  useEffect(() => {
    latest.current = { onClose, state };
  });
  return useCallback(() => {
    const now = latest.current;
    if (now.state.busy) sayBusy();
    else if (!now.state.dirty) now.onClose();
    else
      void askLeave().then((ok) => {
        if (ok) latest.current.onClose();
      });
  }, []);
}

/**
 * Sous-écran, tiroir ou sélection ouverts dans un écran : « Retour » les ferme
 * d'abord. Rend la fermeture à donner au bouton « Fermer ».
 */
export function useBackLevel(open: boolean, onClose: () => void, state: LeaveState = {}) {
  const front = useScreenFront();
  const close = useGuardedClose(onClose, state);
  useOwnSwipe(front && open);
  useEffect(() => {
    if (!front || !open) return;
    return backLevels.openLevel({ close });
  }, [front, open, close]);
  return close;
}

/**
 * Saisie ou opération en cours dans l'écran : `dirty` demande avant de quitter,
 * `busy` (paiement, transfert, retrait, envoi) empêche Retour de quitter. La
 * page ouverte par l'app elle-même après un paiement n'est pas retenue.
 */
export function useLeaveGuard({ dirty = false, busy = false }: LeaveState) {
  const navigation = useNavigation();
  const front = useScreenFront();
  const latest = useRef<LeaveState>({ dirty, busy });
  useEffect(() => {
    latest.current = { dirty, busy };
  });
  const active = dirty || busy;
  useOwnSwipe(front && busy);
  useEffect(() => {
    if (!front || !active) return;
    return backLevels.guardPage(() => latest.current);
  }, [front, active]);
  usePreventRemove(dirty, ({ data }) => {
    if (latest.current.busy) {
      sayBusy();
      return;
    }
    void askLeave().then((ok) => {
      if (ok) navigation.dispatch(data.action);
    });
  });
}

/**
 * La saisie a-t-elle changé depuis le début ? `key` : fiche modifiée et nombre
 * d'enregistrements ; quand elle change, la saisie du moment devient la base.
 */
export function useChanged(values: unknown, key: string) {
  const text = JSON.stringify(values);
  const [first, setFirst] = useState({ key, text });
  if (first.key !== key) setFirst({ key, text });
  return first.key === key && first.text !== text;
}

/**
 * Retour du téléphone Android, une seule écoute. Elle ne prend la main que si
 * une fenêtre, une étape ou une opération attend, ou s'il n'y a plus d'écran
 * derrière : le reste est fait par la navigation, comme avant.
 */
export function useHardwareBack(atRoot: boolean) {
  const version = useSyncExternalStore(backLevels.subscribe, backLevels.version, backLevels.version);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    // Réinscrite à chaque changement : la dernière écoute inscrite passe avant
    // celle de la navigation.
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      const step = backLevels.next();
      const alone = !atRoot && !router.canGoBack();
      if (step.kind === "leave" && !backLevels.pageState().busy && !alone) return false;
      goBack();
      return true;
    });
    return () => sub.remove();
  }, [version, atRoot]);
}
