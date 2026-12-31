import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconBackButton } from "@/components/ui/IconBackButton";
import { api, mediaUrl } from "@/src/api";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import { useSession } from "@/src/session";
import { isTeamShop, ROLE_HINTS, ROLE_LABELS, type ShopRole, type ShopTeamAccess } from "@/src/shop-roles";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type Invitation = {
  id: string;
  shop: { id: string; name: string; slug: string; logoUrl?: string | null };
  role: ShopRole;
  invitedBy: string | null;
  invitedAt: string;
};

export const TEAM_INVITATIONS_KEY = ["team-invitations"] as const;

function useInvitations() {
  const token = useSession((state) => state.token);
  return useQuery({
    queryKey: [...TEAM_INVITATIONS_KEY, token ?? "guest"],
    enabled: Boolean(token),
    queryFn: async () => (await api<{ invitations?: Invitation[] }>("/api/team-invitations")).invitations ?? [],
  });
}

/**
 * Boutiques où le compte est équipier et invitations en attente : de quoi
 * montrer l'entrée « Équipes » à un compte qui n'a pas de boutique à lui.
 * Même requête (et même clé) que l'écran Produits.
 */
export function useTeamPresence() {
  const token = useSession((state) => state.token);
  const invitesQ = useInvitations();
  const shopsQ = useQuery({
    queryKey: ["seller-shops", token ?? "guest", "team"],
    enabled: Boolean(token),
    queryFn: () =>
      api<{ shops?: ({ id: string } & ShopTeamAccess)[]; isPlatformOwner?: boolean }>("/api/shops?mine=1&team=1"),
  });
  return {
    invitations: invitesQ.data?.length ?? 0,
    teamShops: (shopsQ.data?.shops ?? []).filter(isTeamShop).length,
  };
}

/**
 * Invitations à rejoindre l'équipe d'une boutique : accepter ou refuser.
 * Rien n'est affiché quand il n'y en a pas (sauf `emptyText`).
 */
export function TeamInvitationsList({ emptyText }: { emptyText?: string }) {
  const c = useColors();
  const queryClient = useQueryClient();
  const invitesQ = useInvitations();
  const [busy, setBusy] = useState<string | null>(null);
  const invitations = invitesQ.data ?? [];

  async function answer(invite: Invitation, accept: boolean) {
    if (!accept) {
      const sure = await askConfirm({
        title: "Refuser l’invitation ?",
        message: `Tu ne rejoindras pas l’équipe de ${invite.shop.name}.`,
        confirmLabel: "Refuser",
        destructive: true,
      });
      if (!sure) return;
    }
    setBusy(invite.id);
    try {
      await api(`/api/team-invitations/${invite.id}`, {
        method: "POST",
        body: JSON.stringify({ action: accept ? "accept" : "decline" }),
      });
      showToast(accept ? `Tu fais partie de l’équipe de ${invite.shop.name}` : "Invitation refusée", "success");
      await queryClient.invalidateQueries({ queryKey: TEAM_INVITATIONS_KEY });
      // La boutique apparaît dans « Mes boutiques », Produits et Commandes.
      void queryClient.invalidateQueries({ queryKey: ["seller-shops-page"] });
      void queryClient.invalidateQueries({ queryKey: ["seller-shops"] });
      void queryClient.invalidateQueries({ queryKey: ["my-shops"] });
    } catch (cause) {
      showToast(friendlyError(cause, "Réponse impossible"), "error");
      void queryClient.invalidateQueries({ queryKey: TEAM_INVITATIONS_KEY });
    } finally {
      setBusy(null);
    }
  }

  if (invitesQ.isLoading) return emptyText ? <ActivityIndicator color={c.primary} /> : null;
  if (!invitations.length) {
    return emptyText ? <Text style={[styles.empty, { color: c.textMuted }]}>{emptyText}</Text> : null;
  }

  return (
    <View style={{ gap: 8 }}>
      {invitations.map((invite) => {
        const logo = mediaUrl(invite.shop.logoUrl ?? null);
        return (
          <View key={invite.id} style={[styles.card, { backgroundColor: c.card, borderColor: "#f5a524" }]}>
            <View style={styles.row}>
              {logo ? (
                <Image source={{ uri: logo }} style={styles.logo} contentFit="cover" />
              ) : (
                <View style={[styles.logo, styles.initial, { backgroundColor: c.primary }]}>
                  <Ionicons name="people-outline" size={20} color={c.primaryForeground} />
                </View>
              )}
              <View style={styles.texts}>
                <Text style={[styles.name, { color: c.text }]}>Rejoindre {invite.shop.name}</Text>
                <Text style={[styles.sub, { color: c.textMuted }]}>
                  {invite.invitedBy ? `${invite.invitedBy} te propose : ` : "Rôle proposé : "}
                  {ROLE_LABELS[invite.role]}
                </Text>
                <Text style={[styles.sub, { color: c.textMuted }]}>{ROLE_HINTS[invite.role]}</Text>
              </View>
            </View>
            <View style={[styles.actions, { borderTopColor: HAIRLINE }]}>
              <Pressable
                onPress={() => void answer(invite, false)}
                disabled={busy != null}
                style={[styles.button, { borderColor: c.fieldBorder, borderWidth: 1 }]}
                accessibilityRole="button"
              >
                <Text style={[styles.buttonText, { color: c.text }]}>Refuser</Text>
              </Pressable>
              <Pressable
                onPress={() => void answer(invite, true)}
                disabled={busy != null}
                style={[styles.button, { backgroundColor: c.primary }]}
                accessibilityRole="button"
                accessibilityState={{ busy: busy === invite.id }}
              >
                {busy === invite.id ? (
                  <ActivityIndicator color={c.primaryForeground} />
                ) : (
                  <Text style={[styles.buttonText, { color: c.primaryForeground }]}>Accepter</Text>
                )}
              </Pressable>
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** Écran ouvert depuis la notification d'invitation. */
export function TeamInvitationsScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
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
      <Text style={[styles.title, { color: c.text }]}>Invitations d’équipe</Text>
      <TeamInvitationsList emptyText="Aucune invitation en attente." />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 24, fontWeight: "800" },
  empty: { textAlign: "center", paddingVertical: 24 },
  card: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  logo: { width: 42, height: 42, borderRadius: 12 },
  initial: { alignItems: "center", justifyContent: "center" },
  texts: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 15, fontWeight: "800" },
  sub: { fontSize: 12, lineHeight: 17 },
  actions: { flexDirection: "row", gap: 8, padding: 12, borderTopWidth: 1 },
  button: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  buttonText: { fontSize: 14, fontWeight: "800" },
});
