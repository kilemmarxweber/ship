import { Redirect } from "expo-router";

import CartScreen from "@/components/cart/CartScreen";
import { usePartnerAccount } from "@/src/work-account";

export default function CartTab() {
  // Partenaire de livraison : pas d'achat, donc pas de panier.
  return usePartnerAccount() ? <Redirect href="/" /> : <CartScreen />;
}
