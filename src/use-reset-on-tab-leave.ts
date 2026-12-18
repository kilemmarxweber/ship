import { useNavigation, useRoute } from "expo-router";
import { useEffect, useRef } from "react";

/**
 * Appelle `reset` quand on quitte l'onglet pour un AUTRE onglet (le retour
 * se fait hors écran : à la prochaine entrée, la liste est déjà en haut).
 *
 * Ne fait rien quand une page s'ouvre par-dessus (boutique, produit…) :
 * l'onglet reste actif dans la barre. `onCover` est appelé à ce moment
 * (figer la position mémorisée), puis `onReturn` au retour pour remettre la
 * liste sur le produit d'origine (sur le web, l'écran masqué perd sa
 * position et émet des évènements de défilement parasites).
 */
export function useResetOnTabLeave(
  reset: () => void,
  options: {
    enabled?: boolean;
    onCover?: () => void;
    onReturn?: () => void;
  } = {},
) {
  const { enabled = true } = options;
  const navigation = useNavigation();
  const route = useRoute();
  const resetRef = useRef(reset);
  const optionsRef = useRef(options);
  useEffect(() => {
    resetRef.current = reset;
    optionsRef.current = options;
  });

  useEffect(() => {
    let coveredByPage = false;
    const offBlur = navigation.addListener("blur", () => {
      const state = navigation.getState();
      const active = state?.routes[state.index]?.key;
      // Toujours l'onglet actif → une page a été poussée par-dessus.
      if (active === route.key) {
        coveredByPage = true;
        optionsRef.current.onCover?.();
        return;
      }
      coveredByPage = false;
      if (enabled) resetRef.current();
    });
    const offFocus = navigation.addListener("focus", () => {
      if (!coveredByPage) return;
      coveredByPage = false;
      const restore = optionsRef.current.onReturn;
      if (!restore) return;
      // L'écran redevient visible à la frame suivante : restaurer après.
      requestAnimationFrame(() => requestAnimationFrame(restore));
    });
    return () => {
      offBlur();
      offFocus();
    };
  }, [navigation, route.key, enabled]);
}
