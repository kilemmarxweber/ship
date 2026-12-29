/** Côté client : signaler un problème de livraison, à tout moment de la course. */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { useMe } from "@/src/me";
import { colors } from "@/src/theme";
import { showToast } from "@/src/toast";

type View_ = {
  canComplain: boolean;
  reasons: { value: string; label: string }[];
  complaints: { id: string; reasonLabel: string; statusLabel: string; resolution: string | null }[];
};

export function ComplaintBlock({
  orderId,
  buyerId,
  light = false,
}: {
  orderId: string;
  buyerId: string | null | undefined;
  light?: boolean;
}) {
  const me = useMe();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const isBuyer = Boolean(me.data?.id && buyerId === me.data.id);
  const key = ["order-complaints", orderId];
  const query = useQuery({
    queryKey: key,
    enabled: isBuyer,
    queryFn: () => api<View_>(`/api/orders/${orderId}/complaints`),
  });
  const data = query.data;
  if (!isBuyer || !data || (!data.canComplain && !data.complaints.length)) return null;

  const ink = light ? "#111827" : "#fff";
  const muted = light ? "#6B7280" : colors.muted;
  const border = light ? "#E5E7EB" : "rgba(127,127,140,0.35)";
  const ready = Boolean(reason) && description.trim().length >= 10;

  async function send() {
    if (!ready || busy) return;
    setBusy(true);
    try {
      const next = await api<View_>(`/api/orders/${orderId}/complaints`, {
        method: "POST",
        body: JSON.stringify({ reason, description: description.trim() }),
      });
      queryClient.setQueryData(key, next);
      setOpen(false);
      setReason("");
      setDescription("");
      showToast("Signalement envoyé à Kwetu Shop", "success");
    } catch (cause) {
      showToast(friendlyError(cause, "Envoi impossible"), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.card, { borderColor: border }]}>
      {data.complaints.map((row) => (
        <View key={row.id}>
          <Text style={[styles.strong, { color: ink }]}>{row.reasonLabel} · {row.statusLabel}</Text>
          {row.resolution ? <Text style={[styles.text, { color: muted }]}>{row.resolution}</Text> : null}
        </View>
      ))}
      {data.canComplain && !open ? (
        <Pressable onPress={() => setOpen(true)} style={[styles.button, { borderColor: border }]} accessibilityRole="button">
          <Text style={[styles.strong, { color: ink }]}>Signaler un problème de livraison</Text>
        </Pressable>
      ) : null}
      {open ? (
        <>
          {data.reasons.map((item) => (
            <Pressable
              key={item.value}
              onPress={() => setReason(item.value)}
              style={[styles.reason, { borderColor: reason === item.value ? colors.primary : border }]}
              accessibilityRole="radio"
              accessibilityState={{ checked: reason === item.value }}
            >
              <Text style={[styles.text, { color: ink }]}>{item.label}</Text>
            </Pressable>
          ))}
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Ce qui s'est passé (10 caractères au moins)"
            placeholderTextColor={muted}
            accessibilityLabel="Description du problème"
            multiline
            maxLength={1000}
            style={[styles.input, { color: ink, borderColor: border }]}
          />
          <Pressable
            onPress={() => void send()}
            disabled={!ready || busy}
            style={[styles.send, { backgroundColor: colors.primary, opacity: ready ? 1 : 0.5 }]}
            accessibilityRole="button"
          >
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={[styles.strong, { color: "#fff" }]}>Envoyer le signalement</Text>}
          </Pressable>
          <Pressable onPress={() => setOpen(false)} style={styles.cancel} accessibilityRole="button">
            <Text style={[styles.text, { color: muted }]}>Annuler</Text>
          </Pressable>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 8, marginTop: 12 },
  strong: { fontSize: 14, lineHeight: 20, fontWeight: "800" },
  text: { fontSize: 13, lineHeight: 18 },
  button: { minHeight: 44, borderWidth: 1, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  reason: { minHeight: 40, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, justifyContent: "center" },
  input: { minHeight: 80, borderWidth: 1, borderRadius: 12, padding: 10, textAlignVertical: "top", fontSize: 14 },
  send: { minHeight: 46, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  cancel: { minHeight: 36, alignItems: "center", justifyContent: "center" },
});
