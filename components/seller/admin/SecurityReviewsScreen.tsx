/** PIN et coordonnées changés en moins de 48 h : la deuxième demande attend un admin. */
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BlockedAccountsSection } from "@/components/seller/admin/BlockedAccountsSection";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { ShipButton } from "@/components/ui/ShipButton";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { pinDate } from "@/src/wallet-pin";

type Contacts = { email: string | null; phone: string | null };
type Review = {
  id: string;
  kind: "pin" | "contact";
  name: string;
  before: Contacts;
  after: Contacts;
  requestedAt: string;
};

const contactLine = ({ email, phone }: Contacts) => [phone, email].filter(Boolean).join(" · ") || "inconnues";

export function SecurityReviewsScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const [asked, setAsked] = useState<{ review: Review; approve: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const list = useQuery({
    queryKey: ["admin-security-reviews", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<{ reviews?: Review[] }>("/api/admin/security"),
    retry: false,
  });
  const reviews = list.data?.reviews ?? [];

  async function decide() {
    if (!asked) return;
    setBusy(true);
    try {
      await api("/api/admin/security", {
        method: "POST",
        body: JSON.stringify({ action: "review", reviewId: asked.review.id, approve: asked.approve }),
      });
      showToast(asked.approve ? "Demande validée" : "Demande refusée", "success");
    } catch (cause) {
      showToast(friendlyError(cause, "Décision impossible"), "error");
    } finally {
      await list.refetch();
      setBusy(false);
      setAsked(null);
    }
  }

  const text = [styles.text, { color: c.textMuted }];
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        paddingTop: insets.top + 12,
        paddingBottom: insets.bottom + 32,
        paddingHorizontal: 16,
        gap: 12,
      }}
    >
      <IconBackButton color={c.text} />
      <Text style={[styles.title, { color: c.text }]}>Security Center</Text>
      <Text style={[styles.name, { color: c.text }]}>Demandes à valider</Text>
      <Text style={text}>
        Code PIN et coordonnées changés en moins de 48 heures. Joins le titulaire avant de valider.
      </Text>

      {!token ? (
        <ShipButton label="Se connecter" onPress={openAuth} />
      ) : list.isPending ? (
        <ActivityIndicator color={c.text} />
      ) : list.isError ? (
        <>
          <Text style={text}>{friendlyError(list.error, "Impossible de charger pour le moment")}</Text>
          <ShipButton label="Réessayer" variant="ghost" onPress={() => void list.refetch()} />
        </>
      ) : reviews.length === 0 ? (
        <Text style={text}>Aucune demande.</Text>
      ) : (
        reviews.map((review) => (
          <View key={review.id} style={[styles.card, { backgroundColor: c.card }]}>
            <Text style={[styles.name, { color: c.text }]}>
              {review.name} · {review.kind === "pin" ? "nouveau code PIN" : "nouvelles coordonnées"}
            </Text>
            <Text selectable style={text}>Anciennes coordonnées : {contactLine(review.before)}</Text>
            <Text selectable style={text}>
              {review.kind === "pin" ? "Coordonnées actuelles" : "Coordonnées demandées"} : {contactLine(review.after)}
            </Text>
            <Text style={text}>Demandé le {pinDate(review.requestedAt)}</Text>
            <View style={styles.actions}>
              <ShipButton label="Valider" style={styles.flex} onPress={() => setAsked({ review, approve: true })} />
              <ShipButton
                label="Refuser"
                variant="ghost"
                style={styles.flex}
                onPress={() => setAsked({ review, approve: false })}
              />
            </View>
          </View>
        ))
      )}

      {list.isSuccess ? <BlockedAccountsSection /> : null}

      <ConfirmDialog
        open={asked !== null}
        title={asked?.approve ? "Valider la demande ?" : "Refuser la demande ?"}
        message={
          asked?.approve
            ? `As-tu joint ${asked.review.name} avec ses anciennes coordonnées (${contactLine(asked.review.before)}) ? Un voleur a accès aux nouvelles.`
            : `Rien ne change sur le compte de ${asked?.review.name ?? "ce client"}.`
        }
        confirmLabel={asked?.approve ? "Valider" : "Refuser"}
        destructive={!asked?.approve}
        busy={busy}
        onCancel={() => setAsked(null)}
        onConfirm={() => void decide()}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 22, lineHeight: 28, fontWeight: "900" },
  text: { fontSize: 14, lineHeight: 20, fontWeight: "600" },
  card: { borderRadius: 18, padding: 16, gap: 6 },
  name: { fontSize: 16, lineHeight: 21, fontWeight: "800" },
  actions: { flexDirection: "row", gap: 10, paddingTop: 8 },
  flex: { flex: 1 },
});
