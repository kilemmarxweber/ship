/**
 * Réglages → Accès et utilisateurs : tous les comptes d'un partenaire de
 * livraison (responsables et livreurs) et ce que chacun peut faire.
 *
 * L'owner (et l'équipe Kuetu Shop) gère les responsables : ajout, rôle,
 * retrait ; les responsables gèrent les livreurs. Le serveur vérifie chaque
 * action ; l'app n'affiche que les boutons utiles au rôle de la personne.
 */
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState, type ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { CredentialsSheet, type ShownCredentials } from "@/components/shop-users/CredentialsSheet";
import { DetailScroll, ScreenState } from "@/components/shop-users/DetailScroll";
import { CourierFormSheet, PhoneSheet } from "@/components/shop-users/PartnerForms";
import {
  ActionButton,
  Badge,
  Card,
  EmptyState,
  Loading,
  PersonRow,
  SectionTitle,
  StatGrid,
} from "@/components/shop-users/ui";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ApiError } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { useMe } from "@/src/me";
import { useSession } from "@/src/session";
import {
  courierZones,
  partnersApi,
  screenHref,
  type Courier,
  type CourierInput,
  type PartnerMember,
} from "@/src/shop-users";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

const NO_FILTERS = { q: "", status: "all", joined: "all", kind: "all" } as const;

type Pending = {
  title: string;
  message: string;
  label: string;
  destructive: boolean;
  run: () => Promise<string>;
};

const ROLE_RIGHTS: { role: string; icon: "ribbon" | "briefcase" | "bicycle"; rights: string[] }[] = [
  {
    role: "Owner",
    icon: "ribbon",
    rights: [
      "Ajoute, nomme owner ou retire les responsables",
      "Donne un nouveau mot de passe provisoire aux livreurs dont l’organisation a créé le compte",
      "Tout ce que fait un responsable",
    ],
  },
  {
    role: "Responsable",
    icon: "briefcase",
    rights: [
      "Ajoute les livreurs (leur compte est créé automatiquement)",
      "Modifie leurs informations et leurs zones",
      "Active ou désactive un livreur, suit les courses",
    ],
  },
  {
    role: "Livreur",
    icon: "bicycle",
    rights: ["Reçoit les courses de ses zones", "Voit ses courses et son historique, change son mot de passe"],
  },
];

/** Entrée des réglages : choisit le partenaire géré, puis ouvre ses accès. */
export function PartnerAccessScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === "string" ? params.id : "";
  const token = useSession((state) => state.token);
  const mine = useQuery({
    queryKey: ["partners-mine", token ?? "guest"],
    enabled: Boolean(token) && !id,
    queryFn: () => partnersApi.list({ ...NO_FILTERS }, 1),
  });

  if (id) return <AccessDetail id={id} />;
  if (mine.isLoading) {
    return (
      <ScreenState>
        <Loading />
      </ScreenState>
    );
  }
  const items = mine.data?.items ?? [];
  if (mine.data?.role === "partner" && items.length === 1 && items[0]) return <AccessDetail id={items[0].id} />;
  if (items.length === 0 || mine.data?.role === "none") {
    return (
      <ScreenState>
        <EmptyState
          icon="lock-closed"
          title="Aucune organisation"
          body="Votre compte ne gère aucun partenaire de livraison."
        />
      </ScreenState>
    );
  }
  return (
    <ScreenState>
      <View style={local.pickList}>
        <PickTitle />
        {items.map((partner) => (
          <PersonRow
            key={partner.id}
            square
            name={partner.name}
            image={partner.logoUrl}
            subtitle={`${partner.couriers} livreur${partner.couriers > 1 ? "s" : ""}`}
            onPress={() => router.push(screenHref("/partner/access", { id: partner.id }))}
          />
        ))}
      </View>
    </ScreenState>
  );
}

