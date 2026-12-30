import { Ionicons } from "@expo/vector-icons";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ExportBar } from "@/components/reports/ExportBar";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { PagedMore } from "@/components/ui/PagedMore";
import { api } from "@/src/api";
import { formatMoney } from "@/src/format";
import { useSession } from "@/src/session";
import { statusWord } from "@/src/status-words";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";
import { usePaged } from "@/src/use-paged";
import { providerLabel } from "@/src/wallet";

type Tab = "operations" | "movements";

type Operation = {
  id: string;
  label: string;
  status: string;
  amountCents: number;
  currency: string;
  provider: string;
  reference: string | null;
  createdAt: string;
  outgoing: boolean;
  userName: string;
};

type Movement = {
  id: string;
  kind: string;
  status: string;
  amountCents: number;
  currency: string;
  provider: string;
  providerReference: string | null;
  createdAt: string;
  evidenceNote: string | null;
  payer: { name: string };
  beneficiary: { name: string } | null;
  audits: { id: string; action: string; actorType: string; createdAt: string }[];
};

type MovementsPayload = {
  movements?: Movement[];
  stats?: { waiting: number; postedToday: number; expired: number; deadOutbox: number };
};

const TABS: [Tab, string][] = [
  ["operations", "Toutes les opérations"],
  ["movements", "Mobile Money"],
];

const GROUPS: [string, string][] = [
  ["", "Tout"],
  ["purchases", "Achats"],
  ["sales", "Ventes"],
  ["refunds", "Remboursements"],
  ["deposits", "Recharges"],
  ["withdrawals", "Retraits"],
  ["transfers", "Transferts"],
  ["fees", "Services"],
];

const STATUSES: [string, string][] = [
  ["", "Tous"],
  ["AWAITING_FUNDS", "En attente"],
  ["POSTED", "Confirmés"],
  ["EXPIRED", "Expirés"],
  ["REJECTED", "Refusés"],
  ["FAILED", "Échoués"],
];

const KINDS: Record<string, string> = {
  DEPOSIT: "Recharge",
  P2P_MM: "Envoi vers Mobile Money",
  P2P_BALANCE: "Envoi entre comptes",
};

function movementStatus(code: string) {
  return code === "AWAITING_FUNDS" || code === "CREATED" ? "En attente" : statusWord("wallet", code);
}

