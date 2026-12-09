import { onlineManager, type QueryClient } from "@tanstack/react-query";
import { AppState, type AppStateStatus } from "react-native";

import { api } from "@/src/api";
import { kvSet } from "@/src/offline/db";
import { refreshPopularSounds } from "@/src/soundtrack-library";
import { isOnline, watchNetwork } from "@/src/offline/network";
import { drainCisOutbox } from "@/src/cis/sync";
import { drainOutbox } from "@/src/offline/outbox";
import { persistDiscover } from "@/src/offline/persist";
import { normalizeFeedPage } from "@/src/product-normalize";
import { useSession } from "@/src/session";
import type { FeedPage, Product } from "@/src/types";

let syncing = false;
let bootstrapped = false;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let retries = 0;

type FeedInfinite = {
  pages: FeedPage[];
  pageParams: unknown[];
};

function mergeProductsPreserveOrder(
  current: Product[],
  freshById: Map<string, Product>,
) {
  const kept = current.map((item) => freshById.get(item.id) ?? item);
  const seen = new Set(kept.map((item) => item.id));
  const newcomers: Product[] = [];
  for (const item of freshById.values()) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    newcomers.push(item);
  }
  return [...kept, ...newcomers];
}

/**
 * Fils reels (Pour toi / Abonnements) au retour du réseau.
 *
 * Un fil déjà affiché n'est jamais rechargé en arrière-plan : remplacer la
 * 1re page faisait « flasher » le produit visible. C'est l'écran du fil qui
 * se recale lui-même (en gardant la carte affichée) ou l'utilisateur en
 * tirant vers le bas. Seuls les fils encore vides sont chargés ici.
 */
async function softRefreshFeeds(queryClient: QueryClient) {
  const entries = queryClient.getQueriesData<FeedInfinite>({
    queryKey: ["feed"],
  });

  await Promise.all(
    entries.map(async ([queryKey, current]) => {
      if (current?.pages?.some((page) => page.products?.length)) return;
      await queryClient.invalidateQueries({ queryKey, exact: true });
    }),
  );

  await softRefreshDiscover(queryClient);
}

/** Soft-refresh default Discover grid (empty search / no category). */
async function softRefreshDiscover(queryClient: QueryClient) {
  try {
    const discoverKey = [
      "discover",
      "",
      null,
      useSession.getState().token ?? "guest",
    ] as const;
    const current = queryClient.getQueryData<FeedInfinite>(discoverKey);
    const params = new URLSearchParams({ status: "ACTIVE", limit: "16" });
    const page = normalizeFeedPage(
      await api<FeedPage>(`/api/products?${params.toString()}`),
    );
    if (current?.pages?.length) {
      const freshById = new Map(page.products.map((row) => [row.id, row]));
      const flat = current.pages.flatMap((row) => row.products ?? []);
      const merged = mergeProductsPreserveOrder(flat, freshById);
      const size = Math.max(1, current.pages[0]?.products?.length || 16);
      const pages: FeedPage[] = [];
      for (let i = 0; i < merged.length; i += size) {
        const slice = merged.slice(i, i + size);
        const isLast = i + size >= merged.length;
        pages.push({
          products: slice,
          nextCursor: isLast ? (page.nextCursor ?? null) : null,
        });
      }
      queryClient.setQueryData<FeedInfinite>(discoverKey, {
        pages: pages.length ? pages : [page],
        pageParams: current.pageParams.slice(0, Math.max(1, pages.length)),
      });
    } else {
      queryClient.setQueryData<FeedInfinite>(discoverKey, {
        pages: [page],
        pageParams: [""],
      });
    }
    const data = queryClient.getQueryData<FeedInfinite>(discoverKey);
    persistDiscover(useSession.getState().token, data?.pages);
  } catch {
    /* keep discover cache */
  }
}

async function runSync(
  queryClient: QueryClient,
  reason: "boot" | "focus" | "reconnect",
) {
  if (syncing) return;
  if (!(await isOnline())) return;
  syncing = true;
  try {
    if (reason === "reconnect") {
      await drainOutbox(queryClient);
      await drainCisOutbox();
    } else if (reason === "boot" || reason === "focus") {
      await drainCisOutbox();
    }

    // Conversations lues hors ligne : l'accusé part maintenant (boot,
    // premier plan ou retour réseau), puis l'inbox se recale sur le serveur.
    const inbox = await import("@/src/inbox");
    if (inbox.hasPendingReads()) {
      const left = await inbox.flushPendingReads().catch(() => 1);
      if (left === 0 && reason !== "reconnect") {
        void queryClient.invalidateQueries({ queryKey: ["inbox"] });
      }
    }

    if (reason === "reconnect") {
      await softRefreshFeeds(queryClient);
      await queryClient.invalidateQueries({
        predicate: (query) => {
          const key = query.queryKey[0];
          return (
            key === "cart" ||
            key === "inbox" ||
            key === "conversation" ||
            key === "wanted-changes" ||
            key === "seller-products" ||
            key === "lives" ||
            key === "growth-surface"
          );
        },
      });
    } else {
      await queryClient.invalidateQueries({
        predicate: (query) => {
          const key = query.queryKey[0];
          // Pas « feed » : le fil visible n'est jamais remplacé en
          // arrière-plan (cf. softRefreshFeeds), sinon flash au lancement.
          if (key === "feed") return query.state.data === undefined;
          return (
            key === "cart" ||
            key === "inbox" ||
            key === "conversation" ||
            key === "wanted-changes" ||
            key === "seller-products" ||
            key === "lives" ||
            key === "growth-surface"
          );
        },
      });
    }

    try {
      await refreshPopularSounds();
    } catch {
      /* le menu Populaire garde le cache SQLite */
    }
    kvSet("lastSyncAt", String(Date.now()));
    retries = 0;
  } catch {
    retries += 1;
    if (retries <= 3) {
      const wait = retries === 1 ? 2000 : retries === 2 ? 8000 : 30000;
      setTimeout(() => {
        void runSync(queryClient, reason);
      }, wait);
    }
  } finally {
    syncing = false;
  }
}

function schedule(
  queryClient: QueryClient,
  reason: "boot" | "focus" | "reconnect",
) {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(
    () => {
      debounceTimer = null;
      void runSync(queryClient, reason);
    },
    reason === "reconnect" ? 350 : 2000,
  );
}

export function startSilentSync(queryClient: QueryClient) {
  if (bootstrapped) return () => undefined;
  bootstrapped = true;

  onlineManager.setEventListener((setOnline) => {
    let unsub: (() => void) | undefined;
    void watchNetwork((online) => {
      setOnline(online);
      if (online) schedule(queryClient, "reconnect");
    }).then((stop) => {
      unsub = stop;
    });
    return () => unsub?.();
  });

  void isOnline().then((online) => {
    onlineManager.setOnline(online);
    if (online) schedule(queryClient, "boot");
  });

  const onApp = (state: AppStateStatus) => {
    if (state === "active") schedule(queryClient, "focus");
  };
  const appSub = AppState.addEventListener("change", onApp);

  return () => {
    bootstrapped = false;
    appSub.remove();
    if (debounceTimer) clearTimeout(debounceTimer);
  };
}
