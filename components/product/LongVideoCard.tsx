/**
 * Vidéo longue de l'article (boutique seulement) : ajouter, suivre l'envoi
 * et la préparation, reprendre un envoi coupé, retirer.
 * Cachée tant que le serveur n'a pas activé les vidéos longues.
 */
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { mediaUrl } from "@/src/api";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import { pickMediaLibrary } from "@/src/pick-media";
import {
  LONG_VIDEO_MAX_BYTES,
  LONG_VIDEO_MAX_SECONDS,
  deleteLongVideo,
  fetchProductLongVideo,
  forgetLongVideoUpload,
  formatLongDuration,
  pendingLongVideoUpload,
  uploadLongVideo,
  type UploadProgress,
} from "@/src/video-upload";

const G = {
  green: "#137A3D",
  greenSoft: "#E8F5EC",
  greenLine: "#CFE8D7",
  white: "#FFFFFF",
  ink: "#0F2A1C",
  muted: "#5F7468",
  red: "#D92D20",
} as const;

function percent(sent: number, total: number) {
  return total > 0 ? Math.min(100, Math.floor((sent / total) * 100)) : 0;
}

function Bar({ value }: { value: number }) {
  return (
    <View style={s.track}>
      <View style={[s.fill, { width: `${Math.max(3, value)}%` }]} />
    </View>
  );
}

