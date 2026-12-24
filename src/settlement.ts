/** Copie de shop/src/lib/settlement.ts : types et libellés du règlement vendeur. */
export type SettlementStatus = "pending" | "available" | "adjusting" | "refunded";

export type Settlement = {
  currency: string;
  grossCents: number;
  feeBps: number;
  commissionCents: number;
  creatorCents: number;
  netCents: number;
  status: SettlementStatus;
  /** Avant la remise : le taux définitif est fixé à la confirmation. */
  estimated: boolean;
  /** Remboursement après remise : ce que la boutique rend. */
  returnCents: number;
};

export const SETTLEMENT_LABEL: Record<SettlementStatus, string> = {
  pending: "En attente",
  available: "Disponible",
  adjusting: "Ajusté, à rendre",
  refunded: "Remboursé",
};

/** 450 → « 4,5 % ». */
export function ratePct(bps: number) {
  return `${(bps / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %`;
}
