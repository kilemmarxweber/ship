import { useLocalSearchParams } from "expo-router";

import { QuickProductScreen } from "@/components/publish/QuickProductScreen";

/** « Nouveau produit » : ajout rapide d'un article en vidéo. */
export default function QuickProductRoute() {
  const { shopId } = useLocalSearchParams<{ shopId?: string }>();
  return <QuickProductScreen initialShopId={typeof shopId === "string" ? shopId : undefined} />;
}
