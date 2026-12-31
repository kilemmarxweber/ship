import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { DetailScroll, Hero } from "@/components/shop-users/DetailScroll";
import {
  ActionButton,
  Badge,
  Card,
  ContactRows,
  EmptyState,
  InfoRow,
  SectionTitle,
  StatGrid,
} from "@/components/shop-users/ui";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { statusLabel } from "@/src/orders";
import { useSession } from "@/src/session";
import {
  formatAgo,
  formatDay,
  shopUsersApi,
  type CustomerNote,
} from "@/src/shop-users";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

export function CustomerDetailScreen() {
  const c = useColors();
  const token = useSession((state) => state.token);
  const params = useLocalSearchParams<{ id?: string; shop?: string }>();
  const shopId = String(params.shop ?? "");
  const id = String(params.id ?? "");
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState<CustomerNote | null>(null);
  const [deleting, setDeleting] = useState(false);

  const query = useQuery({
    queryKey: ["people-customer", token ?? "guest", shopId, id],
    enabled: Boolean(token && shopId && id),
    queryFn: async () => (await shopUsersApi.customer(shopId, id)).customer,
  });

  async function addNote() {
    const body = draft.trim();
    if (!body) return;
    setSaving(true);
    try {
      await shopUsersApi.addNote(shopId, id, body);
      setDraft("");
      await query.refetch();
      showToast("Note ajoutée", "success");
    } catch (error) {
      showToast(friendlyError(error, "Note impossible"), "error");
    } finally {
      setSaving(false);
    }
  }

  async function deleteNote() {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await shopUsersApi.deleteNote(shopId, id, toDelete.id);
      setToDelete(null);
      await query.refetch();
      showToast("Note retirée", "success");
    } catch (error) {
      showToast(friendlyError(error, "Suppression impossible"), "error");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <DetailScroll query={query}>
        {(customer) => (
          <>
            <Hero
              name={customer.name}
              image={customer.image}
              line={`Client depuis le ${formatDay(customer.firstInteractionAt)}`}
              badges={customer.suspended ? <Badge tone="red" label="Compte suspendu" /> : undefined}
            />

            <SectionTitle label="Contact" />
            <Card>
              <ContactRows phone={customer.phone} email={customer.email} />
              <InfoRow icon="calendar" label="Inscrit sur Kuetu Shop" value={formatDay(customer.joinedAt)} />
              <InfoRow icon="time" label="Dernière activité" value={formatAgo(customer.lastActivityAt)} />
            </Card>

            <SectionTitle label="Achats dans votre Business" />
            <Card>
              <StatGrid
                items={[
                  { label: "Commandes", value: customer.orderCount, tone: "orange" },
                  { label: "Précommandes ShopDeal", value: customer.preorders },
                  ...customer.spent.map((row) => ({
                    label: `Total des achats (${row.currency})`,
                    value: formatMoney(row.cents, row.currency),
                    tone: "green" as const,
                  })),
                ]}
              />
              {customer.spent.length === 0 ? (
                <Text style={[local.muted, { color: c.textMuted }]}>
                  Aucun achat abouti pour l’instant (les commandes annulées ne comptent pas).
                </Text>
              ) : null}
            </Card>

            <SectionTitle label="Historique des commandes" />
            {customer.orders.length === 0 ? (
              <EmptyState icon="receipt" title="Aucune commande" />
            ) : (
              customer.orders.map((order) => (
                <Card key={order.id} onPress={() => router.push(`/orders/${order.id}` as Href)} style={local.order}>
                  <View style={local.orderBody}>
                    <Text style={[local.orderTitle, { color: c.text }]}>
                      {order.quantity > 1 ? `${order.quantity} × ` : ""}
                      {order.product.title}
                    </Text>
                    <Text style={[local.muted, { color: c.textMuted }]}>
                      {formatDay(order.createdAt)} · {formatMoney(order.totalCents, order.currency)}
                    </Text>
                    <Badge
                      tone={
                        order.status === "DELIVERED" || order.status === "PICKED_UP"
                          ? "green"
                          : order.status === "CANCELLED" || order.status === "REFUNDED" || order.status === "FAILED"
                            ? "red"
                            : "orange"
                      }
                      label={statusLabel(order.status)}
                    />
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
                </Card>
              ))
            )}

            <SectionTitle label="Notes internes" />
            <Card>
              <Text style={[local.muted, { color: c.textMuted }]}>
                Visibles par vous et l’équipe Kuetu Shop uniquement, jamais par le client.
              </Text>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder="Ex. préfère être livré le soir"
                placeholderTextColor={c.textMuted}
                multiline
                maxLength={1000}
                style={[local.input, { color: c.text, borderColor: HAIRLINE, backgroundColor: c.background }]}
              />
              <ActionButton
                icon="add-circle"
                label={saving ? "Enregistrement…" : "Ajouter la note"}
                onPress={() => void addNote()}
                disabled={saving || !draft.trim()}
              />
              {customer.notes.map((note) => (
                <View key={note.id} style={[local.note, { borderColor: HAIRLINE }]}>
                  <View style={local.orderBody}>
                    <Text style={[local.noteBody, { color: c.text }]}>{note.body}</Text>
                    <Text style={[local.muted, { color: c.textMuted }]}>
                      {note.author?.name ?? "Compte supprimé"} · {formatAgo(note.createdAt)}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => setToDelete(note)}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel="Retirer la note"
                  >
                    <Ionicons name="trash-outline" size={18} color={c.textMuted} />
                  </Pressable>
                </View>
              ))}
            </Card>
          </>
        )}
      </DetailScroll>
      <ConfirmDialog
        open={toDelete !== null}
        title="Retirer cette note ?"
        message="Elle ne sera plus affichée. Le client n’en est pas informé."
        confirmLabel="Retirer"
        busy={deleting}
        onCancel={() => setToDelete(null)}
        onConfirm={() => void deleteNote()}
      />
    </>
  );
}

const local = StyleSheet.create({
  muted: { fontSize: 12, lineHeight: 17, fontWeight: "500" },
  order: { flexDirection: "row", alignItems: "center", gap: 10 },
  orderBody: { flex: 1, minWidth: 0, gap: 4 },
  orderTitle: { fontSize: 14, fontWeight: "800", lineHeight: 19 },
  input: {
    minHeight: 72,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    textAlignVertical: "top",
  },
  note: { flexDirection: "row", gap: 10, borderTopWidth: 1, paddingTop: 10 },
  noteBody: { fontSize: 14, lineHeight: 19, fontWeight: "600" },
});
