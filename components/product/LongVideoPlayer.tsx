/**
 * Vidéo longue d'un article (jusqu'à 10 min), pour tous les visiteurs.
 * - téléphone : HLS (la qualité suit le réseau), menu Auto / 360p / 480p / 720p ;
 *   économiseur de données → 480p d'office ;
 * - web : MP4 480p (lisible partout) ;
 * - reprise là où on s'était arrêté, bouton « Réessayer » si le réseau lâche.
 * Rien n'est chargé avant l'appui sur lecture (pas de données consommées).
 */
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { useEvent, useEventListener } from "expo";
import { Image } from "expo-image";
import { useIsFocused } from "expo-router";
import { useVideoPlayer, VideoView, type VideoPlayer, type VideoSource } from "expo-video";
import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { usePauseWhile } from "@/components/product/usePauseWhile";
import { mediaUrl } from "@/src/api";
import { kvGet, kvSet } from "@/src/offline/db";
import { useDataSaver } from "@/src/video-prefs";
import { fetchProductLongVideo, formatLongDuration, type LongVideo } from "@/src/video-upload";

const G = {
  green: "#137A3D",
  greenLine: "#CFE8D7",
  white: "#FFFFFF",
  ink: "#0F2A1C",
  muted: "#5F7468",
} as const;

type Quality = "auto" | "360p" | "480p" | "720p";
const QUALITIES: Quality[] = ["auto", "360p", "480p", "720p"];

function sourceFor(video: LongVideo, quality: Quality): VideoSource {
  if (Platform.OS === "web" || !video.hlsUrl) {
    return { uri: mediaUrl(video.fallbackUrl) ?? undefined };
  }
  const url =
    quality === "auto"
      ? video.hlsUrl
      : video.hlsUrl.replace(/master\.m3u8$/, `${quality}/index.m3u8`);
  return { uri: mediaUrl(url) ?? undefined, contentType: "hls" };
}

/** Reprend la lecture à `at` secondes (après un changement de qualité). */
function resumeAt(player: VideoPlayer, at: number) {
  player.currentTime = at;
  player.play();
}

const posKey = (id: string) => `long-video-pos:${id}`;

function savedPosition(video: LongVideo) {
  const at = Number(kvGet(posKey(video.id)) ?? 0);
  const total = (video.durationMs ?? 0) / 1000;
  return at >= 5 && total > 0 && at < total - 5 ? at : 0;
}

