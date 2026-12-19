import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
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

import { ClientCard, VendorCard } from "@/components/seller/admin/AccountCards";
import type { AdminActions, Ask, Client, Vendor } from "@/components/seller/admin/shared";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { PagedMore } from "@/components/ui/PagedMore";
import { SearchField } from "@/components/ui/SearchField";
import { api } from "@/src/api";
import { foldText } from "@/src/cities";
import { friendlyError } from "@/src/errors";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { usePaged } from "@/src/use-paged";
import { revealAnchor, useReveal } from "@/src/use-reveal";

type Tab = "vendors" | "clients";
type Filter = "all" | "kyc" | "off" | "deletion";

const NO_VENDORS: Vendor[] = [];
const NO_CLIENTS: Client[] = [];

const matches = (needle: string, ...texts: (string | null | undefined)[]) =>
  !needle || foldText(texts.filter(Boolean).join(" ")).includes(needle);

function vendorIs(vendor: Vendor, filter: Filter) {
  if (filter === "kyc") return vendor.owner?.kyc?.status === "PENDING";
  if (filter === "off") return !vendor.isActive;
  if (filter === "deletion") return Boolean(vendor.owner?.deletionRequestedAt);
  return true;
}

function clientIs(client: Client, filter: Filter) {
  if (filter === "kyc") return client.kyc?.status === "PENDING";
  if (filter === "off") return Boolean(client.disabledAt);
  if (filter === "deletion") return Boolean(client.deletionRequestedAt);
  return true;
}

