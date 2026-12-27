/**
 * Fiche livreur. Vue boutique (`shop`) : lecture seule, courses de la
 * boutique. Vue partenaire (`partner`) : toutes ses courses et les actions
 * réservées au partenaire et à l'équipe ShipShop ; un responsable du
 * partenaire n'y voit que ce qui sert au travail, avec un filtre par date.
 */
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { DateFilter } from "@/components/deliveries/DateFilter";
import { DeliveryList } from "@/components/deliveries/DeliveryList";
import { Tabs } from "@/components/deliveries/Tabs";
import { CredentialsSheet, type ShownCredentials } from "@/components/shop-users/CredentialsSheet";
import { CourierFormSheet, ReasonSheet } from "@/components/shop-users/PartnerForms";
import { DetailScroll, Hero } from "@/components/shop-users/DetailScroll";
import { CourierBadges, FleetBadges } from "@/components/shop-users/rows";
import {
  ActionButton,
  Badge,
  Card,
  ContactRows,
  InfoRow,
  SectionTitle,
  StatGrid,
} from "@/components/shop-users/ui";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { PhotoRow } from "@/components/ui/PhotoInput";
import { ALL_DAYS, type DayFilter } from "@/src/day-filter";
import type { DeliveryState } from "@/src/deliveries";
import { friendlyError } from "@/src/errors";
import { statusLabel } from "@/src/orders";
import { useSession } from "@/src/session";
import {
  courierZones,
  formatAgo,
  formatDay,
  INCIDENT_LABEL,
  partnersApi,
  shopUsersApi,
  type CourierDetail,
  type CourierInput,
  type DeliveryRow,
} from "@/src/shop-users";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type Pending = {
  title: string;
  message: string;
  label: string;
  destructive: boolean;
  run: () => Promise<string>;
};

