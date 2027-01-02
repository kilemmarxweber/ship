import { useFenetre } from "@/components/layout/Colonne";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { Ionicons } from "@expo/vector-icons";
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PendingBusinessCard, type WaitingShop } from "@/components/business/PendingBusinessCard";
import { isShopPro, ShopCard, type Shop } from "@/components/seller/ShopCard";
import { TEAM_INVITATIONS_KEY, TeamInvitationsList } from "@/components/seller/TeamInvitations";
import { canResetPassword } from "@/components/seller/admin/shared";
import { Drawer } from "@/components/ui/Drawer";
import { Modal } from "@/components/ui/Modal";
import { PagedMore } from "@/components/ui/PagedMore";
import { SearchField } from "@/components/ui/SearchField";
import { api, ApiError } from "@/src/api";
import { useChanged, useGuardedClose } from "@/src/nav/back";
import { askConfirm } from "@/src/confirm";
import { useSession } from "@/src/session";
import { myShopKinds, rememberMyShops } from "@/src/shop-kind";
import { loadingMyShop, myShopsTitle } from "@/src/shop-words";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { isTeamShop, shopCan } from "@/src/shop-roles";
import { useColors } from "@/src/use-colors";
import { usePaged } from "@/src/use-paged";
import { revealAnchor, useReveal } from "@/src/use-reveal";
import { friendlyError } from "@/src/errors";
import {
  clearPaymentIdempotencyKey,
  paymentIdempotencyKey,
} from "@/src/pay-idempotency";

type OrgMember = {
  id: string;
  role: string;
  userId: string;
  shopCount: number;
  kind: "vendor" | "buyer";
  isMe?: boolean;
  /** Une boutique active suffit : le live est ouvert à tous les vendeurs. */
  canGoLive?: boolean;
  user: { id: string; name: string; email: string; phone?: string | null };
};

const EMPTY_SHOPS: Shop[] = [];
const EMPTY_PENDING: WaitingShop[] = [];
const EMPTY_MEMBERS: OrgMember[] = [];
/** L'équipe Kuetu Shop voit tous les Business : reçus par paquets. */
const SHOPS_PAGE = 30;

type ShopsPage = {
  shops?: Shop[];
  pendingShops?: WaitingShop[];
  isPlatformOwner?: boolean;
  /** `total` et `nextCursor` : réponse par pages, plateforme seulement. */
  total?: number;
  nextCursor?: string | null;
};

