export type PublicFeeSettings = {
  depositFeeBps: number;
  depositCinetPayBps: number;
  depositFeePct: number;
  depositCinetPayPct: number;
  withdrawFeeBps: number;
  withdrawCinetPayBps: number;
  withdrawFeePct: number;
  withdrawCinetPayPct: number;
  transferExternalFeeBps: number;
  transferExternalCinetPayBps: number;
  transferExternalFeePct: number;
  transferExternalCinetPayPct: number;
  transferInternalFeeBps: number;
  transferInternalFeePct: number;
  saleFeeBpsDefault: number;
  saleFeePctDefault: number;
  shippingFeeBps: number;
  shippingFeePct: number;
};

export const DEFAULT_PUBLIC_FEES: PublicFeeSettings = {
  depositFeeBps: 500,
  depositCinetPayBps: 300,
  depositFeePct: 5,
  depositCinetPayPct: 3,
  withdrawFeeBps: 500,
  withdrawCinetPayBps: 300,
  withdrawFeePct: 5,
  withdrawCinetPayPct: 3,
  transferExternalFeeBps: 500,
  transferExternalCinetPayBps: 300,
  transferExternalFeePct: 5,
  transferExternalCinetPayPct: 3,
  transferInternalFeeBps: 0,
  transferInternalFeePct: 0,
  saleFeeBpsDefault: 500,
  saleFeePctDefault: 5,
  shippingFeeBps: 1000,
  shippingFeePct: 10,
};

export function netShipshopPct(feePct: number, cinetPct: number) {
  return Math.max(0, feePct - cinetPct);
}

/** Familles du graphique, comme sur le site : sept au plus. */
export const REVENUE_GROUPS: { label: string; sources: string[] }[] = [
  { label: "Commissions sur ventes", sources: ["sale"] },
  { label: "Livraisons", sources: ["shipping"] },
  { label: "Recharges et retraits", sources: ["deposit", "withdrawal", "transferExternal", "transferInternal"] },
  { label: "ShopBoost et ShopPro", sources: ["boost", "pro"] },
  { label: "Publicité", sources: ["ads"] },
  { label: "Cadeaux et billets", sources: ["gift", "ticket", "livePass", "livePassHeld"] },
  { label: "Autres", sources: ["challenges", "other"] },
];

export function groupAmounts(netBySource: Partial<Record<string, number>>) {
  return REVENUE_GROUPS.map((group) =>
    group.sources.reduce((sum, source) => sum + (netBySource[source] ?? 0), 0),
  );
}

export const REVENUE_SOURCE_LABELS: Record<string, string> = {
  deposit: "Recharges",
  withdrawal: "Retraits",
  transferExternal: "Envois mobile money",
  transferInternal: "Envois entre comptes",
  sale: "Commissions sur ventes",
  shipping: "Livraisons",
  ticket: "Billets",
  boost: "ShopBoost",
  pro: "Abonnements ShopPro",
  gift: "Cadeaux",
  ads: "Publicité",
  livePass: "Forfaits et rediffusions",
  livePassHeld: "Forfaits à reverser (artistes sans compte)",
  challenges: "Défis",
  other: "Autres",
};
