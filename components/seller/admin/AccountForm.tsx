import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { isTeam, type Account, type AdminActions } from "@/components/seller/admin/shared";
import { DrawerActions } from "@/components/ui/Drawer";
import { PhoneField } from "@/components/ui/PhoneField";
import { api } from "@/src/api";
import { isValidContactPhone } from "@/src/phone";
import { useColors } from "@/src/use-colors";

const ROLES = [
  ["member", "Membre"],
  ["admin", "Admin"],
] as const;

/** Nom, contact et rôle d'un compte. N'envoie que ce qui a changé. */
export function AccountForm({ account, actions }: { account: Account; actions: AdminActions }) {
  const c = useColors();
  const initial = {
    name: account.name,
    email: account.email,
    phone: account.phone ?? "",
    role: account.role ?? "member",
  };
  const [draft, setDraft] = useState(initial);
  const [sent, setSent] = useState(false);
  const [saving, setSaving] = useState(false);

  const name = draft.name.trim();
  const email = draft.email.trim();
  const phone = draft.phone.trim();
  const profile = {
    ...(name !== initial.name ? { name } : {}),
    ...(email !== initial.email ? { email } : {}),
    ...(phone !== initial.phone ? { phone: phone || null } : {}),
  };
  const profileDirty = Object.keys(profile).length > 0;
  const roleDirty = draft.role !== initial.role;
  const nameBad = name.length < 2;
  const emailBad = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const phoneBad = "phone" in profile && phone !== "" && !isValidContactPhone(phone);
  const team = isTeam(account);
  const roleOpen = actions.canManageRoles && Boolean(account.memberId) && account.role !== "owner";

  async function save() {
    setSent(true);
    if (nameBad || emailBad || phoneBad) return;
    setSaving(true);
    await actions.send(async () => {
      if (profileDirty) {
        await api(`/api/admin/users/${account.id}`, {
          method: "PATCH",
          body: JSON.stringify({ action: "update", ...profile }),
        });
      }
      if (roleDirty) {
        await api("/api/org/members", {
          method: "PATCH",
          body: JSON.stringify({ memberId: account.memberId, role: draft.role }),
        });
      }
    }, "Compte mis à jour");
    setSaving(false);
  }

  const label = (text: string) => <Text style={[styles.label, { color: c.text }]}>{text}</Text>;
  const error = (bad: boolean, text: string) =>
    sent && bad ? <Text style={styles.error}>{text}</Text> : null;
  const input = (bad: boolean) => [styles.input, { color: c.text }, sent && bad && styles.inputError];

  return (
    <>
      {team ? (
        <Text style={[styles.note, { color: c.textMuted }]}>
          Compte de l’équipe Kwetu Shop : son nom et son contact ne se modifient pas ici.
        </Text>
      ) : (
        <>
          <View style={styles.cell}>
            {label("Nom")}
            <TextInput
              value={draft.name}
              onChangeText={(next) => setDraft((prev) => ({ ...prev, name: next }))}
              maxLength={120}
              style={input(nameBad)}
              accessibilityLabel="Nom du compte"
            />
            {error(nameBad, "Au moins 2 lettres")}
          </View>
          <View style={styles.cell}>
            {label("E-mail")}
            <TextInput
              value={draft.email}
              onChangeText={(next) => setDraft((prev) => ({ ...prev, email: next }))}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={160}
              style={input(emailBad)}
              accessibilityLabel="E-mail du compte"
            />
            {error(emailBad, "E-mail invalide")}
          </View>
          <View style={styles.cell}>
            {label("Téléphone")}
            <PhoneField
              value={draft.phone}
              onChange={(next) => setDraft((prev) => ({ ...prev, phone: next }))}
              palette={c}
            />
            {error(phoneBad, "Numéro incomplet")}
          </View>
        </>
      )}
      {roleOpen ? (
        <View style={styles.cell}>
          {label("Rôle")}
          <View style={styles.roles}>
            {ROLES.map(([role, text]) => {
              const on = draft.role === role;
              return (
                <Pressable
                  key={role}
                  onPress={() => setDraft((prev) => ({ ...prev, role }))}
                  style={[styles.role, on && { backgroundColor: c.primary }]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                >
                  <Text style={[styles.roleText, { color: on ? c.primaryForeground : c.text }]}>{text}</Text>
                </Pressable>
              );
            })}
          </View>
          {draft.role === "admin" ? (
            <Text style={[styles.note, { color: c.textMuted }]}>
              Un admin voit et gère toutes les boutiques et tous les comptes.
            </Text>
          ) : null}
        </View>
      ) : null}
      {!team || roleOpen ? (
        <DrawerActions
          dirty={profileDirty || roleDirty}
          saving={saving}
          blocked={actions.busy}
          label="Enregistrer le compte"
          onCancel={() => {
            setDraft(initial);
            setSent(false);
          }}
          onSave={() => void save()}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  cell: { gap: 6 },
  label: { fontSize: 13, fontWeight: "700" },
  note: { fontSize: 12, lineHeight: 17 },
  input: {
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 15,
    borderWidth: 1,
    borderColor: "transparent",
    backgroundColor: "rgba(127,127,140,0.12)",
  },
  inputError: { borderColor: "#FF453A" },
  error: { color: "#FF453A", fontSize: 12 },
  roles: { flexDirection: "row", gap: 8 },
  role: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(127,127,140,0.12)",
  },
  roleText: { fontSize: 14, fontWeight: "800" },
});
