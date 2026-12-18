import { useCallback, useEffect, useRef } from "react";

import { aheadIndexes, prefetchImages } from "@/src/media-prefetch";

type ViewToken = { index?: number | null; isViewable: boolean };

/**
 * Mur (grille) : précharge les images des `ahead` prochaines cases dans le
 * sens du défilement, pour qu'elles soient déjà en cache quand elles
 * entrent à l'écran. À brancher sur `onViewableItemsChanged`.
 *
 * Quand une nouvelle page arrive (liste plus longue), la fenêtre est
 * recalculée : ses premières images partent tout de suite.
 */
export function useWallPrefetch<T>(
  items: readonly T[],
  urlFor: (item: T) => string | null | undefined,
  ahead = 8,
) {
  const range = useRef({ from: 0, to: -1 });
  const direction = useRef<1 | -1>(1);
  const itemsRef = useRef(items);
  const urlRef = useRef(urlFor);
  useEffect(() => {
    itemsRef.current = items;
    urlRef.current = urlFor;
  });

  const run = useCallback(() => {
    const list = itemsRef.current;
    const { from, to } = range.current;
    const indexes = aheadIndexes(
      from,
      Math.max(to, from - 1),
      direction.current,
      ahead,
      list.length,
    );
    prefetchImages(indexes.map((i) => urlRef.current(list[i]!)));
  }, [ahead]);

  // 1er écran + chaque nouvelle page : lancer la fenêtre sans attendre un geste.
  useEffect(() => {
    run();
  }, [items.length, run]);

  return useCallback(
    (viewable: ViewToken[]) => {
      const indexes = viewable
        .filter((row) => row.isViewable && row.index != null)
        .map((row) => row.index as number);
      if (!indexes.length) return;
      const from = Math.min(...indexes);
      const to = Math.max(...indexes);
      const prev = range.current;
      if (from === prev.from && to === prev.to) return;
      if (to > prev.to) direction.current = 1;
      else if (from < prev.from) direction.current = -1;
      range.current = { from, to };
      run();
    },
    [run],
  );
}
