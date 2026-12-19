import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Reveal, SuccessBurst } from "@/components/motion/SuccessBurst";
import { ShipButton } from "@/components/ui/ShipButton";
import { haptic } from "@/src/animations/haptics";
import { mediaUrl } from "@/src/api";
import {
  handoverErrorText,
  pickedProof,
  readHandoverProof,
  sendHandover,
  type HandoverItem,
  type HandoverOrder,
  type HandoverProof,
} from "@/src/handover";
import { BRAND } from "@/src/theme";
import { useColors } from "@/src/use-colors";

/** Le vendeur enchaîne les remises : plus court que l'accueil d'un compte. */
const REVEAL_AT = 800;
const CTA_AT = 1050;

export type HandoverPhase =
  | { kind: "idle" }
  | { kind: "checking" }
  | {
      kind: "pick";
      proof: HandoverProof;
      shopName: string | null;
      items: HandoverItem[];
    }
  | {
      kind: "done";
      orderId: string;
      title: string;
      buyerName: string | null;
      remaining: number;
      /** Articles du même QR encore à remettre (choisis dans la liste). */
      next: Extract<HandoverPhase, { kind: "pick" }> | null;
    }
  | { kind: "notice"; title: string; text: string; orderId?: string }
  | { kind: "error"; message: string };

/** Étapes d'une remise, communes au scan et au code saisi. */
export function useHandover(orders: HandoverOrder[]) {
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<HandoverPhase>({ kind: "idle" });
  // La caméra renvoie le même QR plusieurs fois par seconde.
  const lock = useRef(false);

  async function send(
    proof: HandoverProof,
    list?: Extract<HandoverPhase, { kind: "pick" }>,
  ) {
    if (lock.current) return;
    lock.current = true;
    setPhase({ kind: "checking" });
    try {
      const result = await sendHandover(proof);
      if (result.kind === "pick") {
        setPhase({ ...result, proof });
      } else if (result.kind === "done") {
        const items = (list?.items ?? []).filter(
          (item) => item.id !== result.orderId,
        );
        setPhase({
          ...result,
          next: list && items.length > 0 ? { ...list, items } : null,
        });
      } else {
        setPhase(result);
      }
      if (result.kind !== "pick") {
        void queryClient.invalidateQueries({ queryKey: ["seller-orders"] });
        void queryClient.invalidateQueries({ queryKey: ["order"] });
      }
    } catch (cause) {
      haptic("error");
      setPhase({ kind: "error", message: handoverErrorText(cause) });
    } finally {
      lock.current = false;
    }
  }

  return {
    phase,
    submit(raw: string, from: "camera" | "typed") {
      if (!raw.trim() || lock.current) return;
      const proof = readHandoverProof(raw, orders, from);
      if ("error" in proof) {
        haptic("error");
        setPhase({ kind: "error", message: proof.error });
        return;
      }
      void send(proof);
    },
    choose(list: Extract<HandoverPhase, { kind: "pick" }>, orderId: string) {
      void send(pickedProof(list.proof, orderId), list);
    },
    show: setPhase,
    reset: () => setPhase({ kind: "idle" }),
  };
}

/**
 * Suite de la remise, en plein écran : vérification, choix de l'article,
 * réussite (même effet que « Compte créé ! ») puis action suivante.
 */
