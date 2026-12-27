import { Ionicons } from "@expo/vector-icons";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AccountRows } from "@/components/seller/admin/AccountCards";
import {
  ActionRow,
  DANGER,
  isTeam,
  kycText,
  Pill,
  plural,
  type Account,
  type AdminActions,
  type Ask,
} from "@/components/seller/admin/shared";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Face } from "@/components/ui/Face";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { PagedMore } from "@/components/ui/PagedMore";
import { SearchField } from "@/components/ui/SearchField";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { useBackLevel } from "@/src/nav/back";
import { useSession } from "@/src/session";
import { screenHref } from "@/src/shop-users";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { revealAnchor, useReveal, type ViewNode } from "@/src/use-reveal";

type RoleFilter = "all" | "client" | "seller" | "courier" | "partner" | "team";
type StatusFilter = "all" | "active" | "disabled" | "deletion";
type UserRole = Exclude<RoleFilter, "all">;

/** Un compte tel que le renvoie `/api/admin/users`. */
type AdminUser = Account & {
  emailIsTechnical: boolean;
  createdAt: string;
  disabledAt: string | null;
  disabledReason: string | null;
  roles: UserRole[];
  ordersCount: number;
  shops: {
    id: string;
    name: string;
    slug: string;
    isActive: boolean;
    productsCount: number;
    ordersCount: number;
  }[];
  courier: {
    id: string;
    suspended: boolean;
    suspendedReason: string | null;
    available: boolean;
    deliveriesCount: number;
    shop: { id: string; name: string } | null;
    company: { id: string; legalName: string } | null;
  } | null;
  partners: { id: string; name: string; role: string; status: string }[];
};

type ListPage = {
  users: AdminUser[];
  total: number;
  page: number;
  hasMore: boolean;
  counts: { roles: Record<RoleFilter, number>; statuses: Record<StatusFilter, number> };
  viewer: { id: string; role: string | null };
};

const ROLE_TABS: [RoleFilter, string][] = [
  ["all", "Tous"],
  ["client", "Clients"],
  ["seller", "Vendeurs"],
  ["courier", "Livreurs"],
  ["partner", "Partenaires"],
  ["team", "Équipe"],
];

const STATUS_TABS: [StatusFilter, string][] = [
  ["all", "Tous"],
  ["active", "Actifs"],
  ["disabled", "Désactivés"],
  ["deletion", "Suppression demandée"],
];

const ROLE_PILL: Record<UserRole, { label: string; color: string | null }> = {
  client: { label: "Client", color: null },
  seller: { label: "Vendeur", color: "#FF6600" },
  courier: { label: "Livreur", color: "#0EA5E9" },
  partner: { label: "Partenaire", color: "#8B5CF6" },
  team: { label: "Équipe", color: "#10B981" },
};

const PARTNER_STATUS: Record<string, string> = {
  active: "actif",
  suspended: "suspendu",
  ended: "partenariat terminé",
};

const dateFr = (iso: string) => new Date(iso).toLocaleDateString("fr-FR");

const query = (params: Record<string, string>) =>
  Object.entries(params)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&");

function RolePill({ role, teamRole }: { role: UserRole; teamRole?: string }) {
  const c = useColors();
  const meta = ROLE_PILL[role];
  const label = role === "team" ? (teamRole === "owner" ? "Owner" : "Admin") : meta.label;
  return (
    <View style={[styles.pill, { backgroundColor: meta.color ? `${meta.color}26` : "rgba(127,127,140,0.18)" }]}>
      <Text style={[styles.pillText, { color: c.text }]}>{label}</Text>
    </View>
  );
}

function disableMessage(user: AdminUser) {
  const parts = [`${user.name} sera déconnecté et ne pourra plus se connecter.`];
  if (user.courier) parts.push("Il ne recevra plus de courses.");
  if (user.shops.length > 0) parts.push("Ses boutiques restent en ligne : désactive-les à part si besoin.");
  parts.push("Tu pourras le réactiver.");
  return parts.join(" ");
}

function enableMessage(user: AdminUser) {
  const parts = [`${user.name} pourra de nouveau se connecter.`];
  if (user.courier?.suspended && user.courier.suspendedReason?.startsWith("Compte désactivé")) {
    parts.push("Il pourra de nouveau recevoir des courses.");
  }
  if (user.shops.length > 0) parts.push("Ses boutiques seront réactivées aussi.");
  return parts.join(" ");
}

