import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { DetailScroll, Hero } from "@/components/shop-users/DetailScroll";
import { ActionButton, Badge, Card, ContactRows, InfoRow, SectionTitle, StatGrid } from "@/components/shop-users/ui";
import { useSession } from "@/src/session";
import { formatAgo, formatDay, shopUsersApi } from "@/src/shop-users";
import { useColors } from "@/src/use-colors";

export function SellerDetailScreen() {
  const c = useColors();
  const token = useSession((state) => state.token);
  const params = useLocalSearchParams<{ id?: string; shop?: string }>();
  const shopId = String(params.shop ?? "");
  const id = String(params.id ?? "");
  const query = useQuery({
    queryKey: ["people-seller", token ?? "guest", shopId, id],
    enabled: Boolean(token && shopId && id),
    queryFn: async () => {
      const page = await shopUsersApi.sellers(shopId);
      const seller = page.items.find((row) => row.id === id);
      if (!seller) throw new Error("Vendeur introuvable");
      return seller;
    },
  });

  return (
    <DetailScroll query={query}>
      {(seller) => (
        <>
          <Hero
            name={seller.name}
            image={seller.image}
            line="Propriétaire de la boutique"
            badges={
              seller.suspended ? <Badge tone="red" label="Compte suspendu" /> : <Badge tone="green" label="Actif" />
            }
          />
          <SectionTitle label="Informations" />
          <Card>
            <ContactRows phone={seller.phone} email={seller.email} />
            <InfoRow icon="calendar" label="Inscrit sur Kwetu Shop" value={formatDay(seller.joinedAt)} />
            <InfoRow icon="storefront" label="Vendeur depuis" value={formatDay(seller.sellerSince)} />
          </Card>
          <SectionTitle label="Activité commerciale" />
          <Card>
            <StatGrid
              items={[
                { label: "Produits publiés", value: seller.products },
                { label: "Produits en vente", value: seller.activeProducts, tone: "green" },
                { label: "Commandes reçues", value: seller.orders, tone: "orange" },
              ]}
            />
            <InfoRow icon="pricetag" label="Dernier produit publié" value={formatAgo(seller.lastProductAt)} />
            <InfoRow icon="receipt" label="Dernière commande" value={formatAgo(seller.lastOrderAt)} />
          </Card>
          <ActionButton
            icon="bar-chart"
            label="Voir les rapports de vente"
            onPress={() => router.push("/seller/reports" as Href)}
          />
          <ActionButton icon="pricetags" label="Voir les produits" tone="blue" onPress={() => router.push("/seller/products" as Href)} />
          <View style={local.note}>
            <Text style={[local.noteText, { color: c.textMuted }]}>
              Le propriétaire ne peut pas être retiré de sa boutique, et son compte Kwetu Shop n’est jamais supprimé depuis
              cette page. Une équipe de vendeurs par boutique n’existe pas encore dans Kwetu Shop.
            </Text>
          </View>
        </>
      )}
    </DetailScroll>
  );
}

const local = StyleSheet.create({
  note: { paddingHorizontal: 4 },
  noteText: { fontSize: 12, lineHeight: 17, fontWeight: "500" },
});
