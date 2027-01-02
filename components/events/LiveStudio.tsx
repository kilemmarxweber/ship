import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Platform, Pressable, Share, StyleSheet, Text, View } from "react-native";

import { api, apiOrigin } from "@/src/api";
import { eventDay, startsTime } from "@/src/event-live";
import { friendlyError } from "@/src/errors";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type Studio = {
  configured: boolean;
  enabled: boolean;
  ended: boolean;
  camera: { url: string; key: string } | null;
  cameraOn: boolean;
  viewers: number;
  hasReplay: boolean;
};

type Action = "announce" | "cancel" | "prepare" | "end";

function confirmEnd(run: () => void) {
  if (Platform.OS === "web") {
    if (window.confirm("Terminer le direct ? Le public sera déconnecté.")) run();
    return;
  }
  Alert.alert("Terminer le direct ?", "Le public sera déconnecté.", [
    { text: "Retour", style: "cancel" },
    { text: "Terminer", style: "destructive", onPress: run },
  ]);
}

/** Organisateur : annoncer le direct et brancher la caméra professionnelle. */
export function LiveStudio({
  eventId,
  startsAt,
  onChange,
}: {
  eventId: string;
  startsAt: string;
  onChange: () => void;
}) {
  const c = useColors();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const queryKey = ["event-live-studio", eventId];
  const studio = useQuery({
    queryKey,
    queryFn: () => api<Studio>(`/api/events/${eventId}/broadcast`),
    refetchInterval: 5_000,
  }).data;

  async function act(action: Action) {
    setBusy(true);
    try {
      const next = await api<Studio>(`/api/events/${eventId}/broadcast`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      queryClient.setQueryData(queryKey, next);
      onChange();
    } catch (error) {
      showToast(error instanceof Error ? friendlyError(error) : "Action impossible");
    } finally {
      setBusy(false);
    }
  }

  if (!studio) return null;

  const button = (label: string, onPress: () => void, danger = false) => (
    <Pressable
      disabled={busy}
      onPress={onPress}
      accessibilityRole="button"
      style={[styles.button, { backgroundColor: danger ? "#dc2626" : c.emerald, opacity: busy ? 0.6 : 1 }]}
    >
      <Text style={{ color: danger ? "#fff" : "#04140E", fontWeight: "800" }}>{label}</Text>
    </Pressable>
  );
  const muted = { color: c.textMuted, fontSize: 13, lineHeight: 18 };

  return (
    <View style={[styles.box, { borderColor: c.cardBorder, backgroundColor: c.card }]}>
      <Text style={{ color: c.text, fontSize: 16, fontWeight: "800" }}>Diffusion (organisateur)</Text>
      {!studio.enabled ? (
        <>
          <Text style={muted}>Annonce le direct pour afficher le bouton sur la fiche, puis l’alerte le jour même.</Text>
          <Text style={{ color: c.text, fontWeight: "800" }}>
            Date du direct : {eventDay(startsAt)} à {startsTime(startsAt)} (début de l’événement)
          </Text>
          {button("Annoncer le direct", () => void act("announce"))}
        </>
      ) : null}
      {studio.enabled && !studio.camera ? (
        <>
          <Text style={muted}>
            {studio.ended
              ? "Direct terminé."
              : "Caméra professionnelle : prépare l’entrée, puis colle l’adresse et la clé dans ton encodeur (ou OBS)."}
          </Text>
          {studio.configured
            ? button(studio.ended ? "Reprendre le direct" : "Préparer la caméra", () => void act("prepare"))
            : <Text style={muted}>LiveKit n’est pas configuré sur ce serveur.</Text>}
        </>
      ) : null}
      {studio.camera ? (
        <>
          <Text style={muted}>Adresse (serveur RTMP)</Text>
          <Text selectable style={{ color: c.text }}>{studio.camera.url}</Text>
          <Text style={muted}>Clé de diffusion — ne la montre à personne</Text>
          <Text selectable={showKey} style={{ color: c.text }}>
            {showKey ? studio.camera.key : "••••••••••••"}
          </Text>
          <View style={styles.row}>
            <Pressable onPress={() => setShowKey((v) => !v)} style={styles.link} accessibilityRole="button">
              <Text style={{ color: c.emerald, fontWeight: "700" }}>{showKey ? "Masquer la clé" : "Voir la clé"}</Text>
            </Pressable>
            <Pressable
              onPress={() =>
                void Share.share({ message: `${studio.camera!.url}\n${studio.camera!.key}` }).catch(() => {})
              }
              style={styles.link}
              accessibilityRole="button"
            >
              <Text style={{ color: c.emerald, fontWeight: "700" }}>Envoyer au technicien</Text>
            </Pressable>
          </View>
          <Text style={{ color: c.text, fontWeight: "700" }}>
            {studio.cameraOn
              ? `Image reçue : le public voit le direct (${studio.viewers} connecté${studio.viewers > 1 ? "s" : ""})`
              : "En attente de l’image de la caméra…"}
          </Text>
          {button("Terminer le direct", () => confirmEnd(() => void act("end")), true)}
        </>
      ) : null}
      {studio.enabled && !studio.ended && !studio.cameraOn ? (
        <Pressable onPress={() => void act("cancel")} style={styles.link} accessibilityRole="button">
          <Text style={{ color: c.textMuted, textDecorationLine: "underline" }}>Retirer l’annonce du direct</Text>
        </Pressable>
      ) : null}
      <Text style={muted}>
        {studio.hasReplay ? "Rediffusion en ligne. " : ""}
        La vidéo de la rediffusion s’envoie depuis le site ({apiOrigin().replace(/^https?:\/\//, "")}), sur la page du
        direct.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8, padding: 14, borderRadius: 16, borderWidth: 1 },
  row: { flexDirection: "row", gap: 18 },
  link: { minHeight: 36, justifyContent: "center" },
  button: { minHeight: 46, alignItems: "center", justifyContent: "center", borderRadius: 12 },
});
