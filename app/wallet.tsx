import { useLocalSearchParams } from "expo-router";

import { CompanyWalletScreen } from "@/components/wallet/CompanyWalletScreen";
import { WalletScreen } from "@/components/wallet/WalletScreen";
import { usePartnerAccount } from "@/src/work-account";

export default function WalletRoute() {
  const partner = usePartnerAccount();
  const { mine } = useLocalSearchParams<{ mine?: string }>();
  if (!partner) return <WalletScreen />;
  // Reste d'un ancien solde personnel : retrait seulement.
  return mine === "1" ? <WalletScreen withdrawOnly /> : <CompanyWalletScreen />;
}
