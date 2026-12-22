import { useLocalSearchParams } from "expo-router";

import { BoostReportScreen } from "@/components/seller/boost/BoostReportScreen";

export default function SellerBoostReportRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <BoostReportScreen id={String(id ?? "")} />;
}
