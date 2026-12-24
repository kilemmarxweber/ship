import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import { ShipButton } from "@/components/ui/ShipButton";
import { receiveParcel } from "@/src/parcel-arrival";
import { useColors } from "@/src/use-colors";

/** Le livreur apporte le colis d'une autre boutique : code de l'étiquette (ou scan depuis Commandes). */
export function ParcelArrival() {
  const c = useColors();
  const queryClient = useQueryClient();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true);
    const done = await receiveParcel(code);
    setBusy(false);
    if (!done) return;
    setCode("");
    for (const key of ["shipment", "shipments", "order", "seller-orders"]) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  }

  return (
    <View style={styles.box}>
      <TextInput
        value={code}
        onChangeText={setCode}
        placeholder="SS-XXXX-XXXX"
        placeholderTextColor={c.textMuted}
        autoCapitalize="characters"
        autoCorrect={false}
        accessibilityLabel="Code de l’étiquette du colis reçu"
        style={[styles.input, { color: c.text, borderColor: c.fieldBorder, backgroundColor: c.fieldBg }]}
      />
      <ShipButton label="Colis reçu" variant="green" busy={busy} disabled={!code.trim()} onPress={() => void send()} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8 },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, minHeight: 48, fontSize: 16, fontWeight: "700", letterSpacing: 1.2 },
});
