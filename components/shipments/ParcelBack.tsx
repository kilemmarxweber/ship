import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { ShipButton } from "@/components/ui/ShipButton";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import type { ComingBack } from "@/src/shipments";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

/** Livraison échouée : le point de retrait accepte le retour, puis confirme qu'il a le colis. */
export function ParcelBack({ back, courier, disabled }: { back: ComingBack; courier: string; disabled: boolean }) {
  const c = useColors();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<"authorize" | "confirm" | null>(null);

  async function send(step: "authorize" | "confirm", orderIds: string[], done: string) {
    setBusy(step);
    try {
      for (const id of orderIds) await api(`/api/orders/${id}/${step}-return`, { method: "POST" });
      showToast(done, "success");
    } catch (cause) {
      showToast(cause instanceof Error ? friendlyError(cause) : "Opération impossible", "error");
    } finally {
      setBusy(null);
      void queryClient.invalidateQueries({ queryKey: ["shipment"] });
    }
  }

  return (
    <View style={styles.block}>
      <Text accessibilityLiveRegion="polite" style={{ color: c.text, fontSize: 13, lineHeight: 19 }}>
        {back.asked.length
          ? `${courier} n’a pas pu livrer et demande à rapporter le colis.`
          : back.authorized
            ? `Retour autorisé : confirmez quand ${courier} vous a remis le colis.`
            : `Livraison échouée : ${courier} a encore le colis.`}
      </Text>
      {back.asked.length ? (
        <ShipButton
          label="Autoriser le retour"
          variant="green"
          busy={busy === "authorize"}
          disabled={disabled || busy !== null}
          onPress={() => void send("authorize", back.asked, "Retour autorisé : le livreur est prévenu")}
        />
      ) : null}
      <ShipButton
        label="J’ai le colis rapporté en main"
        variant={back.asked.length ? "ghost" : "green"}
        busy={busy === "confirm"}
        disabled={disabled || busy !== null}
        onPress={() => void send("confirm", back.orderIds, "Retour confirmé")}
      />
    </View>
  );
}

const styles = StyleSheet.create({ block: { gap: 10 } });