function courierHint(courier: NonNullable<AdminUser["courier"]>) {
  const state = courier.suspended
    ? `Suspendu${courier.suspendedReason ? ` (${courier.suspendedReason})` : ""}`
    : courier.available
      ? "Disponible"
      : "Indisponible";
  const where = courier.company
    ? `Partenaire ${courier.company.legalName}`
    : courier.shop
      ? `Boutique ${courier.shop.name}`
      : "Indépendant";
  return [state, plural(courier.deliveriesCount, "course"), where].join(" · ");
}

function UserCard({
  user,
  self,
  open,
  selecting,
  selected,
  onToggle,
  onSelect,
  onReveal,
  actions,
}: {
  user: AdminUser;
  self: boolean;
  open: boolean;
  selecting: boolean;
  selected: boolean;
  onToggle: () => void;
  onSelect: () => void;
  onReveal: (node: ViewNode | null, opened: boolean) => void;
  actions: AdminActions;
}) {
  const c = useColors();
  const row = useRef<ViewNode>(null);
  useEffect(() => {
    if (open) onReveal(row.current, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seulement à l'ouverture
  }, [open]);
  const team = isTeam(user);
  const kept =
    user.ordersCount > 0 || user.shops.length > 0
      ? "Ses commandes restent, sans nom ni coordonnées. Ses boutiques seront fermées."
      : "";
  const contact = user.phone ?? (user.emailIsTechnical ? "" : user.email);
  const sub = [contact, `inscrit le ${dateFr(user.createdAt)}`, user.ordersCount ? plural(user.ordersCount, "commande") : ""]
    .filter(Boolean)
    .join(" · ");

  const archive = (action: "archive" | "unarchive", done: string) =>
    actions.send(
      () => api(`/api/admin/users/${user.id}`, { method: "PATCH", body: JSON.stringify({ action }) }),
      done,
    );
  const setShopActive = (shopId: string, active: boolean) =>
    actions.send(
      () =>
        api("/api/admin/vendors", {
          method: "PATCH",
          body: JSON.stringify({ shopId, action: active ? "activate" : "deactivate" }),
        }),
      active ? "Boutique réactivée" : "Boutique désactivée",
    );

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: c.card, borderColor: open || (selecting && selected) ? c.primary : HAIRLINE },
      ]}
    >
      <Pressable
        ref={row}
        onPress={selecting ? onSelect : onToggle}
        style={styles.row}
        accessibilityRole={selecting ? "checkbox" : "button"}
        accessibilityState={selecting ? { checked: selected } : { expanded: open }}
        accessibilityLabel={selecting ? `Sélectionner ${user.name}` : `Gérer ${user.name}`}
      >
        {selecting ? (
          <Ionicons name={selected ? "checkbox" : "square-outline"} size={22} color={c.primary} />
        ) : null}
        <Face uri={user.image} name={user.name} size={42} fallbackColor={c.emeraldDeep} />
        <View style={styles.texts}>
          <Text style={[styles.name, { color: c.text }]} numberOfLines={open ? undefined : 1}>
            {user.name}
            {self ? " (toi)" : ""}
          </Text>
          <View style={styles.pills}>
            {user.roles.map((role) => (
              <RolePill key={role} role={role} teamRole={user.role} />
            ))}
            {user.disabledAt ? <Pill label="Désactivé" tone="danger" /> : null}
            {user.deletionRequestedAt ? <Pill label="Suppression demandée" tone="danger" /> : null}
            {user.courier?.suspended && !user.disabledAt ? <Pill label="Livreur suspendu" tone="warning" /> : null}
          </View>
          <Text style={[styles.sub, { color: c.textMuted }]} numberOfLines={open ? undefined : 1}>
            {sub}
          </Text>
        </View>
        {selecting ? null : <Ionicons name={open ? "chevron-up" : "chevron-down"} size={20} color={c.textMuted} />}
      </Pressable>

      {open && !selecting ? (
        <View>
          {user.disabledAt ? (
            <ActionRow
              icon="lock-closed-outline"
              danger
              title="Compte désactivé"
              hint={`Le ${dateFr(user.disabledAt)}${user.disabledReason ? ` · ${user.disabledReason}` : ""}`}
            />
          ) : null}

          {user.shops.map((shop) => (
            <ActionRow
              key={shop.id}
              icon="storefront-outline"
              title={shop.name}
              hint={`${plural(shop.productsCount, "article")} · ${plural(shop.ordersCount, "commande")} · ${
                shop.isActive ? "en ligne" : "désactivée"
              }`}
              right={
                <Pressable
                  onPress={() => router.push(`/boutique?shop=${shop.slug}` as Href)}
                  hitSlop={8}
                  accessibilityRole="link"
                  accessibilityLabel={`Voir la boutique ${shop.name}`}
                >
                  <Ionicons name="open-outline" size={19} color={c.textMuted} />
                </Pressable>
              }
              action={shop.isActive ? "Désactiver" : "Réactiver"}
              danger={shop.isActive}
              disabled={actions.busy}
              onPress={() =>
                shop.isActive
                  ? actions.ask({
                      title: "Désactiver la boutique ?",
                      message: `« ${shop.name} » et ses articles ne seront plus visibles, et le live sera coupé.`,
                      confirmLabel: "Désactiver",
                      destructive: true,
                      run: () => setShopActive(shop.id, false),
                    })
                  : void setShopActive(shop.id, true)
              }
            />
          ))}

          {user.shops.length > 0 && user.kyc ? (
            <ActionRow
              icon="shield-checkmark-outline"
              title="Vérification (KYC)"
              hint={kycText(user.kyc.status)}
              action={user.kyc.status === "PENDING" ? "Vérifier" : undefined}
              onPress={() => router.push("/shops/kyc" as Href)}
            />
          ) : null}

          {user.courier ? (
            <ActionRow
              icon="bicycle-outline"
              title="Livreur"
              hint={courierHint(user.courier)}
              action={user.courier.company ? "Fiche" : undefined}
              onPress={() => {
                const company = user.courier?.company;
                if (company && user.courier) {
                  router.push(screenHref("/partner/courier", { partner: company.id, id: user.courier.id }));
                }
              }}
            />
          ) : null}

          {user.partners.map((partner) => (
            <ActionRow
              key={partner.id}
              icon="business-outline"
              title={partner.name}
              hint={`${partner.role === "owner" ? "Responsable" : "Gestionnaire"} · ${
                PARTNER_STATUS[partner.status] ?? partner.status
              }`}
              action="Ouvrir"
              onPress={() => router.push(screenHref("/partner", { id: partner.id }))}
            />
          ))}

          <ActionRow
            icon="wallet-outline"
            title="Solde"
            hint={[formatMoney(user.walletBalanceCents, "USD"), user.ageRange ? `${user.ageRange} ans` : ""]
              .filter(Boolean)
              .join(" · ")}
          />

          <AccountRows account={user} title="Compte" kept={kept} actions={actions} />

          {team || self ? null : user.disabledAt ? (
            <ActionRow
              icon="lock-open-outline"
              title="Réactiver le compte"
              hint="La connexion est refusée pour le moment"
              action="Réactiver"
              disabled={actions.busy}
              onPress={() =>
                actions.ask({
                  title: "Réactiver ce compte ?",
                  message: enableMessage(user),
                  confirmLabel: "Réactiver",
                  run: () => archive("unarchive", "Compte réactivé"),
                })
              }
            />
          ) : (
            <ActionRow
              icon="lock-closed-outline"
              title="Désactiver le compte"
              hint={user.courier ? "Plus de connexion ni de courses" : "Plus de connexion"}
              action="Désactiver"
              danger
              disabled={actions.busy}
              onPress={() =>
                actions.ask({
                  title: "Désactiver ce compte ?",
                  message: disableMessage(user),
                  confirmLabel: "Désactiver",
                  destructive: true,
                  run: () => archive("archive", "Compte désactivé"),
                })
              }
            />
          )}

          {/* Demande de suppression : déjà proposée plus haut (AccountRows). */}
          {team || self || user.deletionRequestedAt ? null : (
            <ActionRow
              icon="trash-outline"
              title="Supprimer le compte"
              hint="Définitif, impossible d’annuler"
              action="Supprimer"
              danger
              disabled={actions.busy}
              onPress={() =>
                actions.ask({
                  title: "Supprimer le compte ?",
                  message: `« ${user.name} » sera supprimé définitivement. ${kept}`.trim(),
                  confirmLabel: "Supprimer",
                  destructive: true,
                  run: () =>
                    actions.send(() => api(`/api/admin/users/${user.id}`, { method: "DELETE" }), "Compte supprimé"),
                })
              }
            />
          )}
        </View>
      ) : null}
    </View>
  );
}

