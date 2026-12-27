import { Ionicons } from "@expo/vector-icons";
import { useAudioPlayer } from "expo-audio";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";

import { useVideoFill } from "@/components/media/useVideoFill";
import { askConfirm } from "@/src/confirm";
import { formatClipClock } from "@/src/soundtrack";
import type { ThemeColors } from "@/src/theme";
import { useColors } from "@/src/use-colors";
import { previewVolumes, tint, type VideoMixSettings } from "@/src/video-mix";

/**
 * Les lecteurs exposent volume et position comme propriétés modifiables :
 * on passe par des fonctions hors composant (règles du compilateur React).
 */
function setVolume(player: { volume: number }, volume: number) {
  player.volume = Math.max(0, Math.min(1, volume));
}
function setVideoOptions(player: { loop: boolean; timeUpdateEventInterval: number }) {
  player.loop = true;
  player.timeUpdateEventInterval = 0.25;
}

const STEP = 10;

const mediaStyles = StyleSheet.create({ fill: { width: "100%", height: "100%" } });

/**
 * Aperçu du résultat : la vidéo (son d'origine à son volume) et la musique
 * (passage choisi, à son volume) jouent ensemble ; la musique est recalée
 * sur l'image toutes les 250 ms (boucle comprise). La vidéo remplit son
 * cadre (même règle que le mur), sans zoom.
 */
export function MixPreview({
  videoUri,
  musicUri,
  startMs,
  settings,
  playing,
  onVideoMs,
}: {
  videoUri: string;
  musicUri: string;
  startMs: number;
  settings: VideoMixSettings;
  playing: boolean;
  onVideoMs?: (ms: number) => void;
}) {
  const video = useVideoPlayer(videoUri, (next) => setVideoOptions(next));
  const { contentFit, onLayout } = useVideoFill(video);
  const music = useAudioPlayer(musicUri);
  const volumes = previewVolumes(settings);

  useEffect(() => {
    setVolume(video, volumes.original);
    setVolume(music, volumes.music);
  }, [music, video, volumes.music, volumes.original]);

  useEffect(() => {
    if (!playing) {
      video.pause();
      music.pause();
      return;
    }
    video.play();
    music.play();
  }, [music, playing, video]);

  useEffect(() => {
    const status = video.addListener("statusChange", ({ status: next }) => {
      if (next === "readyToPlay" && video.duration > 0) onVideoMs?.(Math.round(video.duration * 1000));
    });
    const tick = video.addListener("timeUpdate", ({ currentTime }) => {
      if (!playing) return;
      const expected = startMs / 1000 + currentTime;
      // Fondus : l'aperçu reste simple, le fichier final les applique.
      if (Math.abs(music.currentTime - expected) > 0.3) void music.seekTo(expected).catch(() => undefined);
      if (!music.playing) music.play();
    });
    return () => {
      status.remove();
      tick.remove();
    };
  }, [music, onVideoMs, playing, startMs, video]);

  return (
    <View style={StyleSheet.absoluteFill} onLayout={onLayout} pointerEvents="none">
      {/* Largeur et hauteur explicites : sur le web, <video> ne s'étire pas avec absoluteFill. */}
      <VideoView player={video} style={mediaStyles.fill} contentFit={contentFit} nativeControls={false} />
    </View>
  );
}

/**
 * Réglages de la musique posée sur une vidéo : passage (frise), volume de
 * la musique et du son d'origine (couper ou garder les deux), fondus,
 * aperçu synchronisé, retirer ou changer la musique. Le fichier final est
 * fabriqué par le serveur après la publication.
 */
