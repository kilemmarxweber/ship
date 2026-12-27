/**
 * Affiche les questions de `askConfirm`. Monté une fois à la racine ; sur iOS
 * il passe par une surcouche, pour rester visible devant une autre modale.
 */
import { Platform, StyleSheet, View } from "react-native";
import { FullWindowOverlay } from "react-native-screens";

import { ConfirmCard, ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { answerConfirm, useConfirm } from "@/src/confirm";

export function ConfirmHost() {
  const ask = useConfirm((state) => state.ask);
  if (!ask) return null;
  const props = {
    title: ask.title,
    message: ask.message,
    confirmLabel: ask.confirmLabel ?? "Confirmer",
    cancelLabel: ask.cancelLabel ?? "Retour",
    destructive: ask.destructive ?? true,
    onCancel: () => answerConfirm(false),
    onConfirm: () => answerConfirm(true),
  };
  if (Platform.OS === "ios") {
    return (
      <FullWindowOverlay>
        <View style={StyleSheet.absoluteFill}>
          <ConfirmCard {...props} />
        </View>
      </FullWindowOverlay>
    );
  }
  return <ConfirmDialog key={ask.id} open {...props} />;
}
