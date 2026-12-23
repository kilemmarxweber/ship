import { Stack } from "expo-router";

import { progressiveScreenLayout, sameRouteId } from "@/src/screen-open";

/** Ouverture d'une page : voir src/screen-open. */
export default function OrdersLayout() {
  return (
    <Stack
      screenLayout={progressiveScreenLayout}
      screenOptions={{ headerShown: false }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="[id]" dangerouslySingular={sameRouteId} />
      <Stack.Screen name="[id]/chat" dangerouslySingular={sameRouteId} />
      <Stack.Screen name="ticket/[id]" dangerouslySingular={sameRouteId} />
      <Stack.Screen name="checkout/[id]" dangerouslySingular={sameRouteId} />
    </Stack>
  );
}
