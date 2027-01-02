/**
 * Changer le livreur d'une commande pas encore récupérée : livreurs proches
 * classés par le serveur (ceux du partenaire seulement pour un partenaire).
 */
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { Modal } from "@/components/ui/Modal";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { useSession } from "@/src/session";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type Proposal = {
  courier: { id: string; name: string; address: string | null };
  reason: "FREE" | "SAME_AREA" | "NEAREST_BUSY";
  activeOrders: number;
  eta: { etaText: string; distanceKm: number; pickupKm?: number };
};

type Options = {
  proposals: Proposal[];
  current: { id: string; name: string } | null;
  canChange: boolean;
  scope: "staff" | "partner";
};

const REASON: Record<Proposal["reason"], string> = {
  FREE: "Libre",
  SAME_AREA: "Déjà dans le coin",
  NEAREST_BUSY: "Occupé",
};

function etaText({ eta }: Proposal) {
  return eta.pickupKm != null
    ? `à ${eta.pickupKm} km du Business · livraison ≈ ${eta.etaText}`
    : `${eta.distanceKm} km · ≈ ${eta.etaText}`;
}

export function ChangeCourierSheet({
  orderId,
  title,
  onClose,
  onDone,
}: {
  /** null : fermé. */
  orderId: string | null;
  title?: string;
  onClose: () => void;
  onDone?: () => void;
}) {
  const fenetre = useFenetre();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const token = useSession((s) => s.token);
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);

  const optionsQ = useQuery({
    queryKey: ["change-courier", token ?? "guest", orderId],
    enabled: Boolean(token && orderId),
    queryFn: () => api<Options>(`/api/orders/${orderId}/assign-courier`),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const data = optionsQ.data;
  const partner = data?.scope === "partner";

  async function choose(courierId: string | null) {
    if (!orderId || busy) return;
    setBusy(courierId ?? "auto");
    try {
      const res = await api<{ order?: { courier?: { name: string } | null } }>(
        `/api/orders/${orderId}/assign-courier`,
        { method: "POST", body: JSON.stringify(courierId ? { courierId } : { auto: true }) },
      );
      showToast(`Course confiée à ${res.order?.courier?.name ?? "un nouveau livreur"}`, "success");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["deliveries"] }),
        queryClient.invalidateQueries({ queryKey: ["seller-orders"] }),
      ]);
      onDone?.();
      onClose();
    } catch (cause) {
      showToast(friendlyError(cause, "Changement impossible"), "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal visible={Boolean(orderId)} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={[styles.backdrop, fenetre.fond]} onPress={busy ? undefined : onClose} accessibilityLabel="Fermer" />
      <View style={[styles.sheet, { backgroundColor: c.card, paddingBottom: insets.bottom + 16 }, fenetre.feuille]}>
        <View style={styles.head}>
          <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>
            Changer de livreur
          </Text>
          <Pressable
            onPress={onClose}
            disabled={Boolean(busy)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Fermer"
          >
            <Ionicons name="close" size={22} color={c.text} />
          </Pressable>
        </View>
        <Text style={[styles.sub, { color: c.textMuted }]} numberOfLines={2}>
          {[
            title,
            data ? (data.current ? `Actuellement : ${data.current.name}` : "Aucun livreur pour le moment") : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </Text>

        {optionsQ.isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator color={c.primary} />
            <Text style={[styles.sub, { color: c.textMuted }]}>Recherche des livreurs proches…</Text>
          </View>
        ) : optionsQ.isError || !data ? (
          <View style={{ gap: 10 }}>
            <Text style={[styles.note, { color: c.textMuted }]}>
              {friendlyError(optionsQ.error, "Livreurs non chargés")}
            </Text>
            <Pressable onPress={() => void optionsQ.refetch()} style={[styles.wide, styles.soft]}>
              <Text style={[styles.wideText, { color: c.text }]}>Réessayer</Text>
            </Pressable>
          </View>
        ) : !data.canChange ? (
          <Text style={[styles.box, { color: c.text }]}>
            Le livreur a déjà récupéré le colis : impossible de changer de livreur.
          </Text>
        ) : (
          <>
            <Text style={[styles.note, { color: c.textMuted }]}>
              {partner ? "Vos livreurs disponibles" : "Livreurs disponibles"}, du mieux placé au moins bien placé.
              Le livreur actuel est prévenu qu’il n’a plus cette course.
            </Text>
            <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 8 }}>
              {data.proposals.length ? (
                data.proposals.map((row) => (
                  <View key={row.courier.id} style={[styles.row, { borderColor: HAIRLINE }]}>
                    <Ionicons name="bicycle" size={22} color={c.primary} />
                    <View style={styles.rowText}>
                      <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
                        {row.courier.name}
                      </Text>
                      <Text style={[styles.meta, { color: c.textMuted }]}>
                        {REASON[row.reason]}
                        {row.activeOrders ? ` · ${row.activeOrders} en cours` : ""} · {etaText(row)}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => void choose(row.courier.id)}
                      disabled={Boolean(busy)}
                      style={[styles.pick, { backgroundColor: c.primary, opacity: busy && busy !== row.courier.id ? 0.5 : 1 }]}
                      accessibilityRole="button"
                      accessibilityLabel={`Confier la course à ${row.courier.name}`}
                    >
                      {busy === row.courier.id ? (
                        <ActivityIndicator size="small" color={c.primaryForeground} />
                      ) : (
                        <Text style={[styles.pickText, { color: c.primaryForeground }]}>Choisir</Text>
                      )}
                    </Pressable>
                  </View>
                ))
              ) : (
                <Text style={[styles.box, { color: c.text }]}>
                  {partner
                    ? "Aucun autre de vos livreurs n’est disponible près de cette course."
                    : "Aucun autre livreur disponible près de cette course."}
                </Text>
              )}
            </ScrollView>
            {data.proposals.length ? (
              <Pressable
                onPress={() => void choose(null)}
                disabled={Boolean(busy)}
                style={[styles.wide, styles.soft]}
                accessibilityRole="button"
              >
                {busy === "auto" ? (
                  <ActivityIndicator color={c.primary} />
                ) : (
                  <Text style={[styles.wideText, { color: c.text }]}>Choisir automatiquement le mieux placé</Text>
                )}
              </Pressable>
            ) : null}
          </>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 10,
  },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  title: { fontSize: 19, fontWeight: "800" },
  sub: { fontSize: 13, lineHeight: 18 },
  note: { fontSize: 12, lineHeight: 17 },
  center: { alignItems: "center", gap: 8, paddingVertical: 24 },
  box: {
    fontSize: 14,
    lineHeight: 20,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "rgba(127,127,140,0.14)",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 15, fontWeight: "800" },
  meta: { fontSize: 12, lineHeight: 16 },
  pick: { minHeight: 38, minWidth: 78, borderRadius: 11, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  pickText: { fontSize: 13, fontWeight: "800" },
  wide: { minHeight: 46, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  soft: { backgroundColor: "rgba(127,127,140,0.14)" },
  wideText: { fontSize: 14, fontWeight: "800", textAlign: "center" },
});
