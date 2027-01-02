import { useQueryClient } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { haptic } from "@/src/animations/haptics";
import { apiPayment } from "@/src/api";
import { friendlyError } from "@/src/errors";
import type { LiveInfo } from "@/src/event-live";
import { formatMoney } from "@/src/format";
import { clearPaymentIdempotencyKey, paymentIdempotencyKey } from "@/src/pay-idempotency";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

/** Continuer à regarder : un billet de l'événement, ou un forfait jour / mois. */
export function LivePaywall({ info, title, onPaid }: { info: LiveInfo; title: string; onPaid: () => void }) {
  const c = useColors();
  const queryClient = useQueryClient();
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const { passes, ticket, event } = info;
  // Un forfait pris aujourd'hui n'ouvre pas un événement passé : seule la rediffusion se vend.
  const replay = info.state === "REPLAY";
  const offers = (
    replay
      ? [{ kind: "REPLAY" as const, label: "Revoir cet événement", hint: "La rediffusion, sans limite", cents: passes.replayCents ?? 0 }]
      : [
          { kind: "DAY" as const, label: "Forfait jour", hint: "Tous les directs pendant 24 h", cents: passes.dayCents },
          { kind: "MONTH" as const, label: "Forfait mois", hint: "Tous les directs pendant 30 jours", cents: passes.monthCents },
        ]
  ).filter((offer) => offer.cents > 0);
  const ticketCents = ticket.onSale ? ticket.fromCents : null;

  async function buy(kind: "DAY" | "MONTH" | "REPLAY", cents: number) {
    if (busy) return;
    if (!accepted) {
      haptic("warning");
      showToast("Coche « non remboursable » avant de payer", "info");
      return;
    }
    setBusy(true);
    // La clé d'un achat de rediffusion est propre à l'événement.
    const eventId = kind === "REPLAY" ? event.id : undefined;
    const intent = eventId ? `live-pass:${kind}:${eventId}` : `live-pass:${kind}`;
    try {
      const key = await paymentIdempotencyKey(intent);
      await apiPayment("/api/live-passes", {
        method: "POST",
        idempotencyKey: key,
        replayScope: "LIVE_PASS",
        pin: { title: eventId ? "Revoir l’événement" : "Forfait direct", amounts: [{ currency: "USD", cents }] },
        body: JSON.stringify({ kind, eventId, acceptedNonRefundable: true }),
      });
      await clearPaymentIdempotencyKey(intent);
      void queryClient.invalidateQueries({ queryKey: ["wallet"] });
      haptic("success");
      showToast(eventId ? "Rediffusion débloquée" : "Forfait activé", "success");
      onPaid();
    } catch (error) {
      haptic("error");
      showToast(error instanceof Error ? friendlyError(error) : "Achat impossible");
    } finally {
      setBusy(false);
    }
  }

  const offer = (key: string, label: string, hint: string, price: string, onPress: () => void, strong = false) => (
    <Pressable
      key={key}
      disabled={busy}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${price}`}
      style={({ pressed }) => [
        styles.offer,
        {
          borderColor: strong ? c.emerald : c.cardBorder,
          backgroundColor: c.card,
          opacity: busy ? 0.6 : pressed ? 0.8 : 1,
        },
      ]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: c.text, fontWeight: "800" }}>{label}</Text>
        <Text style={{ color: c.textMuted, fontSize: 12 }}>{hint}</Text>
      </View>
      <Text style={{ color: c.emerald, fontWeight: "800" }}>{price}</Text>
    </Pressable>
  );

  return (
    <View style={{ gap: 8 }}>
      <Text style={[styles.title, { color: c.text }]}>{title}</Text>
      {ticketCents !== null
        ? offer(
            "ticket",
            "Billet de l’événement",
            "Ce direct et sa rediffusion",
            `dès ${formatMoney(ticketCents, event.currency)}`,
            () => router.push(`/events/${event.id}` as Href),
            true,
          )
        : null}
      {offers.map((row) =>
        offer(row.kind, row.label, row.hint, formatMoney(row.cents, "USD"), () => void buy(row.kind, row.cents)),
      )}
      {offers.length ? (
        <Pressable
          onPress={() => setAccepted((value) => !value)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: accepted }}
          style={styles.check}
        >
          <View
            style={[
              styles.box,
              { borderColor: accepted ? c.emerald : c.textMuted, backgroundColor: accepted ? c.emerald : "transparent" },
            ]}
          >
            {accepted ? <Text style={{ color: "#04140E", fontWeight: "900" }}>✓</Text> : null}
          </View>
          <Text style={{ flex: 1, color: c.textMuted, fontSize: 12 }}>
            {replay
              ? "Une rediffusion payée n’est pas remboursable."
              : "Un forfait payé n’est pas remboursable. Un direct annulé le prolonge d’un jour."}
          </Text>
        </Pressable>
      ) : null}
      {!offers.length && ticketCents === null ? (
        <Text style={{ color: c.textMuted }}>Aucun billet ni forfait n’est en vente pour le moment.</Text>
      ) : null}
      {busy ? <ActivityIndicator color={c.emerald} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: "800" },
  offer: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 14, borderWidth: 1 },
  check: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: "center", justifyContent: "center" },
});