function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function Player({ video, startAt, held }: { video: LongVideo; startAt: number; held: boolean }) {
  const saver = useDataSaver();
  const [quality, setQuality] = useState<Quality>(saver ? "480p" : "auto");
  const [menu, setMenu] = useState(false);
  const lastSaved = useRef(0);
  const player = useVideoPlayer(sourceFor(video, quality), (p) => {
    p.timeUpdateEventInterval = 1;
  });
  // Lecture lancée une fois la vue affichée (sur le web, plus tôt elle est ignorée).
  useEffect(() => {
    resumeAt(player, startAt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player]);
  const { status } = useEvent(player, "statusChange", { status: player.status });
  const focused = useIsFocused();
  usePauseWhile(player, !focused || held);

  useEventListener(player, "timeUpdate", ({ currentTime }) => {
    if (Math.abs(currentTime - lastSaved.current) >= 5) {
      lastSaved.current = currentTime;
      kvSet(posKey(video.id), String(Math.floor(currentTime)));
    }
  });
  useEventListener(player, "playToEnd", () => kvSet(posKey(video.id), "0"));

  const reload = async (next: Quality) => {
    const at = player.currentTime;
    setQuality(next);
    setMenu(false);
    await player.replaceAsync(sourceFor(video, next));
    resumeAt(player, at);
  };

  return (
    <View style={s.frame}>
      <VideoView
        player={player}
        nativeControls
        contentFit="contain"
        fullscreenOptions={{ enable: true }}
        allowsPictureInPicture={false}
        style={StyleSheet.absoluteFill}
      />
      {status === "error" ? (
        <View style={s.overlay}>
          <Text style={s.overlayText}>La vidéo ne se charge pas.</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void reload(quality)}
            style={s.retry}
          >
            <Ionicons name="refresh" size={16} color={G.white} />
            <Text style={s.retryText}>Réessayer</Text>
          </Pressable>
        </View>
      ) : null}
      {Platform.OS !== "web" && video.hlsUrl ? (
        <View style={s.qualityBox} pointerEvents="box-none">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Qualité de la vidéo"
            onPress={() => setMenu((m) => !m)}
            style={s.qualityPill}
          >
            <Text style={s.qualityText}>{quality === "auto" ? "Auto" : quality}</Text>
            <Ionicons name={menu ? "chevron-up" : "chevron-down"} size={13} color={G.white} />
          </Pressable>
          {menu ? (
            <View style={s.menu}>
              {QUALITIES.map((q) => (
                <Pressable
                  key={q}
                  accessibilityRole="button"
                  onPress={() => void reload(q)}
                  style={s.menuRow}
                >
                  <Text style={[s.menuText, q === quality && { color: "#7CE3A6" }]}>
                    {q === "auto" ? "Auto (selon le réseau)" : q}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** Vignette d'abord ; le lecteur ne se charge qu'à l'appui. */
export function LongVideoPlayer({ video, held = false }: { video: LongVideo; held?: boolean }) {
  const [open, setOpen] = useState(false);
  const [startAt, setStartAt] = useState(0);
  const resume = savedPosition(video);
  const ratio =
    video.width && video.height ? Math.max(0.56, Math.min(1.78, video.width / video.height)) : 16 / 9;

  return (
    <View style={s.card}>
      <View style={s.head}>
        <Text style={s.title}>Vidéo de l’article</Text>
        <Text style={s.duration}>{formatLongDuration(video.durationMs)}</Text>
      </View>
      <View style={[s.frameBox, { aspectRatio: ratio }]}>
        {open ? (
          <Player video={video} startAt={startAt} held={held} />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Lire la vidéo de l’article"
            onPress={() => {
              setStartAt(resume);
              setOpen(true);
            }}
            style={s.frame}
          >
            {video.posterUrl ? (
              <Image
                source={{ uri: mediaUrl(video.posterUrl) ?? undefined }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
              />
            ) : null}
            <View style={s.playCircle}>
              <Ionicons name="play" size={30} color={G.white} />
            </View>
            {resume ? (
              <View style={s.resumePill}>
                <Text style={s.resumeText}>Reprendre à {clock(resume)}</Text>
              </View>
            ) : null}
          </Pressable>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: G.white,
    borderRadius: 18,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: G.greenLine,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, color: G.ink, fontSize: 15, fontWeight: "900" },
  duration: { color: G.muted, fontSize: 13, fontWeight: "700" },
  frameBox: { width: "100%", borderRadius: 14, overflow: "hidden", backgroundColor: "#000" },
  frame: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#000" },
  playCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(19,122,61,0.92)",
    paddingLeft: 4,
  },
  resumePill: {
    position: "absolute",
    bottom: 10,
    left: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: "rgba(0,0,0,0.65)",
  },
  resumeText: { color: G.white, fontSize: 12, fontWeight: "800" },
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: "rgba(0,0,0,0.7)",
  },
  overlayText: { color: G.white, fontSize: 14, fontWeight: "700" },
  retry: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: G.green,
  },
  retryText: { color: G.white, fontSize: 13, fontWeight: "800" },
  qualityBox: { position: "absolute", top: 8, right: 8, alignItems: "flex-end", gap: 4 },
  qualityPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  qualityText: { color: G.white, fontSize: 12, fontWeight: "800" },
  menu: { borderRadius: 12, backgroundColor: "rgba(0,0,0,0.85)", paddingVertical: 4 },
  menuRow: { paddingHorizontal: 12, paddingVertical: 8 },
  menuText: { color: G.white, fontSize: 13, fontWeight: "700" },
});

/** Bloc de la page article : seulement une vidéo prête, et servie (VIDEO_PIPELINE=on). */
export function ProductLongVideo({ productId, held }: { productId: string; held?: boolean }) {
  const query = useQuery({
    queryKey: ["long-video", productId],
    queryFn: () => fetchProductLongVideo(productId),
  });
  const video = query.data?.video;
  if (!query.data?.live || video?.status !== "DONE" || !(video.hlsUrl || video.fallbackUrl)) {
    return null;
  }
  return <LongVideoPlayer video={video} held={held} />;
}
