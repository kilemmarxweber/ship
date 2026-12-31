/**
 * Fiche partenaire : A. informations, B. livreurs, C. activité,
 * D. gestion du partenariat. Vue boutique (`shop`) en lecture seule ;
 * vue gestion pour l'équipe Kuetu Shop. Un responsable du partenaire voit son
 * espace de travail (`PartnerWorkspace`) : courses, livreurs, coordonnées.
 */
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { CredentialsSheet, type ShownCredentials } from "@/components/shop-users/CredentialsSheet";
import { CourierFormSheet, PartnerInfoSheet, PhoneSheet, ReasonSheet } from "@/components/shop-users/PartnerForms";
import { DetailScroll, Hero } from "@/components/shop-users/DetailScroll";
import { PartnerRates } from "@/components/shop-users/PartnerRates";
import { PartnerWorkspace } from "@/components/shop-users/PartnerWorkspace";
import { CourierRow, partnerTone } from "@/components/shop-users/rows";
import {
  ActionButton,
  Badge,
  Card,
  ContactRows,
  InfoRow,
  SectionTitle,
  StatGrid,
} from "@/components/shop-users/ui";
import { InboxBell } from "@/components/inbox/InboxBell";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ApiError } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { useSession } from "@/src/session";
import {
  formatDay,
  PARTNER_STATUS_LABEL,
  partnersApi,
  plural,
  screenHref,
  shopUsersApi,
  type CourierInput,
  type PartnerDetail,
} from "@/src/shop-users";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { vehicleText } from "@/src/vehicle";

type StatusAction = "suspend" | "reactivate" | "end";

const STATUS_COPY: Record<StatusAction, { title: string; message: string; label: string; destructive: boolean; done: string }> = {
  suspend: {
    title: "Voulez-vous suspendre ce partenariat ?",
    message: "Ses livreurs ne recevront plus de nouvelles courses. Les courses en cours continuent normalement.",
    label: "Suspendre",
    destructive: true,
    done: "Partenariat suspendu",
  },
  reactivate: {
    title: "Voulez-vous réactiver ce partenaire ?",
    message: "Ses livreurs disponibles pourront de nouveau recevoir des courses.",
    label: "Réactiver",
    destructive: false,
    done: "Partenaire réactivé",
  },
  end: {
    title: "Mettre fin à ce partenariat ?",
    message:
      "Le partenariat sera terminé. Les comptes des livreurs et tout leur historique de livraison sont conservés.",
    label: "Mettre fin",
    destructive: true,
    done: "Partenariat terminé",
  },
};

