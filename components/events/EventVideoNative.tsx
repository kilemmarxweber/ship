import { isTrackReference, LiveKitRoom, registerGlobals, useTracks, VideoTrack } from "@livekit/react-native";
import { Track } from "livekit-client";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { EventVideoProps } from "@/components/events/EventVideo";
import { startLiveAudio, stopLiveAudio } from "@/src/live-audio";

registerGlobals();

/** Spectateur : image et son de la caméra, rien n'est publié. */
export function EventVideoNative({ url, token, onDisconnected }: EventVideoProps) {
  // Le serveur rend un jeton neuf à chaque battement : on garde le premier.
  const [first] = useState({ url, token });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    // Le son « média » doit être réglé avant de créer les lecteurs.
    void startLiveAudio(false, false)
      .catch(() => {})
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
      void stopLiveAudio();
    };
  }, []);

  if (!ready) return <Text style={styles.wait}>Connexion au direct…</Text>;
  return (
    <LiveKitRoom
      serverUrl={first.url}
      token={first.token}
      connect
      audio={false}
      video={false}
      options={{ adaptiveStream: { pixelDensity: "screen" } }}
      onDisconnected={onDisconnected}
    >
      <Camera />
    </LiveKitRoom>
  );
}

function Camera() {
  const track = useTracks([Track.Source.Camera], { onlySubscribed: true }).find(isTrackReference);
  return (
    <View style={styles.fill}>
      {track ? (
        <VideoTrack trackRef={track} style={styles.fill} objectFit="contain" />
      ) : (
        <Text style={styles.wait}>En attente de l’image…</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, alignSelf: "stretch", justifyContent: "center" },
  wait: { color: "#fff", textAlign: "center", paddingHorizontal: 24 },
});
