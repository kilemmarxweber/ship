/**
 * Article livré qui pose problème : la course payée par le client pour le
 * rapporter à la boutique, ou pour le recevoir à nouveau. Même carte pour le
 * client (prix, paiement, code) et pour la boutique (proposition, code).
 */
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";

import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ApiError, api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { BRAND, palettes } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

export type IssueReturn = "NONE" | "AUTHORIZED" | "RECEIVED";
type Kind = "ISSUE_BACK" | "ISSUE_AGAIN";

type RunState = {
  returnState: IssueReturn;
  redeliver: boolean;
  run: {
    id: string;
    kind: Kind;
    status: string;
    statusLabel: string;
    courier: { name: string; phone: string | null } | null;
    code: string | null;
    feeCents?: number;
    currency?: string;
    canCancel?: boolean;
  } | null;
  offer: {
    kind: Kind;
    cents: number;
    currency: string;
    courier: string;
    sameCourier: boolean;
    addressId: string;
    addresses: { id: string; text: string }[];
  } | null;
  unavailable: string | null;
  canOffer: boolean;
};

/** Course en cours, pour que les boutons autour de la carte suivent : « MOVING » = le livreur a l'article. */
export type OpenRun = "BACK" | "BACK_MOVING" | "AGAIN" | "AGAIN_MOVING" | null;

const REFRESH_MS = 8000;

