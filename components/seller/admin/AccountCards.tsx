import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";

import { AccountForm } from "@/components/seller/admin/AccountForm";
import {
  ActionRow,
  canResetPassword,
  isTeam,
  kycText,
  Pill,
  plural,
  type Account,
  type AdminActions,
  type Client,
  type Vendor,
} from "@/components/seller/admin/shared";
import { ShopArticles } from "@/components/seller/admin/ShopArticles";
import { Drawer } from "@/components/ui/Drawer";
import { Face } from "@/components/ui/Face";
import { api } from "@/src/api";
import { formatMoney } from "@/src/format";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";
import type { ViewNode } from "@/src/use-reveal";

type CardProps = {
  open: boolean;
  onToggle: () => void;
  onReveal: (node: ViewNode | null, opened: boolean) => void;
  actions: AdminActions;
};

/** Ligne courte ; ouverte, elle montre son contenu. */
function CardShell({
  image,
  title,
  sub,
  pills,
  open,
  onToggle,
  onReveal,
  children,
}: Omit<CardProps, "actions"> & {
  image?: string | null;
  title: string;
  sub: string;
  pills?: ReactNode;
  children: ReactNode;
}) {
  const c = useColors();
  const row = useRef<ViewNode>(null);
  useEffect(() => {
    if (open) onReveal(row.current, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seulement à l'ouverture
  }, [open]);
  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: open ? c.primary : HAIRLINE }]}>
      <Pressable
        ref={row}
        onPress={onToggle}
        style={styles.row}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Gérer ${title}`}
      >
        <Face uri={image} name={title} size={42} fallbackColor={c.emeraldDeep} />
        <View style={styles.texts}>
          <Text style={[styles.name, { color: c.text }]} numberOfLines={open ? undefined : 1}>
            {title}
          </Text>
          <Text style={[styles.sub, { color: c.textMuted }]} numberOfLines={open ? undefined : 1}>
            {sub}
          </Text>
          {pills}
        </View>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={20} color={c.textMuted} />
      </Pressable>
      {open ? children : null}
    </View>
  );
}

function ageText(account: Account) {
  if (!account.ageRange) return "";
  return account.sellerStatus === "SELLER_UNDERAGE"
    ? `${account.ageRange} ans, trop jeune pour vendre`
    : `${account.ageRange} ans`;
}

/** Profil, cadeaux, mot de passe et suppression : pareil pour tous les comptes. */
export function AccountRows({
  account,
  title,
  kept,
  actions,
}: {
  account: Account;
  title: string;
  /** Ce que la suppression du compte conserve ou ferme. */
  kept: string;
  actions: AdminActions;
}) {
  const c = useColors();
  const [formOpen, setFormOpen] = useState(false);
  const gifts = Boolean(account.liveAccessGranted);
  return (
    <>
      <Drawer
        icon="person-outline"
        title={title}
        hint={[account.name, account.phone, account.email].filter(Boolean).join(" · ")}
        open={formOpen}
        onToggle={() => setFormOpen((value) => !value)}
      >
        <AccountForm
          key={JSON.stringify([account.name, account.email, account.phone, account.role])}
          account={account}
          actions={actions}
        />
      </Drawer>
      {actions.canManageRoles && account.memberId && account.role !== "owner" ? (
        <ActionRow
          icon="gift-outline"
          title="Cadeaux hors live"
          hint={gifts ? "Autorisés sans le badge Influenceur" : "Avec le badge Influenceur seulement"}
          right={
            <Switch
              value={gifts}
              disabled={actions.busy}
              onValueChange={(next) =>
                void actions.send(
                  () =>
                    api("/api/org/members", {
                      method: "PATCH",
                      body: JSON.stringify({ memberId: account.memberId, liveAccess: next }),
                    }),
                  next ? "Cadeaux autorisés" : "Cadeaux retirés",
                )
              }
              trackColor={{ true: c.primary, false: "rgba(127,127,140,0.4)" }}
              thumbColor="#fff"
              accessibilityLabel={`Cadeaux hors live pour ${account.name}`}
            />
          }
        />
      ) : null}
      {canResetPassword(actions.canManageRoles, account.role) ? (
        <ActionRow
          icon="key-outline"
          title="Mot de passe"
          hint="Envoie un mot de passe provisoire"
          action="Réinitialiser"
          disabled={actions.busy}
          onPress={() =>
            actions.ask({
              title: "Réinitialiser le mot de passe ?",
              message: `${account.name} (${account.email}) sera déconnecté et recevra un mot de passe provisoire.`,
              confirmLabel: "Réinitialiser",
              run: () =>
                actions.send(
                  () => api(`/api/admin/users/${account.id}/reset-password`, { method: "POST" }),
                  "Mot de passe réinitialisé",
                ),
            })
          }
        />
      ) : null}
      {account.deletionRequestedAt && !isTeam(account) ? (
        <ActionRow
          icon="trash-outline"
          title="Suppression demandée"
          hint={`Le ${new Date(account.deletionRequestedAt).toLocaleDateString("fr-FR")}, depuis l’app`}
          action="Supprimer"
          danger
          disabled={actions.busy}
          onPress={() =>
            actions.ask({
              title: "Supprimer le compte ?",
              message: `« ${account.name} » (${account.email}) sera supprimé définitivement. ${kept}`.trim(),
              confirmLabel: "Supprimer",
              destructive: true,
              run: () =>
                actions.send(
                  () => api(`/api/admin/users/${account.id}`, { method: "DELETE" }),
                  "Compte supprimé",
                ),
            })
          }
        />
      ) : null}
    </>
  );
}

export function VendorCard({ vendor, actions, ...card }: CardProps & { vendor: Vendor }) {
  const c = useColors();
  const [articlesOpen, setArticlesOpen] = useState(false);
  const { owner } = vendor;
  const published = vendor.productsByStatus?.ACTIVE ?? 0;
  const archived = vendor.productsByStatus?.HIDDEN ?? 0;

  const setActive = (active: boolean) =>
    actions.send(
      () =>
        api("/api/admin/vendors", {
          method: "PATCH",
          body: JSON.stringify({ shopId: vendor.id, action: active ? "activate" : "deactivate" }),
        }),
      active ? "Boutique réactivée" : "Boutique désactivée",
    );

  return (
    <CardShell
      {...card}
      image={vendor.logoUrl}
      title={vendor.name}
      sub={[
        owner?.name ?? "Sans propriétaire",
        plural(vendor.productsCount, "article"),
        vendor.ordersCount ? plural(vendor.ordersCount, "commande") : "",
      ]
        .filter(Boolean)
        .join(" · ")}
      pills={
        !vendor.isActive || owner?.deletionRequestedAt || owner?.kyc?.status === "PENDING" ? (
          <View style={styles.pills}>
            {vendor.isActive ? null : <Pill label="Désactivée" tone="danger" />}
            {owner?.deletionRequestedAt ? <Pill label="Suppression demandée" tone="danger" /> : null}
            {owner?.kyc?.status === "PENDING" ? <Pill label="À vérifier" tone="warning" /> : null}
          </View>
        ) : null
      }
    >
      <View style={styles.shortcuts}>
        <Pressable
          onPress={() => router.push(`/boutique?shop=${vendor.slug}` as Href)}
          style={styles.shortcut}
          accessibilityRole="button"
        >
          <Ionicons name="storefront-outline" size={16} color={c.text} />
          <Text style={[styles.shortcutText, { color: c.text }]}>Voir la boutique</Text>
        </Pressable>
      </View>
      <ActionRow
        icon="radio-outline"
        title="Live"
        hint={vendor.isActive ? "Ouvert, comme pour tous les vendeurs" : "Fermé : la boutique est désactivée"}
      />
      <Drawer
        icon="cube-outline"
        title="Articles"
        hint={[plural(published, "publié"), archived ? plural(archived, "archivé") : "", `${vendor.productsCount} au total`]
          .filter(Boolean)
          .join(" · ")}
        open={articlesOpen}
        onToggle={() => setArticlesOpen((value) => !value)}
      >
        <ShopArticles vendor={vendor} actions={actions} />
      </Drawer>
      {owner ? (
        <>
          <ActionRow
            icon="shield-checkmark-outline"
            title="Vérification (KYC)"
            hint={kycText(owner.kyc?.status)}
            action={owner.kyc?.status === "PENDING" ? "Vérifier" : undefined}
            onPress={() => router.push("/shops/kyc" as Href)}
          />
          <ActionRow
            icon="wallet-outline"
            title="Solde"
            hint={[formatMoney(owner.walletBalanceCents, "USD"), ageText(owner)].filter(Boolean).join(" · ")}
          />
          <AccountRows
            account={owner}
            title="Compte du vendeur"
            kept="Toutes ses boutiques seront fermées et les articles jamais vendus effacés."
            actions={actions}
          />
        </>
      ) : null}
      {vendor.isActive ? (
        <ActionRow
          icon="power-outline"
          title="Boutique active"
          hint="La désactiver archive ses articles et coupe le live"
          action="Désactiver"
          danger
          disabled={actions.busy}
          onPress={() =>
            actions.ask({
              title: "Désactiver la boutique ?",
              message: `« ${vendor.name} » et ses articles ne seront plus visibles, et le live sera coupé.`,
              confirmLabel: "Désactiver",
              destructive: true,
              run: () => setActive(false),
            })
          }
        />
      ) : (
        <ActionRow
          icon="power-outline"
          title="Boutique désactivée"
          hint="Ses articles resteront archivés après la réactivation"
          action="Réactiver"
          disabled={actions.busy}
          onPress={() => void setActive(true)}
        />
      )}
    </CardShell>
  );
}

export function ClientCard({ client, actions, ...card }: CardProps & { client: Client }) {
  const archive = (action: "archive" | "unarchive", done: string) =>
    actions.send(
      () => api(`/api/admin/users/${client.id}`, { method: "PATCH", body: JSON.stringify({ action }) }),
      done,
    );
  const role = client.role === "owner" ? "Owner" : client.role === "admin" ? "Admin" : "";

  return (
    <CardShell
      {...card}
      image={client.image}
      title={client.name}
      sub={[role, client.ordersCount ? plural(client.ordersCount, "commande") : "", client.phone ?? client.email]
        .filter(Boolean)
        .join(" · ")}
      pills={
        client.disabledAt || client.deletionRequestedAt ? (
          <View style={styles.pills}>
            {client.disabledAt ? <Pill label="Bloqué" tone="danger" /> : null}
            {client.deletionRequestedAt ? <Pill label="Suppression demandée" tone="danger" /> : null}
          </View>
        ) : null
      }
    >
      <ActionRow
        icon="wallet-outline"
        title="Solde"
        hint={[formatMoney(client.walletBalanceCents, "USD"), ageText(client)].filter(Boolean).join(" · ")}
      />
      <AccountRows
        account={client}
        title="Compte"
        kept={client.ordersCount > 0 ? "Ses commandes restent, sans nom ni coordonnées." : ""}
        actions={actions}
      />
      {isTeam(client) ? null : client.disabledAt ? (
        <ActionRow
          icon="lock-open-outline"
          title="Compte bloqué"
          hint={client.disabledReason || "La connexion est refusée"}
          action="Débloquer"
          disabled={actions.busy}
          onPress={() => void archive("unarchive", "Compte débloqué")}
        />
      ) : (
        <ActionRow
          icon="lock-closed-outline"
          title="Bloquer le compte"
          hint="Le client ne pourra plus se connecter"
          action="Bloquer"
          danger
          disabled={actions.busy}
          onPress={() =>
            actions.ask({
              title: "Bloquer ce client ?",
              message: `${client.name} sera déconnecté et ne pourra plus se connecter. Tu pourras le débloquer.`,
              confirmLabel: "Bloquer",
              destructive: true,
              run: () => archive("archive", "Compte bloqué"),
            })
          }
        />
      )}
    </CardShell>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 62,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  texts: { flex: 1, minWidth: 0, gap: 1 },
  name: { fontSize: 15, fontWeight: "800" },
  sub: { fontSize: 12, lineHeight: 17 },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 },
  shortcuts: { flexDirection: "row", paddingHorizontal: 14, paddingBottom: 14 },
  shortcut: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: "rgba(127,127,140,0.14)",
  },
  shortcutText: { fontSize: 13, fontWeight: "700" },
});
