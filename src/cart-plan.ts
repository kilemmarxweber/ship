/** Réponse de `/api/cart/plan` : les courses et collectes que le paiement créera. */
export type PlanMission = {
  key: string;
  shops: { id: string; name: string; feeCents: number; currency: string }[];
  /** Null : boutiques en monnaies différentes, voir le détail. */
  feeCents: number | null;
  currency: string | null;
  distanceKm: number;
  etaMinutes: number;
  courier: boolean;
  selfDelivery: boolean;
};

export type PlanCollect = {
  key: string;
  shops: string[];
  lead: string;
  from: string;
  to: string;
  feeCents: number;
  currency: string;
  savingCents: number;
};

export type CartPlan = {
  missions: PlanMission[];
  collects: PlanCollect[];
  unavailable: { shopId: string; error: string }[];
  shippingCents: number;
};
