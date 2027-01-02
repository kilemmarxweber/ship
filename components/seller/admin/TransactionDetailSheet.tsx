import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ToastHost } from "@/components/Toast";
import { useFenetre } from "@/components/layout/Colonne";
import { Modal } from "@/components/ui/Modal";
import { api } from "@/src/api";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

export type TransactionRow = {
  id: string;
  kind: string;
  at: string;
  title: string;
  who: string | null;
  shopName: string | null;
  amountCents: number | null;
  currency: string;
  status: string;
  state: "pending" | "done" | "failed";
  reason: string | null;
  orderId: string | null;
};

type Detail = {
  title: string;
  status: string;
  facts: { label: string; value: string }[];
  money: { label: string; amountCents: number; currency: string }[];
  history: { at: string; text: string; who: string | null }[];
  orderId: string | null;
  requests: {
    id: string;
    status: string;
    statusLabel: string;
    reason: string;
    decisionNote: string | null;
    who: string;
    createdAt: string;
  }[];
  cancel: {
    situation: string;
    explanation: string;
    refundCents: number;
    currency: string;
    covered: boolean;
    missingCents: number;
  } | null;
};

export const when = (at: string) =>
  new Date(at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });

const post = <T,>(path: string, body: unknown) =>
  api<T>(path, { method: "POST", body: JSON.stringify(body) });

/** La décision de l'équipe : annulation directe, demande à trancher ou retour du colis. */
function Decision({ detail, onDone }: { detail: Detail; onDone: () => Promise<void> }) {
  const c = useColors();
  const [note, setNote] = useState("");
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);
  const { cancel, orderId } = detail;
  const pending = detail.requests.find((r) => r.status === "PENDING");
  const approved = detail.requests.find((r) => r.status === "APPROVED");
  const blocked = cancel ? ["HANDOVER", "LOSS", "CLOSED"].includes(cancel.situation) : true;
  const amount = cancel ? formatMoney(cancel.refundCents, cancel.currency) : "";

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await action();
      showToast(done, "success");
      setNote("");
      setWriting(false);
    } catch (cause) {
      showToast(cause instanceof Error ? friendlyError(cause) : "Action impossible", "error");
    } finally {
      setBusy(false);
      await onDone();
    }
  }

  async function accept() {
    if (!cancel) return;
    if (note.trim().length < 5) {
      showToast("Indiquez le motif de la décision", "error");
      return;
    }
    const ok = await askConfirm({
      title: "Accepter l'annulation ?",
      message: `${cancel.explanation} Montant à rembourser : ${amount}.`,
      confirmLabel: "Accepter",
      destructive: true,
    });
    if (!ok) return;
    await run(async () => {
      // Sans demande en cours, l'équipe en ouvre une : la trace reste la même.
      const requestId =
        pending?.id ??
        (await post<{ requestId: string }>(`/api/orders/${orderId}/cancel-request`, { reason: note.trim() }))
          .requestId;
      await post(`/api/admin/cancel-requests/${requestId}`, {
        decision: "approve",
        note: note.trim(),
        expectedRefundCents: cancel.refundCents,
      });
    }, "Décision enregistrée");
  }

  async function reject() {
    if (!pending) return;
    if (note.trim().length < 5) {
      showToast("Indiquez pourquoi vous refusez", "error");
      return;
    }
    await run(
      () => post(`/api/admin/cancel-requests/${pending.id}`, { decision: "reject", note: note.trim() }),
      "Demande refusée",
    );
  }

  async function returned() {
    if (!approved) return;
    const ok = await askConfirm({
      title: "Le colis est bien revenu ?",
      message: `Le client sera remboursé (${amount}).`,
      confirmLabel: "Rembourser",
      destructive: true,
    });
    if (!ok) return;
    await run(
      () => post(`/api/admin/cancel-requests/${approved.id}`, { decision: "returned" }),
      "Client remboursé",
    );
  }

  const button = (label: string, onPress: () => void, filled: boolean) => (
    <Pressable
      disabled={busy}
      onPress={onPress}
      style={[
        styles.button,
        filled ? { backgroundColor: c.primary } : { borderWidth: 1, borderColor: HAIRLINE },
        busy && { opacity: 0.5 },
      ]}
    >
      <Text style={[styles.text, styles.strong, { color: filled ? c.primaryForeground : c.text }]}>
        {label}{" "}
      </Text>
    </Pressable>
  );

  if (approved) {
    return (
      <View style={[styles.box, { borderColor: "rgba(245,158,11,0.5)" }]}>
        <Text style={[styles.text, { color: c.text }]}>
          Annulation acceptée : le remboursement part quand le Business confirme le retour du colis.
        </Text>
        {button("Le colis est revenu : rembourser", () => void returned(), true)}
      </View>
    );
  }
  if (!cancel || (!pending && blocked)) return null;

  return (
    <View style={[styles.box, { borderColor: HAIRLINE }]}>
      <Text style={[styles.text, styles.strong, { color: c.text }]}>
        {pending ? "Demande à décider" : "Annuler la commande"}
      </Text>
      {pending ? (
        <Text style={[styles.text, { color: c.text }]}>
          {pending.who} : {pending.reason}
        </Text>
      ) : null}
      <Text style={[styles.text, { color: c.textMuted }]}>
        {cancel.explanation}
        {blocked ? "" : ` Remboursement : ${amount}.`}
        {cancel.covered
          ? ""
          : ` Le vendeur n'a pas assez : il manque ${formatMoney(cancel.missingCents, cancel.currency)}.`}
      </Text>
      {pending || writing ? (
        <>
          <TextInput
            value={note}
            onChangeText={setNote}
            maxLength={500}
            multiline
            placeholder="Motif de la décision (envoyé avec la réponse)"
            placeholderTextColor={c.textMuted}
            style={[styles.input, { color: c.text }]}
          />
          <View style={styles.row}>
            {blocked ? null : button("Accepter et rembourser", () => void accept(), true)}
            {pending
              ? button("Refuser", () => void reject(), false)
              : button("Retour", () => setWriting(false), false)}
          </View>
        </>
      ) : (
        button("Annuler et rembourser", () => setWriting(true), false)
      )}
    </View>
  );
}

