import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useIsFocused } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useState } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { useVideoFill } from "@/components/media/useVideoFill";
import { usePauseWhile } from "@/components/product/usePauseWhile";
import { videoPoster } from "@/src/media";

/**
 * Vidéo de la fiche article : une image tant qu'on ne la lance pas (jamais un
 * écran noir), puis lecture à la demande avec les commandes du lecteur.
 * Elle remplit la carte (pas de bandes sur les côtés), sans zoom, et repart
 * du début à la fin (en boucle), même lancée à la main.
 */
export function ProductVideo({
  uri,
  style,
  held,
}: {
  uri: string;
  style?: StyleProp<ViewStyle>;
  /** Achat en cours : le son se tait. */
  held?: boolean;
}) {
  const focused = useIsFocused();
  const [started, setStarted] = useState(false);
  // Vignette absente du serveur : la 1re image du lecteur, dessous, reste vue.
  const [posterFailed, setPosterFailed] = useState(false);
  const player = useVideoPlayer(uri, (next) => {
    next.loop = true;
  });
  const { contentFit, onLayout } = useVideoFill(player);

  usePauseWhile(player, !focused || Boolean(held));

  return (
    <View style={[styles.frame, style]} onLayout={onLayout}>
      <VideoView
        player={player}
        style={styles.fill}
        contentFit={contentFit}
        nativeControls={started}
      />
      {started ? null : (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            setStarted(true);
            player.play();
          }}
          accessibilityRole="button"
          accessibilityLabel="Lire la vidéo"
        >
          {posterFailed ? null : (
            <Image
              source={{ uri: videoPoster(uri) }}
              style={StyleSheet.absoluteFill}
              contentFit={contentFit}
              cachePolicy="memory-disk"
              onError={() => setPosterFailed(true)}
            />
          )}
          <View style={styles.center}>
            <View style={styles.play}>
              <Ionicons name="play" size={32} color="#FFFFFF" />
            </View>
          </View>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: "hidden", backgroundColor: "#E8F5EC" },
  fill: { width: "100%", height: "100%" },
  center: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  play: {
    width: 68,
    height: 68,
    borderRadius: 34,
    paddingLeft: 4,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.6)",
  },
});
