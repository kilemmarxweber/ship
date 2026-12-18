import { useEffect, useRef, type RefObject } from "react";
import { Platform } from "react-native";

/** Seuil de molette avant de changer de carte (px cumulés). */
const STEP_DELTA = 24;
/** Écart entre deux événements au-delà duquel le geste est terminé. */
const QUIET_MS = 300;
/** Après un changement de carte, délai avant d'accepter une nouvelle impulsion. */
const MIN_GAP_MS = 380;
/** Une impulsion doit valoir au moins ça (px) pour compter comme nouveau geste. */
const PUSH_DELTA = 18;

function nowMs() {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/**
 * Web : un geste de molette / trackpad = une seule carte.
 *
 * - Molette à crans : chaque cran (≥ 380 ms d'écart) avance d'une carte,
 *   même en tournant sans pause : aucun clic n'est nécessaire.
 * - Trackpad : l'inertie (deltas qui décroissent) prolonge le même geste et
 *   ne saute pas de carte ; une nouvelle poussée (delta qui remonte) compte.
 *
 * Les écarts sont mesurés avec l'horodatage des événements : une page
 * occupée (nouvelle carte qui se charge) ne coupe pas un geste en deux.
 * Sans effet sur iOS / Android.
 */
export function useWheelPaging(
  ref: RefObject<unknown>,
  onStep: (direction: 1 | -1) => void,
  enabled = true,
) {
  const stepRef = useRef(onStep);
  useEffect(() => {
    stepRef.current = onStep;
  }, [onStep]);

  useEffect(() => {
    if (Platform.OS !== "web" || !enabled) return;
    const node = ref.current as HTMLElement | null;
    if (!node || typeof node.addEventListener !== "function") return;

    let accumulated = 0;
    let previous = 0;
    // À l'apparition, la fin d'un geste commencé ailleurs (la grille qui
    // bascule en mur) ne change pas tout de suite de carte.
    const mountedAt = nowMs();
    let lastStepAt = mountedAt;
    let lastEventAt = mountedAt;
    let locked = true;

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return; // zoom du navigateur
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return; // carrousel
      event.preventDefault();

      const at = event.timeStamp > 0 ? event.timeStamp : nowMs();
      // Molette en lignes (Firefox) : ~16 px par ligne.
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      const size = Math.abs(delta);

      if (at - lastEventAt > QUIET_MS) {
        // Geste précédent terminé : on repart de zéro.
        locked = false;
        accumulated = 0;
        previous = 0;
      }
      lastEventAt = at;

      if (locked) {
        // Nouvelle impulsion (cran de molette ou poussée qui accélère) :
        // pas besoin d'attendre la fin de l'inertie.
        const freshPush = size >= PUSH_DELTA && size >= previous;
        previous = size;
        if (!freshPush || at - lastStepAt < MIN_GAP_MS) return;
        locked = false;
        accumulated = 0;
      }
      previous = size;

      accumulated += delta;
      if (Math.abs(accumulated) < STEP_DELTA) return;
      if (at - lastStepAt < MIN_GAP_MS) return;
      lastStepAt = at;
      locked = true;
      const direction = accumulated > 0 ? 1 : -1;
      accumulated = 0;
      stepRef.current(direction);
    };

    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [ref, enabled]);
}
