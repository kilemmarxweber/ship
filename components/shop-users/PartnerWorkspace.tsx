/**
 * Espace d'un responsable de société de livraison : les courses de ses
 * livreurs (en cours, livrées, par date), ses livreurs et les coordonnées de
 * la société. Le reste (statut, pièces légales) est géré par Kwetu Shop.
 */
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { DateFilter } from "@/components/deliveries/DateFilter";
import { DeliveryList } from "@/components/deliveries/DeliveryList";
import { Tabs } from "@/components/deliveries/Tabs";
import { PartnerParcels } from "@/components/shipments/PartnerParcels";
import { Hero } from "@/components/shop-users/DetailScroll";
import { PartnerLosses } from "@/components/shop-users/PartnerLosses";
import { PartnerMissions } from "@/components/shop-users/PartnerMissions";
import { PartnerRates } from "@/components/shop-users/PartnerRates";
import { FleetRow, partnerTone } from "@/components/shop-users/rows";
import {
  ActionButton,
  Badge,
  Card,
  ContactRows,
  EmptyState,
  InfoRow,
  SectionTitle,
} from "@/components/shop-users/ui";
import { ALL_DAYS, type DayFilter } from "@/src/day-filter";
import { PARTNER_STATUS_LABEL, plural, screenHref, type PartnerDetail } from "@/src/shop-users";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";
import { vehicleText } from "@/src/vehicle";

type Tab = "ongoing" | "delivered" | "parcels" | "couriers" | "rates" | "company";

const TABS = [
  { key: "ongoing", label: "En cours" },
  { key: "delivered", label: "Livrées" },
  { key: "parcels", label: "Colis" },
  { key: "couriers", label: "Livreurs" },
  { key: "rates", label: "Tarifs" },
  { key: "company", label: "Société" },
] as const satisfies readonly { key: Tab; label: string }[];

/** La recherche dans toute la flotte n'est utile qu'au-delà de quelques livreurs. */
const SEARCH_FROM = 8;

export function PartnerWorkspace({
  partner,
  onAddCourier,
  onEdit,
}: {
  partner: PartnerDetail;
  onAddCourier: () => void;
  onEdit: () => void;
}) {
  const c = useColors();
  const [tab, setTab] = useState<Tab>("ongoing");
  const [day, setDay] = useState<DayFilter>(ALL_DAYS);
  const [missions, setMissions] = useState(false);
  const [losses, setLosses] = useState(false);
  const active = partner.status === "active";

  return (
    <>
      <Hero
        square
        name={partner.name}
        image={partner.logoUrl}
        line={`${plural(partner.availableCouriers, "livreur disponible", "livreurs disponibles")} maintenant`}
        badges={
          active ? undefined : (
            <Badge tone={partnerTone(partner.status)} label={`Partenariat ${PARTNER_STATUS_LABEL[partner.status].toLowerCase()}`} />
          )
        }
      />
      {active ? null : (
        <Text style={[styles.note, { color: c.textMuted }]}>
          Vos livreurs ne reçoivent pas de nouvelles courses.
          {partner.statusReason ? ` Motif : ${partner.statusReason}.` : ""}
        </Text>
      )}

      <Tabs options={TABS} value={tab} onChange={setTab} />

      {tab === "ongoing" ? (
        <>
          <ActionButton
            icon="git-network"
            tone="blue"
            label={missions ? "Fermer les missions" : "Affecter les missions"}
            onPress={() => setMissions((on) => !on)}
          />
          {missions ? <PartnerMissions companyId={partner.id} /> : null}
          <ActionButton
            icon="alert-circle"
            label={losses ? "Fermer les colis perdus" : "Colis perdus ou abîmés"}
            onPress={() => setLosses((on) => !on)}
          />
          {losses ? <PartnerLosses companyId={partner.id} /> : null}
        </>
      ) : null}

      {tab === "ongoing" || tab === "delivered" ? (
        <>
          <DateFilter value={day} onChange={setDay} />
          <DeliveryList scope={{ partnerId: partner.id }} state={tab} filter={day} />
        </>
      ) : null}

      {tab === "parcels" ? <PartnerParcels companyId={partner.id} /> : null}

      {tab === "couriers" ? (
        <>
          {active ? (
            <ActionButton icon="person-add" label="Ajouter un livreur" onPress={onAddCourier} />
          ) : (
            <Text style={[styles.note, { color: c.textMuted }]}>
              L’ajout de livreurs est fermé tant que le partenariat n’est pas actif.
            </Text>
          )}
          {partner.couriers.length === 0 ? (
            <EmptyState icon="people" title="Aucun livreur pour l’instant" />
          ) : (
            partner.couriers.map((courier) => (
              <FleetRow
                key={courier.id}
                courier={courier}
                onPress={() => router.push(screenHref("/partner/courier", { partner: partner.id, id: courier.id }))}
              />
            ))
          )}
          {partner.couriers.length > SEARCH_FROM ? (
            <Pressable
              onPress={() => router.push(screenHref("/partner/couriers", { partner: partner.id }))}
              style={[styles.link, { borderColor: HAIRLINE }]}
              accessibilityRole="button"
            >
              <Ionicons name="search" size={16} color={c.primary} />
              <Text style={[styles.linkText, { color: c.primary }]}>Rechercher dans tous vos livreurs</Text>
            </Pressable>
          ) : null}
        </>
      ) : null}

      {tab === "rates" ? <PartnerRates partnerId={partner.id} homeCityId={partner.place?.city?.id} /> : null}

      {tab === "company" ? (
        <>
          <Card>
            <InfoRow icon="person" label="Responsable" value={partner.contactName} />
            <ContactRows phone={partner.phone} email={partner.email} />
            <InfoRow icon="location" label="Adresse" value={partner.address} />
            {partner.vehicleTypes ? (
              <InfoRow icon="bicycle" label="Moyens de transport" value={vehicleText(partner.vehicleTypes)} />
            ) : null}
            <InfoRow icon="map" label="Zone de couverture" value={partner.coverage} />
          </Card>
          <ActionButton icon="create" label="Modifier les informations" tone="blue" onPress={onEdit} />
          <SectionTitle label="Qui gère cet espace" />
          <Card>
            {partner.members.map((member) => (
              <View key={member.id} style={styles.member}>
                <Text style={[styles.memberName, { color: c.text }]}>{member.user.name}</Text>
                <Text style={[styles.note, { color: c.textMuted }]}>
                  {member.role === "owner" ? "Responsable principal" : "Gestionnaire"}
                </Text>
              </View>
            ))}
          </Card>
          <Text style={[styles.note, { color: c.textMuted }]}>
            Pour ajouter un responsable ou arrêter le partenariat, contactez l’équipe Kwetu Shop.
          </Text>
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 13, lineHeight: 18, fontWeight: "500" },
  link: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    minHeight: 46,
  },
  linkText: { flex: 1, fontSize: 14, fontWeight: "800" },
  member: { gap: 2 },
  memberName: { fontSize: 15, lineHeight: 20, fontWeight: "800" },
});
