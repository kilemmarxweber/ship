import { useSession } from "@/src/session";

/**
 * Vrai pendant la connexion / l'inscription et sur « Compte créé ! » : le son
 * et les vidéos se mettent en pause. Ces fenêtres s'ouvrent par-dessus l'écran,
 * qui reste « actif » pour la navigation : sans ça, le mur ou le live
 * continuaient de jouer derrière. La lecture reprend seule une fois connecté,
 * après « Annuler », ou au clic sur « Découvrir ShipFeed ».
 */
export function useMediaHold() {
  return useSession((state) => state.authOpen || state.welcome !== null);
}
