/**
 * Tablette, Fold ouvert : une page sans barre du bas tient dans la même colonne
 * centrée que « Publier ». Téléphone : rien ne change.
 */
import { useSegments } from "expo-router";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View, type ViewStyle } from "react-native";

import { MAQUETTE_BG } from "@/components/maquette/kit";
import { useWantedTheme } from "@/components/wanted/wanted-theme";
import { usePrefs } from "@/src/prefs";
import { colors } from "@/src/theme";
import { useColors } from "@/src/use-colors";
import { useEcran } from "@/src/useEcran";
import { usePartnerAccount } from "@/src/work-account";

const LargeurColonne = createContext<number | null>(null);

/** Largeur dont dispose la page : la colonne, sinon la fenêtre. */
export function useLargeurPage(): number {
  const { width } = useWindowDimensions();
  return useContext(LargeurColonne) ?? width;
}

type Fenetre = {
  /** Fond assombri placé au-dessus de la fenêtre : il passe derrière, sur tout l'écran. */
  fond: ViewStyle | null;
  /** Feuille ou boîte posée en bas de l'écran. */
  feuille: ViewStyle | null;
  /** Fenêtre plein écran : son fond reste entier, son contenu tient au centre. */
  marge: (base: number) => ViewStyle | null;
};

const TELEPHONE: Fenetre = { fond: null, feuille: null, marge: () => null };

/**
 * Tablette, Fold ouvert : une fenêtre ouverte par-dessus la page a sa largeur,
 * celle de la colonne ou de la zone des onglets. Téléphone : rien ne change.
 */
export function useFenetre(): Fenetre {
  const { large, width, content, column } = useEcran();
  const colonne = useContext(LargeurColonne);
  const onglets = useSegments()[0] === "(tabs)";
  const largeur = colonne ?? (onglets ? content : column);
  return useMemo(() => {
    if (!large) return TELEPHONE;
    const cote = Math.max(0, (width - largeur) / 2);
    return {
      fond: StyleSheet.absoluteFill,
      feuille: { width: "100%", maxWidth: largeur, alignSelf: "center", marginTop: "auto" },
      marge: (base) => ({ paddingHorizontal: base + cote }),
    };
  }, [large, width, largeur]);
}

/**
 * `fond` : couleur de la page, reprise dans les marges.
 * `actif` peut changer sans remonter la page : la structure reste la même.
 */
export function Colonne({
  fond,
  actif = true,
  onglets = false,
  children,
}: {
  fond: string;
  actif?: boolean;
  /** Largeur de la barre d'onglets au lieu de la colonne des pages. */
  onglets?: boolean;
  children: ReactNode;
}) {
  const { large, column, content } = useEcran();
  const on = large && actif;
  const largeur = onglets ? content : column;
  return (
    <LargeurColonne.Provider value={on ? largeur : null}>
      <View style={[styles.marges, on && { backgroundColor: fond }]}>
        <View style={[styles.page, on && { maxWidth: largeur }]}>{children}</View>
      </View>
    </LargeurColonne.Provider>
  );
}

/** Caméra, appel : tout l'écran. La fiche produit a sa propre mise en page. */
const ECRAN_ENTIER = new Set([
  "(tabs)",
  "product/[id]",
  "call/[id]",
  "courier-scan",
  "profile/ticket-scan",
  "shops/scan",
  "ar/index",
  "auth/callback",
]);

/** Direct et sa préparation : la vidéo remplit la page, sans dépasser la barre d'onglets. */
const DIRECT = new Set(["live", "live-setup", "events/live/[id]"]);

/** Pages aux couleurs de la maquette. */
const MAQUETTE = new Set(["quick-product", "earn", "earn-live", "gains", "commission/[id]"]);

/** Pages sombres dans les deux thèmes (le portefeuille d'une société, lui, suit le thème). */
const TOUJOURS_SOMBRES = new Set(["wallet", "orders", "kyc"]);

/** Colonne d'une page de la pile, choisie d'après sa route. */
export function CadrePage({ route, children }: { route: string; children: ReactNode }) {
  const c = useColors();
  const theme = usePrefs((state) => state.theme);
  const { T } = useWantedTheme();
  const partner = usePartnerAccount();
  if (ECRAN_ENTIER.has(route)) return <>{children}</>;
  if (DIRECT.has(route)) {
    return (
      <Colonne fond={colors.background} onglets>
        {children}
      </Colonne>
    );
  }
  const sombre = TOUJOURS_SOMBRES.has(route) && !(partner && route === "wallet");
  const fond = sombre
    ? colors.background
    : MAQUETTE.has(route)
    ? MAQUETTE_BG[theme === "light" ? "light" : "dark"]
    : route === "wanted/[id]/edit" || route === "ai-chat"
      ? T.bg
      : route === "notifications-onboarding"
        ? "#000"
        : c.background;
  return <Colonne fond={fond}>{children}</Colonne>;
}

const styles = StyleSheet.create({
  marges: { flex: 1 },
  page: { flex: 1, width: "100%", alignSelf: "center" },
});
