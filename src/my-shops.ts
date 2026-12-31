/**
 * « Mes Business » : une seule copie partagée par tous les écrans, en version
 * légère (sans la description complète du type). Toute modification d'un
 * Business la périme (voir `onShopWrite` dans app/_layout).
 */
import { api } from "@/src/api";
import { rememberMyShops, type MyShopsAnswer } from "@/src/shop-kind";

export const MY_SHOPS_KEY = ["my-shops"] as const;

/**
 * À passer à `useQuery` ou `fetchQuery`. `team` : avec les Business où le
 * compte est équipier, et son rôle dans chacun (écrans prévus pour l'équipe).
 */
export function myShopsQuery<T = MyShopsAnswer>(token: string | null | undefined, { team = false } = {}) {
  return {
    queryKey: [...MY_SHOPS_KEY, token ?? "guest", ...(team ? ["team"] : [])],
    staleTime: 45_000,
    queryFn: async (): Promise<T> => {
      const data = await api<T>(`/api/shops?mine=1&light=1${team ? "&team=1" : ""}`);
      rememberMyShops(token, data as MyShopsAnswer, { team });
      return data;
    },
  };
}
