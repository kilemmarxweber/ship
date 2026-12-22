import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";

import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { compactCount } from "@/src/format";
import { colors } from "@/src/theme";
import { showToast } from "@/src/toast";
import type { LiveTeaser } from "@/src/types";

type LivesPage = { lives: LiveTeaser[] };

const fetchLives = () => api<LivesPage>("/api/growth/lives");

/** Mon live en cours, même en pause pendant que d'autres sont en direct. */
function myOpenLive(page: LivesPage | undefined, userId: string) {
  return page?.lives?.find(
    (row) => row.user?.id === userId && row.status !== "ENDED",
  );
}

/**
 * Badge LIVE rouge du profil vendeur, comme sur « Pour toi » : lance le live
 * de la boutique. Live déjà en cours : on y retourne (en créer un autre
 * arrêterait le premier).
 */
export function ProfileLiveButton({
  userId,
  shop,
}: {
  userId: string;
  shop: { id: string; name: string };
}) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  // Même clé que « Pour toi ».
  const lives = useQuery({
    queryKey: ["lives"],
    queryFn: fetchLives,
    staleTime: 0,
  });
  const current = myOpenLive(lives.data, userId);

  async function press() {
    if (busy) return;
    setBusy(true);
    try {
      // État à jour : le live a pu commencer ou finir depuis l'affichage.
      const fresh = await fetchLives();
      queryClient.setQueryData(["lives"], fresh);
      let id = myOpenLive(fresh, userId)?.id;
      if (!id) {
        const created = await api<{ live?: { id: string } }>("/api/growth/lives", {
          method: "POST",
          body: JSON.stringify({
            shopId: shop.id,
            title: `Live ${shop.name}`.slice(0, 80),
          }),
        });
        id = created.live?.id;
        if (!id) throw new Error("Impossible de lancer le live.");
        void queryClient.invalidateQueries({ queryKey: ["lives"] });
      }
      router.push({ pathname: "/live/[id]", params: { id } });
    } catch (cause) {
      showToast(friendlyError(cause, "Impossible de lancer le live."), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Pressable
      onPress={() => void press()}
      disabled={busy}
      hitSlop={10}
      style={({ pressed }) => [styles.badge, (pressed || busy) && styles.dim]}
      accessibilityRole="button"
      accessibilityLabel={current ? "Retourner à mon live" : "Lancer un live"}
      accessibilityState={{ busy }}
    >
      {busy ? (
        <ActivityIndicator color="#fff" size={13} />
      ) : (
        <Ionicons name="radio" size={13} color="#fff" />
      )}
      <Text style={styles.text} maxFontSizeMultiplier={1.2}>
        LIVE
      </Text>
      {current ? (
        <>
          <Ionicons name="eye" size={12} color="#fff" />
          <Text style={styles.text} maxFontSizeMultiplier={1.2}>
            {compactCount(current.viewerCount ?? current.viewerPeak ?? 0)}
          </Text>
        </>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    gap: 4,
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 6,
    backgroundColor: colors.live,
  },
  dim: { opacity: 0.7 },
  text: { color: "#fff", fontWeight: "800", fontSize: 11, letterSpacing: 0.3 },
});
