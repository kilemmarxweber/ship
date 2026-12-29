/** Lignes de liste par catégorie (boutique et espace partenaire). */
import { Badge, PersonRow } from "@/components/shop-users/ui";
import {
  formatAgo,
  formatDay,
  KIND_LABEL,
  PARTNER_STATUS_LABEL,
  plural,
  type Courier,
  type Customer,
  type Partner,
  type PartnerStatus,
  type Seller,
} from "@/src/shop-users";

export function partnerTone(status: PartnerStatus) {
  return status === "active" ? ("green" as const) : status === "suspended" ? ("orange" as const) : ("grey" as const);
}

export function SellerRow({ seller, onPress }: { seller: Seller; onPress?: () => void }) {
  return (
    <PersonRow
      name={seller.name}
      image={seller.image}
      subtitle={`Propriétaire · ${plural(seller.products, "produit", "produits")} · ${plural(seller.orders, "commande", "commandes")}`}
      meta={`Vendeur depuis le ${formatDay(seller.sellerSince)}`}
      badges={
        seller.suspended ? <Badge tone="red" label="Compte suspendu" /> : <Badge tone="green" label="Actif" />
      }
      onPress={onPress}
    />
  );
}

export function CustomerRow({ customer, onPress }: { customer: Customer; onPress?: () => void }) {
  return (
    <PersonRow
      name={customer.name}
      image={customer.image}
      subtitle={`${plural(customer.orders, "commande", "commandes")} · dernière activité ${formatAgo(customer.lastActivityAt)}`}
      meta={`Client depuis le ${formatDay(customer.firstInteractionAt)}`}
      badges={customer.suspended ? <Badge tone="red" label="Compte suspendu" /> : undefined}
      onPress={onPress}
    />
  );
}

export function CourierBadges({ courier }: { courier: Courier }) {
  return (
    <>
      <Badge
        tone={courier.kind === "partner" ? "violet" : courier.kind === "shop" ? "blue" : "grey"}
        icon={courier.kind === "partner" ? "business" : courier.kind === "shop" ? "storefront" : "person"}
        label={courier.kind === "shop" && courier.assignedHere ? "Affecté à votre boutique" : KIND_LABEL[courier.kind]}
      />
      {courier.suspended ? (
        <Badge tone="red" label="Compte suspendu" />
      ) : courier.available ? (
        <Badge tone="green" label="Disponible" />
      ) : (
        <Badge tone="orange" label="Indisponible" />
      )}
    </>
  );
}

export function CourierRow({ courier, onPress }: { courier: Courier; onPress?: () => void }) {
  const where = [courier.zone, courier.partner?.name].filter(Boolean).join(" · ");
  return (
    <PersonRow
      name={courier.name}
      image={courier.image}
      subtitle={where || courier.phone}
      meta={`${plural(courier.stats.completed, "livraison", "livraisons")} · vu ${formatAgo(courier.lastSeenAt)}`}
      badges={<CourierBadges courier={courier} />}
      onPress={onPress}
    />
  );
}

/** Livreur vu par sa société : où le joindre, s'il est libre, ses courses. */
export function FleetRow({ courier, onPress }: { courier: Courier; onPress?: () => void }) {
  return (
    <PersonRow
      name={courier.name}
      image={courier.image}
      subtitle={[courier.zone, courier.phone].filter(Boolean).join(" · ")}
      meta={`${courier.stats.ongoing} en cours · ${plural(courier.stats.completed, "livrée", "livrées")}`}
      badges={<FleetBadges courier={courier} />}
      onPress={onPress}
    />
  );
}

export function FleetBadges({ courier }: { courier: Courier }) {
  return (
    <>
      {courier.suspended ? (
        <Badge tone="red" label="Suspendu par Kwetu Shop" />
      ) : courier.available ? (
        <Badge tone="green" label="Disponible" />
      ) : (
        <Badge tone="orange" label="En pause" />
      )}
      {courier.kind === "shop" ? <Badge tone="blue" icon="storefront" label="Affecté à une boutique" /> : null}
      {courier.hasAccount ? null : <Badge tone="grey" label="Pas encore inscrit" />}
    </>
  );
}

export function PartnerRow({ partner, onPress }: { partner: Partner; onPress?: () => void }) {
  const sub = [partner.contactName, partner.coverage].filter(Boolean).join(" · ");
  return (
    <PersonRow
      square
      name={partner.name}
      image={partner.logoUrl}
      subtitle={sub || partner.phone}
      meta={`${plural(partner.couriers, "livreur", "livreurs")} · partenaire depuis le ${formatDay(partner.joinedAt)}`}
      badges={<Badge tone={partnerTone(partner.status)} label={PARTNER_STATUS_LABEL[partner.status]} />}
      onPress={onPress}
    />
  );
}
