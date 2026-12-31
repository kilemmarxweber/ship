import { useLocalSearchParams } from "expo-router";

import { AttentionKpiScreen } from "@/components/seller/admin/AttentionKpiScreen";
import { BusinessAdminScreen } from "@/components/seller/admin/BusinessAdminScreen";
import { CategoryAttributesScreen } from "@/components/seller/admin/CategoryAttributesScreen";
import { ChallengesAdminScreen } from "@/components/seller/admin/ChallengesAdminScreen";
import { ContentAdminScreen } from "@/components/seller/admin/ContentAdminScreen";
import { DemandReportScreen } from "@/components/seller/admin/DemandReportScreen";
import { ExpansionAdminScreen } from "@/components/seller/admin/ExpansionAdminScreen";
import { FeeSettingsScreen } from "@/components/seller/admin/FeeSettingsScreen";
import { ModerationAdminScreen } from "@/components/seller/admin/ModerationAdminScreen";
import { PartnerCampaignsScreen } from "@/components/seller/admin/PartnerCampaignsScreen";
import { PaymentsAdminScreen } from "@/components/seller/admin/PaymentsAdminScreen";
import { PlatformRevenueScreen } from "@/components/seller/admin/PlatformRevenueScreen";
import { ProductsAdminScreen } from "@/components/seller/admin/ProductsAdminScreen";
import { SecurityReviewsScreen } from "@/components/seller/admin/SecurityReviewsScreen";
import { ShipmentStatsScreen } from "@/components/seller/admin/ShipmentStatsScreen";
import { TransactionsAdminScreen } from "@/components/seller/admin/TransactionsAdminScreen";
import { TransportAdminScreen } from "@/components/seller/admin/TransportAdminScreen";
import { UsersAdminScreen } from "@/components/seller/admin/UsersAdminScreen";
import { VendorsAdminScreen } from "@/components/seller/admin/VendorsAdminScreen";
import { SellerAdminScreen } from "@/components/seller/SellerAdminScreen";

export default function ShopAdminRoute() {
  const params = useLocalSearchParams<{ page?: string }>();
  const page = typeof params.page === "string" ? params.page : "products";

  if (page === "business") return <BusinessAdminScreen />;
  if (page === "attributes") return <CategoryAttributesScreen />;
  if (page === "campaigns") return <PartnerCampaignsScreen />;
  if (page === "challenges") return <ChallengesAdminScreen />;
  if (page === "content") return <ContentAdminScreen />;
  if (page === "demand") return <DemandReportScreen />;
  if (page === "attention") return <AttentionKpiScreen />;
  if (page === "expansion") return <ExpansionAdminScreen />;
  if (page === "moderation") return <ModerationAdminScreen />;
  if (page === "products") return <ProductsAdminScreen />;
  if (page === "users") return <UsersAdminScreen />;
  if (page === "vendors") return <VendorsAdminScreen />;
  if (page === "ledger") return <PaymentsAdminScreen />;
  if (page === "revenue") return <PlatformRevenueScreen />;
  if (page === "fee-settings") return <FeeSettingsScreen />;
  if (page === "transport") return <TransportAdminScreen />;
  if (page === "security") return <SecurityReviewsScreen />;
  if (page === "shipments") return <ShipmentStatsScreen />;
  if (page === "transactions") return <TransactionsAdminScreen />;

  return <SellerAdminScreen />;
}
