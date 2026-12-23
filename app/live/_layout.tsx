import { Stack } from "expo-router";

import { progressiveScreenLayout, sameRouteId } from "@/src/screen-open";

/** Ouverture d'une page : voir src/screen-open. */
export default function LiveLayout() {
  return (
    <Stack
      screenLayout={progressiveScreenLayout}
      screenOptions={{ headerShown: false }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="[id]" dangerouslySingular={sameRouteId} />
      <Stack.Screen name="current-share" />
    </Stack>
  );
}
