import { useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Platform, StyleSheet, View } from "react-native";

import { useMotionEnabled } from "@/src/animations/motion.config";
import { useColors } from "@/src/use-colors";

/**
 * Ouverture d'une page (menu, lien, notification) :
 *
 * 1. Page déjà ouverte dans la pile, avec les mêmes paramètres : elle est
 *    ramenée telle quelle (`sameRouteId`), sans être remontée ni rechargée.
 *    Deux touchers rapides sur un menu n'ouvrent plus deux fois la page.
 * 2. Nouvelle page : elle glisse tout de suite, vide (fond et roue), et son
 *    contenu se monte à la fin du glissement (`progressiveScreenLayout`). Le
 *    toucher répond sans attendre le rendu d'une page lourde ou déjà en cache.
 *    Une seule fois par page : revenue au premier plan, elle reste montée.
 */

/** Glissement de 300 ms : au-delà, le contenu se monte quand même. */
const MAX_WAIT_MS = 450;

/**
 * Identifiant d'une page pour `dangerouslySingular` : la route et tous ses
 * paramètres (sauf ceux internes à Expo Router). Même identifiant = même page.
 */
export function sameRouteId(
  name: string,
  params: Record<string, unknown> = {},
): string {
  const parts = Object.keys(params)
    .filter((key) => !key.startsWith("__") && params[key] !== undefined)
    .sort()
    .map((key) => `${key}=${JSON.stringify(params[key])}`);
  return parts.length ? `${name}?${parts.join("&")}` : name;
}

/**
 * Pages montées sans attendre : retour de connexion et redirections (traités
 * aussitôt). Le premier écran d'un navigateur non plus (`first`) : rien ne
 * glisse au lancement, et une pile imbriquée attend déjà avec sa page.
 */
const IMMEDIATE = new Set([
  "(tabs)",
  "index",
  "auth/callback",
  "current-share",
  "+not-found",
  // Écran d'appel : la sonnerie et les boutons s'affichent tout de suite.
  "call/[id]",
]);

export function opensProgressively(
  routeName: string,
  first: boolean,
  platform = Platform.OS,
) {
  return platform !== "web" && !first && !IMMEDIATE.has(routeName);
}

type ScreenNavigation = {
  addListener: (
    type: "transitionEnd",
    callback: (event: { data?: { closing?: boolean } }) => void,
  ) => () => void;
  getState?: () => { routes?: readonly { key: string }[] } | undefined;
};

/** `screenLayout` d'un navigateur : voir l'en-tête du fichier. */
export function progressiveScreenLayout({
  route,
  navigation,
  children,
}: {
  route: { key: string; name: string };
  navigation: unknown;
  children: ReactNode;
}) {
  const nav = navigation as ScreenNavigation;
  const first = nav.getState?.()?.routes?.[0]?.key === route.key;
  return (
    <ProgressiveScreen
      deferred={opensProgressively(route.name, first)}
      navigation={nav}
    >
      {children}
    </ProgressiveScreen>
  );
}

function ProgressiveScreen({
  deferred,
  navigation,
  children,
}: {
  deferred: boolean;
  navigation: ScreenNavigation;
  children: ReactNode;
}) {
  const motionOn = useMotionEnabled();
  const [ready, setReady] = useState(!deferred);

  useEffect(() => {
    if (ready) return;
    let shown = false;
    const show = () => {
      if (shown) return;
      shown = true;
      setReady(true);
    };
    // Sans animation : la page s'affiche d'abord vide, le contenu à la
    // frame suivante.
    if (!motionOn) {
      let frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(show);
      });
      return () => cancelAnimationFrame(frame);
    }
    const off = navigation.addListener("transitionEnd", (event) => {
      if (!event?.data?.closing) show();
    });
    const timer = setTimeout(show, MAX_WAIT_MS);
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [ready, motionOn, navigation]);

  if (ready) return <>{children}</>;
  return <OpeningPlaceholder />;
}

/** Fond de la page et roue native : elle tourne même pendant le rendu. */
function OpeningPlaceholder() {
  const c = useColors();
  return (
    <View
      style={[styles.placeholder, { backgroundColor: c.background }]}
      accessibilityRole="progressbar"
      accessibilityLabel="Chargement"
    >
      <ActivityIndicator color={c.primary} />
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: { flex: 1, alignItems: "center", justifyContent: "center" },
});
