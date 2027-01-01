import { useMemo } from "react";
import { useWindowDimensions } from "react-native";

/** À partir de cette largeur (et de cette hauteur), deux cartes côte à côte. */
const LARGE_MIN_WIDTH = 600;
/** Téléphone couché : assez large, mais trop bas pour deux cartes. */
const LARGE_MIN_HEIGHT = 480;
/** Tablette couchée : une colonne de plus dans Découvrir. */
const WIDE_MIN_WIDTH = 840;
/** Au-delà, le contenu reste centré. */
export const CONTENT_MAX = 1024;
/** Colonne d'une page sans barre du bas, comme « Publier » : étroite, puis large dès 900. */
const COLUMN_NARROW = 640;
const COLUMN_WIDE_FROM = 900;

/** Grand écran : bord de la page, espace entre les cartes, coins. */
export const LARGE_MARGIN = 16;
export const LARGE_GAP = 14;
export const LARGE_RADIUS = 20;
export const LARGE_BACKGROUND = "#0B0B10";
export const LARGE_ORANGE = "#FF6B00";

/** Format d'une fenêtre, en dp : elle change si on plie, tourne ou partage l'écran. */
export function ecranOf(width: number, height: number) {
  const large = width >= LARGE_MIN_WIDTH && height >= LARGE_MIN_HEIGHT;
  const content = large ? Math.min(width, CONTENT_MAX) : width;
  return {
    width,
    height,
    /** Tablette ou Fold ouvert. Faux : affichage téléphone, inchangé. */
    large,
    /** Largeur du contenu centré. */
    content,
    /** Largeur d'une page sans barre du bas (voir components/layout/Colonne). */
    column: !large ? width : Math.min(width, width >= COLUMN_WIDE_FROM ? CONTENT_MAX : COLUMN_NARROW),
    /** Colonnes de Découvrir. */
    columns: !large ? 2 : width >= WIDE_MIN_WIDTH ? 4 : 3,
  };
}

export type Ecran = ReturnType<typeof ecranOf>;

export function useEcran(): Ecran {
  const { width, height } = useWindowDimensions();
  return useMemo(() => ecranOf(width, height), [width, height]);
}