function AccessDetail({ id }: { id: string }) {
  const c = useColors();
  const token = useSession((state) => state.token);
  const me = useMe();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [addingManager, setAddingManager] = useState(false);
  const [addingCourier, setAddingCourier] = useState(false);
  const [credentials, setCredentials] = useState<ShownCredentials | null>(null);

  const query = useQuery({
    queryKey: ["partner-detail", token ?? "guest", id, ""],
    enabled: Boolean(token && id),
    queryFn: () => partnersApi.detail(id),
  });

  function refresh() {
    void query.refetch();
    void queryClient.invalidateQueries({ queryKey: ["partner-detail"] });
    void queryClient.invalidateQueries({ queryKey: ["partner-couriers"] });
  }

  async function confirm() {
    if (!pending) return;
    setBusy(true);
    try {
      const done = await pending.run();
      setPending(null);
      refresh();
      showToast(done, "success");
    } catch (error) {
      showToast(friendlyError(error, "Action impossible"), "error");
    } finally {
      setBusy(false);
    }
  }

  async function addManager(phone: string) {
    setBusy(true);
    try {
      await partnersApi.addMember(id, phone, "manager");
      setAddingManager(false);
      refresh();
      showToast("Responsable ajouté", "success");
    } catch (error) {
      showToast(friendlyError(error, "Ajout impossible"), "error");
    } finally {
      setBusy(false);
    }
  }

  async function addCourier(input: CourierInput) {
    setBusy(true);
    try {
      const result = await partnersApi.addCourier(id, input);
      setAddingCourier(false);
      refresh();
      if (result.credentials) {
        setCredentials({ ...result.credentials, name: `${input.firstName} ${input.lastName}`, kind: "created" });
      } else {
        showToast("Livreur ajouté", "success");
      }
    } catch (error) {
      const code = error instanceof ApiError ? error.body.code : null;
      showToast(
        code === "COURIER_EXISTS"
          ? "Un livreur indépendant utilise déjà ce numéro : rattachez-le depuis l’espace partenaire"
          : friendlyError(error, "Ajout impossible"),
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  function askRole(member: PartnerMember, role: "owner" | "manager") {
    setPending({
      title: role === "owner" ? `Nommer ${member.user.name} owner ?` : `${member.user.name} devient responsable ?`,
      message:
        role === "owner"
          ? "Il pourra gérer les accès de l’organisation : ajouter ou retirer des responsables et donner des mots de passe provisoires."
          : "Il gardera la gestion des livreurs mais ne pourra plus gérer les accès.",
      label: role === "owner" ? "Nommer owner" : "Confirmer",
      destructive: role === "manager",
      run: async () => {
        await partnersApi.setMemberRole(id, member.id, role);
        return role === "owner" ? "Owner nommé" : "Rôle modifié";
      },
    });
  }

  function askRemove(member: PartnerMember) {
    setPending({
      title: `Retirer l’accès de ${member.user.name} ?`,
      message: "Il n’aura plus accès à l’espace de l’organisation. Son compte Kuetu Shop n’est pas supprimé.",
      label: "Retirer l’accès",
      destructive: true,
      run: async () => {
        await partnersApi.removeMember(id, member.id);
        return "Accès retiré";
      },
    });
  }

  function askAvailability(courier: Courier) {
    const next = !courier.available;
    setPending({
      title: next ? `Activer ${courier.name} ?` : `Désactiver ${courier.name} ?`,
      message: next
        ? "Il pourra de nouveau recevoir des courses."
        : "Il ne recevra plus de nouvelles courses. Ses courses en cours continuent, son compte est conservé.",
      label: next ? "Activer" : "Désactiver",
      destructive: !next,
      run: async () => {
        await partnersApi.updateCourier(id, courier.id, { isAvailable: next });
        return next ? "Livreur activé" : "Livreur désactivé";
      },
    });
  }

  return (
    <>
      <DetailScroll query={query}>
        {({ partner, zones, role, memberRole }) => {
          const owner = role === "platform" || memberRole === "owner";
          const owners = partner.members.filter((member) => member.role === "owner").length;
          const couriers = partner.couriers;
          const active = couriers.filter((courier) => courier.available).length;
          const noAccount = couriers.filter((courier) => !courier.hasAccount).length;
          return (
            <>
              <View style={local.head}>
                <Text style={[local.title, { color: c.text }]}>Accès et utilisateurs</Text>
                <Text style={[local.sub, { color: c.textMuted }]}>{partner.name}</Text>
                <View style={local.badges}>
                  <Badge
                    tone={owner ? "violet" : "blue"}
                    icon={owner ? "ribbon" : "briefcase"}
                    label={
                      role === "platform" ? "Équipe Kuetu Shop" : owner ? "Vous êtes owner" : "Vous êtes responsable"
                    }
                  />
                </View>
              </View>

              <Card>
                <StatGrid
                  items={[
                    { label: "Responsables", value: partner.members.length },
                    { label: "Livreurs", value: couriers.length < 50 ? couriers.length : "50+" },
                    { label: "Livreurs actifs", value: active, tone: "green" },
                    { label: "Sans compte", value: noAccount, tone: noAccount ? "orange" : undefined },
                  ]}
                />
              </Card>

              <SectionTitle label="Ce que chaque rôle peut faire" />
              <Card style={local.rights}>
                {ROLE_RIGHTS.map((item) => (
                  <View key={item.role} style={local.rightBlock}>
                    <View style={local.rightHead}>
                      <Ionicons name={item.icon} size={16} color={c.primary} />
                      <Text style={[local.rightRole, { color: c.text }]}>{item.role}</Text>
                    </View>
                    {item.rights.map((right) => (
                      <Text key={right} style={[local.right, { color: c.textMuted }]}>
                        • {right}
                      </Text>
                    ))}
                  </View>
                ))}
              </Card>

              <SectionTitle label={`Responsables (${partner.members.length})`} />
              {owner ? (
                <ActionButton icon="person-add" label="Ajouter un responsable" tone="blue" onPress={() => setAddingManager(true)} />
              ) : (
                <Text style={[local.note, { color: c.textMuted }]}>Seul l’owner gère les responsables.</Text>
              )}
              {partner.members.length === 0 ? (
                <Card>
                  <Text style={[local.note, { color: c.textMuted }]}>Aucun responsable.</Text>
                </Card>
              ) : (
                partner.members.map((member) => {
                  const isMe = me.data?.id === member.user.id;
                  const lastOwner = member.role === "owner" && owners <= 1;
                  return (
                    <View key={member.id} style={local.memberBlock}>
                      <PersonRow
                        name={isMe ? `${member.user.name} (vous)` : member.user.name}
                        image={member.user.image}
                        subtitle={member.user.phone ?? member.user.email}
                        badges={
                          <Badge
                            tone={member.role === "owner" ? "violet" : "blue"}
                            label={member.role === "owner" ? "Owner" : "Responsable"}
                          />
                        }
                      />
                      {owner ? (
                        <View style={local.inlineActions}>
                          <SmallButton
                            icon={member.role === "owner" ? "arrow-down-circle" : "ribbon"}
                            label={member.role === "owner" ? "Passer responsable" : "Nommer owner"}
                            disabled={lastOwner}
                            onPress={() => askRole(member, member.role === "owner" ? "manager" : "owner")}
                          />
                          <SmallButton
                            icon="person-remove"
                            label="Retirer l’accès"
                            danger
                            disabled={lastOwner}
                            onPress={() => askRemove(member)}
                          />
                        </View>
                      ) : null}
                      {owner && lastOwner ? (
                        <Text style={[local.note, { color: c.textMuted }]}>
                          Dernier owner : nommez-en un autre avant de changer son rôle.
                        </Text>
                      ) : null}
                    </View>
                  );
                })
              )}

              <SectionTitle label={`Livreurs (${couriers.length < 50 ? couriers.length : "50+"})`} />
              <ActionButton
                icon="person-add"
                label="Ajouter un livreur (compte créé automatiquement)"
                tone="green"
                disabled={partner.status !== "active"}
                onPress={() => setAddingCourier(true)}
              />
              {couriers.length === 0 ? (
                <Card>
                  <Text style={[local.note, { color: c.textMuted }]}>Aucun livreur pour l’instant.</Text>
                </Card>
              ) : (
                couriers.map((courier) => (
                  <View key={courier.id} style={local.memberBlock}>
                    <PersonRow
                      name={courier.name}
                      image={courier.image}
                      subtitle={courierZones(courier).map((zone) => zone.commune).join(", ") || "Aucune zone"}
                      meta={courier.phone}
                      badges={
                        <>
                          <Badge
                            tone={courier.suspended ? "red" : courier.available ? "green" : "grey"}
                            label={courier.suspended ? "Suspendu" : courier.available ? "Actif" : "Désactivé"}
                          />
                          <Badge
                            tone={courier.hasAccount ? "blue" : "orange"}
                            icon="key"
                            label={
                              !courier.hasAccount
                                ? "Sans compte"
                                : courier.accountCreatedBy === "partner"
                                  ? "Compte de l’organisation"
                                  : "Compte personnel"
                            }
                          />
                        </>
                      }
                      onPress={() => router.push(screenHref("/partner/courier", { partner: id, id: courier.id }))}
                    />
                    <View style={local.inlineActions}>
                      <SmallButton
                        icon={courier.available ? "pause-circle" : "play-circle"}
                        label={courier.available ? "Désactiver" : "Activer"}
                        danger={courier.available}
                        disabled={courier.suspended}
                        onPress={() => askAvailability(courier)}
                      />
                      <SmallButton
                        icon="settings"
                        label="Zones, compte…"
                        onPress={() => router.push(screenHref("/partner/courier", { partner: id, id: courier.id }))}
                      />
                    </View>
                  </View>
                ))
              )}
              {couriers.length >= 50 ? (
                <Pressable
                  onPress={() => router.push(screenHref("/partner/couriers", { partner: id }))}
                  style={[local.link, { borderColor: HAIRLINE }]}
                  accessibilityRole="button"
                >
                  <Ionicons name="search" size={16} color={c.primary} />
                  <Text style={[local.linkText, { color: c.primary }]}>Rechercher dans tous les livreurs</Text>
                </Pressable>
              ) : null}

              {addingCourier ? (
                <CourierFormSheet
                  open
                  title="Ajouter un livreur"
                  submitLabel="Ajouter"
                  zones={zones}
                  city={partner.place?.city}
                  detailed={Boolean(partner.place)}
                  busy={busy}
                  onClose={() => setAddingCourier(false)}
                  onSubmit={(input) => void addCourier(input)}
                />
              ) : null}
            </>
          );
        }}
      </DetailScroll>
      {addingManager ? (
        <PhoneSheet
          open
          title="Ajouter un responsable"
          message="La personne doit avoir un compte Kuetu Shop avec ce numéro. Elle pourra gérer les livreurs ; vous pourrez ensuite la nommer owner."
          busy={busy}
          onClose={() => setAddingManager(false)}
          onSubmit={(phone) => void addManager(phone)}
        />
      ) : null}
      <CredentialsSheet shown={credentials} onClose={() => setCredentials(null)} />
      <ConfirmDialog
        open={pending !== null}
        title={pending?.title ?? ""}
        message={pending?.message}
        confirmLabel={pending?.label}
        destructive={pending?.destructive}
        busy={busy}
        onCancel={() => setPending(null)}
        onConfirm={() => void confirm()}
      />
    </>
  );
}

function PickTitle() {
  const c = useColors();
  return <Text style={[local.pickTitle, { color: c.text }]}>Quelle organisation ?</Text>;
}

function SmallButton({
  icon,
  label,
  onPress,
  danger,
  disabled,
}: {
  icon: ComponentProps<typeof Ionicons>["name"];
  label: string;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  const c = useColors();
  const color = danger ? "#FF453A" : c.primary;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={({ pressed }) => [
        local.small,
        { borderColor: HAIRLINE, backgroundColor: c.card, opacity: disabled ? 0.45 : pressed ? 0.7 : 1 },
      ]}
    >
      <Ionicons name={icon} size={15} color={color} />
      <Text style={[local.smallText, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const local = StyleSheet.create({
  head: { gap: 4 },
  title: { fontSize: 24, fontWeight: "800", letterSpacing: -0.3 },
  sub: { fontSize: 14, fontWeight: "600" },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 },
  rights: { gap: 12 },
  rightBlock: { gap: 3 },
  rightHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  rightRole: { fontSize: 14, fontWeight: "800" },
  right: { fontSize: 13, lineHeight: 18, fontWeight: "500" },
  note: { fontSize: 12, lineHeight: 17, fontWeight: "500" },
  memberBlock: { gap: 6 },
  inlineActions: { flexDirection: "row", gap: 8 },
  small: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 38,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 8,
  },
  smallText: { fontSize: 13, fontWeight: "700", flexShrink: 1 },
  link: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
  },
  linkText: { fontSize: 14, fontWeight: "700" },
  pickList: { gap: 10, marginTop: 12 },
  pickTitle: { fontSize: 20, fontWeight: "800" },
});
