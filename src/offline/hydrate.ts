import type { QueryClient } from "@tanstack/react-query";

import { useCart } from "@/src/cart-store";
import { openOfflineDb } from "@/src/offline/db";
import { openMediaCache } from "@/src/offline/media-cache";
import { cartFromCache, injectSnapshots } from "@/src/offline/persist";
import { restorePublicEvents } from "@/src/public-events";
import { useSession } from "@/src/session";

export async function hydrateOffline(queryClient: QueryClient) {
  await openOfflineDb();
  // Avant le fil : la 1re carte trouve tout de suite son fichier local.
  await openMediaCache();
  const token = useSession.getState().token;
  injectSnapshots(queryClient, token);
  restorePublicEvents(queryClient);
  const cart = cartFromCache(token);
  if (cart.count) useCart.getState().setCount(cart.count);
}
