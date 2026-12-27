import type { VideoPlayer } from "expo-video";
import { useEffect, useRef } from "react";

/**
 * Coupe la vidéo tant que `off` est vrai (autre écran, achat en cours), puis la
 * relance là où elle s'était arrêtée. Une vidéo que personne n'avait lancée ne
 * démarre pas.
 */
export function usePauseWhile(player: VideoPlayer, off: boolean) {
  const toResume = useRef<VideoPlayer | null>(null);
  useEffect(() => {
    if (off) {
      if (player.playing) toResume.current = player;
      player.pause();
    } else if (toResume.current === player) {
      toResume.current = null;
      player.play();
    }
  }, [off, player]);
}