export function TransactionDetailSheet({
  row,
  onClose,
  onChanged,
}: {
  row: TransactionRow;
  onClose: () => void;
  onChanged: () => void;
}) {
  const fenetre = useFenetre();
  const c = useColors();
  const insets = useSafeAreaInsets();
  // Android ne réduit pas la fenêtre : on dégage le motif au-dessus du clavier.
  const [keyboard, setKeyboard] = useState(0);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const show = Keyboard.addListener("keyboardDidShow", (event) =>
      setKeyboard(event.endCoordinates.height),
    );
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboard(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const params = new URLSearchParams(
    row.orderId ? { kind: "sale", id: row.orderId } : { kind: row.kind, id: row.id },
  ).toString();
  const query = useQuery({
    queryKey: ["admin-transaction", params],
    queryFn: () => api<{ detail: Detail }>(`/api/admin/transactions/detail?${params}`),
    retry: false,
  });
  const detail = query.data?.detail;

  const go = (href: Href, label: string) => (
    <Pressable
      hitSlop={8}
      onPress={() => {
        onClose();
        router.push(href);
      }}
    >
      <Text style={[styles.text, styles.strong, { color: c.primary }]}>{label} → </Text>
    </Pressable>
  );
  const line = (label: string, value: string, strong = false) => (
    <View key={label} style={styles.line}>
      <Text style={[styles.text, { color: c.textMuted }]}>{label}</Text>
      <Text style={[styles.text, styles.value, strong && styles.strong, { color: c.text }]}>{value}</Text>
    </View>
  );

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      {/* Sans son propre afficheur, un message resterait caché derrière la fiche. */}
      <ToastHost />
      <ScrollView
        style={{ flex: 1, backgroundColor: c.background, marginBottom: keyboard }}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[{
          paddingTop: insets.top + 12,
          paddingBottom: insets.bottom + 32,
          paddingHorizontal: 16,
          gap: 12,
        }, fenetre.marge(16)]}
      >
        <Pressable accessibilityLabel="Fermer" hitSlop={12} onPress={onClose} style={styles.close}>
          <Ionicons name="close" size={24} color={c.text} />
        </Pressable>
        {query.isError ? (
          <Text style={[styles.text, { color: c.textMuted, textAlign: "center" }]}>
            Détail indisponible.
          </Text>
        ) : !detail ? (
          <ActivityIndicator color={c.primary} />
        ) : (
          <>
            <View style={{ gap: 2 }}>
              <Text style={[styles.title, { color: c.text }]}>{detail.title}</Text>
              <Text style={[styles.text, { color: c.textMuted }]}>{detail.status}</Text>
            </View>
            <View style={[styles.box, { borderColor: HAIRLINE, backgroundColor: c.card }]}>
              {detail.facts.map((fact) => line(fact.label, fact.value))}
              {detail.money.map((item) => line(item.label, formatMoney(item.amountCents, item.currency), true))}
            </View>

            <Decision
              detail={detail}
              onDone={async () => {
                await query.refetch();
                onChanged();
              }}
            />

            {row.kind === "issue" ? go("/shops/admin/issues" as Href, "Traiter les soucis après remise") : null}
            {(row.kind === "deposit" || row.kind === "transfer") && row.state === "pending"
              ? go("/shops/admin/ledger" as Href, "Traiter dans « Paiements »")
              : null}

            {detail.requests.some((r) => r.status !== "PENDING") ? (
              <View style={{ gap: 4 }}>
                <Text style={[styles.text, styles.strong, { color: c.text }]}>Demandes d’annulation</Text>
                {detail.requests
                  .filter((r) => r.status !== "PENDING")
                  .map((r) => (
                    <Text key={r.id} style={[styles.text, { color: c.textMuted }]}>
                      {when(r.createdAt)} · {r.who} : {r.reason} — {r.statusLabel}
                      {r.decisionNote ? ` (${r.decisionNote})` : ""}
                    </Text>
                  ))}
              </View>
            ) : null}

            {detail.history.length ? (
              <View style={{ gap: 6 }}>
                <Text style={[styles.text, styles.strong, { color: c.text }]}>Historique</Text>
                {detail.history.map((step, index) => (
                  <View key={`${step.at}-${index}`} style={[styles.step, { borderLeftColor: HAIRLINE }]}>
                    <Text style={[styles.text, { color: c.text }]}>{step.text}</Text>
                    <Text style={[styles.small, { color: c.textMuted }]}>
                      {when(step.at)}
                      {step.who ? ` · ${step.who}` : ""}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  close: { alignSelf: "flex-end" },
  title: { fontSize: 18, fontWeight: "800" },
  text: { fontSize: 12 },
  small: { fontSize: 10 },
  strong: { fontWeight: "800" },
  box: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 },
  line: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  value: { flexShrink: 1, textAlign: "right" },
  row: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  button: {
    alignSelf: "flex-start",
    borderRadius: 12,
    minHeight: 40,
    paddingHorizontal: 14,
    justifyContent: "center",
  },
  input: {
    borderRadius: 12,
    minHeight: 72,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    textAlignVertical: "top",
    backgroundColor: "rgba(127,127,140,0.12)",
  },
  step: { borderLeftWidth: 2, paddingLeft: 10, gap: 1 },
});
