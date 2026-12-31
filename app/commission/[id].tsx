import { useLocalSearchParams } from "expo-router";

import { CommissionScreen } from "@/components/creator/CommissionScreen";

export default function CommissionRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CommissionScreen productId={id} />;
}
