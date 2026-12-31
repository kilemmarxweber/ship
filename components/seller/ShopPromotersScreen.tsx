import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconBackButton } from "@/components/ui/IconBackButton";
import { api, mediaUrl } from "@/src/api";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import { useSession } from "@/src/session";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type Promoter = {
  id: string;
  status: "PENDING" | "ACCEPTED";
  createdAt: string;
  decidedAt: string | null;
  user: { id: string; name: string; image: string | null };
};

type Data = {
  shop: { id: string; name: string; slug: string };
  promoters: Promoter[];
};

type Decision = "ACCEPTED" | "REFUSED" | "REVOKED";

const DONE: Record<Decision, string> = {
  ACCEPTED: "peut présenter ton Business en live",
  REFUSED: "demande refusée",
  REVOKED: "ne présente plus ton Business",
};

/**
 * ShopCreator : promoteurs qui demandent à présenter le Business en live.
 * Accepter, refuser, ou retirer un accord (ses lives en cours s'arrêtent).
 * Droit « promo.manage » : le serveur refuse les autres. Même écran que le site.
 */
export function ShopPromotersScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((state) => state.token);
  const queryClient = useQueryClient();
  const { shopId } = useLocalSearchParams<{ shopId?: string }>();
  const queryKey = ["shop-promoters", shopId ?? "", token ?? ""];
  const query = useQuery({
    queryKey,
    enabled: Boolean(token && shopId),
    staleTime: 0,
    queryFn: () =>
      api<Data>(`/api/shops/${encodeURIComponent(shopId ?? "")}/promoters`),
  });
  const data = query.data;
  const [busy, setBusy] = useState<string | null>(null);

  async function decide(row: Promoter, decision: Decision) {
    if (!data || busy) return;
    if (decision === "REVOKED") {
      const sure = await askConfirm({
        title: `Retirer l’accord de ${row.user.name} ?`,
        message:
          "Ses lives en cours pour ton Business s’arrêtent. Ses liens de produits restent valables.",
        confirmLabel: "Retirer",
        destructive: true,
      });
      if (!sure) return;
    }
    setBusy(row.id);
    try {
      await api(`/api/shops/${data.shop.slug}/promoters/${row.id}`, {
        method: "PATCH",
        body: JSON.stringify({ decision }),
      });
      showToast(`${row.user.name} : ${DONE[decision]}`, "success");
      await queryClient.invalidateQueries({ queryKey });
    } catch (cause) {
      showToast(friendlyError(cause, "Réponse non enregistrée"), "error");
      await queryClient.invalidateQueries({ queryKey });
    } finally {
      setBusy(null);
    }
  }

  const pending = data?.promoters.filter((row) => row.status === "PENDING") ?? [];
  const accepted = data?.promoters.filter((row) => row.status === "ACCEPTED") ?? [];

  function rowView(row: Promoter, index: number) {
    const photo = row.user.image ? mediaUrl(row.user.image) : null;
    const waiting = row.status === "PENDING";
    return (
      <View
        key={row.id}
        style={[styles.row, index > 0 && [styles.split, { borderTopColor: HAIRLINE }]]}
      >
        {photo ? (
          <Image source={{ uri: photo }} style={styles.avatar} contentFit="cover" />
        ) : (
          <View style={[styles.avatar, styles.center, { backgroundColor: c.fieldBg }]}>
            <Ionicons name="person-outline" size={18} color={c.textMuted} />
          </View>
        )}
        <View style={styles.texts}>
          <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
            {row.user.name}
          </Text>
          <Text style={[styles.sub, { color: c.textMuted }]}>
            {waiting
              ? "Demande à présenter tes produits en live"
              : "Présente tes produits en live"}
          </Text>
          <View style={styles.buttons}>
            {waiting ? (
              <>
                <Pressable
                  onPress={() => void decide(row, "ACCEPTED")}
                  disabled={busy !== null}
                  accessibilityRole="button"
                  accessibilityLabel={`Accepter ${row.user.name}`}
                  style={[styles.small, { backgroundColor: c.primary, borderColor: c.primary }]}
                >
                  <Text style={[styles.smallText, { color: c.primaryForeground }]}>Accepter</Text>
                </Pressable>
                <Pressable
                  onPress={() => void decide(row, "REFUSED")}
                  disabled={busy !== null}
                  accessibilityRole="button"
                  accessibilityLabel={`Refuser ${row.user.name}`}
                  style={[styles.small, { borderColor: c.cardBorder }]}
                >
                  <Text style={[styles.smallText, { color: c.text }]}>Refuser</Text>
                </Pressable>
              </>
            ) : (
              <Pressable
                onPress={() => void decide(row, "REVOKED")}
                disabled={busy !== null}
                accessibilityRole="button"
                accessibilityLabel={`Retirer l’accord de ${row.user.name}`}
                style={[styles.small, { borderColor: c.cardBorder }]}
              >
                <Text style={[styles.smallText, { color: "#FF453A" }]}>Retirer l’accord</Text>
              </Pressable>
            )}
            {busy === row.id ? <ActivityIndicator size="small" color={c.primary} /> : null}
          </View>
        </View>
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{
        paddingTop: insets.top + 12,
        paddingBottom: insets.bottom + 32,
        paddingHorizontal: 16,
        gap: 12,
      }}
    >
      <IconBackButton color={c.text} />
      <View>
        <Text style={[styles.title, { color: c.text }]}>Promoteurs en live</Text>
        <Text style={[styles.lead, { color: c.textMuted }]}>
          {data ? `${data.shop.name} · ` : ""}
          Un promoteur accepté peut présenter tes produits à commission dans son
          live. Il touche la commission que tu as fixée, à la remise du colis.
        </Text>
      </View>

      {query.isLoading ? (
        <ActivityIndicator color={c.primary} />
      ) : query.isError || !data ? (
        <Text style={[styles.empty, { color: c.textMuted }]}>
          {query.error ? friendlyError(query.error, "Promoteurs indisponibles") : "Business introuvable"}
        </Text>
      ) : (
        <>
          <Text style={[styles.section, { color: c.text }]}>
            Demandes{pending.length ? ` (${pending.length})` : ""}
          </Text>
          {pending.length ? (
            <View style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
              {pending.map(rowView)}
            </View>
          ) : (
            <Text style={[styles.sub, { color: c.textMuted }]}>Aucune demande en attente.</Text>
          )}
          <Text style={[styles.section, { color: c.text }]}>Acceptés</Text>
          {accepted.length ? (
            <View style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
              {accepted.map(rowView)}
            </View>
          ) : (
            <Text style={[styles.sub, { color: c.textMuted }]}>
              Personne pour l’instant. Les liens de produits partagés, eux, ne demandent pas d’accord.
            </Text>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 24, fontWeight: "800" },
  lead: { fontSize: 13, lineHeight: 18, marginTop: 2 },
  empty: { textAlign: "center", paddingVertical: 24 },
  section: { fontSize: 16, fontWeight: "800", marginTop: 4 },
  card: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  split: { borderTopWidth: 1 },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  center: { alignItems: "center", justifyContent: "center" },
  texts: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 14, fontWeight: "700" },
  sub: { fontSize: 12, lineHeight: 17 },
  buttons: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    marginTop: 6,
  },
  small: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 36,
    justifyContent: "center",
  },
  smallText: { fontSize: 13, fontWeight: "700" },
});
