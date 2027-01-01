import { Stack } from "expo-router";

import { Colonne } from "@/components/layout/Colonne";
import { progressiveScreenLayout, sameRouteId } from "@/src/screen-open";
import { useColors } from "@/src/use-colors";

/** Ouverture d'une conversation : voir src/screen-open. */
export default function MessagesTabLayout() {
  const c = useColors();
  return (
    // Tablette, Fold ouvert : liste et conversation dans la même colonne que « Publier ».
    <Colonne fond={c.background}>
      <Stack
        screenLayout={progressiveScreenLayout}
        screenOptions={{ headerShown: false }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="[id]" dangerouslySingular={sameRouteId} />
      </Stack>
    </Colonne>
  );
}