export function PartnerDetailScreen({
  id,
  shopId,
  onSettings,
  tab,
}: {
  id: string;
  shopId?: string;
  onSettings?: () => void;
  /** Accueil d'un compte partenaire (onglet). */
  tab?: boolean;
}) {
  const c = useColors();
  const token = useSession((state) => state.token);
  const queryClient = useQueryClient();
  const manage = !shopId;
  const [busy, setBusy] = useState(false);
  const [statusAction, setStatusAction] = useState<StatusAction | null>(null);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addingManager, setAddingManager] = useState(false);
  const [attach, setAttach] = useState<{ input: CourierInput; name: string } | null>(null);
  const [removeMember, setRemoveMember] = useState<{ id: string; name: string } | null>(null);
  const [credentials, setCredentials] = useState<ShownCredentials | null>(null);

  const query = useQuery({
    queryKey: ["partner-detail", token ?? "guest", id, shopId ?? ""],
    enabled: Boolean(token && id),
    queryFn: async () => {
      if (shopId) {
        const res = await shopUsersApi.partner(shopId, id);
        return { partner: res.partner, zones: [], role: "shop" as const };
      }
      return partnersApi.detail(id);
    },
  });

  function refresh() {
    void query.refetch();
    void queryClient.invalidateQueries({ queryKey: ["people-list"] });
    void queryClient.invalidateQueries({ queryKey: ["partner-couriers"] });
    void queryClient.invalidateQueries({ queryKey: ["partners-mine"] });
  }

  async function run(action: () => Promise<unknown>, done: string, fail: string) {
    setBusy(true);
    try {
      await action();
      refresh();
      showToast(done, "success");
      return true;
    } catch (error) {
      showToast(friendlyError(error, fail), "error");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function addCourier(input: CourierInput, attachExisting = false) {
    setBusy(true);
    try {
      const result = await partnersApi.addCourier(id, { ...input, attachExisting });
      setAdding(false);
      setAttach(null);
      refresh();
      if (result.credentials) {
        // Compte créé : identifiants montrés une seule fois, à transmettre.
        setCredentials({
          ...result.credentials,
          name: [input.firstName, input.lastName].join(" "),
          kind: "created",
        });
      } else {
        showToast(
          result.attached ? "Livreur rattaché à votre flotte" : "Livreur ajouté · relié à son compte Kuetu Shop",
          "success",
        );
      }
    } catch (error) {
      if (error instanceof ApiError && error.body.code === "COURIER_EXISTS") {
        const courier = error.body.courier as { name?: string } | undefined;
        setAdding(false);
        setAttach({ input, name: courier?.name ?? "ce livreur" });
      } else {
        showToast(friendlyError(error, "Ajout impossible"), "error");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DetailScroll
        query={query}
        tab={tab}
        onRefresh={() => void queryClient.invalidateQueries({ queryKey: ["deliveries"] })}
        right={
          onSettings ? (
            <View style={local.tools}>
              <InboxBell />
              <Pressable
                onPress={onSettings}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Paramètres"
                style={[local.settings, { backgroundColor: c.card, borderColor: HAIRLINE }]}
              >
                <Ionicons name="settings-outline" size={20} color={c.text} />
              </Pressable>
            </View>
          ) : undefined
        }
      >
        {({ partner, zones, role }) => (
          <>
            {role === "partner" ? (
              <PartnerWorkspace
                partner={partner}
                onAddCourier={() => setAdding(true)}
                onEdit={() => setEditing(true)}
              />
            ) : (
              <>
                <Hero
                  square
                  name={partner.name}
                  image={partner.logoUrl}
                  line={`Partenaire depuis le ${formatDay(partner.joinedAt)}`}
                  badges={<Badge tone={partnerTone(partner.status)} label={PARTNER_STATUS_LABEL[partner.status]} />}
                />
                {partner.status !== "active" && partner.statusReason ? (
                  <Text style={[local.reason, { color: c.textMuted }]}>Motif : {partner.statusReason}</Text>
                ) : null}

                <SectionTitle label="A · Informations générales" />
                <Card>
                  <InfoRow icon="person" label="Responsable" value={partner.contactName} />
                  <ContactRows phone={partner.phone} email={partner.email} />
                  <InfoRow icon="location" label="Adresse" value={partner.address} />
                  {partner.vehicleTypes ? (
                    <InfoRow icon="bicycle" label="Moyens de transport" value={vehicleText(partner.vehicleTypes)} />
                  ) : null}
                  <InfoRow icon="map" label="Zone de couverture" value={partner.coverage} />
                  <InfoRow icon="calendar" label="Date de partenariat" value={formatDay(partner.joinedAt)} />
                  <InfoRow
                    icon="flag"
                    label="Statut"
                    value={`${PARTNER_STATUS_LABEL[partner.status]}${
                      partner.status === "suspended" && partner.suspendedAt
                        ? ` depuis le ${formatDay(partner.suspendedAt)}`
                        : partner.status === "ended" && partner.endedAt
                          ? ` le ${formatDay(partner.endedAt)}`
                          : ""
                    }`}
                  />
                  {manage ? (
                    <>
                      <InfoRow icon="document-text" label="RCCM" value={partner.rccm} />
                      <InfoRow icon="document-text" label="ID national" value={partner.idnat} />
                    </>
                  ) : null}
                </Card>

                <SectionTitle
                  label={`B · ${manage ? "Ses livreurs" : "Ses livreurs pour votre Business"} (${partner.couriers.length < 50 ? partner.couriers.length : "50+"})`}
                />
                <Text style={[local.muted, { color: c.textMuted }]}>
                  {plural(partner.availableCouriers, "disponible", "disponibles")} maintenant
                </Text>
                {manage ? (
                  <ActionButton
                    icon="person-add"
                    label="Ajouter un livreur au partenaire"
                    disabled={partner.status !== "active"}
                    onPress={() => setAdding(true)}
                  />
                ) : null}
                {manage && partner.status !== "active" ? (
                  <Text style={[local.muted, { color: c.textMuted }]}>
                    L’ajout de livreurs est fermé tant que le partenariat n’est pas actif.
                  </Text>
                ) : null}
                {partner.couriers.length === 0 ? (
                  <Card>
                    <Text style={[local.muted, { color: c.textMuted }]}>Aucun livreur pour l’instant.</Text>
                  </Card>
                ) : (
                  partner.couriers.map((courier) => (
                    <CourierRow
                      key={courier.id}
                      courier={courier}
                      onPress={() =>
                        router.push(
                          manage
                            ? screenHref("/partner/courier", { partner: id, id: courier.id })
                            : screenHref("/shops/users/courier", { shop: shopId, id: courier.id }),
                        )
                      }
                    />
                  ))
                )}
                {manage ? (
                  <Pressable
                    onPress={() => router.push(screenHref("/partner/couriers", { partner: id }))}
                    style={[local.link, { borderColor: HAIRLINE }]}
                    accessibilityRole="button"
                  >
                    <Ionicons name="search" size={16} color={c.primary} />
                    <Text style={[local.linkText, { color: c.primary }]}>Rechercher dans tous ses livreurs</Text>
                  </Pressable>
                ) : null}

                <SectionTitle label={`C · Activité${manage ? "" : " pour votre Business"}`} />
                <Card>
                  <StatGrid
                    items={[
                      { label: "Livraisons au total", value: partner.activity.total },
                      { label: "Terminées", value: partner.activity.completed, tone: "green" },
                      { label: "En cours", value: partner.activity.ongoing, tone: "orange" },
                      { label: "Annulées", value: partner.activity.cancelled },
                      { label: "Incidents", value: partner.activity.incidents, tone: partner.activity.incidents ? "red" : undefined },
                      {
                        label: "Performance (réussite)",
                        value: partner.activity.successRate === null ? "—" : `${partner.activity.successRate} %`,
                        tone: "green",
                      },
                      {
                        label: "Durée moyenne d’une course",
                        value: partner.activity.avgDeliveryMin === null ? "—" : `${partner.activity.avgDeliveryMin} min`,
                      },
                      { label: "Échouées", value: partner.activity.failed, tone: partner.activity.failed ? "red" : undefined },
                    ]}
                  />
                </Card>

                {manage ? (
                  <>
                    <SectionTitle label="Tarifs de livraison" />
                    <PartnerRates partnerId={partner.id} homeCityId={partner.place?.city?.id} />
                  </>
                ) : null}

                {manage ? (
                  <ManageSection
                    partner={partner}
                    platform={role === "platform"}
                    onEdit={() => setEditing(true)}
                    onStatus={setStatusAction}
                    onAddManager={() => setAddingManager(true)}
                    onRemoveManager={(memberId, name) => setRemoveMember({ id: memberId, name })}
                  />
                ) : (
                  <Text style={[local.muted, { color: c.textMuted }]}>
                    Ce partenaire et ses livreurs sont gérés par l’équipe Kuetu Shop et le partenaire lui-même.
                  </Text>
                )}
              </>
            )}

            {editing ? (
              <PartnerInfoSheet
                open
                initial={partner}
                legal={role === "platform"}
                detailed={Boolean(partner.place)}
                busy={busy}
                onClose={() => setEditing(false)}
                onSubmit={(input) =>
                  void run(() => partnersApi.update(id, input), "Informations enregistrées", "Enregistrement impossible").then(
                    (ok) => ok && setEditing(false),
                  )
                }
              />
            ) : null}
            {adding ? (
              <CourierFormSheet
                open
                title="Ajouter un livreur"
                submitLabel="Ajouter"
                zones={zones}
                city={partner.place?.city}
                detailed={Boolean(partner.place)}
                busy={busy}
                onClose={() => setAdding(false)}
                onSubmit={(input) => void addCourier(input)}
              />
            ) : null}
            {statusAction ? (
              <ReasonSheet
                open
                title={STATUS_COPY[statusAction].title}
                message={STATUS_COPY[statusAction].message}
                submitLabel={STATUS_COPY[statusAction].label}
                destructive={STATUS_COPY[statusAction].destructive}
                askReason={statusAction !== "reactivate"}
                busy={busy}
                onClose={() => setStatusAction(null)}
                onSubmit={(reason) =>
                  void run(
                    () => partnersApi.setStatus(id, statusAction, reason),
                    STATUS_COPY[statusAction].done,
                    "Action impossible",
                  ).then((ok) => ok && setStatusAction(null))
                }
              />
            ) : null}
            {addingManager ? (
              <PhoneSheet
                open
                title="Ajouter un responsable"
                message="La personne doit avoir un compte Kuetu Shop avec ce numéro. Elle pourra gérer les livreurs du partenaire."
                busy={busy}
                onClose={() => setAddingManager(false)}
                onSubmit={(phone) =>
                  void run(() => partnersApi.addMember(id, phone), "Responsable ajouté", "Ajout impossible").then(
                    (ok) => ok && setAddingManager(false),
                  )
                }
              />
            ) : null}
          </>
        )}
      </DetailScroll>
      <CredentialsSheet shown={credentials} onClose={() => setCredentials(null)} />
      <ConfirmDialog
        open={attach !== null}
        title="Rattacher ce livreur ?"
        message={`Un livreur indépendant, ${attach?.name ?? ""}, utilise déjà ce numéro. Voulez-vous le rattacher à votre flotte ? Son compte et son historique restent les siens.`}
        confirmLabel="Rattacher"
        destructive={false}
        busy={busy}
        onCancel={() => setAttach(null)}
        onConfirm={() => attach && void addCourier(attach.input, true)}
      />
      <ConfirmDialog
        open={removeMember !== null}
        title="Retirer ce responsable ?"
        message={`${removeMember?.name ?? ""} n’aura plus accès à l’espace partenaire. Son compte Kuetu Shop n’est pas supprimé.`}
        confirmLabel="Retirer"
        busy={busy}
        onCancel={() => setRemoveMember(null)}
        onConfirm={() =>
          removeMember &&
          void run(() => partnersApi.removeMember(id, removeMember.id), "Responsable retiré", "Retrait impossible").then(
            (ok) => ok && setRemoveMember(null),
          )
        }
      />
    </>
  );
}

function ManageSection({
  partner,
  platform,
  onEdit,
  onStatus,
  onAddManager,
  onRemoveManager,
}: {
  partner: PartnerDetail;
  platform: boolean;
  onEdit: () => void;
  onStatus: (action: StatusAction) => void;
  onAddManager: () => void;
  onRemoveManager: (memberId: string, name: string) => void;
}) {
  const c = useColors();
  return (
    <>
      <SectionTitle label="D · Gestion du partenariat" />
      <ActionButton icon="create" label="Modifier les informations" tone="blue" onPress={onEdit} />
      {platform ? (
        <>
          {partner.status === "active" ? (
            <ActionButton icon="pause-circle" label="Suspendre temporairement le partenariat" tone="orange" onPress={() => onStatus("suspend")} />
          ) : (
            <ActionButton icon="play-circle" label="Réactiver le partenariat" tone="green" onPress={() => onStatus("reactivate")} />
          )}
          {partner.status !== "ended" ? (
            <ActionButton icon="close-circle" label="Mettre fin au partenariat" tone="red" onPress={() => onStatus("end")} />
          ) : null}
        </>
      ) : (
        <Text style={[local.muted, { color: c.textMuted }]}>
          La suspension, la réactivation et la fin du partenariat se décident avec l’équipe Kuetu Shop.
        </Text>
      )}

      <SectionTitle label="Responsables du partenaire" />
      <Card>
        {partner.members.length === 0 ? (
          <Text style={[local.muted, { color: c.textMuted }]}>Aucun responsable : l’équipe Kuetu Shop gère seule.</Text>
        ) : (
          partner.members.map((member) => (
            <View key={member.id} style={local.member}>
              <View style={local.memberBody}>
                <Text style={[local.memberName, { color: c.text }]}>{member.user.name}</Text>
                <Text style={[local.muted, { color: c.textMuted }]}>
                  {[member.role === "owner" ? "Responsable principal" : "Gestionnaire", member.user.phone]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </View>
              {platform ? (
                <Pressable
                  onPress={() => onRemoveManager(member.id, member.user.name)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={`Retirer ${member.user.name}`}
                >
                  <Ionicons name="person-remove-outline" size={18} color={c.textMuted} />
                </Pressable>
              ) : null}
            </View>
          ))
        )}
        {platform ? (
          <ActionButton icon="person-add" label="Ajouter un responsable" tone="violet" onPress={onAddManager} />
        ) : null}
      </Card>
    </>
  );
}

const local = StyleSheet.create({
  tools: { flexDirection: "row", gap: 10 },
  settings: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  reason: { fontSize: 13, lineHeight: 18, fontWeight: "600" },
  muted: { fontSize: 12, lineHeight: 17, fontWeight: "500" },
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
  member: { flexDirection: "row", alignItems: "center", gap: 10 },
  memberBody: { flex: 1, minWidth: 0, gap: 2 },
  memberName: { fontSize: 14, fontWeight: "800" },
});