export function CourierDetailScreen() {
  const token = useSession((state) => state.token);
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ id?: string; shop?: string; partner?: string }>();
  const id = String(params.id ?? "");
  const shopId = typeof params.shop === "string" ? params.shop : "";
  const partnerId = typeof params.partner === "string" ? params.partner : "";
  const manage = Boolean(partnerId);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [credentials, setCredentials] = useState<ShownCredentials | null>(null);
  const [suspending, setSuspending] = useState(false);

  const query = useQuery({
    queryKey: ["people-courier", token ?? "guest", shopId, partnerId, id],
    enabled: Boolean(token && id && (shopId || partnerId)),
    queryFn: async () =>
      manage
        ? partnersApi.courier(partnerId, id)
        : { courier: (await shopUsersApi.courier(shopId, id)).courier, role: "shop" as const },
  });
  // Zones proposées et rôle de celui qui consulte (owner, responsable, ShipShop).
  const zonesQ = useQuery({
    queryKey: ["partner-zones", token ?? "guest", partnerId],
    enabled: Boolean(token && manage),
    queryFn: async () => {
      const detail = await partnersApi.detail(partnerId);
      return { zones: detail.zones, memberRole: detail.memberRole ?? null, role: detail.role };
    },
  });
  const isOwner = zonesQ.data?.role === "platform" || zonesQ.data?.memberRole === "owner";

  async function confirmPending() {
    if (!pending) return;
    setBusy(true);
    try {
      const done = await pending.run();
      setPending(null);
      // La fiche partenaire et les listes reflètent aussitôt le changement.
      void queryClient.invalidateQueries({ queryKey: ["partner-detail"] });
      void queryClient.invalidateQueries({ queryKey: ["partner-couriers"] });
      showToast(done, "success");
    } catch (error) {
      showToast(friendlyError(error, "Action impossible"), "error");
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(input: CourierInput) {
    setBusy(true);
    try {
      await partnersApi.updateCourier(partnerId, id, input);
      setEditing(false);
      await query.refetch();
      void queryClient.invalidateQueries({ queryKey: ["partner-detail"] });
      showToast("Informations enregistrées", "success");
    } catch (error) {
      showToast(friendlyError(error, "Enregistrement impossible"), "error");
    } finally {
      setBusy(false);
    }
  }

  function askAvailability(courier: CourierDetail) {
    const next = !courier.available;
    setPending({
      title: next ? "Activer ce livreur ?" : "Désactiver ce livreur ?",
      message: next
        ? "Il pourra de nouveau recevoir des courses."
        : "Il ne recevra plus de nouvelles courses tant qu’il est désactivé. Ses courses en cours continuent, son compte et son historique sont conservés.",
      label: next ? "Activer" : "Désactiver",
      destructive: !next,
      run: async () => {
        await partnersApi.updateCourier(partnerId, id, { isAvailable: next });
        await query.refetch();
        return next ? "Livreur activé" : "Livreur désactivé";
      },
    });
  }

  /** Compte ShipShop pour un livreur ajouté avant la création automatique. */
  function askCreateAccount(courier: CourierDetail) {
    setPending({
      title: "Créer le compte de ce livreur ?",
      message: `Un compte ShipShop est créé avec le numéro ${courier.phone} et un mot de passe provisoire à lui transmettre. S’il a déjà un compte avec ce numéro, il est simplement relié.`,
      label: "Créer le compte",
      destructive: false,
      run: async () => {
        const result = await partnersApi.courierAction(partnerId, id, "create_account");
        await query.refetch();
        if (result.credentials) {
          setCredentials({ ...result.credentials, name: courier.name, kind: "created" });
          return "Compte créé";
        }
        return "Livreur relié à son compte ShipShop";
      },
    });
  }

  function askResetPassword(courier: CourierDetail) {
    setPending({
      title: "Donner un nouveau mot de passe provisoire ?",
      message:
        "L’ancien mot de passe ne fonctionnera plus et le livreur sera déconnecté. Vous devrez lui transmettre le nouveau ; il le changera à sa connexion.",
      label: "Nouveau mot de passe",
      destructive: true,
      run: async () => {
        const result = await partnersApi.courierAction(partnerId, id, "reset_password");
        if (result.credentials) setCredentials({ ...result.credentials, name: courier.name, kind: "reset" });
        return "Nouveau mot de passe créé";
      },
    });
  }

  async function suspend(next: "suspend" | "reactivate", reason?: string) {
    setBusy(true);
    try {
      await partnersApi.courierAction(partnerId, id, next, reason);
      setSuspending(false);
      setPending(null);
      await query.refetch();
      void queryClient.invalidateQueries({ queryKey: ["partner-detail"] });
      void queryClient.invalidateQueries({ queryKey: ["partner-couriers"] });
      showToast(next === "suspend" ? "Livreur suspendu" : "Suspension levée", "success");
    } catch (error) {
      showToast(friendlyError(error, "Action impossible"), "error");
    } finally {
      setBusy(false);
    }
  }

  function askRemove() {
    setPending({
      title: "Voulez-vous vraiment retirer ce livreur de ce partenaire ?",
      message:
        "Il redevient livreur indépendant. Son compte ShipShop, ses courses en cours et son historique sont conservés.",
      label: "Retirer",
      destructive: true,
      run: async () => {
        const result = await partnersApi.courierAction(partnerId, id, "remove_from_partner");
        router.back();
        return (result.ongoing ?? 0) > 0
          ? `Livreur retiré · ${result.ongoing} course(s) en cours conservée(s)`
          : "Livreur retiré du partenaire";
      },
    });
  }

  function askRelease() {
    setPending({
      title: "Rendre ce livreur à la plateforme ?",
      message:
        "Il ne sera plus réservé à sa boutique et pourra recevoir les courses de toute la plateforme. Son historique reste intact.",
      label: "Rendre à la plateforme",
      destructive: false,
      run: async () => {
        await partnersApi.courierAction(partnerId, id, "release_shop");
        await query.refetch();
        return "Livreur rendu à la plateforme";
      },
    });
  }

  return (
    <>
      <DetailScroll
        query={query}
        onRefresh={() => void queryClient.invalidateQueries({ queryKey: ["deliveries"] })}
      >
        {({ courier, role }) => (
          <>
            <Hero
              name={courier.name}
              image={courier.image}
              line={courier.lastSeenAt ? `Vu ${formatAgo(courier.lastSeenAt)}` : "Pas encore connecté"}
              badges={role === "partner" ? <FleetBadges courier={courier} /> : <CourierBadges courier={courier} />}
            />
            {courier.suspended && courier.suspendedReason ? (
              <Badge tone="red" icon="alert-circle" label={`Suspendu : ${courier.suspendedReason}`} />
            ) : null}

            <SectionTitle label="Profil" />
            <Card>
              <ContactRows phone={courier.phone} email={courier.email} />
              <InfoRow
                icon="map"
                label={courierZones(courier).length > 1 ? "Zones de livraison" : "Zone de livraison"}
                value={courierZones(courier).map((zone) => zone.commune).join(", ") || null}
              />
              {manage ? <InfoRow icon="home" label="Adresse" value={courier.address} /> : null}
              {role === "partner" ? (
                <InfoRow icon="key" label="Compte ShipShop" value={accountLabel(courier, role)} />
              ) : null}
              {role === "partner" ? null : (
                <>
                  <InfoRow
                    icon="business"
                    label="Partenaire"
                    value={courier.partner?.name ?? "Aucun (indépendant)"}
                  />
                  <InfoRow icon="calendar" label="Inscrit le" value={formatDay(courier.joinedAt)} />
                  <InfoRow
                    icon="person-circle"
                    label="Compte ShipShop"
                    value={manage ? accountLabel(courier, role) : courier.hasAccount ? "Relié" : "Pas encore relié"}
                  />
                </>
              )}
            </Card>
            {role === "partner" ? null : (
              <>
                <SectionTitle label={manage ? "Activité" : "Activité pour votre boutique"} />
                <Card>
                  <StatGrid
                    items={[
                      { label: "Livraisons au total", value: courier.stats.total },
                      { label: "Terminées", value: courier.stats.completed, tone: "green" },
                      { label: "En cours", value: courier.stats.ongoing, tone: "orange" },
                      { label: "Annulées", value: courier.stats.cancelled },
                      { label: "Échouées", value: courier.stats.failed, tone: courier.stats.failed ? "red" : undefined },
                      {
                        label: "Incidents",
                        value: courier.stats.incidents,
                        tone: courier.stats.incidents ? "red" : undefined,
                      },
                      {
                        label: "Taux de réussite",
                        value: courier.stats.successRate === null ? "—" : `${courier.stats.successRate} %`,
                      },
                      {
                        label: "Durée moyenne",
                        value: courier.stats.avgDeliveryMin === null ? "—" : `${courier.stats.avgDeliveryMin} min`,
                      },
                    ]}
                  />
                </Card>
              </>
            )}

            {manage ? (
              <>
                <SectionTitle label="Actions" />
                <ActionButton
                  icon={courier.available ? "pause-circle" : "play-circle"}
                  label={courier.available ? "Désactiver le livreur" : "Activer le livreur"}
                  tone={courier.available ? "orange" : "green"}
                  disabled={courier.suspended}
                  onPress={() => askAvailability(courier)}
                />
                <ActionButton
                  icon="create"
                  label="Modifier les informations et les zones"
                  tone="blue"
                  onPress={() => setEditing(true)}
                />
                {courier.hasAccount ? null : (
                  <ActionButton
                    icon="person-add"
                    label="Créer son compte ShipShop"
                    tone="green"
                    onPress={() => askCreateAccount(courier)}
                  />
                )}
                {courier.hasAccount &&
                isOwner &&
                (role === "platform" || courier.accountCreatedBy === "partner") ? (
                  <ActionButton
                    icon="key"
                    label="Nouveau mot de passe provisoire"
                    tone="violet"
                    onPress={() => askResetPassword(courier)}
                  />
                ) : null}
                {role === "platform" ? (
                  <ActionButton
                    icon={courier.suspended ? "shield-checkmark" : "ban"}
                    label={courier.suspended ? "Lever la suspension ShipShop" : "Suspendre (ShipShop)"}
                    tone={courier.suspended ? "green" : "red"}
                    onPress={() =>
                      courier.suspended
                        ? setPending({
                            title: "Lever la suspension ?",
                            message: "Le livreur pourra de nouveau recevoir des courses.",
                            label: "Lever la suspension",
                            destructive: false,
                            run: async () => {
                              await partnersApi.courierAction(partnerId, id, "reactivate");
                              await query.refetch();
                              return "Suspension levée";
                            },
                          })
                        : setSuspending(true)
                    }
                  />
                ) : null}
                {courier.kind === "shop" ? (
                  <ActionButton icon="git-branch" label="Rendre à la plateforme" tone="violet" onPress={askRelease} />
                ) : null}
                <ActionButton icon="person-remove" label="Retirer du partenaire" tone="red" onPress={askRemove} />
              </>
            ) : null}

            {role === "partner" ? (
              <FleetDeliveries partnerId={partnerId} courierId={id} />
            ) : (
              <>
                <Deliveries title="Livraisons en cours" rows={courier.ongoing} empty="Aucune course en cours." />
                <Deliveries
                  title="Historique des livraisons"
                  rows={courier.history}
                  empty="Pas encore de course terminée."
                />
              </>
            )}

            {role === "partner" && courier.incidents.length === 0 ? null : <SectionTitle label="Incidents" />}
            {role === "partner" && courier.incidents.length === 0 ? null : courier.incidents.length === 0 ? (
              <Card>
                <Text style={local.muted}>Aucun incident signalé.</Text>
              </Card>
            ) : (
              courier.incidents.map((incident) => (
                <Card key={incident.id} style={local.rowCard}>
                  <Ionicons name="warning" size={18} color="#FF6600" />
                  <View style={local.rowBody}>
                    <IncidentText
                      title={INCIDENT_LABEL[incident.type] ?? incident.type}
                      note={incident.note}
                      when={formatAgo(incident.createdAt)}
                    />
                    <PhotoRow photos={incident.photoUrl ? [incident.photoUrl] : null} />
                    <Badge
                      tone={incident.status === "RESOLVED" ? "green" : "orange"}
                      label={incident.status === "RESOLVED" ? "Résolu" : "Ouvert"}
                    />
                  </View>
                </Card>
              ))
            )}

            {editing ? (
              <CourierFormSheet
                open
                title="Modifier le livreur"
                submitLabel="Enregistrer"
                busy={busy}
                zones={zonesQ.data?.zones ?? []}
                initial={{
                  firstName: courier.firstName ?? courier.name.split(" ")[0] ?? "",
                  lastName: courier.lastName ?? courier.name.split(" ").slice(1).join(" "),
                  postnom: courier.postnom ?? "",
                  phone: courier.phone,
                  email: courier.email ?? "",
                  address: courier.address ?? "",
                  zoneIds: courierZones(courier).map((zone) => zone.id),
                  vehicleType: courier.vehicleType ?? null,
                  maxWeightKg: courier.maxWeightGrams ? String(courier.maxWeightGrams / 1000) : "",
                }}
                onClose={() => setEditing(false)}
                onSubmit={(input) => void saveEdit(input)}
              />
            ) : null}
          </>
        )}
      </DetailScroll>
      <CredentialsSheet shown={credentials} onClose={() => setCredentials(null)} />
      {suspending ? (
        <ReasonSheet
          open
          title="Suspendre ce livreur ?"
          message="Il ne recevra plus aucune course, même si son partenaire le réactive. Son compte et son historique sont conservés."
          submitLabel="Suspendre"
          destructive
          askReason
          busy={busy}
          onClose={() => setSuspending(false)}
          onSubmit={(reason) => void suspend("suspend", reason)}
        />
      ) : null}
      <ConfirmDialog
        open={pending !== null}
        title={pending?.title ?? ""}
        message={pending?.message}
        confirmLabel={pending?.label}
        destructive={pending?.destructive}
        busy={busy}
        onCancel={() => setPending(null)}
        onConfirm={() => void confirmPending()}
      />
    </>
  );
}

function accountLabel(courier: CourierDetail, role: string) {
  if (!courier.hasAccount) return "Pas encore de compte";
  if (courier.accountCreatedBy === "partner") {
    return role === "partner" ? "Créé par votre organisation" : "Créé par son partenaire";
  }
  if (courier.accountCreatedBy === "platform") return "Créé par ShipShop";
  return "Compte personnel du livreur";
}

function IncidentText({ title, note, when }: { title: string; note: string | null; when: string }) {
  const c = useColors();
  return (
    <>
      <Text style={[local.rowTitle, { color: c.text }]}>{title}</Text>
      <Text style={[local.mutedText, { color: c.textMuted }]}>{note ? `${note} · ${when}` : when}</Text>
    </>
  );
}

/** Courses de ce livreur vues par sa société (pas de lien vers la commande). */
function FleetDeliveries({ partnerId, courierId }: { partnerId: string; courierId: string }) {
  const [tab, setTab] = useState<DeliveryState>("ongoing");
  const [day, setDay] = useState<DayFilter>(ALL_DAYS);
  return (
    <>
      <SectionTitle label="Ses courses" />
      <Tabs
        options={[
          { key: "ongoing", label: "En cours" },
          { key: "delivered", label: "Livrées" },
        ]}
        value={tab}
        onChange={setTab}
      />
      <DateFilter value={day} onChange={setDay} />
      <DeliveryList scope={{ partnerId, courierId }} state={tab} filter={day} />
    </>
  );
}

function Deliveries({ title, rows, empty }: { title: string; rows: DeliveryRow[]; empty: string }) {
  const c = useColors();
  return (
    <>
      <SectionTitle label={title} />
      {rows.length === 0 ? (
        <Card>
          <Text style={[local.mutedText, { color: c.textMuted }]}>{empty}</Text>
        </Card>
      ) : (
        rows.map((row) => (
          <Card key={row.id} onPress={() => router.push(`/orders/${row.id}` as Href)} style={local.rowCard}>
            <View style={local.rowBody}>
              <Text style={[local.rowTitle, { color: c.text }]}>{row.product.title}</Text>
              <Text style={[local.mutedText, { color: c.textMuted }]}>
                {[row.shop.name, row.commune, formatDay(row.deliveredAt ?? row.createdAt)].filter(Boolean).join(" · ")}
              </Text>
              <Badge
                tone={row.status === "DELIVERED" || row.status === "PICKED_UP" ? "green" : row.status === "FAILED" || row.status === "CANCELLED" ? "red" : "orange"}
                label={statusLabel(row.status)}
              />
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
          </Card>
        ))
      )}
    </>
  );
}

const local = StyleSheet.create({
  muted: { fontSize: 12, lineHeight: 17, color: "#8E8E99" },
  mutedText: { fontSize: 12, lineHeight: 17, fontWeight: "500" },
  rowCard: { flexDirection: "row", alignItems: "center", gap: 10 },
  rowBody: { flex: 1, minWidth: 0, gap: 4 },
  rowTitle: { fontSize: 14, fontWeight: "800", lineHeight: 19 },
});