export function IssueRunCard({
  orderId,
  issueId,
  viewer,
  returnState,
  onReturnState,
  onRun,
  light = false,
}: {
  orderId: string;
  issueId: string;
  viewer: "BUYER" | "SHOP";
  /** État affiché autour de la carte. */
  returnState?: IssueReturn;
  /** Le livreur ou l'autre partie a fait avancer le dossier. */
  onReturnState: () => void;
  onRun?: (run: OpenRun) => void;
  /** Posée sur une carte claire, même en thème sombre. */
  light?: boolean;
}) {
  const themed = useColors();
  const c = light ? palettes.light : themed;
  const queryClient = useQueryClient();
  const [addressId, setAddressId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [poor, setPoor] = useState(false);
  const [asking, setAsking] = useState(false);
  const url = `/api/orders/${orderId}/issues/${issueId}/run`;
  const query = useQuery({
    queryKey: ["issue-run", issueId, returnState, addressId],
    queryFn: () => api<RunState>(addressId ? `${url}?addressId=${encodeURIComponent(addressId)}` : url),
    placeholderData: keepPreviousData,
    retry: false,
    refetchInterval: ({ state }) =>
      (state.data?.run && state.data.run.status !== "COMPLETED") || state.data?.redeliver ? REFRESH_MS : false,
  });
  const state = query.data;
  const moved = Boolean(!query.isPlaceholderData && state && returnState && state.returnState !== returnState);
  useEffect(() => {
    if (moved) onReturnState();
    // Une fois par changement, pas à chaque rendu du parent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moved]);

  const current = state?.run;
  const openRun: OpenRun =
    current && current.status !== "COMPLETED"
      ? `${current.kind === "ISSUE_BACK" ? "BACK" : "AGAIN"}${current.status === "IN_TRANSIT" ? "_MOVING" : ""}`
      : null;
  useEffect(() => {
    onRun?.(openRun);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRun]);

  async function send(body: object, done: string) {
    setBusy(true);
    setPoor(false);
    try {
      const next = await api<RunState>(url, { method: "POST", body: JSON.stringify(body) });
      queryClient.setQueryData(["issue-run", issueId, returnState, addressId], next);
      void queryClient.invalidateQueries({ queryKey: ["wallet"] });
      showToast(done, "success");
    } catch (cause) {
      const code = cause instanceof ApiError ? cause.body.code : null;
      setPoor(code === "INSUFFICIENT_FUNDS");
      if (code === "PRICE_CHANGED") void query.refetch();
      showToast(friendlyError(cause, "Action impossible"), "error");
    } finally {
      setBusy(false);
    }
  }

  // Ancien serveur : la carte n'apparaît pas, le retour en personne reste possible.
  if (!state) return null;
  const { run, offer } = state;
  const buyer = viewer === "BUYER";
  const muted = [styles.text, { color: c.textMuted }];
  const strong = [styles.text, styles.bold, { color: c.text }];
  const box = [styles.box, { backgroundColor: c.card, borderColor: c.cardBorder }];
  const button = (label: string, onPress: () => void, go = false) => (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      style={[styles.button, go ? styles.go : { borderWidth: 1, borderColor: c.cardBorder }, busy && { opacity: 0.6 }]}
    >
      <Text style={[styles.buttonText, { color: go ? "#fff" : c.text }]}>{label}</Text>
    </Pressable>
  );

  if (run && run.status !== "COMPLETED") {
    const back = run.kind === "ISSUE_BACK";
    const name = run.courier?.name ?? null;
    const phone = run.courier?.phone;
    const moving = run.status === "IN_TRANSIT";
    const toward = back ? (buyer ? "la boutique" : "ta boutique") : buyer ? "toi" : "le client";
    return (
      <View style={box}>
        <Text style={[styles.title, { color: c.text }]}>
          {back
            ? buyer
              ? "Un livreur rapporte ton article"
              : "Un livreur te rapporte l’article"
            : buyer
              ? "Un livreur t’apporte l’article"
              : "Un livreur porte l’article au client"}
        </Text>
        <Text style={muted}>
          {name
            ? moving
              ? `${name} a l’article, en route vers ${toward}.`
              : `${name} : ${run.statusLabel.toLowerCase()}. ${back ? (buyer ? "Départ : chez toi." : "Départ : chez le client.") : "Départ : à la boutique."}`
            : "Recherche d’un livreur en cours."}
          {run.feeCents != null && run.currency ? ` Course payée : ${formatMoney(run.feeCents, run.currency)}.` : ""}
        </Text>
        {run.code ? (
          <View style={[styles.code, { backgroundColor: c.background }]}>
            <Text style={[...muted, { textAlign: "center" }]}>
              {buyer && !back
                ? "Regarde l’article, puis donne ce code au livreur"
                : "Donne ce code au livreur quand il prend l’article"}
            </Text>
            <Text
              style={[styles.codeText, { color: c.text }]}
              accessibilityLabel={`Code ${run.code.split("").join(" ")}`}
              selectable
            >
              {run.code.slice(0, 3)} {run.code.slice(3)}
            </Text>
          </View>
        ) : null}
        {!buyer && back ? (
          <Text style={strong}>
            {moving
              ? "Quand tu as l’article en main, appuie sur « J’ai reçu l’article » devant le livreur."
              : "Tu pourras confirmer la réception quand le livreur aura pris l’article."}
          </Text>
        ) : null}
        <View style={styles.row}>
          {phone ? button(`Appeler ${name}`, () => void Linking.openURL(`tel:${phone}`)) : null}
          {run.canCancel ? button("Annuler la course", () => setAsking(true)) : null}
        </View>
        <ConfirmDialog
          open={asking}
          title="Annuler la course ?"
          message="Son prix revient en entier sur ton portefeuille."
          confirmLabel="Annuler la course"
          cancelLabel="Garder"
          busy={busy}
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false);
            void send({ action: "cancel" }, "Course annulée et remboursée");
          }}
        />
      </View>
    );
  }

  if (buyer && (offer || state.unavailable)) {
    const back = state.returnState === "AUTHORIZED";
    return (
      <View style={box}>
        <Text style={[styles.title, { color: c.text }]}>
          {back ? "Tu ne veux pas te déplacer ?" : "Recevoir l’article à nouveau"}
        </Text>
        {offer ? (
          <>
            <Text style={muted}>
              {offer.courier}
              {offer.sameCourier ? ", le livreur de cette commande," : ""}{" "}
              {back
                ? "peut venir prendre l’article et le rapporter à la boutique."
                : "peut aller chercher l’article à la boutique et te l’apporter. Tu peux aussi passer le prendre."}{" "}
              La course est à tes frais.
            </Text>
            {offer.addresses.length > 1 ? (
              <View style={{ gap: 6 }} accessibilityRole="radiogroup">
                {offer.addresses.map((row) => {
                  const on = row.id === offer.addressId;
                  return (
                    <Pressable
                      key={row.id}
                      onPress={() => setAddressId(row.id)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                      style={[styles.address, { borderColor: on ? BRAND.greenDeep : c.cardBorder }]}
                    >
                      <Text style={[styles.text, on && styles.bold, { color: c.text }]}>{row.text}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <Text style={muted}>Adresse : {offer.addresses[0]?.text}</Text>
            )}
            {button(
              busy ? "Paiement…" : `Payer ${formatMoney(offer.cents, offer.currency)} et faire venir ${offer.courier}`,
              () =>
                void send(
                  { action: "pay", addressId: offer.addressId, cents: offer.cents, currency: offer.currency },
                  "Course payée : le livreur est prévenu",
                ),
              true,
            )}
            <Text style={muted}>Remboursée en entier si tu l’annules avant que le livreur ait l’article.</Text>
            {poor ? button("Recharger mon portefeuille", () => router.push("/wallet")) : null}
          </>
        ) : (
          <Text style={muted}>{state.unavailable}</Text>
        )}
      </View>
    );
  }

  if (!buyer && state.canOffer) {
    return button(
      "Faire livrer au client, à ses frais",
      () => void send({ action: "offer" }, "Proposé : le client voit le prix et paie la course"),
      true,
    );
  }
  if (!buyer && state.redeliver) {
    return <Text style={muted}>Livraison proposée : le client doit payer la course, ou passer prendre l’article.</Text>;
  }
  if (run?.kind === "ISSUE_AGAIN" && state.returnState === "NONE") {
    return (
      <Text style={strong}>
        {buyer ? "L’article t’a été livré à nouveau." : "L’article a été remis au client. Tu peux clore le signalement."}
      </Text>
    );
  }
  return null;
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 8, marginTop: 8 },
  title: { fontSize: 14, fontWeight: "800" },
  text: { fontSize: 13, lineHeight: 19 },
  bold: { fontWeight: "700" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  button: {
    minHeight: 44,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  go: { backgroundColor: BRAND.greenDeep },
  buttonText: { fontSize: 14, fontWeight: "800", textAlign: "center" },
  code: { borderRadius: 12, padding: 10, gap: 2 },
  codeText: { fontSize: 26, fontWeight: "800", letterSpacing: 4, textAlign: "center" },
  address: { borderWidth: 1, borderRadius: 10, padding: 10, minHeight: 44, justifyContent: "center" },
});
