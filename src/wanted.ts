import {
  onlineManager,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { useMemo } from "react";

import { api } from "@/src/api";
import { kvGet, kvSet } from "@/src/offline/db";
import { useSession } from "@/src/session";

export const WANTED_FEED_KEY = ["wanted-feed"] as const;
const WANTED_SINCE_KEY = "wantedChangesSince";

export const WANTED_NO_TRACE =
  "Sans paiement Kuetu Shop, pas de preuve. Pas de trace = pas de remboursement en cas de problème.";

export type WantedOffer = {
  id: string;
  priceCents: number;
  message?: string | null;
  images?: string[];
  condition?: "NEW_SHOP" | "USED";
  status: "PENDING" | "ACCEPTED" | "DECLINED" | string;
  createdAt: string;
  updatedAt?: string;
  shop?: {
    id: string;
    name: string;
    slug?: string;
    lat?: number | null;
    lng?: number | null;
    isOccasionStall?: boolean;
    /** Business validé par l'équipe Kuetu Shop. */
    verified?: boolean;
  } | null;
  seller?: { id: string; name: string; image?: string | null } | null;
  kycApproved?: boolean;
  overBudget?: boolean;
  sellerPhone?: string | null;
  sellerCommune?: string | null;
  sellerQuartier?: string | null;
  sellerAddress?: string | null;
  sellerLat?: number | null;
  sellerLng?: number | null;
  mine?: boolean;
};

export type WantedListItem = {
  id: string;
  title: string;
  description?: string | null;
  images: string[];
  budgetCents: number;
  currency?: string;
  condition: "NEW_SHOP" | "USED";
  city?: string;
  commune?: string | null;
  /** Rendus à l'auteur et au vendeur choisi seulement. */
  quartier?: string | null;
  avenue?: string | null;
  category: string;
  quantity?: number | null;
  status?: string;
  createdAt?: string;
  expiresAt?: string;
  isOwner?: boolean;
  /** Auteur seulement : aucune offre reçue. */
  canEdit?: boolean;
  /** Demandes ouvertes, puis personnes intéressées, pour le même article. */
  requestCount?: number;
  interestCount?: number;
  interested?: boolean;
  paymentRail?: string | null;
  fulfillmentIntent?: string | null;
  updatedAt?: string;
  _count?: { offers: number };
  buyer?: { id?: string; name: string };
  offers?: WantedOffer[];
};

export function wantedIsOpen(request: Pick<WantedListItem, "status">) {
  return !request.status || request.status === "OPEN";
}

/** Carte du marché : ni nom, ni quartier, ni prix des offres. */
export type MarketItem = {
  id: string;
  needId: string | null;
  title: string;
  description: string | null;
  image: string | null;
  category: string;
  condition: "NEW_SHOP" | "USED";
  quantity: number | null;
  budgetCents: number;
  budgetMinCents: number | null;
  budgetMaxCents: number | null;
  currency: string;
  city: string;
  commune: string | null;
  createdAt: string;
  requestCount: number;
  interestCount: number;
  offerCount: number;
  interested: boolean;
  mine: boolean;
};

export type MarketFilters = {
  sort: "popular" | "recent";
  category: string;
  condition: "" | "NEW_SHOP" | "USED";
  city: string;
  /** Catégories vendues par mes boutiques. */
  activity: boolean;
};

export const NO_FILTERS: MarketFilters = {
  sort: "popular",
  category: "",
  condition: "",
  city: "",
  activity: false,
};

type MarketPage = { requests?: MarketItem[]; nextCursor?: string | null; seller?: boolean };
export const WANTED_MARKET_KEY = ["wanted-market"] as const;
const MARKET_PAGE = 8;

export function useWantedMarket(filters: MarketFilters) {
  const token = useSession((state) => state.token);
  const query = useInfiniteQuery({
    queryKey: [...WANTED_MARKET_KEY, token ?? "guest", filters],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ sort: filters.sort, limit: String(MARKET_PAGE) });
      if (filters.category) params.set("category", filters.category);
      if (filters.condition) params.set("condition", filters.condition);
      if (filters.city) params.set("city", filters.city);
      if (filters.activity && token) params.set("activity", "1");
      if (pageParam) params.set("cursor", pageParam);
      return api<MarketPage>(`/api/wanted?${params}`);
    },
    getNextPageParam: (last) => last.nextCursor ?? null,
    staleTime: 30_000,
    // Une seule page à l'écran : elle suit le marché. Au-delà, rien ne bouge.
    refetchInterval: (q) =>
      onlineManager.isOnline() && (q.state.data?.pages.length ?? 0) <= 1 ? 60_000 : false,
  });
  const pages = query.data?.pages;
  const items = useMemo(() => {
    const seen = new Set<string>();
    return (pages ?? [])
      .flatMap((page) => page.requests ?? [])
      .filter((row) => !seen.has(row.id) && seen.add(row.id));
  }, [pages]);
  return { ...query, items, seller: pages?.[0]?.seller ?? false };
}

type InterestState = { interested: boolean; interestCount: number; requestCount: number };

