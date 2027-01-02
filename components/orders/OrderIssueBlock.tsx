import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { IssueRunCard, type OpenRun } from "@/components/orders/IssueRunCard";
import { Modal } from "@/components/ui/Modal";
import { PhotoInput, PhotoRow } from "@/components/ui/PhotoInput";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { useMe } from "@/src/me";
import { useGuardedClose } from "@/src/nav/back";
import type { OrderDetail } from "@/src/orders";
import { BRAND, colors, HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

const TYPES: [string, string][] = [
  ["WRONG_SIZE", "Mauvaise taille"],
  ["WRONG_COLOR", "Mauvaise couleur"],
  ["DEFECT", "Produit défectueux"],
  ["WRONG_PRODUCT", "Mauvais produit"],
  ["OTHER", "Autre problème"],
];
/** Même délai que le serveur (ISSUE_WINDOW_MS). */
const WINDOW_MS = 48 * 3600 * 1000;
const MIN_TEXT = 10;
/** Même limite que le serveur (ISSUE_PHOTOS_MAX). */
const MAX_PHOTOS = 4;

type Issue = {
  id: string;
  status: string;
  photos?: string[];
  /** Absent : ancien serveur. */
  returnState?: "NONE" | "AUTHORIZED" | "RECEIVED";
};

function day(iso: string) {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

/**
 * Après la remise : remboursement décidé par l'équipe Kuetu Shop, sinon bouton
 * « Signaler un souci » (acheteur, 48 h). `light` : posé sur une carte claire
 * (suivi de livraison).
 */
export function OrderIssueBlock({
  order,
  light = false,
}: {
  order: OrderDetail;
  light?: boolean;
}) {
  const me = useMe();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [run, setRun] = useState<OpenRun>(null);
  const [now] = useState(() => Date.now());

  const redeemedAt = order.pickupReceipt?.redeemedAt;
  const isBuyer = Boolean(me.data?.id && order.buyerId === me.data.id);
  const inWindow =
    Boolean(redeemedAt) &&
    now - new Date(redeemedAt ?? 0).getTime() < WINDOW_MS;
  const received =
    isBuyer &&
    Boolean(redeemedAt) &&
    !order.supportRefund &&
    (order.status === "DELIVERED" || order.status === "PICKED_UP");
  const issues = useQuery({
    queryKey: ["order-issues", order.id],
    // Un souci déjà signalé se suit aussi après les 48 h.
    enabled: received,
    queryFn: () =>
      api<{ issues?: Issue[] }>(`/api/orders/${order.id}/issues`),
  });
  const openIssue = (issues.data?.issues ?? []).find((row) =>
    ["OPEN", "SELLER_REPLIED"].includes(row.status),
  );

  const ink = light ? "#111827" : "#fff";
  const muted = light ? "#6B7280" : colors.muted;

  if (order.supportRefund) {
    return (
      <RefundCard
        order={order}
        refund={order.supportRefund}
        // le serveur ne montre ce montant qu'à la boutique
        isBuyer={order.supportRefund.sellerDueCents == null}
        ink={ink}
        muted={muted}
      />
    );
  }
  if (!received || !issues.isSuccess) return null;
  if (openIssue) {
    return (
      <View style={[styles.card, styles.pending]}>
        <Text style={[styles.cardTitle, { color: ink }]}>
          {openIssue.returnState === "AUTHORIZED"
            ? "Retour accepté"
            : openIssue.returnState === "RECEIVED"
              ? "Article rendu"
              : "Souci signalé"}
        </Text>
        {run ? null : (
          <Text style={[styles.cardText, { color: muted }]}>
            {openIssue.returnState === "AUTHORIZED"
              ? `Rapporte l’article à ${order.shop?.name ?? "le Business"}, dans son état d’origine, ou fais venir un livreur. Le Business confirmera l’avoir reçu.`
              : openIssue.returnState === "RECEIVED"
                ? "Le Business a bien reçu l’article. Sa réponse arrive dans tes messages."
                : "Le Business a reçu un message urgent. Garde l’article tant que son retour n’est pas accepté. L’équipe Kuetu Shop peut accorder un remboursement."}
          </Text>
        )}
        <PhotoRow photos={openIssue.photos} />
        <IssueRunCard
          orderId={order.id}
          issueId={openIssue.id}
          viewer="BUYER"
          onRun={setRun}
          returnState={openIssue.returnState}
          onReturnState={() => void issues.refetch()}
          light={light}
        />
      </View>
    );
  }
  if (!inWindow) return null;
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.ask,
          { borderColor: light ? "#E5E7EB" : HAIRLINE },
          pressed && { opacity: 0.7 },
        ]}
      >
        <Text style={[styles.askText, { color: ink }]}>Signaler un souci</Text>
      </Pressable>
      {open ? (
        <IssueSheet
          orderId={order.id}
          onClose={() => setOpen(false)}
          onSent={() => {
            setOpen(false);
            void queryClient.invalidateQueries({
              queryKey: ["order-issues", order.id],
            });
          }}
        />
      ) : null}
    </>
  );
}

