import type { Href } from "expo-router";

/** Article acheté depuis le direct : la ligne du panier à payer seule. */
export type LiveCheckoutLine = {
  productId: string;
  color: string | null;
  size: string | null;
};

export type LivePaid = {
  /** Que faire du colis (même phrase qu'au panier). */
  message: string;
  /** Écran de la commande payée, avec son QR. */
  path: Href;
};

/** Panier ouvert par-dessus le direct (voir LiveCheckoutSheet). */
export type CartInLive = {
  line: LiveCheckoutLine;
  onClose: () => void;
  onPaid: (paid: LivePaid) => void;
};
