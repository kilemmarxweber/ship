import { useState } from "react";

type ViewToken = { key?: string; isViewable: boolean };
/** `order` : place dans le groupe qui apparaît en même temps (cascade). */
type Play = (order: number) => void;

/** Part d'une carte à l'écran qui la fait apparaître, sans temps d'attente. */
export const REVEAL_VIEWABILITY = {
  itemVisiblePercentThreshold: 25,
  minimumViewTime: 0,
} as const;

/** Part d'un bloc placé (hors liste) à l'écran avant qu'il apparaisse. */
const PLACED_MARGIN = 90;

function createScope() {
  const seen = new Set<string>();
  const waiting = new Map<string, Set<Play>>();
  const placed = new Map<string, number>();
  let bottom = 0;

  const show = (ids: string[]) => {
    let order = 0;
    for (const id of ids) {
      if (seen.has(id)) continue;
      seen.add(id);
      waiting.get(id)?.forEach((play) => play(order));
      waiting.delete(id);
      order += 1;
    }
  };
  const showPlaced = () =>
    show(
      [...placed].filter(([, y]) => y + PLACED_MARGIN < bottom).map(([id]) => id),
    );
  const onViewable = ({ viewableItems }: { viewableItems: ViewToken[] }) =>
    show(viewableItems.flatMap((row) => (row.isViewable && row.key ? [row.key] : [])));

  return {
    isSeen: (id: string) => seen.has(id),
    wait: (id: string, play: Play) => {
      const plays = waiting.get(id) ?? new Set<Play>();
      plays.add(play);
      waiting.set(id, plays);
      return () => {
        plays.delete(play);
      };
    },
    show,
    /** Bloc hors liste (rangée de l'en-tête) : sa position dans la page. */
    place: (id: string, y: number) => {
      placed.set(id, y);
      showPlaced();
    },
    /** Bas de l'écran dans la page, à chaque défilement. */
    scrolledTo: (y: number) => {
      bottom = y;
      showPlaced();
    },
    /** À brancher sur `onViewableItemsChanged`. */
    onViewable,
  };
}

export type ScrollRevealScope = ReturnType<typeof createScope>;

/**
 * Apparition des cartes au défilement, une seule fois par carte : en remontant,
 * une carte déjà vue est là tout de suite. Un `scope` par écran, à donner aux
 * `<ScrollReveal>` ; l'`id` est la clé de la carte dans la liste.
 */
export function useScrollReveal() {
  return useState(createScope)[0];
}
