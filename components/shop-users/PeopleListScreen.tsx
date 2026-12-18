import { router, useLocalSearchParams } from "expo-router";

import { ScreenState } from "@/components/shop-users/DetailScroll";
import { PeopleList } from "@/components/shop-users/PeopleList";
import { CourierRow, CustomerRow, PartnerRow, SellerRow } from "@/components/shop-users/rows";
import { EmptyState } from "@/components/shop-users/ui";
import {
  CATEGORY_LABEL,
  fetchShopPeople,
  screenHref,
  type Courier,
  type Customer,
  type Partner,
  type PeopleCategory,
  type Seller,
} from "@/src/shop-users";

const CATEGORIES = new Set<PeopleCategory>(["sellers", "customers", "couriers", "partners"]);

const COPY: Record<PeopleCategory, { subtitle: string; search: string; empty: string; emptyBody: string }> = {
  sellers: {
    subtitle: "Le propriétaire et ceux qui vendent avec la boutique.",
    search: "Rechercher un vendeur",
    empty: "Aucun vendeur",
    emptyBody: "Le propriétaire de la boutique apparaît ici.",
  },
  customers: {
    subtitle: "Ceux qui ont commandé ou précommandé chez vous.",
    search: "Nom, téléphone ou e-mail",
    empty: "Pas encore de client",
    emptyBody: "Vos acheteurs apparaîtront ici après leur première commande.",
  },
  couriers: {
    subtitle: "Ceux qui sont affectés à la boutique ou ont livré ses commandes.",
    search: "Nom, téléphone ou e-mail",
    empty: "Aucun livreur",
    emptyBody: "Les livreurs apparaissent dès qu’ils livrent une de vos commandes.",
  },
  partners: {
    subtitle: "Sociétés de livraison dont les livreurs travaillent pour vous.",
    search: "Nom, responsable ou zone",
    empty: "Aucun partenaire",
    emptyBody: "Un partenaire apparaît quand l’un de ses livreurs travaille pour votre boutique.",
  },
};

export function PeopleListScreen() {
  const params = useLocalSearchParams<{ kind?: string; shop?: string }>();
  const kind = params.kind as PeopleCategory;
  const shopId = typeof params.shop === "string" ? params.shop : "";
  if (!CATEGORIES.has(kind) || !shopId) {
    return (
      <ScreenState>
        <EmptyState icon="alert-circle" title="Lien invalide" body="Revenez à la gestion des utilisateurs." />
      </ScreenState>
    );
  }
  const copy = COPY[kind];
  const go = (pathname: string, id: string) =>
    router.push(screenHref(pathname, { id, shop: shopId }));

  return (
    <PeopleList<Seller | Customer | Courier | Partner>
      title={CATEGORY_LABEL[kind]}
      subtitle={copy.subtitle}
      queryKey={["people-list", kind, shopId]}
      fetchPage={(filters, page) => fetchShopPeople(kind, shopId, filters, page)}
      searchPlaceholder={copy.search}
      emptyTitle={copy.empty}
      emptyBody={copy.emptyBody}
      kindFilter={kind === "couriers"}
      filters={kind !== "sellers"}
      renderItem={(item) => {
        if (kind === "sellers") {
          return <SellerRow seller={item as Seller} onPress={() => go("/shops/users/seller", item.id)} />;
        }
        if (kind === "customers") {
          return <CustomerRow customer={item as Customer} onPress={() => go("/shops/users/customer", item.id)} />;
        }
        if (kind === "couriers") {
          return <CourierRow courier={item as Courier} onPress={() => go("/shops/users/courier", item.id)} />;
        }
        return <PartnerRow partner={item as Partner} onPress={() => go("/shops/users/partner", item.id)} />;
      }}
    />
  );
}