function RefundCard({
  order,
  refund,
  isBuyer,
  ink,
  muted,
}: {
  order: OrderDetail;
  refund: NonNullable<OrderDetail["supportRefund"]>;
  isBuyer: boolean;
  ink: string;
  muted: string;
}) {
  const amount = formatMoney(refund.refundCents, refund.currency);
  const pending = refund.status === "PENDING_FUNDS";
  const before = refund.dueDeadline
    ? `, au plus tard le ${day(refund.dueDeadline)}`
    : "";
  const due = formatMoney(
    refund.sellerDueCents ?? refund.refundCents,
    refund.currency,
  );
  const shipping =
    (order.shippingCents ?? 0) > 0
      ? refund.shippingRefundCents > 0
        ? " Les frais de livraison sont inclus : le livreur n’a pas récupéré l’article."
        : " Les frais de livraison ne sont pas remboursés : le livreur avait récupéré l’article."
      : "";
  return (
    <View
      style={[styles.card, pending ? styles.pending : styles.refunded]}
      accessibilityRole="summary"
    >
      <Text style={[styles.cardTitle, { color: ink }]}>
        {pending
          ? `Remboursement de ${amount} accordé`
          : `${amount} remboursés${isBuyer ? " sur ton solde" : " au client"}`}
      </Text>
      <Text style={[styles.cardText, { color: muted }]}>
        {pending
          ? isBuyer
            ? `Le Business doit d’abord rendre l’argent de la vente${before}. Tu seras remboursé automatiquement.`
            : `Il faut ${due} sur ton portefeuille${before}. Sinon, tes Business seront suspendus.`
          : "Décision de l’équipe Kuetu Shop après le signalement."}
        {shipping}
      </Text>
    </View>
  );
}

function IssueSheet({
  orderId,
  onClose,
  onSent,
}: {
  orderId: string;
  onClose: () => void;
  onSent: () => void;
}) {
  const fenetre = useFenetre();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [type, setType] = useState("DEFECT");
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const close = useGuardedClose(onClose, { dirty: Boolean(text.trim() || photos.length), busy });
  const ready = text.trim().length >= MIN_TEXT;

  async function send() {
    if (!ready || busy) return;
    setBusy(true);
    try {
      await api(`/api/orders/${orderId}/issues`, {
        method: "POST",
        body: JSON.stringify({ type, description: text.trim(), photos }),
      });
      showToast("Souci signalé au Business", "success");
      onSent();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Envoi impossible",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      onRequestClose={close}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={close}
          accessibilityLabel="Fermer"
        />
        <View
          style={[
            styles.sheet,
            { backgroundColor: c.card, paddingBottom: insets.bottom + 16 },
            fenetre.feuille,
          ]}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 12 }}
          >
            <Text style={[styles.sheetTitle, { color: c.text }]}>
              Signaler un souci
            </Text>
            <Text style={[styles.cardText, { color: c.textMuted }]}>
              Le Business reçoit un message urgent. Si le souci est réel,
              l’équipe Kuetu Shop peut te rembourser l’article. Les frais de
              livraison sont rendus seulement si le livreur ne l’a jamais
              récupéré. Ne renvoie rien avant l’accord du Business : c’est
              lui qui te propose de rapporter l’article ou non. Si tu fais
              venir un livreur, chaque trajet est à tes frais.
            </Text>
            <View style={styles.types}>
              {TYPES.map(([key, label]) => {
                const on = key === type;
                return (
                  <Pressable
                    key={key}
                    onPress={() => setType(key)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    style={[
                      styles.type,
                      { borderColor: on ? BRAND.greenDeep : HAIRLINE },
                      on && styles.typeOn,
                    ]}
                  >
                    <Text style={[styles.typeText, { color: c.text }]}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput
              value={text}
              onChangeText={setText}
              multiline
              maxLength={1000}
              placeholder="Ex. la couture est déchirée à l’ouverture"
              placeholderTextColor={c.textMuted}
              accessibilityLabel="Décris le souci"
              style={[
                styles.input,
                { color: c.text, backgroundColor: c.background },
              ]}
            />
            <PhotoInput gallery max={MAX_PHOTOS} photos={photos} onChange={setPhotos} />
            {!ready ? (
              <Text style={[styles.cardText, { color: c.textMuted }]}>
                Décris le souci en {MIN_TEXT} caractères au moins.
              </Text>
            ) : null}
            <Pressable
              onPress={() => void send()}
              disabled={!ready || busy}
              accessibilityRole="button"
              style={[styles.send, (!ready || busy) && { opacity: 0.5 }]}
            >
              <Text style={styles.sendText}>
                {busy ? "Envoi…" : "Envoyer"}
              </Text>
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 4, marginTop: 12 },
  pending: {
    borderColor: "rgba(245,158,11,0.45)",
    backgroundColor: "rgba(245,158,11,0.12)",
  },
  refunded: {
    borderColor: "rgba(0,200,83,0.4)",
    backgroundColor: "rgba(0,200,83,0.12)",
  },
  cardTitle: { fontWeight: "800", fontSize: 15 },
  cardText: { fontSize: 13, lineHeight: 19 },
  ask: {
    marginTop: 12,
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  askText: { fontWeight: "700", fontSize: 14 },
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  sheet: {
    maxHeight: "88%",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 18,
  },
  sheetTitle: { fontSize: 19, fontWeight: "800" },
  types: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  type: {
    minHeight: 44,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    justifyContent: "center",
  },
  typeOn: { backgroundColor: "rgba(0,200,83,0.14)" },
  typeText: { fontSize: 13, fontWeight: "700" },
  input: {
    minHeight: 96,
    borderRadius: 14,
    padding: 12,
    fontSize: 15,
    textAlignVertical: "top",
  },
  send: {
    minHeight: 50,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: BRAND.greenDeep,
  },
  sendText: { color: "#fff", fontWeight: "800", fontSize: 15 },
});
