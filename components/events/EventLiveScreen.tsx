import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, useIsFocused, type Href } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { EventVideo } from "@/components/events/EventVideo";
import { LivePaywall } from "@/components/events/LivePaywall";
import { LiveStudio } from "@/components/events/LiveStudio";
import { api, ApiError, mediaUrl } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { eventDay, liveInfoQuery, startsTime, type LiveInfo, type LiveJoin } from "@/src/event-live";
import { eventPosterUrl } from "@/src/event-poster";
import { goBack } from "@/src/nav/back";
import { useSession } from "@/src/session";
import { useColors } from "@/src/use-colors";

const clock = (ms: number) => {
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

/**
 * La salle du direct : demande le droit d'entrer toutes les 20 s tant que
 * l'écran est devant, et coupe à la fin des minutes gratuites.
 */
function useLiveRoom(eventId: string, info: LiveInfo | undefined, watching: boolean, reload: () => void) {
  const [video, setVideo] = useState<{ url: string; token: string } | null>(null);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [over, setOver] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const paid = Boolean(info?.paid);

  useEffect(() => {
    if (!watching) return;
    let alive = true;
    let until: number | null = null;
    const join = async () => {
      try {
        const data = await api<LiveJoin>(`/api/events/${eventId}/live`, { method: "POST" });
        if (!alive) return;
        if (data.state !== "LIVE" || !data.url || !data.token) {
          setVideo(null);
          reload();
          return;
        }
        setMessage(null);
        until = data.previewRemainingMs == null ? null : Date.now() + data.previewRemainingMs;
        setDeadline(until);
        const { url, token } = data;
        setVideo((current) => current ?? { url, token });
      } catch (error) {
        if (!alive) return;
        if (error instanceof ApiError && error.status === 402) {
          setVideo(null);
          setOver(true);
          return;
        }
        setMessage(error instanceof Error ? friendlyError(error) : "Direct indisponible");
      }
    };
    void join();
    const beat = setInterval(() => void join(), 20_000);
    // Fin des minutes gratuites : coupure et écran de paiement.
    const tick = setInterval(() => {
      setNow(Date.now());
      if (until === null || Date.now() < until) return;
      until = null;
      setVideo(null);
      setDeadline(null);
      setOver(true);
      reload();
    }, 500);
    return () => {
      alive = false;
      clearInterval(beat);
      clearInterval(tick);
      // Après un achat, on rentre avec un jeton sans limite.
      setVideo(null);
    };
  }, [eventId, watching, paid, reload]);

  const remaining = deadline === null ? null : Math.max(0, deadline - now);
  const lost = useCallback(() => setVideo(null), []);
  return { video, remaining, over, message, lost };
}

export function EventLiveScreen({ eventId }: { eventId: string }) {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const focused = useIsFocused();
  const query = useQuery({ ...liveInfoQuery(eventId, token), refetchInterval: focused ? 15_000 : false });
  const info = query.data;
  const { refetch } = query;
  const reload = useCallback(() => void refetch(), [refetch]);

  const onAir = Boolean(info?.enabled && info.state === "LIVE");
  const spent = Boolean(info && !info.paid && info.previewRemainingMs <= 0);
  const room = useLiveRoom(eventId, info, focused && Boolean(token) && onAir && !spent, reload);
  const blocked = spent || Boolean(info && !info.paid && room.over);

  const event = info?.event;
  const poster = event ? eventPosterUrl(event.imageUrl, event.id) : null;

  const notice = (title: string, text: string, action?: ReactNode) => (
    <>
      {poster ? (
        <Image source={{ uri: mediaUrl(poster) ?? poster }} style={[StyleSheet.absoluteFill, { opacity: 0.35 }]} contentFit="cover" />
      ) : null}
      <View style={styles.notice}>
        <Text style={styles.noticeTitle}>{title}</Text>
        <Text style={styles.noticeText}>{text}</Text>
        {action}
      </View>
    </>
  );

  let screen: ReactNode = <ActivityIndicator color="#fff" />;
  let paywall: string | null = null;
  if (!info) {
    if (query.isError) screen = notice("Direct introuvable", friendlyError(query.error as Error));
  } else if (!info.enabled) {
    screen = notice("Pas de direct", "Cet événement n’est pas diffusé.");
  } else if (info.state === "CANCELLED") {
    screen = notice("Événement annulé", "Les forfaits qui le couvraient sont prolongés d’un jour.");
  } else if (info.state === "SOON") {
    screen = info.started
      ? notice("Le direct est interrompu", "Reste sur cet écran, il reprend dès que l’image revient.")
      : notice("Le direct n’a pas encore commencé", "Reste sur cet écran, il démarre tout seul.");
    if (!info.paid) paywall = info.previewRemainingMs > 0 ? "5 minutes gratuites, ou prends dès maintenant" : "Continuer à regarder";
  } else if (info.state === "LIVE") {
    if (!token) {
      screen = notice(
        "En direct maintenant",
        "Connecte-toi : 5 minutes gratuites t’attendent.",
        <Pressable onPress={openAuth} style={styles.signIn} accessibilityRole="button">
          <Text style={styles.signInText}>Se connecter</Text>
        </Pressable>,
      );
    } else if (blocked) {
      screen = notice("Tes 5 minutes gratuites sont terminées", "Prends un billet ou un forfait pour continuer.");
      paywall = "Continuer à regarder";
    } else {
      screen = (
        <>
          {room.video && focused ? (
            <EventVideo url={room.video.url} token={room.video.token} onDisconnected={room.lost} />
          ) : (
            <Text style={styles.noticeText}>{room.message ?? "Connexion au direct…"}</Text>
          )}
          <Text style={styles.liveTag}>EN DIRECT</Text>
          {room.remaining !== null ? <Text style={styles.timer}>Gratuit : {clock(room.remaining)}</Text> : null}
        </>
      );
      if (!info.paid) paywall = "Continuer sans coupure";
    }
  } else if (info.state === "REPLAY") {
    const onSale = (info.passes.replayCents ?? 0) > 0;
    screen = info.replayUrl ? (
      <Replay url={mediaUrl(info.replayUrl)!} />
    ) : !token ? (
      notice(
        "Rediffusion",
        onSale ? "Connecte-toi pour la revoir." : "Connecte-toi avec le compte qui a payé pour la revoir.",
        <Pressable onPress={openAuth} style={styles.signIn} accessibilityRole="button">
          <Text style={styles.signInText}>Se connecter</Text>
        </Pressable>,
      )
    ) : (
      notice(
        "Rediffusion",
        onSale ? "Paie une fois pour revoir cet événement." : "Réservée à ceux qui avaient un billet ou un forfait pour ce direct.",
      )
    );
    if (token && !info.replayUrl && onSale) paywall = "Revoir cet événement";
  } else {
    screen = notice(
      "Le direct est terminé",
      info.paid ? "La rediffusion apparaîtra ici dès que l’organisateur l’aura envoyée." : "Merci d’avoir regardé.",
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24, gap: 12 }}
    >
      <Pressable
        onPress={() => goBack()}
        accessibilityRole="button"
        accessibilityLabel="Retour"
        hitSlop={8}
        style={styles.back}
      >
        <Ionicons name="chevron-back" size={22} color={c.text} />
      </Pressable>
      <View style={styles.screen}>{screen}</View>
      {info && event ? (
        <View style={{ paddingHorizontal: 16, gap: 10 }}>
          <Text style={[styles.title, { color: c.text }]}>{event.title}</Text>
          <Text style={{ color: c.textMuted }}>
            {event.organizerName} · {[event.venue, event.city].filter(Boolean).join(", ")}
          </Text>
          <Text style={{ color: c.text, fontWeight: "800" }}>
            Début : {eventDay(event.startsAt)} à {startsTime(event.startsAt)}
          </Text>
          {info.paid && !info.staff ? (
            <Pressable onPress={() => router.push("/events/mine" as Href)} accessibilityRole="link">
              <Text style={{ color: c.emerald, fontWeight: "700" }}>
                Accès payé : regarde sans limite, la rediffusion est dans Mes directs.
              </Text>
            </Pressable>
          ) : null}
          {paywall ? <LivePaywall info={info} title={paywall} onPaid={reload} /> : null}
          {info.staff ? <LiveStudio eventId={event.id} startsAt={event.startsAt} onChange={reload} /> : null}
          <Pressable
            onPress={() => router.push(`/events/${event.id}` as Href)}
            style={styles.eventLink}
            accessibilityRole="link"
          >
            <Text style={{ color: c.emerald, fontWeight: "700" }}>Voir l’événement</Text>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  );
}

/** Le lien signé change à chaque relecture : on garde le premier. */
function Replay({ url }: { url: string }) {
  const [source] = useState(url);
  const player = useVideoPlayer(source);
  return <VideoView player={player} style={StyleSheet.absoluteFill} nativeControls contentFit="contain" />;
}

const styles = StyleSheet.create({
  back: { minWidth: 44, minHeight: 44, marginLeft: 8, justifyContent: "center" },
  screen: {
    width: "100%",
    aspectRatio: 16 / 9,
    backgroundColor: "#000",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  notice: { alignItems: "center", gap: 6, paddingHorizontal: 24 },
  noticeTitle: { color: "#fff", fontSize: 17, fontWeight: "800", textAlign: "center" },
  noticeText: { color: "rgba(255,255,255,0.85)", textAlign: "center" },
  signIn: { marginTop: 6, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999, backgroundColor: "#fff" },
  signInText: { color: "#000", fontWeight: "800" },
  liveTag: {
    position: "absolute",
    top: 8,
    left: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "#dc2626",
    color: "#fff",
    fontSize: 11,
    fontWeight: "800",
  },
  timer: {
    position: "absolute",
    top: 8,
    right: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "rgba(0,0,0,0.7)",
    color: "#fff",
    fontSize: 12,
    fontWeight: "700",
  },
  title: { fontSize: 20, fontWeight: "800" },
  eventLink: { minHeight: 44, alignItems: "center", justifyContent: "center" },
});
