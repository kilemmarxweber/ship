/**
 * Demande du code PIN au moment de payer. `src/api.ts` l'ouvre quand le serveur
 * répond PIN_REQUIRED, ou PIN_SETUP_REQUIRED (panier) : le code se crée alors
 * avant de payer. `PinPromptHost` l'affiche.
 */
import { create } from "zustand";

export type PinAmount = { currency: string; cents: number };

/** Ce que l'écran affiche : le serveur ne débitera jamais davantage. */
export type PinContext = { amounts: PinAmount[]; title?: string };

export type PinAsk = PinContext & {
  id: number;
  /** Pas encore de code : proposer de le créer. */
  setup: boolean;
  /** Envoie l'opération avec ce code. */
  submit: (pin: string) => Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
};

export const usePinPrompt = create<{ ask: PinAsk | null }>(() => ({ ask: null }));

/**
 * Montants du panier par devise, tels que le serveur les débitera. `fees` :
 * transport boutique par boutique ; sans lui, le total va à chaque devise.
 */
export function cartAmounts(
  lines: { currency?: string | null; priceCents: number; quantity?: number | null }[],
  shippingCents: number,
  fees?: { currency: string; feeCents: number }[],
): PinAmount[] {
  const totals = new Map<string, number>();
  const add = (currency: string, cents: number) => totals.set(currency, (totals.get(currency) ?? 0) + cents);
  for (const line of lines) add(line.currency ?? "USD", line.priceCents * Math.max(1, line.quantity ?? 1));
  if (shippingCents > 0) {
    const codes = [...totals.keys()];
    if (codes.length > 1 && fees?.length) for (const fee of fees) add(fee.currency, fee.feeCents);
    else for (const code of codes) add(code, shippingCents);
  }
  return [...totals].map(([currency, cents]) => ({ currency, cents }));
}

let serial = 0;

export function askPin<T>(input: PinContext & { setup: boolean; submit: (pin: string) => Promise<T> }) {
  return new Promise<T>((resolve, reject) => {
    usePinPrompt.getState().ask?.reject(new Error("Paiement annulé"));
    serial += 1;
    usePinPrompt.setState({
      ask: { ...input, id: serial, resolve: resolve as (value: unknown) => void, reject },
    });
  });
}

export const closePinPrompt = () => usePinPrompt.setState({ ask: null });
