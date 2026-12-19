/**
 * Types et libellés partagés du tableau de bord ShipBoost (vendeur).
 * Les chiffres viennent du serveur ; l'app ne calcule aucune statistique.
 */
import { formatMoney } from "@/src/format";

export type BoostCampaign = {
  id: string;
  productId: string;
  zone: string;
  geoStrict: boolean;
  objective: string;
  status: "ACTIVE" | "PAUSED" | "SUSPENDED" | "COMPLETED" | string;
  statusReason: string | null;
  bucket: "active" | "ended" | "suspended";
  startsAt: string;
  endsAt: string;
  endedAt: string | null;
  days: number;
  currency: string;
  budgetCents: number;
  budgetConsumedCents: number;
  budgetRemainingCents: number;
  goal: number;
  measured: {
    opportunities: number;
    impressions: number;
    reach: number;
    clicks: number;
    likes: number;
    favorites?: number;
    shares: number;
    comments: number;
    shopVisits: number;
    productViews: number;
    avgSheetSeconds?: number | null;
    addToCarts: number;
    orders: number;
    confirmedOrders: number;
    revenueCents: number;
    progressPct: number;
    ctr: number;
  };
  estimate: {
    guaranteed: false;
    projectedImpressions: number;
    projectedPct: number;
    remainingImpressions: number;
    onTrack: boolean;
    behind: boolean;
  };
  timeElapsedPct: number;
  product?: { id: string; title: string; image: string | null };
  hasReport?: boolean;
};

export type BoostCampaignsPage = {
  campaigns: BoostCampaign[];
  nextCursor: string | null;
  totals: {
    active: number;
    ended: number;
    suspended: number;
    impressions: number;
    reach: number;
    likes: number;
    orders: number;
    revenueCents: number;
    budgetCents: number;
  } | null;
};

export type BoostReport = {
  version: number;
  provisional: boolean;
  generatedAt: string;
  identification: {
    productTitle: string;
    shopName: string;
    zone: string;
    geoStrict: boolean;
    startsAt: string;
    endsAt: string;
    endedAt: string | null;
    status: string;
    currency: string;
    budgetCents: number;
    budgetConsumedCents: number;
    goalImpressions: number;
  };
  delivery: {
    opportunities: number;
    impressions: number;
    reach: number;
    avgFrequency: number;
    avgScrollsBetween: number | null;
    visibleSeconds: number;
    productViews: number;
    /** Absents des rapports créés avant cette mesure */
    sheetVisits?: number;
    sheetSeconds?: number;
    avgSheetSeconds?: number | null;
    viewRateAfterImpression: number;
    zones: { label: string; impressions: number }[];
    platforms: { platform: string; impressions: number }[];
    daily: { day: string; impressions: number; clicks: number; reach: number }[];
  };
  engagement: {
    clicks: number;
    ctr: number;
    likes: number;
    favorites?: number;
    shares: number;
    comments: number;
    shopVisits: number;
  };
  commerce: {
    addToCarts: number;
    orders: number;
    confirmedPurchases: number;
    cancelledOrders: number;
    abandonedCarts: number;
    attributedRevenueCents: number;
    confirmedRevenueCents: number;
    averageOrderCents: number;
    conversionRate: number;
    afterClick: number;
    afterView: number;
  };
  analysis: {
    goalReached: boolean;
    completionPct: number;
    costPerImpressionCents: number | null;
    costPerReachCents: number | null;
    costPerClickCents: number | null;
    costPerPurchaseCents: number | null;
    recommendations: string[];
  };
};

export type BoostDetail = {
  campaign: BoostCampaign;
  report: BoostReport | null;
  reportFrozenAt: string | null;
};

export function fmtInt(n: number) {
  return new Intl.NumberFormat("fr-FR").format(Math.round(n || 0));
}

/** Durée courte : « 42 s », « 1 min 05 s » ; « — » si non mesurée. */
export function fmtDuration(seconds: number | null | undefined) {
  if (seconds == null) return "—";
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}

export function fmtPct(ratio: number, digits = 1) {
  return `${(ratio * 100).toFixed(digits).replace(".", ",")} %`;
}

export function fmtCost(cents: number | null, currency: string) {
  if (cents == null) return "—";
  // Coût unitaire souvent inférieur à 1 centime : 4 décimales.
  if (cents < 100) {
    const value = (cents / 100).toFixed(cents < 1 ? 4 : 2).replace(".", ",");
    return currency === "CDF" ? `${value} FC` : currency === "KW" ? `${value} KW` : `${value} $`;
  }
  return formatMoney(cents, currency);
}

export function statusText(c: Pick<BoostCampaign, "status" | "statusReason">) {
  if (c.status === "ACTIVE") return "En cours";
  if (c.status === "PAUSED") return "En pause";
  if (c.status === "SUSPENDED") {
    return c.statusReason === "product_unavailable" ? "Suspendue · article indisponible" : "Suspendue";
  }
  if (c.statusReason === "goal_reached") return "Terminée · objectif atteint";
  return "Terminée";
}

export function statusTone(status: string) {
  if (status === "ACTIVE") return "#00C853";
  if (status === "COMPLETED") return "#8A8AA0";
  return "#FF9800";
}

export function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}
