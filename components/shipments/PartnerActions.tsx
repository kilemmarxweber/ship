import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ParcelBack } from "@/components/shipments/ParcelBack";
import { PickupCheck } from "@/components/shipments/PickupCheck";
import { CallButton, Notice, Radio } from "@/components/shipments/parts";
import { ShipButton } from "@/components/ui/ShipButton";
import { formatMoney } from "@/src/format";
import type { CourierOption, ShipmentAction, ShipmentDetail } from "@/src/shipments";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

type Run = (body: object, done: string) => void;

const load = (courier: CourierOption) =>
  courier.activeOrders === 0
    ? "Libre"
    : `${courier.activeOrders} course${courier.activeOrders > 1 ? "s" : ""} en cours`;

/** Derniers kilomètres : ce que fait le partenaire de destination (ou l'équipe à sa place). */
export function PartnerActions({ shipment, busy, run }: { shipment: ShipmentDetail; busy: boolean; run: Run }) {
  const c = useColors();
  const { partner, delivery, status, couriers, partners } = shipment;
  const can = (action: ShipmentAction) => shipment.actions.includes(action);
  const [picked, setPicked] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [choice, setChoice] = useState(partner?.id ?? "");
  const courierId = picked ?? couriers[0]?.id ?? null;
  const picking = can("assign_courier") && (status === "TO_DELIVER" || changing);
  const text = { color: c.text, fontSize: 13, lineHeight: 19 };
  const muted = { color: c.textMuted, fontSize: 12, lineHeight: 17 };

  return (
    <>
      {can("partner_receive") ? (
        <View style={styles.block}>
          <ShipButton
            label={`J’ai reçu le colis à ${shipment.to}`}
            variant="green"
            busy={busy}
            onPress={() => run({ action: "partner_receive" }, "Colis reçu : le client est prévenu")}
          />
          <Text style={muted}>
            Seulement quand le colis est entre vos mains : le client pourra venir le chercher, ou payer une livraison.
          </Text>
        </View>
      ) : null}

      {shipment.freeRun && shipment.role === "PARTNER" && !["RECEIVED", "CANCELLED"].includes(status) ? (
        <Notice tone="warning">
          Course à refaire sans frais : ce colis remplace celui qui a été perdu ou abîmé.
        </Notice>
      ) : null}

      {can("check_code") ? (
        <PickupCheck shipment={shipment} />
      ) : status === "AT_PARTNER" && shipment.role !== "SHOP" ? (
        // Ancien serveur : la vérification du code n'existe pas encore.
        <Text style={text}>
          Le client peut venir le chercher. Avant de lui donner le colis, demandez-lui d’appuyer sur « J’ai reçu mon
          colis » dans Kwetu Shop, devant vous.
        </Text>
      ) : shipment.issue && shipment.role !== "SHOP" ? (
        <Notice tone="warning">{`Le client signale un problème. ${shipment.issue.note}`}</Notice>
      ) : null}

      {picking ? (
        <View style={styles.block}>
          <Text accessibilityRole="header" style={[text, styles.bold]}>
            Choisir un livreur
          </Text>
          {couriers.length === 0 ? (
            <Notice tone="warning">
              {`Aucun livreur disponible à ${shipment.to}. Un livreur doit être actif et dans la ville pour être proposé.`}
            </Notice>
          ) : (
            <View accessibilityRole="radiogroup" accessibilityLabel="Livreurs disponibles" style={styles.block}>
              {couriers.map((courier, index) => {
                const selected = courier.id === courierId;
                return (
                  <Pressable
                    key={courier.id}
                    onPress={() => setPicked(courier.id)}
                    accessibilityRole="radio"
                    aria-checked={selected}
                    style={[
                      styles.option,
                      { backgroundColor: c.card, borderColor: selected ? c.primary : HAIRLINE },
                    ]}
                  >
                    <Ionicons name="bicycle" size={20} color={c.primary} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[text, styles.bold]}>
                        {courier.name}
                        {index === 0 && couriers.length > 1 ? (
                          <Text style={{ color: c.emerald }}> · conseillé</Text>
                        ) : null}
                      </Text>
                      <Text style={muted}>
                        {load(courier)} · livré dans environ {courier.etaMinutes} min
                      </Text>
                    </View>
                    <Radio selected={selected} />
                  </Pressable>
                );
              })}
            </View>
          )}
          {courierId ? (
            <ShipButton
              label={status === "DELIVERING" ? "Confier à ce livreur" : "Affecter ce livreur"}
              variant="green"
              busy={busy}
              onPress={() => run({ action: "assign_courier", courierId }, "Livreur affecté : il est prévenu")}
            />
          ) : null}
        </View>
      ) : null}

      {delivery.courier && status === "DELIVERING" ? (
        <View style={styles.courier}>
          <Ionicons name="bicycle" size={20} color={c.primary} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[text, styles.bold]}>{delivery.courier.name}</Text>
            <Text style={muted}>{delivery.courier.stageLabel}</Text>
          </View>
          {delivery.courier.phone ? <CallButton phone={delivery.courier.phone} name={delivery.courier.name} /> : null}
        </View>
      ) : null}
      {shipment.comingBack && shipment.role !== "SHOP" ? (
        <ParcelBack back={shipment.comingBack} courier={delivery.courier?.name ?? "Le livreur"} disabled={busy} />
      ) : null}
      {can("assign_courier") && status === "DELIVERING" ? (
        <ShipButton
          label={changing ? "Garder ce livreur" : "Changer de livreur"}
          variant="ghost"
          disabled={busy}
          onPress={() => setChanging(!changing)}
        />
      ) : null}

      {can("cancel_delivery") ? (
        cancelling ? (
          <View style={styles.block}>
            <Notice tone="warning">
              {`${formatMoney(delivery.paidCents, delivery.currency)} sont rendus au client, qui vient alors chercher son colis.${
                delivery.paidOut
                  ? " Cette somme a été versée à la société du livreur quand il a pris le colis : elle est reprise sur son portefeuille."
                  : ""
              }`}
            </Notice>
            <ShipButton
              label="Annuler et rembourser la livraison"
              busy={busy}
              onPress={() => run({ action: "cancel_delivery" }, "Livraison annulée : le client est remboursé")}
            />
            <ShipButton label="Retour" variant="ghost" disabled={busy} onPress={() => setCancelling(false)} />
          </View>
        ) : (
          <ShipButton label="Livraison impossible" variant="ghost" disabled={busy} onPress={() => setCancelling(true)} />
        )
      ) : null}

      {can("set_partner") ? (
        <View style={[styles.block, styles.box, { borderColor: HAIRLINE }]}>
          <Text accessibilityRole="header" style={[text, styles.bold]}>
            Partenaire à {shipment.to} (équipe)
          </Text>
          {partners.length === 0 ? (
            <Text style={muted}>
              Aucun partenaire dans cette ville : ajoutez-en un sur le site, dans l’administration, « Entre villes ».
            </Text>
          ) : null}
          <View accessibilityRole="radiogroup" accessibilityLabel="Partenaire de destination" style={styles.block}>
            {[{ id: "", name: "Aucun : retrait chez le transporteur", address: "" }, ...partners].map((row) => {
              const selected = choice === row.id;
              return (
                <Pressable
                  key={row.id || "none"}
                  onPress={() => setChoice(row.id)}
                  accessibilityRole="radio"
                  aria-checked={selected}
                  style={[styles.option, { backgroundColor: c.card, borderColor: selected ? c.primary : HAIRLINE }]}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[text, styles.bold]}>{row.name}</Text>
                    {row.address ? <Text style={muted}>{row.address}</Text> : null}
                  </View>
                  <Radio selected={selected} />
                </Pressable>
              );
            })}
          </View>
          {choice !== (partner?.id ?? "") ? (
            <ShipButton
              label="Enregistrer le partenaire"
              variant="ghost"
              busy={busy}
              onPress={() => run({ action: "set_partner", partnerId: choice || null }, "Partenaire enregistré")}
            />
          ) : null}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  bold: { fontWeight: "800" },
  block: { gap: 10 },
  box: { borderWidth: 1, borderRadius: 14, padding: 12 },
  option: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  courier: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    backgroundColor: "rgba(127,127,140,0.1)",
    padding: 12,
  },
});
