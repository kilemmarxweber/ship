import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ActionSheet } from "@/components/ui/ActionSheet";
import { FormInput } from "@/components/ui/FormInput";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { PhoneField } from "@/components/ui/PhoneField";
import { api } from "@/src/api";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import { useSession } from "@/src/session";
import {
  assignableRoles,
  ROLE_HINTS,
  ROLE_LABELS,
  type ShopActorRole,
  type ShopRole,
} from "@/src/shop-roles";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type Member = {
  id: string;
  userId: string;
  name: string;
  contact: string | null;
  role: ShopRole;
  status: "INVITED" | "ACTIVE";
  invitedAt: string;
  isMe?: boolean;
  canEdit: boolean;
};

type TeamEvent = {
  id: string;
  action: string;
  role: ShopRole | null;
  previousRole: ShopRole | null;
  actor: string | null;
  target: string | null;
  createdAt: string;
};

type Team = {
  shop: { id: string; name: string; slug: string };
  myRole: ShopActorRole;
  owner: { id: string; name: string } | null;
  members: Member[];
  events: TeamEvent[];
};

const ORANGE = "#f5a524";

function eventText(event: TeamEvent) {
  const who = event.target ?? "Un compte";
  const by = event.actor ?? "Quelqu’un";
  const role = event.role ? ROLE_LABELS[event.role] : "";
  switch (event.action) {
    case "INVITED":
      return `${by} a invité ${who} · ${role}`;
    case "ACCEPTED":
      return `${who} a rejoint l’équipe · ${role}`;
    case "DECLINED":
      return `${who} a refusé l’invitation`;
    case "ROLE_CHANGED":
      return `${by} : ${who} passe de « ${event.previousRole ? ROLE_LABELS[event.previousRole] : "?"} » à « ${role} »`;
    case "CANCELLED":
      return `${by} a annulé l’invitation de ${who}`;
    case "REMOVED":
      return `${by} a retiré ${who} de l’équipe`;
    case "LEFT":
      return `${who} a quitté l’équipe`;
    default:
      return `${who} · ${event.action}`;
  }
}

