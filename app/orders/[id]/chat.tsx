import { router, useLocalSearchParams } from "expo-router";

import { DeliveryChatScreen } from "@/components/orders/DeliveryChatScreen";

/** Discussion de la livraison (acheteur, livreur, société du livreur). */
export default function DeliveryChatRoute() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  if (!id) {
    router.replace("/orders");
    return null;
  }
  return <DeliveryChatScreen orderId={id} />;
}
