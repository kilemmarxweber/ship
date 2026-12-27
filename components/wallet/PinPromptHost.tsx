/**
 * Fenêtre du code PIN au moment de payer. Montée une fois à la racine ; sur
 * iOS elle passe par une surcouche, pour rester visible devant une autre modale.
 */
import { router, type Href } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FullWindowOverlay } from "react-native-screens";

import { PIN_LENGTH, PinPad } from "@/components/wallet/PinPad";
import { ApiError } from "@/src/api";
import { formatMoney } from "@/src/format";
import { useColors } from "@/src/use-colors";
import { closePinPrompt, usePinPrompt, type PinAsk } from "@/src/wallet-pin-prompt";

/** Refus que retaper le code ne changera pas. */
const BLOCKING = new Set(["PIN_LOCKED", "PIN_DISABLED", "WALLET_FROZEN"]);

export function PinPromptHost() {
  const ask = usePinPrompt((state) => state.ask);
  return ask ? <PinSheet key={ask.id} ask={ask} /> : null;
}

function PinSheet({ ask }: { ask: PinAsk }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const amount = ask.amounts.map((row) => formatMoney(row.cents, row.currency)).join(" + ");

  function cancel() {
    if (busy) return;
    closePinPrompt();
    ask.reject(new Error("Paiement annulé"));
  }

  async function submit(code: string) {
    setBusy(true);
    setError(null);
    try {
      const result = await ask.submit(code);
      closePinPrompt();
      ask.resolve(result);
    } catch (cause) {
      const body = cause instanceof ApiError ? cause.body : {};
      const reason = typeof body.code === "string" ? body.code : "";
      const message = typeof body.error === "string" ? body.error : "";
      if (reason === "PIN_INVALID") {
        const left = Number(body.attemptsLeft);
        setError(
          left > 0
            ? `Code incorrect. ${left} essai${left > 1 ? "s" : ""} avant blocage.`
            : "Code incorrect.",
        );
      } else if (BLOCKING.has(reason)) {
        setBlocked(message);
      } else {
        closePinPrompt();
        ask.reject(cause);
        return;
      }
      setPin("");
      setBusy(false);
    }
  }

  function change(next: string) {
    setPin(next);
    if (next.length === PIN_LENGTH) void submit(next);
    else if (next) setError(null);
  }

  const content = (
    <View style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={cancel} accessibilityLabel="Fermer" />
      <View style={[styles.sheet, { backgroundColor: c.card, paddingBottom: insets.bottom + 14 }]}>
        <Text style={[styles.title, { color: c.text }]}>{ask.title ?? "Confirme avec ton code PIN"}</Text>
        {amount ? <Text style={[styles.amount, { color: c.text }]}>{amount}</Text> : null}
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.message, { color: error || blocked ? "#EF4444" : c.textMuted }]}
        >
          {blocked ?? error ?? "Code PIN du portefeuille"}
        </Text>
        {blocked ? null : busy ? (
          <ActivityIndicator size="large" color={c.text} style={styles.busy} />
        ) : (
          <PinPad value={pin} onChange={change} />
        )}
        <View style={styles.links}>
          <Pressable hitSlop={10} disabled={busy} onPress={cancel}>
            <Text style={[styles.link, { color: c.textMuted }]}>Annuler</Text>
          </Pressable>
          <Pressable
            hitSlop={10}
            disabled={busy}
            onPress={() => {
              cancel();
              router.push("/profile/wallet-pin" as Href);
            }}
          >
            <Text style={[styles.link, { color: c.text }]}>
              {blocked ? "Gérer mon code PIN" : "Code oublié ?"}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );

  if (Platform.OS === "ios") {
    return (
      <FullWindowOverlay>
        <View style={StyleSheet.absoluteFill}>{content}</View>
      </FullWindowOverlay>
    );
  }
  return (
    <Modal visible transparent animationType="slide" onRequestClose={cancel} statusBarTranslucent>
      {content}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 20,
    paddingHorizontal: 20,
    alignItems: "center",
    gap: 10,
  },
  title: { fontSize: 17, lineHeight: 22, fontWeight: "800", textAlign: "center" },
  amount: { fontSize: 28, lineHeight: 34, fontWeight: "900", textAlign: "center" },
  message: { fontSize: 14, lineHeight: 19, fontWeight: "600", textAlign: "center" },
  busy: { height: 272 },
  links: { flexDirection: "row", justifyContent: "space-between", alignSelf: "stretch", paddingTop: 6 },
  link: { fontSize: 14, fontWeight: "700" },
});
