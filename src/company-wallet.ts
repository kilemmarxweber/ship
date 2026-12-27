/**
 * Portefeuille d'un partenaire de livraison : les courses de ses livreurs y
 * entrent, les retraits du responsable principal en sortent.
 */
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { api, apiPayment } from "@/src/api";
import { dayRange, type DayFilter } from "@/src/day-filter";
import { formatMoney } from "@/src/format";
import { useSession } from "@/src/session";
import { partnersApi, type ActivityStats } from "@/src/shop-users";
import type { RailProvider } from "@/src/wallet";

export type Money = { currency: string; cents: number };

export type CompanyWallet = {
  company: { id: string; name: string };
  canWithdraw: boolean;
  phone: string | null;
  balances: Money[];
  /** Courses attribuées, pas encore payées. */
  pending: Money[];
  withdrawFeeBps: number;
};

export type CourierResult = {
  id: string;
  name: string;
  image: string | null;
  available: boolean;
  suspended: boolean;
  delivered: number;
  ongoing: number;
  failed: number;
  successRate: number | null;
  gains: Money[];
};

export type CompanyPerformance = {
  gains: Money[];
  activity: ActivityStats;
  couriers: CourierResult[];
};

export type CompanyEntry = {
  id: string;
  kind: "DELIVERY" | "DELIVERY_REVERSAL" | "WITHDRAWAL" | "WITHDRAWAL_REVERSAL" | "LOSS_CHARGE";
  amountCents: number;
  currency: string;
  createdAt: string;
  orderRef: string | null;
  courier: string | null;
  shop: string | null;
  commune: string | null;
  withdrawal: {
    status: string;
    provider: string;
    phone: string;
    feeCents: number;
    netCents: number;
  } | null;
};

type EntryPage = { items: CompanyEntry[]; page: number; total: number; hasMore: boolean };

const base = (id: string) => `/api/partners/${encodeURIComponent(id)}`;

/** « 12 $US · 4 500 CDF », ou zéro dans la devise donnée. */
export function moneyText(list: Money[] | undefined, fallback = "USD") {
  if (!list?.length) return formatMoney(0, fallback);
  return list.map((row) => formatMoney(row.cents, row.currency)).join(" · ");
}

/** Sociétés gérées par ce compte (même cache que l'espace partenaire). */
export function useMyCompanies() {
  const token = useSession((state) => state.token);
  return useQuery({
    queryKey: ["partners-mine", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => partnersApi.list({ q: "", status: "all", joined: "all", kind: "all" }, 1),
  });
}

export function useCompanyWallet(companyId: string) {
  const token = useSession((state) => state.token);
  return useQuery({
    queryKey: ["company-wallet", token ?? "guest", companyId],
    enabled: Boolean(token && companyId),
    queryFn: () => api<CompanyWallet>(`${base(companyId)}/wallet`),
  });
}

export function useCompanyPerformance(companyId: string, filter: DayFilter) {
  const token = useSession((state) => state.token);
  const range = dayRange(filter);
  const from = range.from?.toISOString() ?? "";
  const to = range.to?.toISOString() ?? "";
  return useQuery({
    queryKey: ["company-performance", token ?? "guest", companyId, from, to],
    enabled: Boolean(token && companyId),
    // Autre période : les chiffres changent sur place, sans écran vide.
    placeholderData: keepPreviousData,
    queryFn: () => {
      const params = new URLSearchParams();
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      return api<CompanyPerformance>(`${base(companyId)}/performance?${params.toString()}`);
    },
  });
}

export function useCompanyEntries(companyId: string, enabled: boolean) {
  const token = useSession((state) => state.token);
  return useInfiniteQuery({
    queryKey: ["company-entries", token ?? "guest", companyId],
    enabled: Boolean(token && companyId && enabled),
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      api<EntryPage>(`${base(companyId)}/wallet/entries?page=${pageParam}`),
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
  });
}

export function withdrawCompany(
  companyId: string,
  input: {
    amountCents: number;
    currency: string;
    provider: RailProvider;
    phone: string;
    key: string;
  },
) {
  const { key, ...rest } = input;
  return apiPayment<{ withdrawal?: { status?: string } }>(`${base(companyId)}/withdraw`, {
    method: "POST",
    idempotencyKey: key,
    replayScope: "WITHDRAW",
    pin: {
      title: `Retrait vers ${input.phone}`,
      amounts: [{ currency: input.currency, cents: input.amountCents }],
    },
    body: JSON.stringify({ ...rest, idempotencyKey: key }),
  });
}
