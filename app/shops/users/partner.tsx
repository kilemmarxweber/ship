import { useLocalSearchParams } from "expo-router";

import { PartnerDetailScreen } from "@/components/shop-users/PartnerDetailScreen";

export default function ShopUsersPartnerRoute() {
  const params = useLocalSearchParams<{ id?: string; shop?: string }>();
  return <PartnerDetailScreen id={String(params.id ?? "")} shopId={String(params.shop ?? "")} />;
}
