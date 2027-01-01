import { Redirect } from "expo-router";

import CartScreen from "@/components/cart/CartScreen";
import { Colonne } from "@/components/layout/Colonne";
import { useColors } from "@/src/use-colors";
import { usePartnerAccount } from "@/src/work-account";

export default function CartTab() {
  const c = useColors();
  // Partenaire de livraison : pas d'achat, donc pas de panier.
  if (usePartnerAccount()) return <Redirect href="/" />;
  // Tablette, Fold ouvert : même colonne que « Publier ».
  return (
    <Colonne fond={c.background}>
      <CartScreen />
    </Colonne>
  );
}
