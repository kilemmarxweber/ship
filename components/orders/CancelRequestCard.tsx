import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { api } from "@/src/api";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import { CANCEL_REASONS, CANCEL_REASON_CODES, type CancelReasonCode } from "@/src/order-cancel";
import { useSession } from "@/src/session";
import { HAIRLINE, lightColors } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type CancelView = {
  role: "BUYER" | "SHOP" | "PLATFORM";
  explanation: string;
  canRequest: boolean;
  canWithdraw: boolean;
  request: { status: string; statusLabel: string; reason: string; decisionNote: string | null } | null;
};

/**
 * Demande d'annulation à Kuetu Shop, quand l'annulation directe n'est plus
 * possible. N'affiche rien si la commande s'annule autrement.
 */
export function CancelRequestCard({
  orderId,
  lazy = false,
  light = false,
}: {
  orderId: string;
  lazy?: boolean;
  /** Posée sur une feuille toujours blanche (suivi de livraison). */
  light?: boolean;
}) {
  const themed = useColors();
  const c = light ? lightColors : themed;
  const token = useSession((state) => state.token);
  const queryClient = useQueryClient();
  // `lazy` : dans une liste, on n'interroge le serveur qu'au toucher.
  const [asked, setAsked] = useState(!lazy);
  const [writing, setWriting] = useState(false);
  const [reason, setReason] = useState("");
  const [code, setCode] = useState<CancelReasonCode>("OTHER");
  const [busy, setBusy] = useState(false);
  const path = `/api/orders/${orderId}/cancel-request`;

  const query = useQuery({
    queryKey: ["cancel-request", orderId, token ?? "guest"],
    enabled: Boolean(token && asked),
    queryFn: () => api<CancelView>(path),
    retry: false,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["cancel-request", orderId] });

  if (!asked) {
    return (
      <Pressable hitSlop={8} onPress={() => setAsked(true)} style={styles.link}>
        <Text style={[styles.text, styles.strong, { color: c.primary }]}>Demander l’annulation </Text>
      </Pressable>
    );
  }
  const view = query.data;
  if (!view) return null;
  const request = view.request && view.request.status !== "WITHDRAWN" ? view.request : null;
  if (!request && !view.canRequest) {
    return lazy ? <Text style={[styles.text, { color: c.textMuted }]}>{view.explanation}</Text> : null;
  }

  async function send() {
    if (reason.trim().length < 5) {
      showToast("Explique en quelques mots", "error");
      return;
    }
    setBusy(true);
    try {
      await api(path, {
        method: "POST",
        body: JSON.stringify({ reason: reason.trim(), ...(view?.role === "SHOP" ? { code } : {}) }),
      });
      showToast("Demande envoyée à Kuetu Shop", "success");
      setWriting(false);
      setReason("");
      await refresh();
    } catch (cause) {
      showToast(cause instanceof Error ? friendlyError(cause) : "Envoi impossible", "error");
    } finally {
      setBusy(false);
    }
  }

  async function withdraw() {
    const ok = await askConfirm({
      title: "Retirer la demande d'annulation ?",
      message: "La commande suit son cours.",
      confirmLabel: "Retirer",
      destructive: true,
    });
    if (!ok) return;
    try {
      await api(path, { method: "DELETE" });
    } catch (cause) {
      showToast(cause instanceof Error ? friendlyError(cause) : "Retrait impossible", "error");
    }
    await refresh();
  }

  const pill = (label: string, onPress: () => void, filled: boolean) => (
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

  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
      {request ? (
        <>
          <Text style={[styles.text, styles.strong, { color: c.text }]}>
            Demande d’annulation : {request.statusLabel}
          </Text>
          <Text style={[styles.text, { color: c.textMuted }]}>{request.reason}</Text>
          {request.decisionNote ? (
            <Text style={[styles.text, { color: c.text }]}>Réponse : {request.decisionNote}</Text>
          ) : null}
          {view.canWithdraw ? pill("Retirer ma demande", () => void withdraw(), false) : null}
        </>
      ) : null}
      {view.canRequest ? (
        writing ? (
          <View style={{ gap: 8 }}>
            <Text style={[styles.text, { color: c.textMuted }]}>
              {view.explanation} L’équipe Kuetu Shop décide.
            </Text>
            {view.role === "SHOP" ? (
              <View style={styles.chips}>
                {CANCEL_REASON_CODES.map((key) => (
                  <Pressable
                    key={key}
                    onPress={() => setCode(key)}
                    style={[
                      styles.chip,
                      { backgroundColor: code === key ? c.primary : "rgba(127,127,140,0.14)" },
                    ]}
                  >
                    <Text style={[styles.text, { color: code === key ? c.primaryForeground : c.text }]}>
                      {CANCEL_REASONS[key].label}{" "}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <TextInput
              value={reason}
              onChangeText={setReason}
              maxLength={500}
              multiline
              placeholder="Pourquoi annuler ?"
              placeholderTextColor={c.textMuted}
              style={[styles.input, { color: c.text }]}
            />
            <View style={styles.row}>
              {pill("Envoyer la demande", () => void send(), true)}
              {pill("Retour", () => setWriting(false), false)}
            </View>
          </View>
        ) : (
          pill("Demander l’annulation", () => setWriting(true), false)
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, borderWidth: 1, padding: 12, gap: 8 },
  link: { alignSelf: "flex-start" },
  text: { fontSize: 12 },
  strong: { fontWeight: "800" },
  row: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { borderRadius: 999, paddingHorizontal: 10, minHeight: 32, justifyContent: "center" },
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
});
