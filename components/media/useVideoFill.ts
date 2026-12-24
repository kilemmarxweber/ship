import { useEventListener } from "expo";
import type { VideoContentFit, VideoPlayer } from "expo-video";
import { useState } from "react";
import type { LayoutChangeEvent } from "react-native";

import { reelNeedsContain } from "@/components/feed/ReelVideo";

/**
 * Cadrage d'une vidéo dans sa carte, même règle que le mur : elle remplit
 * tout le cadre (jamais de bandes à gauche et à droite). Seule une vidéo
 * bien plus large que le cadre (paysage dans un cadre portrait) est montrée
 * entière, pour ne pas en perdre l'essentiel.
 */
export function useVideoFill(player: VideoPlayer) {
  const [ratio, setRatio] = useState<number | null>(null);
  const [frame, setFrame] = useState<number | null>(null);
  const read = (size?: { width: number; height: number } | null) => {
    if (size && size.width > 0 && size.height > 0) setRatio(size.width / size.height);
  };
  useEventListener(player, "sourceLoad", ({ availableVideoTracks }) => {
    read(availableVideoTracks?.[0]?.size);
  });
  useEventListener(player, "videoTrackChange", ({ videoTrack }) => {
    read(videoTrack?.size);
  });
  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) setFrame(width / height);
  };
  const contentFit: VideoContentFit = frame && reelNeedsContain(ratio, frame) ? "contain" : "cover";
  return { contentFit, onLayout };
}
