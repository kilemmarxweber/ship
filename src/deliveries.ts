/** Courses en cours et livrées, filtrées par date (livreur et partenaire). */
import { useInfiniteQuery } from "@tanstack/react-query";

import { api } from "@/src/api";
import { dayRange, type DayFilter } from "@/src/day-filter";
import { useSession } from "@/src/session";

export type DeliveryState = "ongoing" | "delivered";

export type Delivery = {
  id: string;
  title: string;
  image: string | null;
  quantity: number;
  shop: string;
  commune: string | null;
  stageLabel: string;
  confirmed: boolean;
  orderedAt: string;
  etaAt: string | null;
  deliveredAt: string | null;
  /** Vue livreur. */
  gainCents?: number;
  currency?: string;
  /** Vue partenaire. */
  courier?: { id: string; name: string } | null;
  /** Vue partenaire : colis pas encore récupéré, le livreur peut changer. */
  canChangeCourier?: boolean;
};

type DeliveryPage = { items: Delivery[]; page: number; total: number; hasMore: boolean };

/** Sans `partnerId` : mes propres courses de livreur. */
export type DeliveryScope = { partnerId?: string; courierId?: string };

export function useDeliveries(scope: DeliveryScope, state: DeliveryState, filter: DayFilter) {
  const token = useSession((session) => session.token);
  const range = dayRange(filter);
  const from = range.from?.toISOString() ?? "";
  const to = range.to?.toISOString() ?? "";
  return useInfiniteQuery({
    queryKey: ["deliveries", token ?? "guest", scope.partnerId ?? "me", scope.courierId ?? "", state, from, to],
    enabled: Boolean(token),
    initialPageParam: 1,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ state, page: String(pageParam) });
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      if (scope.courierId) params.set("courierId", scope.courierId);
      const base = scope.partnerId
        ? `/api/partners/${encodeURIComponent(scope.partnerId)}/deliveries`
        : "/api/courier/deliveries";
      return api<DeliveryPage>(`${base}?${params.toString()}`);
    },
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
  });
}

/** « 12 déc. · 14:32 » (avec l'année si ce n'est pas celle en cours). */
export function formatDayTime(iso: string | null | undefined) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const sameYear = date.getFullYear() === new Date().getFullYear();
  const day = date.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
  const time = date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  return `${day} · ${time}`;
}
