import { create } from "zustand";

export type Reception = "DELIVERY" | "PICKUP";

/** Livraison ou retrait choisi dans le volet d'achat : le panier le reprend. */
export const useReception = create<{ wanted: Reception | null }>(() => ({ wanted: null }));
