import { useLocalSearchParams } from "expo-router";

import { ShipmentScreen } from "@/components/shipments/ShipmentScreen";
import { ShipmentsScreen } from "@/components/shipments/ShipmentsScreen";

/** Même lien que le site : `?id=` ouvre une expédition (notifications). */
export default function ShipmentsRoute() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return id ? <ShipmentScreen key={id} id={id} /> : <ShipmentsScreen />;
}
