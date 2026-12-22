import { Redirect, useLocalSearchParams } from "expo-router";

import { PartnerShipmentScreen } from "@/components/shipments/PartnerShipmentScreen";

/** Même lien que le site : les notifications du partenaire y mènent directement. */
export default function PartnerShipmentRoute() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return id ? <PartnerShipmentScreen key={id} id={id} /> : <Redirect href="/partner" />;
}