export function MusicMixPanel({
  videoUri,
  musicUri,
  musicTitle,
  musicDurationMs,
  hookMs = 0,
  startMs,
  onStartMs,
  settings,
  onSettings,
  onRemove,
  onReplace,
  active,
}: {
  videoUri: string;
  musicUri: string;
  musicTitle: string;
  musicDurationMs: number;
  hookMs?: number;
  startMs: number;
  onStartMs: (ms: number) => void;
  settings: VideoMixSettings;
  onSettings: (next: VideoMixSettings) => void;
  onRemove: () => void;
  onReplace: () => void;
  /** Feuille visible : sinon l'aperçu s'arrête. */
  active: boolean;
}) {
  const c = useColors();
  const styles = makeStyles(c);
  const [playing, setPlaying] = useState(false);
  const [videoMs, setVideoMs] = useState(0);
  const [lastOriginal, setLastOriginal] = useState(settings.originalVolume || 100);
  const [barWidth, setBarWidth] = useState(0);
  const showing = playing && active;

  const windowMs = videoMs > 0 ? Math.min(videoMs, musicDurationMs) : Math.min(15_000, musicDurationMs);
  const maxStart = Math.max(0, musicDurationMs - windowMs);
  const clampStart = (ms: number) => Math.max(0, Math.min(maxStart, Math.round(ms)));
  const left = musicDurationMs > 0 ? (startMs / musicDurationMs) * 100 : 0;
  const width = musicDurationMs > 0 ? Math.max(2, (windowMs / musicDurationMs) * 100) : 100;
  const mutedOriginal = settings.originalVolume === 0;

  function patch(next: Partial<VideoMixSettings>) {
    onSettings({ ...settings, ...next });
  }

  function stepper(label: string, value: number, onValue: (v: number) => void, testID: string) {
    return (
      <View style={styles.stepRow}>
        <Text style={styles.label}>{label}</Text>
        <Pressable
          onPress={() => onValue(Math.max(0, value - STEP))}
          style={styles.stepBtn}
          accessibilityRole="button"
          accessibilityLabel={`${label} moins fort`}
          testID={`${testID}-minus`}
        >
          <Ionicons name="remove" size={16} color={c.text} />
        </Pressable>
        <Text style={styles.value} accessibilityLabel={`${label} ${value} %`}>
          {value} %
        </Text>
        <Pressable
          onPress={() => onValue(Math.min(200, value + STEP))}
          style={styles.stepBtn}
          accessibilityRole="button"
          accessibilityLabel={`${label} plus fort`}
          testID={`${testID}-plus`}
        >
          <Ionicons name="add" size={16} color={c.text} />
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Ionicons name="options-outline" size={18} color={c.primary} />
        <Text style={styles.heading}>Mixage de la vidéo</Text>
      </View>
      <Text style={styles.hint} numberOfLines={1}>
        {musicTitle}
      </Text>

      <Pressable
        style={styles.preview}
        onPress={() => setPlaying((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={showing ? "Mettre l’aperçu en pause" : "Écouter le résultat"}
      >
        <MixPreview
          videoUri={videoUri}
          musicUri={musicUri}
          startMs={startMs}
          settings={settings}
          playing={showing}
          onVideoMs={setVideoMs}
        />
        {showing ? null : (
          <View style={styles.previewBadge} pointerEvents="none">
            <Ionicons name="play" size={26} color="#FFFFFF" />
            <Text style={styles.previewText}>Écouter le résultat</Text>
          </View>
        )}
      </Pressable>

      <Text style={styles.label}>Passage de la musique</Text>
      {/* Frise : toucher place le passage (centré sur le doigt). */}
      <Pressable
        style={styles.timeline}
        onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
        onPress={(e) => {
          if (!barWidth) return;
          const at = (e.nativeEvent.locationX / barWidth) * musicDurationMs;
          onStartMs(clampStart(at - windowMs / 2));
        }}
        accessibilityRole="adjustable"
        accessibilityLabel={`Passage de ${formatClipClock(startMs)} à ${formatClipClock(startMs + windowMs)}`}
      >
        <View
          pointerEvents="none"
          style={[styles.window, { left: `${Math.max(0, Math.min(left, 100 - width))}%`, width: `${width}%` }]}
        />
      </Pressable>
      <View style={styles.timeRow}>
        <Text style={styles.hint}>
          {formatClipClock(startMs)} → {formatClipClock(startMs + windowMs)} / {formatClipClock(musicDurationMs)}
        </Text>
      </View>
      <View style={styles.nudges}>
        {[-5_000, -1_000, 1_000, 5_000].map((delta) => (
          <Pressable
            key={delta}
            onPress={() => onStartMs(clampStart(startMs + delta))}
            style={styles.nudge}
            accessibilityRole="button"
            accessibilityLabel={`${delta > 0 ? "Avancer" : "Reculer"} de ${Math.abs(delta) / 1000} secondes`}
          >
            <Text style={styles.nudgeText}>
              {delta > 0 ? "+" : "−"}
              {Math.abs(delta) / 1000} s
            </Text>
          </Pressable>
        ))}
        {hookMs > 0 ? (
          <Pressable onPress={() => onStartMs(clampStart(hookMs))} style={styles.nudge} accessibilityRole="button">
            <Text style={styles.nudgeText}>Refrain</Text>
          </Pressable>
        ) : null}
      </View>

      {stepper("Musique", settings.musicVolume, (v) => patch({ musicVolume: v }), "mix-music")}
      {stepper(
        "Son d’origine",
        settings.originalVolume,
        (v) => {
          if (v > 0) setLastOriginal(v);
          patch({ originalVolume: v });
        },
        "mix-original",
      )}
      <View style={styles.switchRow}>
        <Text style={styles.label}>Couper le son d’origine</Text>
        <Switch
          value={mutedOriginal}
          onValueChange={(mute) => patch({ originalVolume: mute ? 0 : lastOriginal || 100 })}
        />
      </View>
      <Text style={styles.hint}>
        {mutedOriginal
          ? "Musique seule : la voix et les bruits de la vidéo sont retirés."
          : "Les deux pistes sont gardées : musique et son de la vidéo."}
      </Text>
      <View style={styles.switchRow}>
        <Text style={styles.label}>Fondu au début</Text>
        <Switch value={settings.fadeIn} onValueChange={(v) => patch({ fadeIn: v })} />
      </View>
      <View style={styles.switchRow}>
        <Text style={styles.label}>Fondu à la fin</Text>
        <Switch value={settings.fadeOut} onValueChange={(v) => patch({ fadeOut: v })} />
      </View>

      <View style={styles.actions}>
        <Pressable style={styles.secondary} onPress={onReplace} accessibilityRole="button">
          <Ionicons name="swap-horizontal" size={16} color={c.text} />
          <Text style={styles.secondaryText}>Changer de musique</Text>
        </Pressable>
        <Pressable
          style={styles.secondary}
          onPress={() =>
            void askConfirm({ title: "Retirer la musique ?", confirmLabel: "Retirer" }).then((sure) => {
              if (sure) onRemove();
            })
          }
          accessibilityRole="button"
        >
          <Ionicons name="trash-outline" size={16} color={c.text} />
          <Text style={styles.secondaryText}>Retirer la musique</Text>
        </Pressable>
      </View>
      <Text style={styles.hint}>
        La vidéo finale (musique mélangée, mêmes durée et synchronisation) est fabriquée après la
        publication. Ta vidéo d’origine est gardée.
      </Text>
    </View>
  );
}

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    card: {
      gap: 10,
      padding: 12,
      borderRadius: 16,
      backgroundColor: c.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.cardBorder,
    },
    head: { flexDirection: "row", alignItems: "center", gap: 8 },
    heading: { color: c.text, fontSize: 15, fontWeight: "700" },
    hint: { color: c.textMuted, fontSize: 12, lineHeight: 17 },
    label: { color: c.text, fontSize: 13, fontWeight: "600", flex: 1 },
    preview: {
      height: 220,
      borderRadius: 14,
      overflow: "hidden",
      backgroundColor: "#000000",
      alignItems: "center",
      justifyContent: "center",
    },
    previewBadge: { alignItems: "center", gap: 4, backgroundColor: "#00000066", padding: 12, borderRadius: 14 },
    previewText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
    timeline: {
      height: 28,
      borderRadius: 8,
      backgroundColor: tint(c.textMuted, 0.2),
      overflow: "hidden",
    },
    window: {
      position: "absolute",
      top: 0,
      bottom: 0,
      borderRadius: 8,
      backgroundColor: tint(c.primary, 0.67),
      borderWidth: 2,
      borderColor: c.primary,
    },
    timeRow: { flexDirection: "row", justifyContent: "space-between" },
    nudges: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    nudge: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 999,
      backgroundColor: c.fieldBg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.fieldBorder,
    },
    nudgeText: { color: c.text, fontSize: 12, fontWeight: "600" },
    stepRow: { flexDirection: "row", alignItems: "center", gap: 10 },
    stepBtn: {
      width: 34,
      height: 34,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: c.fieldBg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.fieldBorder,
    },
    value: { color: c.text, fontSize: 13, fontWeight: "700", minWidth: 52, textAlign: "center" },
    switchRow: { flexDirection: "row", alignItems: "center", gap: 10 },
    actions: { flexDirection: "row", gap: 8 },
    secondary: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      minHeight: 40,
      borderRadius: 12,
      backgroundColor: c.fieldBg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.fieldBorder,
    },
    secondaryText: { color: c.text, fontSize: 12, fontWeight: "700" },
  });
}