/** Tous les vendeurs et clients de la plateforme. Réservé à l'owner et aux admins. */
export function VendorsAdminScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((s) => s.token);
  const openAuth = useSession((s) => s.openAuth);
  const queryClient = useQueryClient();
  const { scroll, anchor, reveal } = useReveal();
  const [tab, setTab] = useState<Tab>("vendors");
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<Ask | null>(null);

  const listQ = useQuery({
    queryKey: ["admin-vendors", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<{ vendors?: Vendor[]; clients?: Client[] }>("/api/admin/vendors"),
    retry: false,
  });
  const orgQ = useQuery({
    queryKey: ["org-members-role", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<{ myRole?: string }>("/api/org/members"),
    retry: false,
  });

  const vendors = listQ.data?.vendors ?? NO_VENDORS;
  const clients = listQ.data?.clients ?? NO_CLIENTS;
  const needle = foldText(q.trim());

  const vendorRows = useMemo(
    () =>
      vendors.filter(
        (v) =>
          vendorIs(v, filter) &&
          matches(needle, v.name, v.slug, v.owner?.name, v.owner?.email, v.owner?.phone),
      ),
    [vendors, filter, needle],
  );
  const clientRows = useMemo(
    () => clients.filter((row) => clientIs(row, filter) && matches(needle, row.name, row.email, row.phone)),
    [clients, filter, needle],
  );
  const pagedVendors = usePaged(vendorRows, `${filter}-${needle}`, 10);
  const pagedClients = usePaged(clientRows, `${filter}-${needle}`, 10);
  const paged = tab === "vendors" ? pagedVendors : pagedClients;
  const found = tab === "vendors" ? vendorRows.length : clientRows.length;

  const count = (key: Filter) =>
    tab === "vendors"
      ? vendors.filter((v) => vendorIs(v, key)).length
      : clients.filter((row) => clientIs(row, key)).length;
  const filters = (
    [
      ["all", "Tous"],
      ["kyc", "À vérifier"],
      ["off", tab === "vendors" ? "Désactivées" : "Bloqués"],
      ["deletion", "Suppression demandée"],
    ] as const
  )
    .map(([key, label]) => ({ key, label, count: count(key) }))
    // Un filtre vide n'apprend rien, sauf celui qu'on regarde.
    .filter((item) => item.key === "all" || item.key === filter || item.count > 0);

  const actions: AdminActions = {
    busy,
    canManageRoles: orgQ.data?.myRole === "owner",
    ask: setAsking,
    send: async (work, done) => {
      if (busy) return false;
      setBusy(true);
      try {
        await work();
        await queryClient.invalidateQueries({ queryKey: ["admin-vendors"] });
        showToast(done, "success");
        return true;
      } catch (cause) {
        showToast(friendlyError(cause, "Action impossible"), "error");
        return false;
      } finally {
        setBusy(false);
      }
    },
  };

  function show(next: Tab) {
    setTab(next);
    setFilter("all");
    setOpenId(null);
  }

  const card = (id: string) => ({
    open: openId === id,
    onToggle: () => setOpenId(openId === id ? null : id),
    onReveal: reveal,
    actions,
  });

  return (
    <View style={[styles.wrap, { backgroundColor: c.background }]}>
      <KeyboardAvoidingView style={styles.wrap} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView
          ref={scroll}
          style={styles.wrap}
          contentContainerStyle={{
            paddingTop: insets.top + 12,
            paddingBottom: insets.bottom + 40,
            paddingHorizontal: 16,
            gap: 12,
          }}
          keyboardShouldPersistTaps="handled"
        >
          <View ref={anchor} collapsable={false} style={revealAnchor} />
          <IconBackButton color={c.text} />
          <View>
            <Text style={[styles.title, { color: c.text }]}>Vendeurs & clients</Text>
            <Text style={[styles.lead, { color: c.textMuted }]}>
              Touche une ligne pour gérer le compte. Le live est ouvert à tous les vendeurs.
            </Text>
          </View>

          {!token ? (
            <Pressable style={[styles.wide, { backgroundColor: c.primary }]} onPress={openAuth}>
              <Text style={[styles.wideText, { color: c.primaryForeground }]}>Se connecter</Text>
            </Pressable>
          ) : listQ.isLoading ? (
            <ActivityIndicator color={c.primary} style={{ marginTop: 24 }} />
          ) : listQ.isError ? (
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
              <View style={styles.tabs}>
                {(
                  [
                    ["vendors", "Vendeurs", vendors.length],
                    ["clients", "Clients", clients.length],
                  ] as const
                ).map(([key, label, total]) => {
                  const on = tab === key;
                  return (
                    <Pressable
                      key={key}
                      onPress={() => show(key)}
                      style={[styles.tab, on && { backgroundColor: c.primary }]}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: on }}
                    >
                      <Text style={[styles.tabText, { color: on ? c.primaryForeground : c.text }]}>
                        {label} ({total})
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <SearchField
                value={q}
                onChangeText={setQ}
                placeholder={tab === "vendors" ? "Boutique, vendeur, téléphone…" : "Nom, e-mail, téléphone…"}
              />

              {filters.length > 1 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8 }}
                  keyboardShouldPersistTaps="handled"
                >
                  {filters.map((item) => {
                    const on = filter === item.key;
                    return (
                      <Pressable
                        key={item.key}
                        onPress={() => setFilter(item.key)}
                        style={[styles.chip, on && { borderColor: c.primary }]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                      >
                        <Text style={[styles.chipText, { color: on ? c.text : c.textMuted }]}>
                          {item.label} ({item.count})
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}

              <View style={{ gap: 8 }}>
                {tab === "vendors"
                  ? pagedVendors.visible.map((v) => <VendorCard key={v.id} vendor={v} {...card(v.id)} />)
                  : pagedClients.visible.map((row) => <ClientCard key={row.id} client={row} {...card(row.id)} />)}
              </View>
              {found === 0 ? (
                <Text style={[styles.empty, { color: c.textMuted }]}>
                  {needle || filter !== "all"
                    ? "Aucun résultat"
                    : tab === "vendors"
                      ? "Aucun vendeur pour le moment"
                      : "Aucun client pour le moment"}
                </Text>
              ) : null}
              <PagedMore hasMore={paged.hasMore} remaining={paged.remaining} onMore={paged.more} />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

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
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  title: { fontSize: 26, fontWeight: "800" },
  lead: { fontSize: 13, lineHeight: 18, marginTop: 4 },
  tabs: {
    flexDirection: "row",
    gap: 4,
    padding: 4,
    borderRadius: 14,
    backgroundColor: "rgba(127,127,140,0.14)",
  },
  tab: { flex: 1, minHeight: 42, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  tabText: { fontSize: 14, fontWeight: "800" },
  chip: {
    minHeight: 38,
    justifyContent: "center",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "transparent",
    paddingHorizontal: 12,
    backgroundColor: "rgba(127,127,140,0.14)",
  },
  chipText: { fontSize: 13, fontWeight: "700" },
  wide: { minHeight: 48, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  soft: { backgroundColor: "rgba(127,127,140,0.14)" },
  wideText: { fontSize: 14, fontWeight: "800" },
  empty: { textAlign: "center", paddingVertical: 28, fontSize: 14 },
});