export function HandoverSteps({
  handover,
  againLabel,
  onAgain,
  onSeeOrder,
  onClose,
}: {
  handover: ReturnType<typeof useHandover>;
  /** « Scanner la commande suivante », « Commande suivante »… */
  againLabel: string;
  onAgain: () => void;
  onSeeOrder: (orderId: string) => void;
  onClose: () => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { phase } = handover;
  const page = [
    styles.page,
    {
      backgroundColor: c.background,
      paddingTop: insets.top + 24,
      paddingBottom: Math.max(insets.bottom, 16) + 16,
    },
  ];

  if (phase.kind === "idle") return null;

  if (phase.kind === "checking") {
    return (
      <View style={page}>
        <View style={styles.center}>
          <ActivityIndicator color={c.primary} size="large" />
          <Text style={[styles.text, { color: c.textMuted }]}>
            Vérification du code…
          </Text>
        </View>
      </View>
    );
  }

  if (phase.kind === "pick") {
    return (
      <View style={page}>
        <Text style={[styles.heading, { color: c.text }]} accessibilityRole="header">
          Quel article remets-tu ?
        </Text>
        <Text style={[styles.pickLead, { color: c.textMuted }]}>
          {phase.shopName ? `${phase.shopName} · ` : ""}
          {phase.items.length === 1
            ? "Il reste un article pour ce client."
            : `${phase.items.length} articles attendent ce client. Touche celui que tu donnes maintenant.`}
        </Text>
        <ScrollView
          style={styles.list}
          contentContainerStyle={{ gap: 10, paddingVertical: 14 }}
        >
          {phase.items.map((item) => {
            const cover = mediaUrl(item.images[0]);
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`Remettre ${item.title}`}
                onPress={() => handover.choose(phase, item.id)}
                style={({ pressed }) => [
                  styles.item,
                  {
                    backgroundColor: c.card,
                    borderColor: pressed ? BRAND.green : c.cardBorder,
                  },
                ]}
              >
                {cover ? (
                  <Image
                    source={{ uri: cover }}
                    style={styles.thumb}
                    contentFit="cover"
                  />
                ) : (
                  <View style={[styles.thumb, styles.noThumb]}>
                    <Ionicons name="cube-outline" size={22} color={c.textMuted} />
                  </View>
                )}
                <Text
                  style={[styles.itemTitle, { color: c.text }]}
                  numberOfLines={2}
                >
                  {item.title}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
              </Pressable>
            );
          })}
        </ScrollView>
        <ShipButton label="Fermer" variant="ghost" onPress={onClose} />
      </View>
    );
  }

  if (phase.kind === "done") {
    const { next, remaining } = phase;
    return (
      <View style={page}>
        <View style={styles.center}>
          <SuccessBurst />
          <Reveal delay={300} duration={320} from={10}>
            <Text
              style={[styles.title, { color: c.text }]}
              accessibilityRole="header"
            >
              Article remis !
            </Text>
          </Reveal>
          <Reveal delay={REVEAL_AT} style={styles.lead}>
            <Text style={[styles.product, { color: c.primary }]} numberOfLines={2}>
              {phase.title}
            </Text>
            <Text style={[styles.text, { color: c.textMuted }]}>
              {phase.buyerName
                ? `${phase.buyerName} doit maintenant confirmer la réception dans ShipShop.`
                : "Le client doit maintenant confirmer la réception dans ShipShop."}
            </Text>
            {remaining > 0 ? (
              <Text style={[styles.text, styles.remaining, { color: c.text }]}>
                {remaining === 1
                  ? "Il reste 1 article à remettre à ce client."
                  : `Il reste ${remaining} articles à remettre à ce client.`}
              </Text>
            ) : null}
          </Reveal>
        </View>
        <Reveal delay={CTA_AT} from={24} style={styles.actions}>
          <ShipButton
            label={next ? "Remettre l’article suivant" : againLabel}
            onPress={next ? () => handover.show(next) : onAgain}
          />
          <ShipButton
            label="Voir la commande"
            variant="ghost"
            onPress={() => onSeeOrder(phase.orderId)}
          />
          <ShipButton
            label="Retour aux commandes"
            variant="ghost"
            onPress={onClose}
          />
        </Reveal>
      </View>
    );
  }

  const orderId = phase.kind === "notice" ? phase.orderId : undefined;
  return (
    <View style={page}>
      <View style={styles.center}>
        <Ionicons
          name={phase.kind === "error" ? "close-circle" : "information-circle"}
          size={76}
          color={phase.kind === "error" ? c.live : c.primary}
        />
        <Text style={[styles.heading, { color: c.text }]} accessibilityRole="header">
          {phase.kind === "error" ? "Remise non validée" : phase.title}
        </Text>
        <Text style={[styles.text, { color: c.textMuted }]}>
          {phase.kind === "error" ? phase.message : phase.text}
        </Text>
      </View>
      <View style={styles.actions}>
        <ShipButton
          label={phase.kind === "error" ? "Réessayer" : againLabel}
          onPress={onAgain}
        />
        {orderId ? (
          <ShipButton
            label="Voir la commande"
            variant="ghost"
            onPress={() => onSeeOrder(orderId)}
          />
        ) : null}
        <ShipButton
          label="Retour aux commandes"
          variant="ghost"
          onPress={onClose}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 24 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.3,
    textAlign: "center",
  },
  heading: { fontSize: 22, fontWeight: "800", textAlign: "center" },
  lead: { alignItems: "center", gap: 6, maxWidth: 360 },
  product: { fontSize: 17, fontWeight: "800", textAlign: "center" },
  text: { fontSize: 15, lineHeight: 21, textAlign: "center", maxWidth: 360 },
  remaining: { fontWeight: "700", marginTop: 6 },
  actions: { width: "100%", maxWidth: 440, alignSelf: "center", gap: 10 },
  pickLead: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 6,
  },
  list: { flex: 1 },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    borderRadius: 16,
    borderWidth: 1,
  },
  thumb: { width: 56, height: 56, borderRadius: 12 },
  noThumb: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(127,127,140,0.16)",
  },
  itemTitle: { flex: 1, fontSize: 15, fontWeight: "700" },
});
