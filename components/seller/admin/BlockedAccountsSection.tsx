/** Déblocage à la demande du support après trop d'essais (code PIN ou connexion). */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from "react-native";

import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { SearchField } from "@/components/ui/SearchField";
import { ShipButton } from "@/components/ui/ShipButton";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { pinDate } from "@/src/wallet-pin";

type Account = {
  userId: string;
  name: string;
  phone: string | null;
  email: string | null;
  accountSince: string;
  loginLockedUntil: string | null;
  pin: { disabled: boolean; lockedUntil: string | null; frozen: boolean; newPinAt: string | null } | null;
  self: boolean;
};
type Action = "pin" | "login" | "activate_pin";

const ENDPOINT = "/api/admin/security/unblock";
const KEY = "admin-unblock";
const LABELS: Record<Action, string> = {
  pin: "Débloquer le code PIN",
  login: "Débloquer la connexion",
  activate_pin: "Activer le nouveau code",
};

function pinLine({ pin }: Account) {
  if (!pin) return "Code PIN : aucun";
  const state = pin.disabled
    ? "désactivé après trop d'essais"
    : pin.lockedUntil
      ? `bloqué jusqu'au ${pinDate(pin.lockedUntil)}`
      : "pas bloqué";
  const next = pin.newPinAt ? ` · nouveau code actif le ${pinDate(pin.newPinAt)}` : "";
  return `Code PIN : ${state}${next}${pin.frozen ? " · portefeuille gelé par son titulaire" : ""}`;
}

export function BlockedAccountsSection() {
  const c = useColors();
  const token = useSession((state) => state.token);
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const [searched, setSearched] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [asked, setAsked] = useState<{ account: Account; action: Action } | null>(null);
  const [busy, setBusy] = useState(false);

  const list = useQuery({
    queryKey: [KEY, token ?? "guest", "list"],
    queryFn: () => api<{ blocked?: Account[] }>(ENDPOINT),
    retry: false,
  });
  const search = useQuery({
    queryKey: [KEY, token ?? "guest", "search", searched],
    enabled: searched !== "",
    queryFn: () => api<{ account?: Account }>(`${ENDPOINT}?q=${encodeURIComponent(searched)}`),
    retry: false,
  });
  const found = searched && !search.isError ? (search.data?.account ?? null) : null;
  const blocked = (list.data?.blocked ?? []).filter((row) => row.userId !== found?.userId);

  function lookUp() {
    const value = query.trim();
    if (!value) return setSearched("");
    if (value === searched) void search.refetch();
    else setSearched(value);
  }

  function ask(account: Account, action: Action) {
    if ((reasons[account.userId]?.trim().length ?? 0) < 3) {
      showToast("Note d'abord comment tu as vérifié (motif)", "error");
      return;
    }
    setAsked({ account, action });
  }

  async function run() {
    if (!asked) return;
    const { account, action } = asked;
    setBusy(true);
    try {
      await api(ENDPOINT, {
        method: "POST",
        body: JSON.stringify({ action, userId: account.userId, reason: reasons[account.userId]?.trim() }),
      });
      showToast("C'est fait, le titulaire est prévenu", "success");
      setReasons((all) => ({ ...all, [account.userId]: "" }));
    } catch (cause) {
      showToast(friendlyError(cause, "Déblocage impossible"), "error");
    } finally {
      // La liste et la fiche trouvée relisent l'état réel.
      await queryClient.invalidateQueries({ queryKey: [KEY] });
      setBusy(false);
      setAsked(null);
    }
  }

  const text = [styles.text, { color: c.textMuted }];
  const line = [styles.text, { color: c.text }];

  function card(account: Account) {
    const actions: Action[] = [
      ...(account.pin?.disabled || account.pin?.lockedUntil ? (["pin"] as const) : []),
      ...(account.loginLockedUntil ? (["login"] as const) : []),
      ...(account.pin?.newPinAt ? (["activate_pin"] as const) : []),
    ];
    return (
      <View key={account.userId} style={[styles.card, { backgroundColor: c.card }]}>
        <Text style={[styles.name, { color: c.text }]}>{account.name}</Text>
        <Text selectable style={text}>
          {[account.phone, account.email].filter(Boolean).join(" · ") || "aucune coordonnée"} · compte ouvert le{" "}
          {new Date(account.accountSince).toLocaleDateString("fr-FR")}
        </Text>
        <Text style={line}>{pinLine(account)}</Text>
        <Text style={line}>
          Connexion :{" "}
          {account.loginLockedUntil ? `bloquée jusqu'au ${pinDate(account.loginLockedUntil)}` : "pas bloquée"}
        </Text>
        {!actions.length ? (
          <Text style={text}>Rien à débloquer sur ce compte.</Text>
        ) : account.self ? (
          <Text style={text}>C'est ton compte : un autre admin doit le débloquer.</Text>
        ) : (
          <View style={styles.actions}>
            <TextInput
              accessibilityLabel={`Motif pour ${account.name}`}
              placeholder="Motif : comment as-tu vérifié ?"
              placeholderTextColor={c.textMuted}
              maxLength={280}
              value={reasons[account.userId] ?? ""}
              onChangeText={(value) => setReasons((all) => ({ ...all, [account.userId]: value }))}
              style={[styles.input, { color: c.text, backgroundColor: c.fieldBg, borderColor: c.fieldBorder }]}
            />
            {actions.map((action) => (
              <ShipButton key={action} label={LABELS[action]} disabled={busy} onPress={() => ask(account, action)} />
            ))}
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={styles.section}>
      <Text style={[styles.name, { color: c.text }]}>Comptes bloqués</Text>
      <Text style={text}>
        Trop d'essais de code PIN ou de mot de passe. Appelle le numéro du compte avant de débloquer.
      </Text>
      <SearchField value={query} onChangeText={setQuery} onSubmitEditing={lookUp} placeholder="Numéro ou e-mail" />
      <ShipButton label="Chercher" variant="ghost" busy={search.isFetching} onPress={lookUp} />
      {search.isError && searched ? <Text style={line}>{friendlyError(search.error, "Recherche impossible")}</Text> : null}
      {found ? card(found) : null}

      {list.isPending ? (
        <ActivityIndicator color={c.text} />
      ) : list.isError ? (
        <>
          <Text style={text}>{friendlyError(list.error, "Impossible de charger pour le moment")}</Text>
          <ShipButton label="Réessayer" variant="ghost" onPress={() => void list.refetch()} />
        </>
      ) : (list.data?.blocked?.length ?? 0) === 0 ? (
        <Text style={text}>Aucun code PIN bloqué.</Text>
      ) : (
        blocked.map(card)
      )}

      <ConfirmDialog
        open={asked !== null}
        title={asked ? `${LABELS[asked.action]} ?` : ""}
        message={`As-tu joint ${asked?.account.name ?? "ce client"} et vérifié que c'est bien le titulaire ? Cette action est enregistrée à ton nom.`}
        confirmLabel="Oui, continuer"
        destructive={false}
        busy={busy}
        onCancel={() => setAsked(null)}
        onConfirm={() => void run()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12, paddingTop: 16 },
  text: { fontSize: 14, lineHeight: 20, fontWeight: "600" },
  card: { borderRadius: 18, padding: 16, gap: 6 },
  name: { fontSize: 16, lineHeight: 21, fontWeight: "800" },
  actions: { gap: 10, paddingTop: 8 },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
});
