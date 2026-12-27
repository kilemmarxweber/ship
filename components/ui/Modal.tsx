/**
 * `Modal` de React Native, branchée sur le retour commun : le geste depuis le
 * bord gauche, le Retour du téléphone et Échap font ce que fait sa croix
 * (`onRequestClose`), après l'étape ouverte à l'intérieur s'il y en a une.
 *
 * À utiliser à la place de celle de React Native. Une fenêtre a sa propre
 * surface sur Android : sans cette enveloppe, aucun geste n'y arrive. Sans
 * `onRequestClose` (question obligatoire), le retour ne fait rien.
 */
import { useLayoutEffect } from "react";
import { Modal as NativeModal, StyleSheet, type ModalProps } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { SwipeArea } from "@/components/nav/SwipeBack";
import { backLevels, goBack, useGuardedClose } from "@/src/nav/back";

export function Modal({ visible = true, onRequestClose, children, ...props }: ModalProps) {
  const close = useGuardedClose(() => (onRequestClose as (() => void) | undefined)?.());
  // Avant les effets du contenu : une étape ouverte dedans passe devant.
  useLayoutEffect(() => {
    if (!visible) return;
    return backLevels.openLevel({ close });
  }, [visible, close]);

  return (
    <NativeModal {...props} visible={visible} onRequestClose={() => goBack()}>
      <GestureHandlerRootView style={styles.fill}>
        <SwipeArea enabled={Boolean(onRequestClose)}>{children}</SwipeArea>
      </GestureHandlerRootView>
    </NativeModal>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
