import { useLocalSearchParams } from "expo-router";

import { BusinessDirectoryScreen } from "@/components/discover/BusinessDirectoryScreen";
import { isMarketEntry } from "@/src/marketplace";

export default function BusinessesRoute() {
  const { entry } = useLocalSearchParams<{ entry?: string }>();
  // Une autre entrée ouverte depuis Découvrir : écran neuf avec ses filtres.
  return <BusinessDirectoryScreen key={entry ?? ""} initialEntry={isMarketEntry(entry) ? entry : undefined} />;
}