/** « Moi aussi » : affiché tout de suite, repris si le serveur refuse. */
export async function setWantedInterest(
  queryClient: ReturnType<typeof useQueryClient>,
  item: Pick<MarketItem, "id" | "needId"> & InterestState,
) {
  const on = !item.interested;
  const show = (next: InterestState) =>
    queryClient.setQueriesData<InfiniteData<MarketPage>>(
      { queryKey: WANTED_MARKET_KEY },
      (data) =>
        data && {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            requests: page.requests?.map((row) =>
              row.id === item.id || (item.needId && row.needId === item.needId)
                ? { ...row, ...next }
                : row,
            ),
          })),
        },
    );
  show({
    interested: on,
    interestCount: Math.max(0, item.interestCount + (on ? 1 : -1)),
    requestCount: item.requestCount,
  });
  try {
    const { interested, interestCount, requestCount } = await api<InterestState>(
      `/api/wanted/${item.id}/interest`,
      { method: on ? "POST" : "DELETE" },
    );
    const state = { interested, interestCount, requestCount };
    show(state);
    return state;
  } catch (cause) {
    show({
      interested: item.interested,
      interestCount: item.interestCount,
      requestCount: item.requestCount,
    });
    throw cause;
  }
}

export function wantedOfferCount(
  request: Pick<WantedListItem, "offers" | "_count">,
) {
  return request._count?.offers ?? request.offers?.length ?? 0;
}

export type WantedCheckoutResult = {
  ok?: boolean;
  paymentRail?: "SHIPSHOP" | "OFF_PLATFORM";
  orderId?: string;
  handoverId?: string;
  shopId?: string;
  productId?: string;
  orders?: {
    id: string;
    fulfillmentType?: string;
    courierId?: string | null;
  }[];
  tickets?: {
    id: string;
    shopId: string;
    shopName: string;
    code: string;
    qrPayload: string;
    orderIds: string[];
    itemCount: number;
  }[];
};

type WantedChange = {
  requestId: string;
  updatedAt: string;
  changedOfferCount?: number;
};

type WantedChangesPayload = {
  now?: string;
  changes?: WantedChange[];
};

type WantedDetailPayload = {
  request?: WantedListItem & { offers?: WantedOffer[] };
};

export function wantedDetailKey(id: string) {
  return ["wanted", id] as const;
}

/** Mes demandes, tous statuts, avec leurs offres. */
export async function fetchWantedFeed() {
  if (!useSession.getState().token) return { requests: [] };
  return api<{ requests?: WantedListItem[] }>("/api/wanted?mine=1");
}

function toListItem(
  request: WantedListItem & { offers?: WantedOffer[] },
): WantedListItem {
  const offers = request.offers ?? [];
  return {
    ...request,
    offers,
    _count: { offers: offers.length || request._count?.offers || 0 },
  };
}

export function patchWantedFeed(
  queryClient: ReturnType<typeof useQueryClient>,
  request: WantedListItem,
) {
  const next = toListItem(request);
  queryClient.setQueryData<{ requests?: WantedListItem[] }>(
    WANTED_FEED_KEY,
    (current) => {
      const list = current?.requests ?? [];
      const index = list.findIndex((row) => row.id === next.id);
      if (index < 0) {
        // Le cache ne garde que mes demandes.
        return next.isOwner ? { requests: [next, ...list] } : current;
      }
      const copy = [...list];
      copy[index] = { ...copy[index], ...next };
      return { requests: copy };
    },
  );
  queryClient.setQueryData(wantedDetailKey(next.id), { request: next });
}

export async function reloadWantedRequest(
  queryClient: ReturnType<typeof useQueryClient>,
  requestId: string,
) {
  const detail = await api<WantedDetailPayload>(`/api/wanted/${requestId}`);
  if (!detail.request) return;
  patchWantedFeed(queryClient, detail.request);
}

async function pullWantedOfferChanges(
  queryClient: ReturnType<typeof useQueryClient>,
) {
  const since = kvGet(WANTED_SINCE_KEY) || new Date().toISOString();
  const payload = await api<WantedChangesPayload>(
    `/api/wanted/changes?since=${encodeURIComponent(since)}`,
  );
  const requestIds = Array.from(
    new Set((payload.changes ?? []).map((change) => change.requestId)),
  );
  await Promise.all(
    requestIds.map((requestId) =>
      reloadWantedRequest(queryClient, requestId).catch(() => undefined),
    ),
  );
  if (payload.now) kvSet(WANTED_SINCE_KEY, payload.now);
  return payload;
}

export function useWantedOfferSync(active: boolean) {
  const token = useSession((state) => state.token);
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: ["wanted-changes", token ?? "guest"],
    enabled: Boolean(token) && active,
    staleTime: 4_000,
    refetchInterval: () => (onlineManager.isOnline() ? 30_000 : false),
    refetchIntervalInBackground: false,
    queryFn: () => pullWantedOfferChanges(queryClient),
  });
}

export function useWantedDetail(id: string | undefined) {
  const token = useSession((state) => state.token);
  return useQuery({
    queryKey: [...wantedDetailKey(id ?? ""), token ?? "guest"],
    enabled: Boolean(id),
    queryFn: () => api<WantedDetailPayload>(`/api/wanted/${id}`),
    refetchInterval: () => (onlineManager.isOnline() ? 8_000 : false),
  });
}