function when(iso: string) {
  return new Date(iso).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function PaymentsAdminScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const [tab, setTab] = useState<Tab>("operations");
  const [group, setGroup] = useState("");
  const [status, setStatus] = useState("");
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(text.trim()), 350);
    return () => clearTimeout(timer);
  }, [text]);

  const operations = useQuery({
    queryKey: ["admin-operations", token ?? "guest", group, search],
    enabled: Boolean(token) && tab === "operations",
    queryFn: () =>
      api<{ operations?: Operation[] }>(
        `/api/admin/ledger?view=operations&group=${group}&q=${encodeURIComponent(search)}`,
      ),
    placeholderData: keepPreviousData,
    retry: false,
  });

  const movements = useQuery({
    queryKey: ["admin-movements", token ?? "guest", status, search],
    enabled: Boolean(token) && tab === "movements",
    queryFn: () =>
      api<MovementsPayload>(`/api/admin/ledger?status=${status}&q=${encodeURIComponent(search)}`),
    placeholderData: keepPreviousData,
    retry: false,
  });

  const active = tab === "operations" ? operations : movements;
  const operationRows = operations.data?.operations ?? [];
  const movementRows = movements.data?.movements ?? [];
  const operationPage = usePaged(operationRows, `${group}-${search}`, 20);
  const movementPage = usePaged(movementRows, `${status}-${search}`, 20);
  /** Un site pas encore mis à jour répond sans la liste des opérations. */
  const serverTooOld = Boolean(operations.data) && !operations.data?.operations;
  const stats = movements.data?.stats;

  const chips = tab === "operations" ? GROUPS : STATUSES;
  const chosen = tab === "operations" ? group : status;
  const choose = tab === "operations" ? setGroup : setStatus;

  return (
    <ScrollView
      style={[styles.wrap, { backgroundColor: c.background }]}
      contentContainerStyle={{
        paddingTop: insets.top + 12,
        paddingBottom: insets.bottom + 32,
        paddingHorizontal: 16,
        gap: 12,
      }}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={active.isRefetching}
          onRefresh={() => void active.refetch()}
          tintColor={c.primary}
        />
      }
    >
      <IconBackButton color={c.text} />
      <View>
        <Text style={[styles.title, { color: c.text }]}>Paiements</Text>
        <Text style={[styles.lead, { color: c.textMuted }]}>
          Tout l’argent qui circule sur Kwetu Shop
        </Text>
      </View>

      {!token ? (
        <Pressable style={[styles.primary, { backgroundColor: c.primary }]} onPress={openAuth}>
          <Text style={[styles.primaryText, { color: c.primaryForeground }]}>Se connecter</Text>
        </Pressable>
      ) : (
        <>
          <View style={styles.tabs}>
            {TABS.map(([key, label]) => {
              const on = tab === key;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  onPress={() => setTab(key)}
                  style={[
                    styles.tab,
                    { backgroundColor: on ? c.primary : c.card, borderColor: HAIRLINE },
                  ]}
                >
                  <Text style={[styles.tabText, { color: on ? c.primaryForeground : c.text }]}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={[styles.search, { backgroundColor: c.fieldBg, borderColor: c.fieldBorder }]}>
            <Ionicons name="search" size={16} color={c.textMuted} />
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Nom ou référence"
              placeholderTextColor={c.textMuted}
              accessibilityLabel="Chercher un paiement"
              autoCorrect={false}
              style={[styles.input, { color: c.text }]}
            />
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {chips.map(([key, label]) => {
              const on = chosen === key;
              return (
                <Pressable
                  key={key || "all"}
                  accessibilityState={{ selected: on }}
                  onPress={() => choose(key)}
                  style={[styles.chip, { borderColor: on ? c.primary : c.fieldBorder }]}
                >
                  <Text style={[styles.chipText, { color: on ? c.primary : c.text }]}>{label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {tab === "operations" ? (
            <ExportBar report="payments" query={`period=all&group=${group}&q=${encodeURIComponent(search)}`} />
          ) : null}

          {tab === "movements" && stats ? (
            <View style={styles.grid}>
              {(
                [
                  ["En attente", stats.waiting],
                  ["Confirmés aujourd’hui", stats.postedToday],
                  ["Expirés", stats.expired],
                  ["Messages non partis", stats.deadOutbox],
                ] as const
              ).map(([label, value]) => (
                <View key={label} style={[styles.stat, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
                  <Text style={[styles.statValue, { color: c.text }]}>{value}</Text>
                  <Text style={[styles.meta, { color: c.textMuted }]}>{label}</Text>
                </View>
              ))}
            </View>
          ) : null}

          {active.isLoading ? (
            <ActivityIndicator color={c.primary} />
          ) : active.isError ? (
            <View style={styles.empty}>
              <Text style={[styles.emptyText, { color: c.textMuted }]}>
                Chargement impossible. Vérifiez la connexion et que ce compte est de l’équipe Kwetu Shop.
              </Text>
              <Pressable onPress={() => void active.refetch()}>
                <Text style={[styles.retry, { color: c.primary }]}>Réessayer</Text>
              </Pressable>
            </View>
          ) : tab === "operations" && serverTooOld ? (
            <Text style={[styles.emptyText, styles.empty, { color: c.textMuted }]}>
              Le site doit être mis à jour pour afficher toutes les opérations. L’onglet Mobile Money
              fonctionne déjà.
            </Text>
          ) : (tab === "operations" ? operationRows : movementRows).length === 0 ? (
            <Text style={[styles.emptyText, styles.empty, { color: c.textMuted }]}>
              {search || chosen ? "Aucun paiement ne correspond." : "Aucun paiement pour le moment."}
            </Text>
          ) : tab === "operations" ? (
            <>
              {operationPage.visible.map((row) => (
                <View key={row.id} style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
                  <View style={styles.line}>
                    <Text style={[styles.label, { color: c.text }]}>{row.label}</Text>
                    <Text
                      style={[
                        styles.amount,
                        {
                          color:
                            row.status !== "SUCCESS" ? c.textMuted : row.outgoing ? c.text : c.emerald,
                        },
                      ]}
                    >
                      {row.outgoing ? "−" : "+"}
                      {formatMoney(Math.abs(row.amountCents), row.currency)}
                    </Text>
                  </View>
                  <Text style={[styles.meta, { color: c.textMuted }]}>
                    {row.userName} · {providerLabel(row.provider)}
                  </Text>
                  <Text style={[styles.meta, { color: c.textMuted }]}>
                    {when(row.createdAt)}
                    {row.status !== "SUCCESS" ? ` · ${statusWord("wallet", row.status)}` : ""}
                  </Text>
                  {row.reference ? (
                    <Text style={[styles.meta, { color: c.textMuted }]} selectable numberOfLines={1}>
                      {row.reference}
                    </Text>
                  ) : null}
                </View>
              ))}
              <PagedMore
                hasMore={operationPage.hasMore}
                remaining={operationPage.remaining}
                onMore={operationPage.more}
              />
            </>
          ) : (
            <>
              {movementPage.visible.map((row) => (
                <Pressable
                  key={row.id}
                  onPress={() => setOpen(open === row.id ? null : row.id)}
                  accessibilityState={{ expanded: open === row.id }}
                  style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}
                >
                  <View style={styles.line}>
                    <Text style={[styles.label, { color: c.text }]}>{KINDS[row.kind] ?? "Mouvement"}</Text>
                    <Text
                      style={[styles.amount, { color: row.status === "POSTED" ? c.text : c.textMuted }]}
                    >
                      {formatMoney(row.amountCents, row.currency)}
                    </Text>
                  </View>
                  <Text style={[styles.meta, { color: c.textMuted }]}>
                    {row.payer.name}
                    {row.beneficiary && row.beneficiary.name !== row.payer.name
                      ? ` → ${row.beneficiary.name}`
                      : ""}{" "}
                    · {providerLabel(row.provider)}
                  </Text>
                  <Text style={[styles.meta, { color: c.textMuted }]}>
                    {when(row.createdAt)} · {movementStatus(row.status)}
                  </Text>
                  {open === row.id ? (
                    <View style={[styles.detail, { borderTopColor: HAIRLINE }]}>
                      <Text style={[styles.meta, { color: c.textMuted }]} selectable>
                        Référence : {row.providerReference ?? "aucune"}
                      </Text>
                      {row.evidenceNote ? (
                        <Text style={[styles.meta, { color: c.textMuted }]}>{row.evidenceNote}</Text>
                      ) : null}
                      {row.audits.map((audit) => (
                        <Text key={audit.id} style={[styles.meta, { color: c.textMuted }]}>
                          {when(audit.createdAt)} · {audit.actorType} {audit.action}
                        </Text>
                      ))}
                    </View>
                  ) : null}
                </Pressable>
              ))}
              <PagedMore
                hasMore={movementPage.hasMore}
                remaining={movementPage.remaining}
                onMore={movementPage.more}
              />
            </>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  title: { fontSize: 24, fontWeight: "800" },
  lead: { fontSize: 12, marginTop: 4 },
  tabs: { flexDirection: "row", gap: 8 },
  tab: { flex: 1, alignItems: "center", paddingVertical: 11, borderRadius: 12, borderWidth: 1 },
  tabText: { fontSize: 13, fontWeight: "700", textAlign: "center" },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
  },
  input: { flex: 1, minHeight: 44, fontSize: 14 },
  chips: { gap: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  chipText: { fontSize: 13, fontWeight: "700" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  stat: { width: "48%", flexGrow: 1, borderRadius: 16, borderWidth: 1, padding: 12, gap: 2 },
  statValue: { fontSize: 18, fontWeight: "800" },
  card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 4 },
  line: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10 },
  label: { flex: 1, fontSize: 14, fontWeight: "800" },
  amount: { fontSize: 15, fontWeight: "800" },
  meta: { fontSize: 12 },
  detail: { borderTopWidth: 1, marginTop: 6, paddingTop: 8, gap: 4 },
  empty: { alignItems: "center", paddingVertical: 24, gap: 10 },
  emptyText: { textAlign: "center" },
  retry: { fontWeight: "800" },
  primary: { borderRadius: 16, paddingVertical: 14, alignItems: "center" },
  primaryText: { fontWeight: "800" },
});
