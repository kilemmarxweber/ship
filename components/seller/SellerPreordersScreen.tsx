import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ShopPicker } from "@/components/profile/ShopPicker";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { PagedMore } from "@/components/ui/PagedMore";
import { ShipButton } from "@/components/ui/ShipButton";
import { api, ApiError, mediaUrl } from "@/src/api";
import { coverOf } from "@/src/media";
import { friendlyError } from "@/src/errors";
import { formatMoneyShort } from "@/src/format";
import { useBackLevel, useChanged } from "@/src/nav/back";
import { useSession } from "@/src/session";
import {
  activeAdvanceCents,
  createSupply,
  etaInputIso,
  etaLabel,
  formatEtaInput,
  markPreordersReady,
  preorderAction,
  receiptKey,
  SELLER_STAGE,
  setPreorderAutoReady,
  SUPPLY_STATUS,
  supplyAction,
  supplyIsOpen,
  variantLabel,
  type PreorderDashboard,
  type PreorderNeed,
  type PreorderRow,
  type PreorderSupply,
} from "@/src/shipdeal";
import { BRAND, HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { usePaged } from "@/src/use-paged";
import { trustWords } from "@/src/shop-words";
import { useColors } from "@/src/use-colors";
import { myShopsQuery } from "@/src/my-shops";

type Tab = "preorders" | "supply";
type ShopRow = { id: string; name: string; slug: string };

/** Formulaire ouvert sous une carte (une seule saisie à la fois). */
type Editing =
  | { kind: "quote" | "resolve" | "unready" | "unavailable"; id: string }
  | { kind: "receive" | "eta" | "verify"; id: string; receiptId?: string }
  | { kind: "supply"; id: string; need: PreorderNeed };

const WAITING = new Set(["SUPPLY_PENDING", "SUPPLYING", "PARTIALLY_RECEIVED"]);
const DANGER = "#FF4D4F";

function intOf(text: string) {
  const n = Number(text.replace(/\D/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function parseCents(text: string) {
  const value = Number(text.replace(",", ".").trim());
  return Number.isFinite(value) && value >= 0 ? Math.round(value * 100) : NaN;
}

/**
 * Espace vendeur des précommandes ShipDeal 2.0 (même adresse que le site :
 * `/shops/shipdeals`). Les étapes sont décidées par le serveur : chaque
 * bouton ne fait qu'une demande, refusée si la règle ne le permet pas.
 */
export function SellerPreordersScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const queryClient = useQueryClient();
  // Depuis la carte du fil : `shop` (bonne boutique) et `deal` (mise en avant).
  const params = useLocalSearchParams<{ tab?: string; shop?: string; deal?: string }>();
  const focusDeal = typeof params.deal === "string" ? params.deal : "";
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const [shopId, setShopId] = useState(typeof params.shop === "string" ? params.shop : "");
  const [tab, setTab] = useState<Tab>(
    params.tab === "supply" && !focusDeal ? "supply" : "preorders",
  );
  const [editing, setEditing] = useState<Editing | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<
    { title: string; message: string; label: string; run: () => Promise<void> } | null
  >(null);

  const shopsQ = useQuery({
    ...myShopsQuery<{ shops?: ShopRow[] }>(token),
    enabled: Boolean(token),
  });
  const shops = shopsQ.data?.shops ?? [];
  // Une boutique inconnue (lien ancien, autre compte) retombe sur la première.
  const activeShopId =
    (shopId && shops.some((row) => row.id === shopId) ? shopId : "") || shops[0]?.id || "";

  const dashKey = ["preorders-dashboard", token ?? "guest", activeShopId];
  const dashQ = useQuery({
    queryKey: dashKey,
    enabled: Boolean(token && activeShopId),
    queryFn: () =>
      api<PreorderDashboard>(`/api/shipdeals/preorders?shopId=${activeShopId}`),
  });
  const dash = dashQ.data;
  const shop = dash?.shops.find((row) => row.id === activeShopId) ?? dash?.shops[0];
  const allDeals = dash?.deals ?? [];
  // La précommande ouverte depuis la discussion passe en tête.
  const deals = focusDeal
    ? [
        ...allDeals.filter((row) => row.id === focusDeal),
        ...allDeals.filter((row) => row.id !== focusDeal),
      ]
    : allDeals;
  const pagedDeals = usePaged(deals, `d-${activeShopId}-${deals.length}`);

  const set = (key: string) => (value: string) => setForm((prev) => ({ ...prev, [key]: value }));
  function open(next: Editing, initial: Record<string, string> = {}) {
    setEditing(next);
    setForm(initial);
  }
  const closeForm = useBackLevel(editing !== null, () => setEditing(null), {
    dirty: useChanged(form, `${editing?.kind ?? ""}-${editing?.id ?? ""}`),
    busy: busy !== null,
  });
  const isOpen = (kind: Editing["kind"], id: string) =>
    editing?.kind === kind && editing.id === id;

  async function act(key: string, fn: () => Promise<unknown>, done: string) {
    setBusy(key);
    try {
      const result = await fn();
      const due =
        result && typeof result === "object" && "refundDue" in result
          ? (result as { refundDue?: { deadline?: string } | null }).refundDue
          : null;
      if (due) {
        // Annulation enregistrée, mais l'acheteur attend que l'avance revienne.
        showToast(
          `Annulation enregistrée. Remboursement en attente : recharge ton portefeuille avant le ${etaLabel(due.deadline) || "délai indiqué"}, sinon tes Business seront suspendus.`,
          "warning",
          { href: "/wallet" as Href, label: "Portefeuille" },
          { duration: 12_000 },
        );
      } else {
        showToast(done, "success");
      }
      setEditing(null);
      await queryClient.invalidateQueries({ queryKey: dashKey });
    } catch (cause) {
      // Avance déjà versée et portefeuille trop bas : le remboursement attend un rechargement.
      // REFUND_DUE : un remboursement attend déjà, la précommande est bloquée jusque-là.
      const code = cause instanceof ApiError ? cause.body?.code : undefined;
      const short = code === "SELLER_FUNDS_INSUFFICIENT" || code === "REFUND_DUE";
      showToast(
        friendlyError(cause, "Action impossible"),
        "error",
        short ? { href: "/wallet" as Href, label: "Portefeuille" } : null,
        short ? { duration: 10_000 } : undefined,
      );
    } finally {
      setBusy(null);
    }
  }

  const readyIds = deals
    .filter((row) => row.stage === "RECEIVED" && row.allocatedQty >= row.quantity)
    .map((row) => row.id);

  // ─── Rendu ─────────────────────────────────────────────────────────

  const field = [styles.input, { backgroundColor: c.background, color: c.text, borderColor: HAIRLINE }];

  function input(props: {
    k: string;
    label: string;
    numeric?: boolean;
    date?: boolean;
    placeholder?: string;
    multiline?: boolean;
  }) {
    return (
      <View key={props.k} style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <Text style={[styles.inputLabel, { color: c.textMuted }]}>{props.label}</Text>
        <TextInput
          style={[...field, styles.fill, props.multiline && styles.area]}
          value={form[props.k] ?? ""}
          onChangeText={(text) =>
            set(props.k)(props.date ? formatEtaInput(text) : props.numeric ? text.replace(/[^\d.,]/g, "") : text)
          }
          keyboardType={props.numeric || props.date ? "decimal-pad" : "default"}
          placeholder={props.placeholder ?? (props.date ? "JJ/MM/AAAA" : undefined)}
          placeholderTextColor={c.textMuted}
          maxLength={props.date ? 10 : props.multiline ? 300 : 60}
          multiline={props.multiline}
          accessibilityLabel={props.label}
        />
      </View>
    );
  }

  const formBox = [styles.formBox, { borderColor: HAIRLINE, backgroundColor: c.background }];

  function FormActions({ label, k, onSubmit, disabled }: { label: string; k: string; onSubmit: () => void; disabled?: boolean }) {
    return (
      <View style={styles.formActions}>
        <ShipButton label={label} busy={busy === k} disabled={disabled} onPress={onSubmit} />
        <Pressable
          onPress={closeForm}
          accessibilityRole="button"
          style={styles.cancel}
        >
          <Text style={[styles.cancelText, { color: c.textMuted }]}>Annuler</Text>
        </Pressable>
      </View>
    );
  }

  /** Texte de remboursement, avec la reprise de l'avance si elle a été versée. */
  function refundNote(row: PreorderRow, lead: string) {
    const advance = activeAdvanceCents(row);
    return advance > 0
      ? `${lead} Les ${formatMoneyShort(advance, row.currency)} déjà reçus sont repris sur ton portefeuille.`
      : lead;
  }

  function dealCard(row: PreorderRow) {
    const image = coverOf(row.product.images);
    const variant = variantLabel(row);
    const stage = row.stage ?? "SUPPLY_PENDING";
    const eta = etaLabel(row.estimatedReadyAt);
    const canReady = stage === "RECEIVED" && row.allocatedQty >= row.quantity;
    return (
      <View
        key={row.id}
        style={[
          styles.card,
          { backgroundColor: c.card, borderColor: row.late ? BRAND.orange : HAIRLINE },
          row.id === focusDeal && styles.cardFocus,
        ]}
      >
        <View style={styles.cardHead}>
          {image ? (
            <Image source={{ uri: image }} style={styles.thumb} contentFit="cover" />
          ) : (
            <View style={[styles.thumb, { backgroundColor: HAIRLINE }]} />
          )}
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={[styles.cardTitle, { color: c.text }]} numberOfLines={1}>
              {row.product.title}
            </Text>
            <Text style={[styles.cardMeta, { color: c.textMuted }]} numberOfLines={1}>
              {row.buyer.name ?? "Client"} · {row.quantity} u.{variant ? ` · ${variant}` : ""}
            </Text>
            <Text style={[styles.cardMeta, { color: c.textMuted }]} numberOfLines={1}>
              Payé {formatMoneyShort(row.negotiatedCents * row.quantity, row.currency)}
              {eta ? ` · prévu ${eta}` : ""}
            </Text>
          </View>
        </View>
        <View style={styles.badges}>
          <Badge text={SELLER_STAGE[stage]} tone={canReady || stage === "DELIVERY_REQUESTED" || stage === "CANCEL_REQUESTED" ? "action" : "info"} />
          {WAITING.has(stage) ? <Badge text={`${row.allocatedQty}/${row.quantity} reçues`} tone="info" /> : null}
          {row.late ? <Badge text="En retard" tone="warn" /> : null}
          {row.sellerAdvancedAt ? (
            row.sellerAdvanceReclaimedAt ? (
              <Badge text="Avance reprise" tone="info" />
            ) : (
              <Badge text={`Avance reçue · ${formatMoneyShort(row.sellerAdvanceCents ?? 0, row.currency)}`} tone="ok" />
            )
          ) : null}
        </View>

        {row.fulfillment?.type === "DELIVERY" && row.fulfillment.deliveryAddress ? (
          <Text style={[styles.cardMeta, { color: c.textMuted }]}>
            Livraison : {row.fulfillment.deliveryAddress}
            {row.fulfillment.contactPhone ? ` · ${row.fulfillment.contactPhone}` : ""}
          </Text>
        ) : null}
        {stage === "CANCEL_REQUESTED" && row.cancelReason ? (
          <Text style={[styles.cardMeta, { color: c.text }]}>Motif du client : {row.cancelReason}</Text>
        ) : null}

        <View style={styles.actions}>
          {canReady ? (
            <ShipButton
              label="Déclarer prête et notifier"
              icon="notifications"
              busy={busy === `ready-${row.id}`}
              onPress={() =>
                void act(`ready-${row.id}`, () => preorderAction(row.id, { action: "ready" }), "Client notifié : colis prêt")
              }
              style={{ alignSelf: "stretch" }}
            />
          ) : null}
          {stage === "DELIVERY_REQUESTED" && !isOpen("quote", row.id) ? (
            <ShipButton label="Indiquer les frais de livraison" icon="bicycle" onPress={() => open({ kind: "quote", id: row.id })} style={{ alignSelf: "stretch" }} />
          ) : null}
          {stage === "CANCEL_REQUESTED" && !isOpen("resolve", row.id) ? (
            <View style={styles.row2}>
              <Pill grow label="Refuser" onPress={() => open({ kind: "resolve", id: row.id })} />
              <Pill
                grow
                label="Accepter et rembourser"
                tone="danger"
                onPress={() =>
                  setConfirm({
                    title: "Accepter l’annulation ?",
                    message: refundNote(row, `Le client est remboursé de ${formatMoneyShort(row.negotiatedCents * row.quantity, row.currency)}.`),
                    label: "Rembourser",
                    run: () =>
                      act(`resolve-${row.id}`, () => preorderAction(row.id, { action: "resolve_cancel", accept: true }), "Annulation acceptée : client remboursé"),
                  })
                }
              />
            </View>
          ) : null}
          {stage === "READY" && !isOpen("unready", row.id) ? (
            <Pill label="Remettre en contrôle" onPress={() => open({ kind: "unready", id: row.id })} />
          ) : null}
          {WAITING.has(stage) && !isOpen("unavailable", row.id) ? (
            <View style={styles.pills}>
              <Pill
                label="Approvisionner"
                tone="action"
                onPress={() => {
                  setTab("supply");
                  setEditing(null);
                }}
              />
              <Pill label="Produit introuvable" tone="danger" onPress={() => open({ kind: "unavailable", id: row.id })} />
            </View>
          ) : null}
          {(stage === "FULFILLMENT_SELECTED" || stage === "COMPLETED") && row.orderId ? (
            <Pill label="Voir la commande de remise" onPress={() => router.push("/shops/orders" as Href)} />
          ) : null}
        </View>

        {isOpen("quote", row.id) ? (
          <View style={formBox}>
            {input({ k: "fee", label: `Frais de livraison (${row.currency === "CDF" ? "FC" : row.currency === "KW" ? "KW" : "$"})`, numeric: true })}
            <Text style={[styles.help, { color: c.textMuted }]}>Le client les voit, les accepte et les paie à part. Rien n’est débité sans son accord.</Text>
            <FormActions
              label="Envoyer au client"
              k={`quote-${row.id}`}
              disabled={!Number.isFinite(parseCents(form.fee ?? ""))}
              onSubmit={() =>
                void act(`quote-${row.id}`, () => preorderAction(row.id, { action: "quote", feeCents: parseCents(form.fee ?? "") }), "Frais envoyés au client")
              }
            />
          </View>
        ) : null}
        {isOpen("resolve", row.id) ? (
          <View style={formBox}>
            {input({ k: "note", label: "Pourquoi refuser ? (vu par le client)", multiline: true })}
            <FormActions
              label="Refuser l’annulation"
              k={`resolve-${row.id}`}
              onSubmit={() =>
                void act(
                  `resolve-${row.id}`,
                  () => preorderAction(row.id, { action: "resolve_cancel", accept: false, note: form.note?.trim() || null }),
                  "Annulation refusée",
                )
              }
            />
          </View>
        ) : null}
        {isOpen("unready", row.id) ? (
          <View style={formBox}>
            {input({ k: "reason", label: "Défaut constaté", multiline: true })}
            <FormActions
              label="Remettre en contrôle"
              k={`unready-${row.id}`}
              disabled={(form.reason ?? "").trim().length < 3}
              onSubmit={() =>
                void act(`unready-${row.id}`, () => preorderAction(row.id, { action: "unready", reason: (form.reason ?? "").trim() }), "Colis remis en contrôle")
              }
            />
          </View>
        ) : null}
        {isOpen("unavailable", row.id) ? (
          <View style={formBox}>
            {input({ k: "reason", label: "Motif (vu par le client)", multiline: true })}
            <Text style={[styles.help, { color: c.textMuted }]}>{refundNote(row, "Le client est remboursé intégralement du prix payé.")}</Text>
            <FormActions
              label="Déclarer indisponible"
              k={`unavailable-${row.id}`}
              disabled={(form.reason ?? "").trim().length < 3}
              onSubmit={() =>
                void act(`unavailable-${row.id}`, () => preorderAction(row.id, { action: "unavailable", reason: (form.reason ?? "").trim() }), "Client remboursé")
              }
            />
          </View>
        ) : null}
      </View>
    );
  }

  function needCard(need: PreorderNeed) {
    const image = mediaUrl(need.image);
    const id = `${need.productId}#${need.optionColor ?? ""}#${need.optionSize ?? ""}`;
    const variant = variantLabel(need);
    return (
      <View key={id} style={[styles.card, { backgroundColor: c.card, borderColor: need.uncoveredQty > 0 ? BRAND.orange : HAIRLINE }]}>
        <View style={styles.cardHead}>
          {image ? <Image source={{ uri: image }} style={styles.thumb} contentFit="cover" /> : <View style={[styles.thumb, { backgroundColor: HAIRLINE }]} />}
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={[styles.cardTitle, { color: c.text }]} numberOfLines={1}>{need.title}</Text>
            <Text style={[styles.cardMeta, { color: c.textMuted }]} numberOfLines={2}>
              {variant ? `${variant} · ` : ""}{need.neededQty} à fournir pour {need.deals} client{need.deals > 1 ? "s" : ""}
            </Text>
            <Text style={[styles.cardMeta, { color: c.textMuted }]} numberOfLines={1}>
              {need.incomingQty} en route · {need.unallocatedQty} reçues libres
            </Text>
          </View>
        </View>
        <View style={styles.badges}>
          {need.uncoveredQty > 0 ? <Badge text={`${need.uncoveredQty} sans approvisionnement`} tone="action" /> : <Badge text="Couvert" tone="ok" />}
          {need.late > 0 ? <Badge text={`${need.late} en retard`} tone="warn" /> : null}
        </View>
        {editing?.kind === "supply" && editing.id === id ? (
          <View style={formBox}>
            <View style={styles.row2}>
              {input({ k: "qty", label: "Quantité commandée", numeric: true })}
              {input({ k: "eta", label: "Arrivée estimée", date: true })}
            </View>
            {input({ k: "supplier", label: "Fournisseur (facultatif)" })}
            <FormActions
              label="Lancer l’approvisionnement"
              k={`supply-${id}`}
              disabled={intOf(form.qty ?? "") < 1 || ((form.eta ?? "").length > 0 && !etaInputIso(form.eta ?? ""))}
              onSubmit={() =>
                void act(
                  `supply-${id}`,
                  () =>
                    createSupply({
                      shopId: activeShopId,
                      productId: need.productId,
                      optionColor: need.optionColor,
                      optionSize: need.optionSize,
                      expectedQty: intOf(form.qty ?? ""),
                      supplierName: form.supplier?.trim() || null,
                      estimatedAt: etaInputIso(form.eta ?? "") ?? null,
                      status: "ORDERED",
                    }),
                  "Approvisionnement lancé : clients prévenus",
                )
              }
            />
          </View>
        ) : need.uncoveredQty > 0 ? (
          <ShipButton
            label="Lancer un approvisionnement"
            icon="cart"
            onPress={() => open({ kind: "supply", id, need }, { qty: String(need.uncoveredQty) })}
            style={{ alignSelf: "stretch" }}
          />
        ) : null}
      </View>
    );
  }

  function supplyCard(supply: PreorderSupply) {
    const variant = variantLabel(supply);
    const openLot = supplyIsOpen(supply.status);
    const pending = supply.receipts.filter((r) => r.status === "PENDING_CHECK");
    const eta = etaLabel(supply.estimatedAt);
    return (
      <View key={supply.id} style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
        <View style={{ gap: 2 }}>
          <Text style={[styles.cardTitle, { color: c.text }]} numberOfLines={1}>
            {supply.product.title}{variant ? ` · ${variant}` : ""}
          </Text>
          <Text style={[styles.cardMeta, { color: c.textMuted }]}>
            {supply.supplierName ? `${supply.supplierName} · ` : ""}
            {eta ? `arrivée estimée ${eta}` : "date à préciser"}
          </Text>
        </View>
        <View style={styles.badges}>
          <Badge text={SUPPLY_STATUS[supply.status]} tone={openLot ? "info" : "ok"} />
          <Badge text={`${supply.receivedQty}/${supply.expectedQty} reçues`} tone="info" />
          <Badge text={`${supply.allocatedQty} attribuées`} tone="info" />
          {supply.damagedQty > 0 ? <Badge text={`${supply.damagedQty} abîmées`} tone="warn" /> : null}
          {supply.unallocatedQty > 0 ? <Badge text={`${supply.unallocatedQty} libres`} tone="action" /> : null}
        </View>

        {pending.map((receipt) =>
          isOpen("verify", receipt.id) ? (
            <View key={receipt.id} style={formBox}>
              <Text style={[styles.help, { color: c.text }]}>Contrôle de {receipt.receivedQty} unité(s) reçue(s)</Text>
              <View style={styles.row2}>
                {input({ k: "accepted", label: "Bonnes", numeric: true })}
                {input({ k: "damaged", label: "Abîmées", numeric: true })}
              </View>
              <FormActions
                label="Valider le contrôle"
                k={`verify-${receipt.id}`}
                disabled={intOf(form.accepted ?? "") + intOf(form.damaged ?? "") > receipt.receivedQty}
                onSubmit={() =>
                  void act(
                    `verify-${receipt.id}`,
                    () =>
                      supplyAction(supply.id, {
                        action: "verify",
                        receiptId: receipt.id,
                        acceptedQty: intOf(form.accepted ?? ""),
                        damagedQty: intOf(form.damaged ?? ""),
                      }),
                    "Contrôle validé : unités attribuées",
                  )
                }
              />
            </View>
          ) : (
            <Pill
              key={receipt.id}
              label={`Contrôler la réception (${receipt.receivedQty} u.)`}
              tone="action"
              onPress={() => open({ kind: "verify", id: receipt.id }, { accepted: String(receipt.receivedQty), damaged: "0" })}
            />
          ),
        )}

        {isOpen("receive", supply.id) ? (
          <View style={formBox}>
            <View style={styles.row2}>
              {input({ k: "received", label: "Reçues", numeric: true })}
              {input({ k: "accepted", label: "Bonnes", numeric: true })}
              {input({ k: "damaged", label: "Abîmées", numeric: true })}
            </View>
            <Text style={[styles.help, { color: c.textMuted }]}>
              Seules les unités bonnes sont attribuées aux clients, dans l’ordre des paiements. Laisse « Bonnes » vide pour contrôler plus tard.
            </Text>
            <FormActions
              label="Enregistrer la réception"
              k={`receive-${supply.id}`}
              disabled={
                intOf(form.received ?? "") < 1 ||
                intOf(form.accepted ?? "") + intOf(form.damaged ?? "") > intOf(form.received ?? "")
              }
              onSubmit={() =>
                void act(
                  `receive-${supply.id}`,
                  () =>
                    supplyAction(supply.id, {
                      action: "receive",
                      idempotencyKey: form.key || receiptKey(),
                      receivedQty: intOf(form.received ?? ""),
                      acceptedQty: (form.accepted ?? "").trim() ? intOf(form.accepted ?? "") : null,
                      damagedQty: (form.damaged ?? "").trim() ? intOf(form.damaged ?? "") : null,
                    }),
                  "Réception enregistrée",
                )
              }
            />
          </View>
        ) : null}
        {isOpen("eta", supply.id) ? (
          <View style={formBox}>
            {input({ k: "eta", label: "Nouvelle date estimée", date: true })}
            {input({ k: "reason", label: "Motif du retard (vu par les clients)", multiline: true })}
            <FormActions
              label="Prévenir les clients"
              k={`eta-${supply.id}`}
              disabled={!etaInputIso(form.eta ?? "")}
              onSubmit={() =>
                void act(
                  `eta-${supply.id}`,
                  () =>
                    supplyAction(supply.id, {
                      action: "update",
                      estimatedAt: etaInputIso(form.eta ?? ""),
                      delayReason: form.reason?.trim() || null,
                    }),
                  "Nouvelle date envoyée aux clients",
                )
              }
            />
          </View>
        ) : null}

        {editing?.id !== supply.id ? (
          <View style={styles.actions}>
            {openLot ? (
              <ShipButton
                label="Enregistrer une réception"
                icon="cube"
                onPress={() => open({ kind: "receive", id: supply.id }, { key: receiptKey() })}
                style={{ alignSelf: "stretch" }}
              />
            ) : null}
            <View style={styles.pills}>
              {openLot && supply.status !== "IN_TRANSIT" && supply.receivedQty === 0 ? (
                <Pill
                  label="En route"
                  onPress={() =>
                    void act(`transit-${supply.id}`, () => supplyAction(supply.id, { action: "update", status: "IN_TRANSIT" }), "Lot marqué en route")
                  }
                />
              ) : null}
              {openLot ? <Pill label="Retard / nouvelle date" onPress={() => open({ kind: "eta", id: supply.id })} /> : null}
              {supply.unallocatedQty > 0 ? (
                <Pill
                  label="Attribuer aux clients"
                  tone="action"
                  onPress={() =>
                    void act(`alloc-${supply.id}`, () => supplyAction(supply.id, { action: "allocate" }), "Unités attribuées")
                  }
                />
              ) : null}
              {supply.unallocatedQty > 0 ? (
                <Pill
                  label={`Verser ${supply.unallocatedQty} au stock`}
                  onPress={() =>
                    setConfirm({
                      title: "Verser au stock libre ?",
                      message: `${supply.unallocatedQty} unité(s) en surplus deviennent vendables en achat classique. Impossible si des clients attendent encore ce produit.`,
                      label: "Verser",
                      run: () =>
                        act(`stock-${supply.id}`, () => supplyAction(supply.id, { action: "release_stock", quantity: supply.unallocatedQty }), "Surplus versé au stock"),
                    })
                  }
                />
              ) : null}
              {openLot && supply.receivedQty === 0 ? (
                <Pill
                  label="Annuler le lot"
                  tone="danger"
                  onPress={() =>
                    setConfirm({
                      title: "Annuler ce lot ?",
                      message: "Les précommandes rattachées repassent « à approvisionner ».",
                      label: "Annuler le lot",
                      run: () => act(`cancel-${supply.id}`, () => supplyAction(supply.id, { action: "cancel" }), "Lot annulé"),
                    })
                  }
                />
              ) : null}
            </View>
          </View>
        ) : null}
      </View>
    );
  }

  function Badge({ text, tone }: { text: string; tone: "info" | "action" | "warn" | "ok" }) {
    const color =
      tone === "action" ? BRAND.orange : tone === "warn" ? "#FF4D4F" : tone === "ok" ? c.emerald : c.textMuted;
    return (
      <View style={[styles.badge, { borderColor: color }]}>
        <Text style={[styles.badgeText, { color }]} numberOfLines={1}>{text}</Text>
      </View>
    );
  }

  function Pill({
    label,
    onPress,
    tone,
    grow,
  }: {
    label: string;
    onPress: () => void;
    tone?: "action" | "danger";
    /** Côte à côte : chaque bouton prend la moitié, texte sur 2 lignes si besoin. */
    grow?: boolean;
  }) {
    const color = tone === "action" ? BRAND.orange : tone === "danger" ? "#FF4D4F" : c.text;
    return (
      <Pressable
        onPress={onPress}
        disabled={busy != null}
        accessibilityRole="button"
        style={[
          styles.pill,
          grow && styles.pillGrow,
          { borderColor: tone ? color : HAIRLINE, opacity: busy != null ? 0.6 : 1 },
        ]}
      >
        <Text style={[styles.pillText, { color }]} numberOfLines={2}>
          {label}
        </Text>
      </Pressable>
    );
  }

  // ─── Écran ─────────────────────────────────────────────────────────

  const att = dash?.attention;
  const refundsDue = dash?.refundsDue ?? [];
  const dueTotals = new Map<string, number>();
  for (const row of refundsDue) {
    dueTotals.set(row.currency, (dueTotals.get(row.currency) ?? 0) + (row.sellerAdvanceCents ?? 0));
  }
  const dueDeadline = refundsDue
    .map((row) => row.refundDueDeadline)
    .filter((value): value is string => Boolean(value))
    .sort()[0];
  const suspended = shop?.suspendedReason === "PREORDER_REFUND_OVERDUE";
  const access = !dash
    ? null
    : !dash.featureEnabled
      ? "La précommande n’est pas encore ouverte sur Kuetu Shop. Tes précommandes payées continuent jusqu’à la remise."
      : shop && !shop.verified
        ? "Précommande réservée aux vendeurs vérifiés : fais valider ton identité vendeur (KYC) pour en envoyer."
        : shop && !shop.canPreorder
          ? `${trustWords(shop.businessType).verifiedShort} : l’équipe Kuetu Shop active la précommande pour les vendeurs pilotes.`
          : null;

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 12,
          paddingBottom: insets.bottom + 40,
          paddingHorizontal: 16,
          gap: 12,
        }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={dashQ.isRefetching}
            onRefresh={() => void dashQ.refetch()}
            tintColor={BRAND.orange}
          />
        }
      >
        <IconBackButton color={c.text} />
        <View>
          <Text style={[styles.title, { color: c.text }]}>Précommandes ShopDeal</Text>
          <Text style={[styles.lead, { color: c.textMuted }]}>
            Approvisionnement, réception, colis prêts et remise
          </Text>
        </View>

        {!token ? (
          <ShipButton label="Se connecter" onPress={openAuth} />
        ) : shopsQ.isLoading ? (
          <ActivityIndicator color={BRAND.orange} />
        ) : shops.length === 0 ? (
          <Text style={[styles.empty, { color: c.textMuted }]}>Aucun Business.</Text>
        ) : (
          <>
            {shops.length > 1 ? (
              <ShopPicker shops={shops} value={activeShopId} onChange={(id) => { setShopId(id); setEditing(null); }} />
            ) : null}

            {access ? (
              <View style={[styles.notice, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
                <Ionicons name="shield-checkmark-outline" size={18} color={c.textMuted} />
                <View style={{ flex: 1, gap: 8 }}>
                  <Text style={[styles.noticeText, { color: c.text }]}>{access}</Text>
                  {shop && !shop.verified && dash?.featureEnabled ? (
                    <Pressable onPress={() => router.push("/kyc" as Href)} accessibilityRole="link">
                      <Text style={styles.link}>Faire vérifier mon Business</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ) : null}

            {dashQ.isLoading ? (
              <ActivityIndicator color={BRAND.orange} />
            ) : dashQ.isError ? (
              <View style={[styles.notice, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
                <Text style={[styles.noticeText, { color: c.text }]}>
                  {friendlyError(dashQ.error, "Chargement impossible")}
                </Text>
                <Pill label="Réessayer" onPress={() => void dashQ.refetch()} />
              </View>
            ) : dash ? (
              <>
                {refundsDue.length ? (
                  <View
                    style={[styles.notice, { backgroundColor: c.card, borderColor: DANGER }]}
                    accessibilityRole="alert"
                  >
                    <Ionicons name="alert-circle-outline" size={18} color={DANGER} />
                    <View style={{ flex: 1, gap: 6 }}>
                      <Text style={[styles.noticeTitle, { color: DANGER }]}>
                        {refundsDue.length > 1
                          ? `${refundsDue.length} remboursements en attente`
                          : "Remboursement en attente"}
                      </Text>
                      <Text style={[styles.noticeText, { color: c.text }]}>
                        Précommande annulée alors que ton portefeuille ne couvrait plus l’avance reçue. Recharge-le de{" "}
                        <Text style={{ fontWeight: "800" }}>
                          {[...dueTotals.entries()].map(([currency, cents]) => formatMoneyShort(cents, currency)).join(" + ")}
                        </Text>
                        {dueDeadline ? (
                          <>
                            {" "}avant le <Text style={{ fontWeight: "800" }}>{etaLabel(dueDeadline)}</Text>
                          </>
                        ) : null}
                        {" "}: l’acheteur est alors remboursé automatiquement. D’ici là, retraits, transferts et nouvelles précommandes sont bloqués ; passé ce délai, tes Business sont suspendus jusqu’au remboursement.
                      </Text>
                      {refundsDue.map((row) => (
                        <Text key={row.id} style={[styles.cardMeta, { color: c.textMuted }]} numberOfLines={1}>
                          {row.product.title} · {row.buyer.name ?? "Client"} · {formatMoneyShort(row.sellerAdvanceCents ?? 0, row.currency)}
                          {row.refundDueSuspendedAt ? " · délai dépassé" : ""}
                        </Text>
                      ))}
                      <Pressable onPress={() => router.push("/wallet" as Href)} accessibilityRole="link">
                        <Text style={styles.link}>Recharger mon portefeuille</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : null}

                {suspended ? (
                  <View style={[styles.notice, { backgroundColor: c.card, borderColor: DANGER }]}>
                    <Ionicons name="pause-circle-outline" size={18} color={DANGER} />
                    <Text style={[styles.noticeText, { color: c.text, flex: 1 }]}>
                      Business suspendu : l’argent d’un remboursement client n’a pas été rendu à temps. Il est réactivé dès que l’acheteur est remboursé (voir ton portefeuille).
                    </Text>
                  </View>
                ) : null}

                {att ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.kpis}>
                    <Kpi label="À approvisionner" value={dash.needs.reduce((sum, need) => sum + (need.uncoveredQty > 0 ? 1 : 0), 0)} hot />
                    <Kpi label="À déclarer prêtes" value={att.readyToDeclare} hot />
                    <Kpi label="Réceptions à contrôler" value={att.receiptsToCheck} hot />
                    <Kpi label="Livraisons à chiffrer" value={att.deliveryToQuote} hot />
                    <Kpi label="Annulations" value={att.cancelRequests} hot />
                    <Kpi label="En retard" value={att.late} warn />
                  </ScrollView>
                ) : null}

                {shop ? (
                  <View style={[styles.setting, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.settingTitle, { color: c.text }]}>Notification automatique</Text>
                      <Text style={[styles.help, { color: c.textMuted }]}>
                        Tout reçu, contrôlé et attribué : le colis passe « prêt » et le client est prévenu. Sinon, tu déclares toi-même.
                      </Text>
                    </View>
                    <Switch
                      value={shop.shipDealAutoReady}
                      disabled={busy === "auto"}
                      onValueChange={(value) =>
                        void act("auto", () => setPreorderAutoReady(shop.id, value), value ? "Notification automatique activée" : "Tu déclares toi-même les colis prêts")
                      }
                      trackColor={{ true: BRAND.orange, false: HAIRLINE }}
                    />
                  </View>
                ) : null}

                <View style={[styles.tabs, { backgroundColor: c.card }]}>
                  {(
                    [
                      ["preorders", `Précommandes (${deals.length})`],
                      ["supply", `Approvisionnement (${dash.needs.length + dash.supplies.length})`],
                    ] as const
                  ).map(([key, label]) => {
                    const on = tab === key;
                    return (
                      <Pressable
                        key={key}
                        onPress={() => { setTab(key); setEditing(null); }}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                        style={[styles.tab, on && { backgroundColor: BRAND.orange }]}
                      >
                        <Text style={[styles.tabText, { color: on ? "#000" : c.textMuted }]} numberOfLines={1}>
                          {label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {tab === "preorders" ? (
                  <>
                    {readyIds.length > 1 ? (
                      <ShipButton
                        label={`Déclarer prêtes et notifier (${readyIds.length})`}
                        icon="notifications"
                        busy={busy === "ready-all"}
                        onPress={() =>
                          void act("ready-all", () => markPreordersReady(readyIds, activeShopId), "Clients notifiés un par un")
                        }
                      />
                    ) : null}
                    {pagedDeals.visible.map((row) => dealCard(row))}
                    {deals.length === 0 ? (
                      <Text style={[styles.empty, { color: c.textMuted }]}>
                        Aucune précommande en cours. Envoie une précommande depuis une conversation : « Faire une offre » puis « Précommande ».
                      </Text>
                    ) : null}
                    <PagedMore hasMore={pagedDeals.hasMore} remaining={pagedDeals.remaining} onMore={pagedDeals.more} />
                  </>
                ) : (
                  <>
                    {dash.needs.length > 0 ? (
                      <Text style={[styles.section, { color: c.text }]}>Besoins à couvrir</Text>
                    ) : null}
                    {dash.needs.map((need) => needCard(need))}
                    {dash.supplies.length > 0 ? (
                      <Text style={[styles.section, { color: c.text }]}>Lots d’approvisionnement</Text>
                    ) : null}
                    {dash.supplies.map((supply) => supplyCard(supply))}
                    {dash.needs.length === 0 && dash.supplies.length === 0 ? (
                      <Text style={[styles.empty, { color: c.textMuted }]}>Rien à approvisionner pour l’instant.</Text>
                    ) : null}
                  </>
                )}
              </>
            ) : null}
          </>
        )}
      </ScrollView>

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.title ?? ""}
        message={confirm?.message}
        confirmLabel={confirm?.label}
        cancelLabel="Retour"
        busy={busy != null}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const job = confirm;
          setConfirm(null);
          if (job) void job.run();
        }}
      />
    </View>
  );

  function Kpi({ label, value, hot, warn }: { label: string; value: number; hot?: boolean; warn?: boolean }) {
    const active = value > 0;
    const color = !active ? c.textMuted : warn ? "#FF4D4F" : hot ? BRAND.orange : c.text;
    return (
      <View style={[styles.kpi, { backgroundColor: c.card, borderColor: active ? color : HAIRLINE }]}>
        <Text style={[styles.kpiValue, { color }]}>{value}</Text>
        <Text style={[styles.kpiLabel, { color: c.textMuted }]} numberOfLines={2}>{label}</Text>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  title: { fontSize: 26, fontWeight: "800" },
  lead: { fontSize: 13, marginTop: 4 },
  empty: { textAlign: "center", fontSize: 13, lineHeight: 19, paddingVertical: 16 },
  notice: { flexDirection: "row", gap: 10, borderWidth: 1, borderRadius: 14, padding: 12 },
  noticeText: { fontSize: 13, lineHeight: 19 },
  noticeTitle: { fontSize: 14, fontWeight: "800" },
  link: { color: BRAND.orange, fontWeight: "800", fontSize: 13 },
  kpis: { gap: 8, paddingRight: 8 },
  kpi: { width: 112, borderWidth: 1, borderRadius: 14, padding: 10, gap: 2 },
  kpiValue: { fontSize: 22, fontWeight: "800" },
  kpiLabel: { fontSize: 11, lineHeight: 14 },
  setting: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 14, padding: 12 },
  settingTitle: { fontSize: 14, fontWeight: "800" },
  tabs: { flexDirection: "row", borderRadius: 14, padding: 4, gap: 4 },
  tab: { flex: 1, minHeight: 40, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  tabText: { fontWeight: "800", fontSize: 12.5 },
  section: { fontSize: 15, fontWeight: "800", marginTop: 4 },
  card: { borderWidth: 1, borderRadius: 16, padding: 12, gap: 8 },
  cardFocus: { borderWidth: 2, borderColor: BRAND.orange },
  cardHead: { flexDirection: "row", gap: 10 },
  thumb: { width: 52, height: 52, borderRadius: 12 },
  cardTitle: { fontSize: 14, fontWeight: "800" },
  cardMeta: { fontSize: 12, lineHeight: 17 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  badge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, maxWidth: "100%" },
  badgeText: { fontSize: 11, fontWeight: "700" },
  actions: { gap: 8 },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, minHeight: 36, justifyContent: "center" },
  pillGrow: { flex: 1, borderRadius: 14, paddingVertical: 6 },
  pillText: { fontSize: 12.5, fontWeight: "700", textAlign: "center" },
  row2: { flexDirection: "row", gap: 8 },
  formBox: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 8 },
  formActions: { gap: 2, marginTop: 2 },
  cancel: { alignSelf: "center", minHeight: 40, justifyContent: "center", paddingHorizontal: 16 },
  cancelText: { fontSize: 13, fontWeight: "700" },
  fill: { width: "100%", minWidth: 0 },
  inputLabel: { fontSize: 11.5, fontWeight: "600" },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  area: { minHeight: 64, textAlignVertical: "top" },
  help: { fontSize: 12, lineHeight: 17 },
});