function Action({
  label,
  icon,
  onPress,
  tone = "soft",
  disabled,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  tone?: "soft" | "solid" | "danger";
  disabled?: boolean;
}) {
  const solid = tone === "solid";
  const color = solid ? G.white : tone === "danger" ? G.red : G.green;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={[s.btn, solid ? s.btnSolid : s.btnSoft, disabled && { opacity: 0.5 }]}
    >
      <Ionicons name={icon} size={17} color={color} />
      <Text style={[s.btnText, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function LongVideoCard({ productId }: { productId: string }) {
  const query = useQuery({
    queryKey: ["long-video", productId],
    queryFn: () => fetchProductLongVideo(productId),
    refetchInterval: (q) => {
      const status = q.state.data?.video?.status;
      return status === "QUEUED" || status === "RUNNING" ? 3000 : false;
    },
  });
  const [sending, setSending] = useState<UploadProgress | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const cancel = useRef({ cancelled: false });

  // Quitter la page arrête l'envoi (il reprendra au prochain passage).
  useEffect(() => () => void (cancel.current.cancelled = true), []);

  const data = query.data;
  if (!data?.enabled || !data.canManage) return null;
  const video = data.video;
  const pending = pendingLongVideoUpload(productId);

  const start = async (uri: string) => {
    setMessage(null);
    cancel.current = { cancelled: false };
    setSending({ sentBytes: 0, totalBytes: 0 });
    try {
      await uploadLongVideo({ productId, uri, onProgress: setSending, signal: cancel.current });
    } catch (error) {
      if (!(error instanceof Error && error.message === "CANCELLED")) {
        setMessage(friendlyError(error));
      }
    } finally {
      setSending(null);
      void query.refetch();
    }
  };

  const pick = async () => {
    setMessage(null);
    try {
      const [asset] = await pickMediaLibrary({
        kind: "videos",
        limit: 1,
        videoMaxDuration: LONG_VIDEO_MAX_SECONDS,
      });
      if (!asset) return;
      if (asset.duration && asset.duration > (LONG_VIDEO_MAX_SECONDS + 2) * 1000) {
        setMessage("Vidéo trop longue (10 min maximum).");
        return;
      }
      if (asset.fileSize && asset.fileSize > LONG_VIDEO_MAX_BYTES) {
        setMessage("Vidéo trop lourde (1 Go maximum).");
        return;
      }
      void start(asset.uri);
    } catch (error) {
      setMessage(friendlyError(error));
    }
  };

  const remove = async (id: string, title: string, confirmLabel: string) => {
    if (!(await askConfirm({ title, confirmLabel }))) return;
    setRemoving(true);
    try {
      await deleteLongVideo(id);
      forgetLongVideoUpload(productId);
    } catch (error) {
      setMessage(friendlyError(error));
    } finally {
      setRemoving(false);
      void query.refetch();
    }
  };

  let body: ReactNode;
  if (sending) {
    const p = percent(sending.sentBytes, sending.totalBytes);
    body = (
      <>
        <Text style={s.line}>Envoi de la vidéo… {p} %</Text>
        <Bar value={p} />
        <Text style={s.hint}>
          Reste sur cette page. Si le réseau coupe, l’envoi reprend tout seul.
        </Text>
        <View style={s.row}>
          <Action
            label="Annuler"
            icon="close"
            onPress={() =>
              void askConfirm({ title: "Annuler l’envoi de la vidéo ?", confirmLabel: "Annuler l’envoi" }).then(
                (sure) => {
                  if (sure) cancel.current.cancelled = true;
                },
              )
            }
          />
        </View>
      </>
    );
  } else if (video?.status === "UPLOADING") {
    const p = percent(video.receivedBytes, video.uploadBytes ?? 0);
    const canResume = Boolean(pending && pending.uploadId === video.id);
    body = (
      <>
        <Text style={s.line}>Envoi interrompu à {p} %.</Text>
        <Bar value={p} />
        <View style={s.row}>
          {canResume ? (
            <Action label="Reprendre" icon="play" tone="solid" onPress={() => void start(pending!.uri)} />
          ) : (
            <Action label="Renvoyer" icon="videocam-outline" tone="solid" onPress={() => void pick()} />
          )}
          <Action
            label="Annuler"
            icon="close"
            tone="danger"
            disabled={removing}
            onPress={() => void remove(video.id, "Annuler l’envoi de la vidéo ?", "Annuler l’envoi")}
          />
        </View>
      </>
    );
  } else if (video?.status === "QUEUED" || video?.status === "RUNNING") {
    body = (
      <>
        <View style={s.row}>
          <ActivityIndicator size="small" color={G.green} />
          <Text style={s.line}>Préparation de la vidéo… {video.progress} %</Text>
        </View>
        <Bar value={video.progress} />
        <Text style={s.hint}>
          Elle apparaîtra sur la page de l’article dès qu’elle sera prête.
        </Text>
      </>
    );
  } else if (video?.status === "DONE") {
    body = (
      <>
        <View style={s.row}>
          {video.posterUrl ? (
            <Image source={{ uri: mediaUrl(video.posterUrl) ?? undefined }} style={s.poster} contentFit="cover" />
          ) : null}
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.line}>Vidéo prête</Text>
            <Text style={s.hint}>{formatLongDuration(video.durationMs)}</Text>
          </View>
        </View>
        <View style={s.row}>
          <Action
            label="Retirer"
            icon="trash-outline"
            tone="danger"
            disabled={removing}
            onPress={() => void remove(video.id, "Retirer la vidéo ?", "Retirer")}
          />
        </View>
      </>
    );
  } else {
    body = (
      <>
        {video?.status === "FAILED" && video.error ? (
          <Text style={s.error}>{video.error}</Text>
        ) : (
          <Text style={s.hint}>Montre ton article en détail : jusqu’à 10 min.</Text>
        )}
        <View style={s.row}>
          <Action
            label={video?.status === "FAILED" ? "Choisir une autre vidéo" : "Ajouter une vidéo"}
            icon="videocam-outline"
            tone="solid"
            onPress={() => void pick()}
          />
        </View>
      </>
    );
  }

  return (
    <View style={s.card}>
      <Text style={s.title}>Vidéo longue</Text>
      {body}
      {message ? <Text style={s.error}>{message}</Text> : null}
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
  title: { color: G.ink, fontSize: 15, fontWeight: "900" },
  // Textes étirés : jamais ajustés à leur contenu (gras coupé sur OnePlus/OPPO).
  line: { flexShrink: 1, alignSelf: "stretch", color: G.ink, fontSize: 14, fontWeight: "800" },
  hint: { alignSelf: "stretch", color: G.muted, fontSize: 13, lineHeight: 18 },
  error: { alignSelf: "stretch", color: G.red, fontSize: 13, fontWeight: "700", lineHeight: 18 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  track: { height: 6, borderRadius: 3, backgroundColor: G.greenSoft, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: G.green },
  poster: { width: 64, height: 64, borderRadius: 12, backgroundColor: G.greenSoft },
  btn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 14,
  },
  btnSolid: { backgroundColor: G.green },
  btnSoft: { backgroundColor: G.greenSoft },
  btnText: { flexShrink: 1, fontSize: 13, fontWeight: "800" },
});