export function SellerShopsScreen() {
  const fenetre = useFenetre();
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  /** Boutique ouverte ; `undefined` : rien touché encore. */
  const [openId, setOpenId] = useState<string | null | undefined>(undefined);
  const [usersOpen, setUsersOpen] = useState(false);
  const { scroll, anchor, reveal } = useReveal();
  const [memberFilter, setMemberFilter] = useState<"all" | "vendor" | "buyer">(
    "all",
  );
  const [roleBusy, setRoleBusy] = useState<string | null>(null);
  const [proBusyId, setProBusyId] = useState<string | null>(null);
  const [proConfirm, setProConfirm] = useState<Shop | null>(null);
  const [editingMember, setEditingMember] = useState<{
    id: string;
    name: string;
    role: "member" | "admin";
    currentRole: string;
  } | null>(null);
  const [nameBusy, setNameBusy] = useState(false);
  const closeMember = useGuardedClose(() => setEditingMember(null), {
    dirty: useChanged(editingMember, editingMember?.id ?? ""),
    busy: nameBusy,
  });

  /** Recherche envoyée au serveur : seulement quand la liste arrive par pages. */
  const [search, setSearch] = useState("");
  const shopsQ = useInfiniteQuery({
    queryKey: ["seller-shops-page", token ?? "guest", "list", search],
    enabled: Boolean(token),
    initialPageParam: "",
    placeholderData: keepPreviousData,
    queryFn: async ({ pageParam }) => {
      const mine = await api<ShopsPage>(
        `/api/shops?mine=1&team=1&take=${SHOPS_PAGE}` +
          (pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : "") +
          (search ? `&q=${encodeURIComponent(search)}` : ""),
      );
      // Les miens ne sont qu'en première page, hors recherche : ailleurs on les effacerait.
      if (!search && !pageParam) rememberMyShops(token, mine, { team: true });
      return mine;
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const membersQ = useQuery({
    queryKey: ["seller-shops-page", token ?? "guest", "members"],
    enabled: Boolean(token),
    queryFn: async () => {
      try {
        const org = await api<{
          members?: OrgMember[];
          isOwner?: boolean;
          myRole?: string;
        }>("/api/org/members");
        return {
          members: org.members ?? EMPTY_MEMBERS,
          isOwner: Boolean(org.isOwner),
          // `isOwner` vaut aussi pour un admin, que le serveur refuse ici.
          isOrgOwner: org.myRole === "owner",
        };
      } catch {
        return { members: EMPTY_MEMBERS, isOwner: false, isOrgOwner: false };
      }
    },
  });

  const first = shopsQ.data?.pages[0];
  const shops = useMemo(
    () => shopsQ.data?.pages.flatMap((page) => page.shops ?? []) ?? EMPTY_SHOPS,
    [shopsQ.data],
  );
  // Reste vrai même si une recherche échoue : sinon la liste et la recherche se relancent en boucle.
  const [byPages, setByPages] = useState(false);
  if (!byPages && first?.total != null) setByPages(true);
  const pendingShops = first?.pendingShops ?? EMPTY_PENDING;
  const isOwner = Boolean(first?.isPlatformOwner || membersQ.data?.isOwner);
  const isOrgOwner = Boolean(membersQ.data?.isOrgOwner);
  const members = membersQ.data?.members ?? EMPTY_MEMBERS;
  const total = first?.total ?? shops.length;

  useEffect(() => {
    const next = byPages ? query.trim() : "";
    const timer = setTimeout(() => setSearch(next), 300);
    return () => clearTimeout(timer);
  }, [query, byPages]);
  const searching = byPages && !shopsQ.isError && (query.trim() !== search || shopsQ.isPlaceholderData);

  // Une seule boutique : pas de liste à parcourir, elle est déjà ouverte.
  const opened =
    openId === undefined && shops.length === 1 && !query ? shops[0].id : openId;

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return shops;
    return shops.filter((shop) =>
      `${shop.name} ${shop.slug} ${shop.owner?.name ?? ""} ${shop.owner?.email ?? ""}`
        .toLowerCase()
        .includes(needle),
    );
  }, [shops, query]);

  // Par pages, la liste grandit en route : elle ne doit pas se replier.
  const pagedShops = usePaged(visible, byPages ? query : `${query}-${visible.length}`, 8);
  const moreShops = () => {
    pagedShops.more();
    if (pagedShops.remaining <= 8 && shopsQ.hasNextPage) void shopsQ.fetchNextPage();
  };
  const filteredMembers = useMemo(
    () =>
      members.filter((m) =>
        memberFilter === "all" ? true : m.kind === memberFilter,
      ),
    [members, memberFilter],
  );
  const pagedMembers = usePaged(
    filteredMembers,
    `${memberFilter}-${filteredMembers.length}`,
  );

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["seller-shops-page"] });
    void queryClient.invalidateQueries({ queryKey: TEAM_INVITATIONS_KEY });
    // Profil, Publier et écrans vendeur relisent le nom / logo à jour.
    void queryClient.invalidateQueries({ queryKey: ["seller-shops"] });
    void queryClient.invalidateQueries({ queryKey: ["my-shops"] }, { cancelRefetch: false });
  }

  /** ShipPro : un seul envoi à la fois, même clé si on réessaie après coupure. */
  async function activatePro(shop: Shop) {
    if (proBusyId) return;
    const intent = `shippro-${shop.id}`;
    setProBusyId(shop.id);
    try {
      const key = await paymentIdempotencyKey(intent);
      // Prix dans la devise de la boutique : affiché avec la demande du code PIN.
      const price = await api<{ currency: string; priceCents: number }>(`/api/shops/${shop.slug}/pro`);
      const res = await api<{ proUntil?: string }>(`/api/shops/${shop.slug}/pro`, {
        method: "POST",
        headers: { "Idempotency-Key": key },
        pin: { title: "Activer ShopPro", amounts: [{ currency: price.currency, cents: price.priceCents }] },
      });
      await clearPaymentIdempotencyKey(intent);
      showToast(
        res.proUntil
          ? `ShopPro actif jusqu'au ${new Date(res.proUntil).toLocaleDateString("fr-FR")}`
          : "ShopPro activé 30 jours",
        "success",
      );
      await refresh();
    } catch (cause) {
      // Réponse du serveur (refus, solde) : nouvelle clé au prochain essai.
      // Réseau coupé : on garde la clé, le serveur ne débitera pas deux fois.
      if (cause instanceof ApiError) await clearPaymentIdempotencyKey(intent);
      showToast(
        cause instanceof Error ? friendlyError(cause) : "ShopPro impossible",
        "error",
      );
    } finally {
      setProBusyId(null);
    }
  }

  async function changeRole(memberId: string, role: string) {
    setRoleBusy(memberId);
    try {
      await api("/api/org/members", {
        method: "PATCH",
        body: JSON.stringify({ memberId, role }),
      });
      showToast("Rôle mis à jour", "success");
      await refresh();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Rôle non modifié",
        "error",
      );
    } finally {
      setRoleBusy(null);
    }
  }

  async function saveMemberProfile() {
    if (!editingMember) return;
    const name = editingMember.name.trim();
    if (name.length < 2) {
      showToast("Nom trop court", "error");
      return;
    }
    setNameBusy(true);
    try {
      await api("/api/org/members", {
        method: "PATCH",
        body: JSON.stringify({ memberId: editingMember.id, name }),
      });
      if (editingMember.role !== editingMember.currentRole) {
        await api("/api/org/members", {
          method: "PATCH",
          body: JSON.stringify({
            memberId: editingMember.id,
            role: editingMember.role,
          }),
        });
      }
      showToast("Profil mis à jour", "success");
      setEditingMember(null);
      await refresh();
    } catch (cause) {
      showToast(
        cause instanceof Error
          ? friendlyError(cause)
          : "Modification impossible",
        "error",
      );
    } finally {
      setNameBusy(false);
    }
  }

  async function resetPassword(user: { id: string; name: string; email: string }) {
    const sure = await askConfirm({
      title: "Réinitialiser le mot de passe ?",
      message: `Réinitialiser le mot de passe de ${user.name} (${user.email}) et l'envoyer par e-mail + WhatsApp ?`,
      confirmLabel: "Réinitialiser",
    });
    if (!sure) return;
    try {
      const data = await api<{ temporaryPassword?: string }>(`/api/admin/users/${user.id}/reset-password`, {
        method: "POST",
      });
      showToast("Mot de passe réinitialisé · envoi en cours", "success");
      if (data.temporaryPassword) showToast(`MDP temporaire : ${data.temporaryPassword}`, "info");
    } catch (cause) {
      showToast(cause instanceof Error ? friendlyError(cause) : "Reset impossible", "error");
    }
  }

  // Seulement équipier (aucune boutique à soi) : pas d'écrans réservés au propriétaire.
  const teamOnly = !isOwner && shops.length > 0 && shops.every(isTeamShop);
  const teamShortcuts = [
    { href: "/seller/products", label: "Produits" },
    ...(shops.some((shop) => shopCan(shop, "orders.read")) ? [{ href: "/shops/orders", label: "Commandes" }] : []),
  ];
  const shortcuts = teamOnly ? teamShortcuts : ([
    { href: "/seller/products", label: "Produits" },
    { href: "/shops/orders", label: "Commandes" },
    { href: "/shops/shipments", label: "Expéditions" },
    { href: "/shops/shipdeals", label: "Précommandes" },
    { href: "/seller/reports", label: "Rapports" },
    { href: "/seller/boost", label: "ShopBoost" },
    { href: "/shops/contacts", label: "Contacts" },
    { href: "/shops/delivery", label: "Livraison" },
    { href: "/shops/users", label: "Utilisateurs" },
    ...(isOwner
      ? [
          { href: "/shops/messaging", label: "Messages" },
          { href: "/shops/admin/products", label: "Modération" },
          { href: "/shops/admin/users", label: "Tous les utilisateurs" },
          { href: "/shops/admin/vendors", label: "Vendeurs" },
          { href: "/shops/admin/transactions", label: "Transactions" },
          { href: "/shops/admin/ledger", label: "Ledger" },
          { href: "/shops/kyc", label: "KYC" },
          { href: "/shops/admin/attention", label: "KPI" },
        ]
      : []),
    // L'ajout de boutique passe par le bouton « + Shop » de l'en-tête
    // « Boutiques » : pas de doublon dans cette barre.
  ] as const);

  return (
    <View style={[styles.wrap, { backgroundColor: c.background }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          ref={scroll}
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingTop: insets.top + 12,
            paddingBottom: insets.bottom + 32,
            paddingHorizontal: 16,
            gap: 12,
          }}
          keyboardShouldPersistTaps="handled"
        >
          <View ref={anchor} collapsable={false} style={revealAnchor} />
          <IconBackButton color={c.text} />

          <View>
            <Text style={[styles.title, { color: c.text }]}>
              {isOwner ? "Tous les Business" : myShopsTitle(myShopKinds(token))}
            </Text>
            {total > 1 ? (
              <Text style={[styles.lead, { color: c.textMuted }]}>
                Touche un Business pour le gérer.
              </Text>
            ) : null}
          </View>

          {!token ? (
            <Pressable
              style={[styles.primary, { backgroundColor: c.primary }]}
              onPress={openAuth}
            >
              <Text style={[styles.primaryText, { color: c.primaryForeground }]}>
                Se connecter
              </Text>
            </Pressable>
          ) : shopsQ.isLoading ? (
            <View style={{ alignItems: "center", gap: 10 }}>
              <ActivityIndicator color={c.primary} />
              <Text style={{ color: c.textMuted }}>{loadingMyShop(myShopKinds(token))}</Text>
            </View>
          ) : (
            <>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8 }}
              >
                {shortcuts.map((item) => (
                  <Pressable
                    key={item.href}
                    onPress={() => router.push(item.href as Href)}
                    style={[
                      styles.shortcut,
                      item.label === "Produits"
                        ? { backgroundColor: c.primary }
                        : {
                            backgroundColor: c.card,
                            borderColor: HAIRLINE,
                            borderWidth: 1,
                          },
                    ]}
                  >
                    <Text
                      style={{
                        color:
                          item.label === "Produits"
                            ? c.primaryForeground
                            : c.text,
                        fontWeight: "700",
                        fontSize: 12,
                      }}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              <View style={styles.headRow}>
                <Text style={[styles.section, { color: c.text }]}>
                  Business{total > 1 ? ` (${total})` : ""}
                </Text>
                <Pressable
                  onPress={() => router.push("/shops/new" as Href)}
                  style={[styles.addBtn, { backgroundColor: c.primary }]}
                >
                  <Ionicons name="add" size={14} color={c.primaryForeground} />
                  <Text
                    style={{
                      color: c.primaryForeground,
                      fontWeight: "800",
                      fontSize: 12,
                    }}
                  >
                    Business
                  </Text>
                </Pressable>
              </View>

              <TeamInvitationsList />

              {pendingShops.length ? (
                <View style={{ gap: 8 }}>
                  {pendingShops.map((shop) => (
                    <PendingBusinessCard key={shop.id} shop={shop} onChanged={refresh} />
                  ))}
                </View>
              ) : null}

              {total > 1 || query ? (
                <SearchField
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Rechercher un Business"
                />
              ) : null}

              {pagedShops.visible.length ? (
                <View style={{ gap: 8 }}>
                  {pagedShops.visible.map((shop) => (
                    <ShopCard
                      key={shop.id}
                      shop={shop}
                      open={opened === shop.id}
                      showOwner={isOwner}
                      proBusy={proBusyId != null}
                      onToggle={() => setOpenId(opened === shop.id ? null : shop.id)}
                      onReveal={reveal}
                      onSaved={refresh}
                      onPro={() => setProConfirm(shop)}
                    />
                  ))}
                </View>
              ) : null}
              <PagedMore
                hasMore={pagedShops.hasMore || Boolean(shopsQ.hasNextPage)}
                remaining={byPages && !query ? total - pagedShops.visible.length : pagedShops.remaining}
                onMore={moreShops}
              />
              {searching || shopsQ.isFetchingNextPage ? <ActivityIndicator color={c.primary} /> : null}
              {!searching && visible.length === 0 && !(shops.length === 0 && pendingShops.length && !query) ? (
                <Text
                  style={{
                    color: c.textMuted,
                    textAlign: "center",
                    paddingVertical: 24,
                  }}
                >
                  {shopsQ.isError
                    ? "Liste indisponible. Vérifiez votre réseau."
                    : shops.length === 0 && !query.trim()
                      ? "Aucun Business — créez-en un pour publier."
                      : "Aucun Business ne correspond."}
                </Text>
              ) : null}

              <View
                style={[
                  styles.users,
                  { backgroundColor: c.card, borderColor: HAIRLINE },
                ]}
              >
                <Drawer
                  first
                  icon="people-outline"
                  title="Utilisateurs"
                  hint={`${members.length} compte${members.length > 1 ? "s" : ""}`}
                  open={usersOpen}
                  onToggle={() => setUsersOpen((value) => !value)}
                >
                  <Text
                    style={{ color: c.textMuted, fontSize: 11, lineHeight: 16 }}
                  >
                    {isOwner
                      ? "Owner : nom, rôle et accès. Le live est ouvert à tous les vendeurs."
                      : "Vous voyez uniquement votre compte et les personnes que vous avez invitées. Acheteurs / abonnés → Contacts."}
                  </Text>
                  <View style={styles.tabs}>
                    {(
                      [
                        ["all", "Tous", members.length],
                        [
                          "vendor",
                          "Vendeurs",
                          members.filter((m) => m.kind === "vendor").length,
                        ],
                        [
                          "buyer",
                          "Acheteurs",
                          members.filter((m) => m.kind === "buyer").length,
                        ],
                      ] as const
                    ).map(([key, label, count]) => {
                      const on = memberFilter === key;
                      return (
                        <Pressable
                          key={key}
                          onPress={() => setMemberFilter(key)}
                          style={[
                            styles.chip,
                            on
                              ? { backgroundColor: c.primary }
                              : { backgroundColor: "rgba(127,127,140,0.14)" },
                          ]}
                        >
                          <Text
                            style={{
                              color: on ? c.primaryForeground : c.textMuted,
                              fontWeight: "700",
                              fontSize: 11,
                            }}
                          >
                            {label} ({count})
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  {pagedMembers.visible.map((m) => (
                    <View
                      key={m.id}
                      style={[
                        styles.member,
                        { backgroundColor: c.card, borderColor: HAIRLINE },
                      ]}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={{ color: c.text, fontWeight: "700" }}>
                          {m.user.name}
                          {m.isMe ? (
                            <Text style={{ color: c.primary }}> (vous)</Text>
                          ) : null}
                        </Text>
                        <Text style={{ color: c.textMuted, fontSize: 11 }}>
                          {m.user.email}
                        </Text>
                        <View
                          style={{
                            flexDirection: "row",
                            flexWrap: "wrap",
                            gap: 4,
                            marginTop: 4,
                          }}
                        >
                          <Text
                            style={{
                              color: m.kind === "vendor" ? c.primary : c.textMuted,
                              backgroundColor:
                                m.kind === "vendor"
                                  ? `${c.primary}22`
                                  : "rgba(127,127,140,0.14)",
                              overflow: "hidden",
                              borderRadius: 8,
                              paddingHorizontal: 8,
                              paddingVertical: 3,
                              fontSize: 10,
                              fontWeight: "800",
                            }}
                          >
                            {m.kind === "vendor"
                              ? `Vendeur · ${m.shopCount} boutique${m.shopCount > 1 ? "s" : ""}`
                              : "Acheteur"}
                          </Text>
                          {m.canGoLive ? (
                            <Text
                              style={{
                                color: "#ff2d45",
                                backgroundColor: "rgba(255,45,69,0.15)",
                                overflow: "hidden",
                                borderRadius: 8,
                                paddingHorizontal: 8,
                                paddingVertical: 3,
                                fontSize: 10,
                                fontWeight: "800",
                              }}
                            >
                              Live
                            </Text>
                          ) : null}
                        </View>
                      </View>
                      <View style={{ gap: 6, alignItems: "flex-end" }}>
                        {isOrgOwner && m.role !== "owner" ? (
                          <Pressable
                            onPress={() =>
                              setEditingMember({
                                id: m.id,
                                name: m.user.name,
                                role: m.role === "admin" ? "admin" : "member",
                                currentRole: m.role,
                              })
                            }
                            style={[styles.miniBtn, { borderColor: HAIRLINE }]}
                          >
                            <Text
                              style={{
                                color: c.text,
                                fontSize: 11,
                                fontWeight: "700",
                              }}
                            >
                              Nom / rôle
                            </Text>
                          </Pressable>
                        ) : null}
                        {isOwner && canResetPassword(isOrgOwner, m.role) ? (
                          <Pressable
                            onPress={() => resetPassword(m.user)}
                            style={[styles.miniBtn, { borderColor: HAIRLINE }]}
                          >
                            <Text
                              style={{
                                color: c.text,
                                fontSize: 11,
                                fontWeight: "700",
                              }}
                            >
                              Reset MDP
                            </Text>
                          </Pressable>
                        ) : null}
                        {isOrgOwner && m.role !== "owner" ? (
                          <View style={{ flexDirection: "row", gap: 4 }}>
                            {(["member", "admin"] as const).map((role) => {
                              const on = m.role === role;
                              return (
                                <Pressable
                                  key={role}
                                  disabled={roleBusy === m.id}
                                  onPress={() => void changeRole(m.id, role)}
                                  style={[
                                    styles.miniBtn,
                                    on
                                      ? { backgroundColor: c.primary }
                                      : { borderColor: HAIRLINE, borderWidth: 1 },
                                  ]}
                                >
                                  <Text
                                    style={{
                                      color: on ? c.primaryForeground : c.text,
                                      fontSize: 11,
                                      fontWeight: "700",
                                      textTransform: "capitalize",
                                    }}
                                  >
                                    {role}
                                  </Text>
                                </Pressable>
                              );
                            })}
                          </View>
                        ) : (
                          <Text
                            style={{
                              color: c.textMuted,
                              fontSize: 11,
                              textTransform: "capitalize",
                            }}
                          >
                            {m.role}
                          </Text>
                        )}
                      </View>
                    </View>
                  ))}
                  <PagedMore
                    hasMore={pagedMembers.hasMore}
                    remaining={pagedMembers.remaining}
                    onMore={pagedMembers.more}
                  />
                </Drawer>
              </View>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <ConfirmDialog
        open={Boolean(proConfirm)}
        title={
          proConfirm && isShopPro(proConfirm)
            ? "Prolonger ShopPro de 30 jours ?"
            : "Activer ShopPro ?"
        }
        message={`10 $US (convertis dans la devise de ${proConfirm?.name ?? "le Business"}) seront débités du portefeuille du propriétaire du Business.`}
        confirmLabel="Confirmer"
        cancelLabel="Retour"
        destructive={false}
        busy={proBusyId != null}
        onCancel={() => setProConfirm(null)}
        onConfirm={() => {
          const shop = proConfirm;
          setProConfirm(null);
          if (shop) void activatePro(shop);
        }}
      />

      <Modal
        visible={Boolean(editingMember)}
        transparent
        animationType="fade"
        onRequestClose={closeMember}
      >
        <Pressable
          style={{
            flex: 1,
            backgroundColor: "rgba(0,0,0,0.55)",
            justifyContent: "flex-end",
            padding: 16,
            paddingBottom: insets.bottom + 16,
          }}
          onPress={closeMember}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={[
              {
                backgroundColor: c.sheet ?? c.card,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: HAIRLINE,
                padding: 16,
                gap: 10,
              },
              fenetre.feuille,
            ]}
          >
            <Text style={{ color: c.text, fontSize: 17, fontWeight: "800" }}>
              Modifier nom & rôle
            </Text>
            <Text
              style={{ color: c.textMuted, fontSize: 11, fontWeight: "700" }}
            >
              Nom
            </Text>
            <TextInput
              value={editingMember?.name ?? ""}
              onChangeText={(name) =>
                setEditingMember((prev) => (prev ? { ...prev, name } : prev))
              }
              autoFocus
              style={{
                borderWidth: 1,
                borderColor: HAIRLINE,
                borderRadius: 12,
                paddingHorizontal: 12,
                paddingVertical: 11,
                color: c.text,
                backgroundColor: c.card,
                fontSize: 15,
              }}
            />
            <Text
              style={{ color: c.textMuted, fontSize: 11, fontWeight: "700" }}
            >
              Rôle
            </Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {(["member", "admin"] as const).map((role) => {
                const on = editingMember?.role === role;
                return (
                  <Pressable
                    key={role}
                    onPress={() =>
                      setEditingMember((prev) =>
                        prev ? { ...prev, role } : prev,
                      )
                    }
                    style={[
                      styles.miniBtn,
                      on
                        ? { backgroundColor: c.primary, borderWidth: 0 }
                        : { borderColor: HAIRLINE, borderWidth: 1 },
                    ]}
                  >
                    <Text
                      style={{
                        color: on ? c.primaryForeground : c.text,
                        fontWeight: "700",
                        textTransform: "capitalize",
                      }}
                    >
                      {role}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Pressable
                onPress={closeMember}
                style={[
                  styles.miniBtn,
                  { flex: 1, borderColor: HAIRLINE, alignItems: "center" },
                ]}
              >
                <Text style={{ color: c.text, fontWeight: "700" }}>
                  Annuler
                </Text>
              </Pressable>
              <Pressable
                disabled={nameBusy}
                onPress={() => void saveMemberProfile()}
                style={[
                  styles.miniBtn,
                  {
                    flex: 2,
                    backgroundColor: c.primary,
                    alignItems: "center",
                    borderWidth: 0,
                  },
                ]}
              >
                <Text style={{ color: c.primaryForeground, fontWeight: "800" }}>
                  {nameBusy ? "…" : "Enregistrer"}
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  title: { fontSize: 26, fontWeight: "800" },
  lead: { fontSize: 13, marginTop: 4 },
  users: { borderRadius: 16, borderWidth: 1, overflow: "hidden", marginTop: 4 },
  shortcut: {
    minHeight: 32,
    borderRadius: 10,
    paddingHorizontal: 10,
    justifyContent: "center",
  },
  headRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  section: { fontSize: 14, fontWeight: "800" },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 10,
    paddingHorizontal: 10,
    minHeight: 32,
  },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    borderRadius: 10,
    paddingHorizontal: 10,
    minHeight: 34,
    justifyContent: "center",
  },
  member: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    flexDirection: "row",
    gap: 10,
  },
  miniBtn: {
    minHeight: 32,
    borderRadius: 8,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  primary: { borderRadius: 16, paddingVertical: 14, alignItems: "center" },
  primaryText: { fontWeight: "800" },
});
