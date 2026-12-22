import { useRef, type ComponentRef } from "react";
import { StyleSheet, useWindowDimensions, type ScrollView, type View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export type ViewNode = ComponentRef<typeof View>;

/** Style du repère invisible à poser en premier dans le contenu défilant. */
export const revealAnchor = StyleSheet.create({
  top: { position: "absolute", top: 0, left: 0, width: 1, height: 1 },
}).top;

/**
 * Listes où ouvrir une ligne referme l'autre : le contenu remonte et la ligne
 * touchée peut sortir de l'écran. `reveal` l'y ramène.
 */
export function useReveal() {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const anchor = useRef<ViewNode>(null);

  function reveal(node: ViewNode | null, justOpened: boolean) {
    node?.measureInWindow((_x, y) => {
      const top = insets.top + 8;
      if (y >= top && (!justOpened || y < height * 0.55)) return;
      anchor.current?.measureInWindow((_ax, contentY) => {
        scroll.current?.scrollTo({ y: Math.max(0, y - contentY - top), animated: true });
      });
    });
  }

  return { scroll, anchor, reveal };
}
