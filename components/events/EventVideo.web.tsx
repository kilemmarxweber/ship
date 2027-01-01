import { Room, RoomEvent, Track, type RemoteTrack } from "livekit-client";
import { useEffect, useRef, useState } from "react";

import type { EventVideoProps } from "@/components/events/EventVideo";

const fill = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain" } as const;
const note = { position: "relative", color: "#fff", textAlign: "center", padding: "0 24px" } as const;

/** Version web de l'application : la même salle, avec les balises du navigateur. */
export function EventVideo({ url, token, onDisconnected }: EventVideoProps) {
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const room = useRef<Room | null>(null);
  const [first] = useState({ url, token });
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const closed = useRef(onDisconnected);
  useEffect(() => {
    closed.current = onDisconnected;
  }, [onDisconnected]);

  useEffect(() => {
    let left = false;
    const next = new Room({ adaptiveStream: true });
    room.current = next;
    next.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
      const element = track.kind === Track.Kind.Video ? video.current : audio.current;
      if (!element) return;
      track.attach(element);
      if (track.kind === Track.Kind.Video) setPlaying(true);
    });
    next.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
      track.detach();
      if (track.kind === Track.Kind.Video) setPlaying(false);
    });
    next.on(RoomEvent.AudioPlaybackStatusChanged, () => setMuted(!next.canPlaybackAudio));
    next.on(RoomEvent.Disconnected, () => {
      if (!left) closed.current();
    });
    void next.connect(first.url, first.token).catch(() => {
      if (!left) closed.current();
    });
    return () => {
      left = true;
      room.current = null;
      void next.disconnect();
    };
  }, [first]);

  return (
    <>
      <video ref={video} autoPlay playsInline muted style={fill} />
      <audio ref={audio} autoPlay />
      {playing ? null : <span style={note}>En attente de l’image…</span>}
      {muted ? (
        <button
          type="button"
          onClick={() => void room.current?.startAudio().then(() => setMuted(false))}
          style={{ position: "absolute", bottom: 10, padding: "8px 16px", borderRadius: 999, border: 0, fontWeight: 700 }}
        >
          Activer le son
        </button>
      ) : null}
    </>
  );
}