/** Owner plateforme : tous les comptes et toutes les actions au même endroit. */
export function UsersAdminScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((s) => s.token);
  const openAuth = useSession((s) => s.openAuth);
  const queryClient = useQueryClient();
  const { scroll, anchor, reveal } = useReveal();
  const [role, setRole] = useState<RoleFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<Ask | null>(null);
  const [password, setPassword] = useState<{ name: string; value: string } | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setQ(qInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [qInput]);

  const listQ = useInfiniteQuery({
    queryKey: ["admin-users", token ?? "guest", role, status, q],
    enabled: Boolean(token),
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      api<ListPage>(`/api/admin/users?${query({ role, status, q, page: String(pageParam) })}`),
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    // Les compteurs restent affichés pendant le changement d'onglet.
    placeholderData: (previous) => previous,
    retry: false,
  });

  const pages = listQ.data?.pages;
  const users = useMemo(() => {
    const seen = new Set<string>();
    return (pages ?? []).flatMap((page) => page.users).filter((user) => !seen.has(user.id) && seen.add(user.id));
  }, [pages]);
  const first = pages?.[0];
  const total = first?.total ?? 0;
  const viewer = first?.viewer;

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin-users"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-vendors"] }),
    ]);

  const actions: AdminActions = {
    busy,
    canManageRoles: viewer?.role === "owner",
    ask: setAsking,
    send: async (work, done) => {
      if (busy) return false;
      setBusy(true);
      try {
        const result = (await work()) as { temporaryPassword?: unknown; user?: { name?: string } } | null;
        await refresh();
        showToast(done, "success");
        if (typeof result?.temporaryPassword === "string") {
          setPassword({ name: result.user?.name ?? "", value: result.temporaryPassword });
        }
        return true;
      } catch (cause) {
        showToast(friendlyError(cause, "Action impossible"), "error");
        return false;
      } finally {
        setBusy(false);
      }
    },
  };

  function chooseRole(next: RoleFilter) {
    setRole(next);
    setStatus("all");
    setOpenId(null);
    setSelected(new Set());
  }

  function toggleSelected(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  useBackLevel(selecting, stopSelecting);
  function stopSelecting() {
    setSelecting(false);
    setSelected(new Set());
  }

  async function runBulk(action: "archive" | "unarchive", ids: string[]) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await api<{ done: number; skipped: { reason: string }[] }>("/api/admin/users/bulk", {
        method: "POST",
        body: JSON.stringify({ action, userIds: ids }),
      });
      await refresh();
      const skipped = res.skipped?.length ?? 0;
      const verb = action === "archive" ? "désactivé" : "réactivé";
      showToast(
        `${plural(res.done, "compte")} ${verb}${res.done > 1 ? "s" : ""}${
          skipped ? ` · ${skipped} ignoré${skipped > 1 ? "s" : ""}` : ""
        }`,
        "success",
      );
      stopSelecting();
    } catch (cause) {
      showToast(friendlyError(cause, "Action impossible"), "error");
    } finally {
      setBusy(false);
    }
  }

  function bulk(action: "archive" | "unarchive") {
    const ids = [...selected];
    if (ids.length === 0) return;
    setAsking(
      action === "archive"
        ? {
            title: `Désactiver ${plural(ids.length, "compte")} ?`,
            message:
              "Ils seront déconnectés et ne pourront plus se connecter. Les livreurs ne recevront plus de courses. L’équipe et ton propre compte sont ignorés.",
            confirmLabel: "Désactiver",
            destructive: true,
            run: () => runBulk(action, ids),
          }
        : {
            title: `Réactiver ${plural(ids.length, "compte")} ?`,
            message: "Ils pourront de nouveau se connecter. Les boutiques des vendeurs seront réactivées aussi.",
            confirmLabel: "Réactiver",
            run: () => runBulk(action, ids),
          },
    );
  }

  const statusTabs = STATUS_TABS.filter(
    ([key]) => key === "all" || key === status || (first?.counts.statuses[key] ?? 0) > 0,
  );
  const allSelected = users.length > 0 && users.every((user) => selected.has(user.id));
  const bulkOpen = selecting && selected.size > 0;

  return (
    <View style={[styles.wrap, { backgroundColor: c.background }]}>
      <KeyboardAvoidingView style={styles.wrap} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView
          ref={scroll}
          style={styles.wrap}
          contentContainerStyle={{
            paddingTop: insets.top + 12,
            paddingBottom: insets.bottom + (bulkOpen ? 110 : 40),
            paddingHorizontal: 16,
            gap: 12,
          }}
          keyboardShouldPersistTaps="handled"
        >
          <View ref={anchor} collapsable={false} style={revealAnchor} />
          <IconBackButton color={c.text} />
          <View>
            <Text style={[styles.title, { color: c.text }]}>Utilisateurs</Text>
            <Text style={[styles.lead, { color: c.textMuted }]}>
              Tous les comptes : clients, vendeurs, livreurs, partenaires et équipe. Touche une ligne pour la gérer.
            </Text>
          </View>

          {!token ? (
            <Pressable style={[styles.wide, { backgroundColor: c.primary }]} onPress={openAuth}>
              <Text style={[styles.wideText, { color: c.primaryForeground }]}>Se connecter</Text>
            </Pressable>
          ) : (
            <>
              <SearchField
                value={qInput}
                onChangeText={setQInput}
                placeholder="Nom, téléphone, boutique, société…"
              />

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8 }}
                keyboardShouldPersistTaps="handled"
              >
                {ROLE_TABS.map(([key, label]) => {
                  const on = role === key;
                  return (
                    <Pressable
                      key={key}
                      onPress={() => chooseRole(key)}
                      style={[styles.tab, on && { backgroundColor: c.primary }]}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: on }}
                    >
                      <Text style={[styles.tabText, { color: on ? c.primaryForeground : c.text }]}>
                        {label} {first ? first.counts.roles[key] : ""}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {statusTabs.length > 1 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8 }}
                  keyboardShouldPersistTaps="handled"
                >
                  {statusTabs.map(([key, label]) => {
                    const on = status === key;
                    return (
                      <Pressable
                        key={key}
                        onPress={() => {
                          setStatus(key);
                          setSelected(new Set());
                        }}
                        style={[styles.chip, on && { borderColor: c.primary }]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                      >
                        <Text style={[styles.chipText, { color: on ? c.text : c.textMuted }]}>
                          {label} ({first?.counts.statuses[key] ?? 0})
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}

              <View style={styles.toolbar}>
                <Text style={[styles.count, { color: c.textMuted }]}>
                  {first ? plural(total, "compte") : ""}
                </Text>
                {listQ.isFetching && !listQ.isFetchingNextPage && first ? (
                  <ActivityIndicator size="small" color={c.primary} />
                ) : null}
                <View style={{ flex: 1 }} />
                {selecting ? (
                  <>
                    <Pressable
                      onPress={() => setSelected(allSelected ? new Set() : new Set(users.map((user) => user.id)))}
                      style={styles.tool}
                      accessibilityRole="button"
                    >
                      <Text style={[styles.toolText, { color: c.text }]}>
                        {allSelected ? "Aucun" : "Tout"}
                      </Text>
                    </Pressable>
                    <Pressable onPress={stopSelecting} style={styles.tool} accessibilityRole="button">
                      <Text style={[styles.toolText, { color: c.text }]}>Annuler</Text>
                    </Pressable>
                  </>
                ) : (
                  <Pressable
                    onPress={() => {
                      setSelecting(true);
                      setOpenId(null);
                    }}
                    disabled={users.length === 0}
                    style={styles.tool}
                    accessibilityRole="button"
                  >
                    <Ionicons name="checkbox-outline" size={16} color={c.text} />
                    <Text style={[styles.toolText, { color: c.text }]}>Sélectionner</Text>
                  </Pressable>
                )}
              </View>

              {listQ.isLoading ? (
                <ActivityIndicator color={c.primary} style={{ marginTop: 24 }} />
              ) : listQ.isError && !first ? (
                <View style={{ gap: 12, paddingVertical: 16 }}>
                  <Text style={[styles.empty, { color: c.textMuted }]}>
                    {friendlyError(listQ.error, "Liste non chargée")}
                  </Text>
                  <Pressable style={[styles.wide, styles.soft]} onPress={() => void listQ.refetch()}>
                    <Text style={[styles.wideText, { color: c.text }]}>Réessayer</Text>
                  </Pressable>
                </View>
              ) : (
                <>
                  <View style={{ gap: 8 }}>
                    {users.map((user) => (
                      <UserCard
                        key={user.id}
                        user={user}
                        self={user.id === viewer?.id}
                        open={openId === user.id}
                        selecting={selecting}
                        selected={selected.has(user.id)}
                        onToggle={() => setOpenId(openId === user.id ? null : user.id)}
                        onSelect={() => toggleSelected(user.id)}
                        onReveal={reveal}
                        actions={actions}
                      />
                    ))}
                  </View>
                  {users.length === 0 ? (
                    <Text style={[styles.empty, { color: c.textMuted }]}>Aucun compte ne correspond</Text>
                  ) : null}
                  {listQ.isFetchingNextPage ? (
                    <ActivityIndicator color={c.primary} />
                  ) : (
                    <PagedMore
                      hasMore={Boolean(listQ.hasNextPage)}
                      remaining={Math.max(0, total - users.length)}
                      onMore={() => void listQ.fetchNextPage()}
                    />
                  )}
                </>
              )}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {bulkOpen ? (
        <View
          style={[
            styles.bulkBar,
            { bottom: insets.bottom + 12, backgroundColor: c.card, borderColor: HAIRLINE },
          ]}
        >
          <Text style={[styles.bulkText, { color: c.text }]}>
            {plural(selected.size, "compte")}
          </Text>
          <Pressable
            onPress={() => bulk("unarchive")}
            disabled={busy}
            style={[styles.bulkButton, styles.soft]}
            accessibilityRole="button"
          >
            <Text style={[styles.bulkButtonText, { color: c.text }]}>Réactiver</Text>
          </Pressable>
          <Pressable
            onPress={() => bulk("archive")}
            disabled={busy}
            style={[styles.bulkButton, { backgroundColor: DANGER }]}
            accessibilityRole="button"
          >
            <Text style={[styles.bulkButtonText, { color: "#fff" }]}>Désactiver</Text>
          </Pressable>
        </View>
      ) : null}

      <ConfirmDialog
        open={Boolean(asking)}
        title={asking?.title ?? ""}
        message={asking?.message}
        confirmLabel={asking?.confirmLabel}
        destructive={Boolean(asking?.destructive)}
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          const pending = asking;
          setAsking(null);
          void pending?.run();
        }}
      />
      <ConfirmDialog
        open={Boolean(password)}
        title="Mot de passe provisoire"
        message={`${password?.value ?? ""}\n\nEnvoyé${password?.name ? ` à ${password.name}` : ""} par e-mail et WhatsApp. Donne-le lui si le message n’arrive pas : il devra le changer à la connexion.`}
        confirmLabel="OK"
        cancelLabel="Fermer"
        destructive={false}
        onCancel={() => setPassword(null)}
        onConfirm={() => setPassword(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  title: { fontSize: 26, fontWeight: "800" },
  lead: { fontSize: 13, lineHeight: 18, marginTop: 4 },
  tab: {
    minHeight: 40,
    justifyContent: "center",
    borderRadius: 12,
    paddingHorizontal: 14,
    backgroundColor: "rgba(127,127,140,0.14)",
  },
  tabText: { fontSize: 14, fontWeight: "800" },
  chip: {
    minHeight: 36,
    justifyContent: "center",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "transparent",
    paddingHorizontal: 12,
    backgroundColor: "rgba(127,127,140,0.14)",
  },
  chipText: { fontSize: 13, fontWeight: "700" },
  toolbar: { flexDirection: "row", alignItems: "center", gap: 8 },
  count: { fontSize: 13, fontWeight: "600" },
  tool: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 36,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: "rgba(127,127,140,0.14)",
  },
  toolText: { fontSize: 13, fontWeight: "700" },
  card: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 62,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  texts: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 15, fontWeight: "800" },
  sub: { fontSize: 12, lineHeight: 17 },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  pill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  pillText: { fontSize: 11, fontWeight: "700" },
  wide: { minHeight: 48, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  soft: { backgroundColor: "rgba(127,127,140,0.14)" },
  wideText: { fontSize: 14, fontWeight: "800" },
  empty: { textAlign: "center", paddingVertical: 28, fontSize: 14 },
  bulkBar: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 16,
    borderWidth: 1,
    padding: 10,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  bulkText: { flex: 1, fontSize: 14, fontWeight: "800" },
  bulkButton: { minHeight: 40, borderRadius: 12, paddingHorizontal: 14, alignItems: "center", justifyContent: "center" },
  bulkButtonText: { fontSize: 14, fontWeight: "800" },
});
