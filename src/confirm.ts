/**
 * Question posée avant d'annuler, de supprimer ou de retirer quelque chose.
 * `ConfirmHost`, monté à la racine, l'affiche par-dessus l'écran ou la fenêtre
 * en cours ; `Alert.alert` ne montre rien sur le web.
 */
import { create } from "zustand";

export type ConfirmInput = {
  title: string;
  message?: string;
  /** Bouton qui fait l'action : « Supprimer », « Annuler la demande »… */
  confirmLabel?: string;
  /** Bouton qui ne fait rien. « Retour » : « Annuler » serait ambigu. */
  cancelLabel?: string;
  destructive?: boolean;
};

export type ConfirmAsk = ConfirmInput & { id: number; resolve: (ok: boolean) => void };

export const useConfirm = create<{ ask: ConfirmAsk | null }>(() => ({ ask: null }));

let serial = 0;

/** Vrai si la personne confirme. Une nouvelle question annule la précédente. */
export function askConfirm(input: ConfirmInput) {
  return new Promise<boolean>((resolve) => {
    useConfirm.getState().ask?.resolve(false);
    serial += 1;
    useConfirm.setState({ ask: { ...input, id: serial, resolve } });
  });
}

export function answerConfirm(ok: boolean) {
  const { ask } = useConfirm.getState();
  useConfirm.setState({ ask: null });
  ask?.resolve(ok);
}
