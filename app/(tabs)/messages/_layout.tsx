import { Stack } from "expo-router";

import { progressiveScreenLayout, sameRouteId } from "@/src/screen-open";

/** Ouverture d'une conversation : voir src/screen-open. */
export default function MessagesTabLayout() {
  return (
    <Stack
      screenLayout={progressiveScreenLayout}
      screenOptions={{ headerShown: false }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="[id]" dangerouslySingular={sameRouteId} />
    </Stack>
  );
}
