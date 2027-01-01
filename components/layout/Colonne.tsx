/**
 * Tablette, Fold ouvert : une page sans barre du bas tient dans la même colonne
 * centrée que « Publier ». Téléphone : rien ne change.
 */
import { createContext, useContext, type ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";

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

/**
 * `fond` : couleur de la page, reprise dans les marges.
 * `actif` peut changer sans remonter la page : la structure reste la même.
 */
export function Colonne({ fond, actif = true, children }: { fond: string; actif?: boolean; children: ReactNode }) {
  const { large, column } = useEcran();
  const on = large && actif;
  return (
    <LargeurColonne.Provider value={on ? column : null}>
      <View style={[styles.marges, on && { backgroundColor: fond }]}>
        <View style={[styles.page, on && { maxWidth: column }]}>{children}</View>
      </View>
    </LargeurColonne.Provider>
  );
}

/** Caméra, direct, appel : tout l'écran. La fiche produit a sa propre mise en page. */
const ECRAN_ENTIER = new Set([
  "(tabs)",
  "product/[id]",
  "live",
  "live-setup",
  "events/live/[id]",
  "call/[id]",
  "courier-scan",
  "profile/ticket-scan",
  "shops/scan",
  "ar/index",
  "auth/callback",
]);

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