function when(iso: string) {
  const date = new Date(iso);
  return `${date.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} · ${date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
}

/**
 * Équipe d'une boutique : inviter un compte (téléphone ou e-mail) avec un rôle,
 * changer un rôle, retirer, et le journal des changements. Propriétaire et
 * administrateurs seulement : le serveur refuse les autres.
 */
export function ShopTeamScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((state) => state.token);
  const queryClient = useQueryClient();
  const { shopId } = useLocalSearchParams<{ shopId?: string }>();
  const queryKey = ["shop-team", shopId ?? ""];
  const teamQ = useQuery({
    queryKey,
    enabled: Boolean(token && shopId),
    queryFn: () => api<Team>(`/api/shops/${encodeURIComponent(shopId ?? "")}/team`),
  });
  const team = teamQ.data;
  const roles = assignableRoles(team?.myRole);

  const [byEmail, setByEmail] = useState(false);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ShopRole | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<Member | null>(null);
  const [allEvents, setAllEvents] = useState(false);

  const contact = byEmail ? email.trim() : phone;
  const canInvite = Boolean(contact && role) && busy == null;

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey });
  }

  async function invite() {
    if (!team || !role || !contact) return;
    setBusy("invite");
    try {
      const res = await api<{ member: { name: string } }>(`/api/shops/${team.shop.slug}/team`, {
        method: "POST",
        body: JSON.stringify({ contact, role }),
      });
      showToast(`Invitation envoyée à ${res.member.name}`, "success");
      setPhone("");
      setEmail("");
      setRole(null);
      await refresh();
    } catch (cause) {
      showToast(friendlyError(cause, "Invitation impossible"), "error");
    } finally {
      setBusy(null);
    }
  }

  async function changeRole(member: Member, next: ShopRole) {
    setEditing(null);
    if (!team || next === member.role) return;
    setBusy(member.id);
    try {
      await api(`/api/shops/${team.shop.slug}/team/${member.id}`, {
        method: "PATCH",
        body: JSON.stringify({ role: next }),
      });
      showToast(`${member.name} : ${ROLE_LABELS[next]}`, "success");
      await refresh();
    } catch (cause) {
      showToast(friendlyError(cause, "Rôle non modifié"), "error");
    } finally {
      setBusy(null);
    }
  }

  async function remove(member: Member) {
    if (!team) return;
    const invited = member.status === "INVITED";
    const sure = await askConfirm({
      title: member.isMe ? "Quitter l’équipe ?" : invited ? "Annuler l’invitation ?" : `Retirer ${member.name} ?`,
      message: member.isMe
        ? `Tu n’auras plus accès à ${team.shop.name}.`
        : invited
          ? `${member.name} ne pourra plus l’accepter.`
          : `${member.name} n’aura plus accès à ${team.shop.name}. Ses actions passées restent au journal.`,
      confirmLabel: member.isMe ? "Quitter" : invited ? "Annuler l’invitation" : "Retirer",
      destructive: true,
    });
    if (!sure) return;
    setBusy(member.id);
    try {
      await api(`/api/shops/${team.shop.slug}/team/${member.isMe ? "me" : member.id}`, { method: "DELETE" });
      showToast(member.isMe ? "Tu as quitté l’équipe" : invited ? "Invitation annulée" : "Retiré de l’équipe", "success");
      void queryClient.invalidateQueries({ queryKey: ["seller-shops-page"] });
      if (member.isMe) {
        router.back();
        return;
      }
      await refresh();
    } catch (cause) {
      showToast(friendlyError(cause, "Retrait impossible"), "error");
    } finally {
      setBusy(null);
    }
  }

  const events = team?.events ?? [];
  const shownEvents = allEvents ? events : events.slice(0, 6);

  return (
    <View style={[styles.wrap, { backgroundColor: c.background }]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingTop: insets.top + 12,
            paddingBottom: insets.bottom + 32,
            paddingHorizontal: 16,
            gap: 12,
          }}
          keyboardShouldPersistTaps="handled"
        >
          <IconBackButton color={c.text} />
          <View>
            <Text style={[styles.title, { color: c.text }]}>Équipe</Text>
            {team ? (
              <Text style={[styles.lead, { color: c.textMuted }]}>
                {team.shop.name} · toi : {ROLE_LABELS[team.myRole]}
              </Text>
            ) : null}
          </View>

          {teamQ.isLoading ? (
            <ActivityIndicator color={c.primary} />
          ) : teamQ.isError || !team ? (
            <Text style={[styles.empty, { color: c.textMuted }]}>
              {teamQ.error ? friendlyError(teamQ.error, "Équipe indisponible") : "Boutique introuvable"}
            </Text>
          ) : (
            <>
              <View style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
                <View style={styles.row}>
                  <Ionicons name="key-outline" size={18} color={c.primary} />
                  <View style={styles.texts}>
                    <Text style={[styles.name, { color: c.text }]}>{team.owner?.name ?? "Propriétaire"}</Text>
                    <Text style={[styles.sub, { color: c.textMuted }]}>
                      Propriétaire : seul à gérer l’argent, les réglages, ShipDeal et les expéditions.
                    </Text>
                  </View>
                </View>

                {team.members.map((member) => (
                  <View key={member.id} style={[styles.row, styles.split, { borderTopColor: HAIRLINE }]}>
                    <Ionicons
                      name={member.status === "INVITED" ? "hourglass-outline" : "person-outline"}
                      size={18}
                      color={member.status === "INVITED" ? ORANGE : c.textMuted}
                    />
                    <View style={styles.texts}>
                      <Text style={[styles.name, { color: c.text }]}>
                        {member.name}
                        {member.isMe ? " (toi)" : ""}
                      </Text>
                      <Text style={[styles.sub, { color: c.textMuted }]}>
                        {[ROLE_LABELS[member.role], member.contact].filter(Boolean).join(" · ")}
                      </Text>
                      {member.status === "INVITED" ? (
                        <Text style={[styles.sub, { color: ORANGE }]}>Invitation en attente de réponse</Text>
                      ) : null}
                      {member.canEdit || member.isMe ? (
                        <View style={styles.buttons}>
                          {member.canEdit && member.status === "ACTIVE" ? (
                            <Pressable
                              onPress={() => setEditing(member)}
                              disabled={busy != null}
                              style={[styles.small, { borderColor: c.fieldBorder }]}
                              accessibilityRole="button"
                            >
                              <Text style={[styles.smallText, { color: c.text }]}>Changer le rôle</Text>
                            </Pressable>
                          ) : null}
                          <Pressable
                            onPress={() => void remove(member)}
                            disabled={busy != null}
                            style={[styles.small, { borderColor: c.fieldBorder }]}
                            accessibilityRole="button"
                          >
                            <Text style={[styles.smallText, { color: "#FF453A" }]}>
                              {member.isMe ? "Quitter" : member.status === "INVITED" ? "Annuler l’invitation" : "Retirer"}
                            </Text>
                          </Pressable>
                          {busy === member.id ? <ActivityIndicator color={c.primary} /> : null}
                        </View>
                      ) : null}
                    </View>
                  </View>
                ))}
                {team.members.length === 0 ? (
                  <Text style={[styles.sub, styles.split, styles.pad, { color: c.textMuted, borderTopColor: HAIRLINE }]}>
                    Personne d’autre pour l’instant. Invite quelqu’un pour t’aider à gérer la boutique.
                  </Text>
                ) : null}
              </View>

              {roles.length ? (
                <View style={[styles.card, styles.pad, { backgroundColor: c.card, borderColor: HAIRLINE, gap: 10 }]}>
                  <Text style={[styles.section, { color: c.text }]}>Inviter quelqu’un</Text>
                  <Text style={[styles.sub, { color: c.textMuted }]}>
                    La personne doit déjà avoir un compte Kuetu Shop. Elle n’a aucun accès tant qu’elle n’a pas accepté.
                  </Text>
                  <View style={styles.tabs}>
                    {(
                      [
                        [false, "Téléphone"],
                        [true, "E-mail"],
                      ] as const
                    ).map(([value, label]) => {
                      const on = byEmail === value;
                      return (
                        <Pressable
                          key={label}
                          onPress={() => setByEmail(value)}
                          style={[styles.chip, { backgroundColor: on ? c.primary : "rgba(127,127,140,0.14)" }]}
                          accessibilityRole="button"
                          accessibilityState={{ selected: on }}
                        >
                          <Text style={{ color: on ? c.primaryForeground : c.textMuted, fontWeight: "700", fontSize: 12 }}>
                            {label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  {byEmail ? (
                    <FormInput
                      label="E-mail du compte"
                      value={email}
                      onChangeText={setEmail}
                      placeholder="nom@exemple.com"
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                  ) : (
                    <PhoneField value={phone} onChange={setPhone} placeholder="Numéro du compte" palette={c} />
                  )}

                  <Text style={[styles.label, { color: c.textMuted }]}>Rôle</Text>
                  {roles.map((item) => {
                    const on = role === item;
                    return (
                      <Pressable
                        key={item}
                        onPress={() => setRole(item)}
                        style={[styles.choice, { borderColor: on ? c.primary : c.fieldBorder }]}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                      >
                        <Ionicons
                          name={on ? "radio-button-on" : "radio-button-off"}
                          size={20}
                          color={on ? c.primary : c.textMuted}
                        />
                        <View style={styles.texts}>
                          <Text style={[styles.name, { color: c.text }]}>{ROLE_LABELS[item]}</Text>
                          <Text style={[styles.sub, { color: c.textMuted }]}>{ROLE_HINTS[item]}</Text>
                        </View>
                      </Pressable>
                    );
                  })}

                  <Pressable
                    onPress={() => void invite()}
                    disabled={!canInvite}
                    style={[styles.primary, { backgroundColor: c.primary, opacity: canInvite ? 1 : 0.5 }]}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !canInvite, busy: busy === "invite" }}
                  >
                    {busy === "invite" ? (
                      <ActivityIndicator color={c.primaryForeground} />
                    ) : (
                      <Text style={[styles.primaryText, { color: c.primaryForeground }]}>Envoyer l’invitation</Text>
                    )}
                  </Pressable>
                </View>
              ) : null}

              {events.length ? (
                <View style={[styles.card, styles.pad, { backgroundColor: c.card, borderColor: HAIRLINE, gap: 8 }]}>
                  <Text style={[styles.section, { color: c.text }]}>Journal</Text>
                  {shownEvents.map((event) => (
                    <View key={event.id} style={{ gap: 1 }}>
                      <Text style={[styles.sub, { color: c.text }]}>{eventText(event)}</Text>
                      <Text style={[styles.tiny, { color: c.textMuted }]}>{when(event.createdAt)}</Text>
                    </View>
                  ))}
                  {events.length > shownEvents.length ? (
                    <Pressable onPress={() => setAllEvents(true)} accessibilityRole="button">
                      <Text style={[styles.smallText, { color: c.primary }]}>Voir tout ({events.length})</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <ActionSheet
        open={editing != null}
        title={editing ? `Rôle de ${editing.name}` : undefined}
        options={roles.map((item) => ({
          key: item,
          label: ROLE_LABELS[item],
          icon: "person-outline" as const,
          selected: editing?.role === item,
        }))}
        onSelect={(next) => editing && void changeRole(editing, next)}
        onClose={() => setEditing(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  title: { fontSize: 24, fontWeight: "800" },
  lead: { fontSize: 13, marginTop: 2 },
  empty: { textAlign: "center", paddingVertical: 24 },
  card: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  pad: { padding: 14 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  split: { borderTopWidth: 1 },
  texts: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 14, fontWeight: "700" },
  sub: { fontSize: 12, lineHeight: 17 },
  tiny: { fontSize: 11 },
  section: { fontSize: 16, fontWeight: "800" },
  label: { fontSize: 12, fontWeight: "700" },
  buttons: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 6 },
  small: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, minHeight: 34, justifyContent: "center" },
  smallText: { fontSize: 12, fontWeight: "700" },
  tabs: { flexDirection: "row", gap: 8 },
  chip: { borderRadius: 999, paddingHorizontal: 14, minHeight: 34, justifyContent: "center" },
  choice: { flexDirection: "row", alignItems: "flex-start", gap: 10, borderWidth: 1, borderRadius: 12, padding: 10 },
  primary: { minHeight: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", marginTop: 4 },
  primaryText: { fontSize: 15, fontWeight: "800" },
});
