import { router, useLocalSearchParams } from "expo-router";

import { CartInvoiceScreen } from "@/components/orders/CartInvoiceScreen";

export default function CartInvoiceRoute() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  if (!id) {
    router.replace("/orders");
    return null;
  }
  return <CartInvoiceScreen checkoutId={id} />;
}
