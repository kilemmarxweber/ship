/**
 * Portefeuille d'un partenaire de livraison : solde de la société, gains des
 * courses, résultats de chaque livreur et mouvements. Le responsable
 * principal retire vers Mobile Money ; un gestionnaire consulte.
 */
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useState, type ComponentProps } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DateFilter } from "@/components/deliveries/DateFilter";
import { Tabs } from "@/components/deliveries/Tabs";
import {
  Card,
  Chips,
  EmptyState,
  ErrorState,
  Loading,
  SectionTitle,
  StatGrid,
  TONES,
} from "@/components/shop-users/ui";
import { Face } from "@/components/ui/Face";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { PagedMore } from "@/components/ui/PagedMore";
import { CompanyWithdrawSheet } from "@/components/wallet/CompanyWithdrawSheet";
import { api } from "@/src/api";
import {
  moneyText,
  useCompanyEntries,
  useCompanyPerformance,
  useCompanyWallet,
  useMyCompanies,
  type CompanyEntry,
  type CourierResult,
} from "@/src/company-wallet";
import { ALL_DAYS, dayFilterText, type DayFilter } from "@/src/day-filter";
import { formatDayTime } from "@/src/deliveries";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { useSession } from "@/src/session";
import { plural, screenHref } from "@/src/shop-users";
import { useTabBarMetrics } from "@/src/tab-bar-metrics";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";
import { parseWalletCurrency, providerLabel, walletCents, type WalletBalances } from "@/src/wallet";

type Tab = "results" | "entries";

const TABS = [
  { key: "results", label: "Gains et livreurs" },
  { key: "entries", label: "Mouvements" },
] as const satisfies readonly { key: Tab; label: string }[];

/** `tab` : affiché comme onglet (pas de retour, place pour la barre). */
export function CompanyWalletScreen({ tab }: { tab?: boolean }) {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const metrics = useTabBarMetrics();
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState("");
  const [view, setView] = useState<Tab>("results");
  const [day, setDay] = useState<DayFilter>(ALL_DAYS);
  const [withdrawing, setWithdrawing] = useState(false);
  const [pulling, setPulling] = useState(false);

  const companies = useMyCompanies();
  const list = companies.data?.items ?? [];
  const companyId = list.some((row) => row.id === picked) ? picked : (list[0]?.id ?? "");
  const wallet = useCompanyWallet(companyId);

  async function refresh() {
    setPulling(true);
    try {
      await Promise.all(
        ["company-wallet", "company-performance", "company-entries", "partners-mine"].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      );
    } finally {
      setPulling(false);
    }
  }

  const data = wallet.data;
  const [main, ...others] = data?.balances ?? [];
  const drawable = (data?.balances ?? []).filter((row) => row.cents > 0);

  return (
    <>
      <ScrollView
        style={{ flex: 1, backgroundColor: c.background }}
        contentContainerStyle={{
          paddingTop: insets.top + 12,
          paddingBottom: insets.bottom + (tab ? metrics.barBody : 0) + 32,
          paddingHorizontal: 16,
          gap: 12,
        }}
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={() => void refresh()}
            tintColor={c.primary}
            colors={[c.primary]}
          />
        }
      >
        {tab ? null : <IconBackButton color={c.text} />}
        <Text style={[styles.title, { color: c.text }]}>Portefeuille</Text>
        {list.length > 1 ? (
          <Chips
            options={list.map((row) => ({ key: row.id, label: row.name }))}
            value={companyId}
            onChange={setPicked}
          />
        ) : null}

        {companies.isLoading || (companyId && wallet.isLoading) ? (
          <Loading />
        ) : companies.isError || wallet.isError ? (
          <ErrorState
            message={friendlyError(companies.error ?? wallet.error)}
            onRetry={() => void refresh()}
          />
        ) : !data ? (
          <EmptyState icon="business" title="Aucune société" body="Ce compte ne gère aucun partenaire de livraison." />
        ) : (
          <>
            <Card style={styles.balance}>
              <Text style={[styles.label, { color: c.textMuted }]}>{data.company.name}</Text>
              <Text style={[styles.amount, { color: c.text }]}>
                {formatMoney(main?.cents ?? 0, main?.currency)}
              </Text>
              {others.map((row) => (
                <Text key={row.currency} style={[styles.other, { color: c.text }]}>
                  {formatMoney(row.cents, row.currency)}
                </Text>
              ))}
              <Text style={[styles.note, { color: c.textMuted }]}>
                {data.pending.length
                  ? `À venir : ${moneyText(data.pending)}, versés quand les clients confirment la réception.`
                  : "Chaque course est versée ici quand le client confirme la réception."}
              </Text>
              {data.canWithdraw ? (
                <Pressable
                  disabled={!drawable.length}
                  onPress={() => setWithdrawing(true)}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !drawable.length }}
                  style={({ pressed }) => [
                    styles.withdraw,
                    { backgroundColor: c.primary, opacity: !drawable.length ? 0.45 : pressed ? 0.85 : 1 },
                  ]}
                >
                  <Ionicons name="arrow-up" size={18} color={c.primaryForeground} />
                  <Text style={[styles.withdrawText, { color: c.primaryForeground }]}>
                    Retirer vers Mobile Money
                  </Text>
                </Pressable>
              ) : (
                <Text style={[styles.note, { color: c.textMuted }]}>
                  Seul le responsable principal peut retirer l’argent.
                </Text>
              )}
            </Card>

            <PersonalLeftover />

            <Tabs options={TABS} value={view} onChange={setView} />
            {view === "results" ? (
              <>
                <DateFilter value={day} onChange={setDay} />
                <Results companyId={companyId} day={day} />
              </>
            ) : (
              <Entries companyId={companyId} />
            )}
          </>
        )}
      </ScrollView>
      {data && withdrawing ? (
        <CompanyWithdrawSheet
          wallet={data}
          balances={drawable}
          onClose={() => setWithdrawing(false)}
          onDone={() => {
            setWithdrawing(false);
            void refresh();
          }}
        />
      ) : null}
    </>
  );
}

/** Argent déjà sur le compte personnel avant : il reste retirable. */
function PersonalLeftover() {
  const c = useColors();
  const token = useSession((state) => state.token);
  const wallet = useQuery({
    queryKey: ["wallet", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<{ wallet?: WalletBalances; displayCurrency?: string }>("/api/wallet"),
  });
  const currency = parseWalletCurrency(wallet.data?.displayCurrency ?? wallet.data?.wallet?.currency);
  const cents = walletCents(wallet.data?.wallet, currency);
  if (cents <= 0) return null;
  return (
    <Pressable
      onPress={() => router.push("/wallet?mine=1&mode=withdraw" as Href)}
      accessibilityRole="button"
      style={[styles.leftover, { borderColor: HAIRLINE }]}
    >
      <Ionicons name="person-circle" size={20} color={c.textMuted} />
      <Text style={[styles.leftoverText, { color: c.text }]}>
        {formatMoney(cents, currency)} sur votre ancien solde personnel
      </Text>
      <Text style={[styles.leftoverLink, { color: c.primary }]}>Retirer</Text>
    </Pressable>
  );
}

function Results({ companyId, day }: { companyId: string; day: DayFilter }) {
  const c = useColors();
  const query = useCompanyPerformance(companyId, day);
  if (query.isLoading) return <Loading />;
  if (!query.data) {
    return <ErrorState message={friendlyError(query.error)} onRetry={() => void query.refetch()} />;
  }
  const { gains, activity, couriers } = query.data;
  const when = dayFilterText(day);
  const top = Math.max(1, ...couriers.map((row) => row.delivered));
  return (
    <View style={[styles.results, query.isPlaceholderData && styles.stale]}>
      <Card>
        <Text style={[styles.label, { color: c.textMuted }]}>{`Gains des courses${when ? ` ${when}` : ""}`}</Text>
        <Text style={[styles.gains, { color: TONES.green.fg }]}>{moneyText(gains)}</Text>
      </Card>
      <StatGrid
        items={[
          { label: "Livrées", value: activity.completed },
          { label: "En cours", value: activity.ongoing },
          { label: "Réussite", value: activity.successRate === null ? "—" : `${activity.successRate} %` },
          { label: "Temps moyen", value: activity.avgDeliveryMin === null ? "—" : minutes(activity.avgDeliveryMin) },
        ]}
      />
      <SectionTitle label="Vos livreurs" />
      {couriers.length === 0 ? (
        <EmptyState icon="people" title="Aucun livreur pour l’instant" />
      ) : (
        couriers.map((row) => (
          <CourierResultRow
            key={row.id}
            row={row}
            top={top}
            onPress={() => router.push(screenHref("/partner/courier", { partner: companyId, id: row.id }))}
          />
        ))
      )}
    </View>
  );
}

function minutes(value: number) {
  if (value < 60) return `${value} min`;
  const rest = value % 60;
  return `${Math.floor(value / 60)} h${rest ? ` ${String(rest).padStart(2, "0")}` : ""}`;
}

/** Un livreur : ses courses livrées (barre), sa réussite et ce qu'il rapporte. */
function CourierResultRow({ row, top, onPress }: { row: CourierResult; top: number; onPress: () => void }) {
  const c = useColors();
  const facts = [
    plural(row.delivered, "livrée", "livrées"),
    row.ongoing ? `${row.ongoing} en cours` : "",
    row.failed ? plural(row.failed, "échec", "échecs") : "",
    row.successRate === null ? "" : `${row.successRate} % de réussite`,
  ].filter(Boolean);
  return (
    <Card onPress={onPress} style={styles.courier}>
      <Face uri={row.image} name={row.name} size={42} />
      <View style={styles.flex}>
        <View style={styles.line}>
          <Text style={[styles.name, { color: c.text }]}>{row.name}</Text>
          <Text style={[styles.courierGain, { color: row.gains.length ? TONES.green.fg : c.textMuted }]}>
            {moneyText(row.gains)}
          </Text>
        </View>
        <Text style={[styles.sub, { color: c.textMuted }]}>{facts.join(" · ")}</Text>
        <View style={styles.track}>
          <View
            style={[styles.fill, { backgroundColor: c.primary, width: `${Math.round((row.delivered / top) * 100)}%` }]}
          />
        </View>
      </View>
    </Card>
  );
}

function Entries({ companyId }: { companyId: string }) {
  const c = useColors();
  const query = useCompanyEntries(companyId, true);
  if (query.isLoading) return <Loading />;
  if (query.isError && !query.data) {
    return <ErrorState message={friendlyError(query.error)} onRetry={() => void query.refetch()} />;
  }
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const total = query.data?.pages[0]?.total ?? 0;
  if (!items.length) {
    return (
      <EmptyState
        icon="receipt"
        title="Aucun mouvement"
        body="Les courses payées et vos retraits apparaîtront ici."
      />
    );
  }
  return (
    <>
      <Card style={styles.entries}>
        {items.map((item, index) => (
          <View
            key={item.id}
            style={[styles.entry, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: HAIRLINE }]}
          >
            <EntryIcon item={item} />
            <View style={styles.flex}>
              <Text style={[styles.name, { color: c.text }]}>{entryTitle(item)}</Text>
              <Text style={[styles.sub, { color: c.textMuted }]}>{entryFacts(item)}</Text>
            </View>
            <Text style={[styles.entryAmount, { color: item.amountCents > 0 ? TONES.green.fg : c.text }]}>
              {item.amountCents > 0 ? "+" : "−"}
              {formatMoney(Math.abs(item.amountCents), item.currency)}
            </Text>
          </View>
        ))}
      </Card>
      {query.isFetchingNextPage ? (
        <Loading />
      ) : (
        <PagedMore
          hasMore={Boolean(query.hasNextPage)}
          remaining={total - items.length}
          onMore={() => void query.fetchNextPage()}
        />
      )}
    </>
  );
}

const ENTRY_ICON: Record<
  CompanyEntry["kind"],
  { icon: ComponentProps<typeof Ionicons>["name"]; tone: keyof typeof TONES }
> = {
  DELIVERY: { icon: "bicycle", tone: "green" },
  DELIVERY_REVERSAL: { icon: "return-down-back", tone: "red" },
  WITHDRAWAL: { icon: "arrow-up", tone: "orange" },
  WITHDRAWAL_REVERSAL: { icon: "refresh", tone: "blue" },
  LOSS_CHARGE: { icon: "alert-circle", tone: "red" },
};

function EntryIcon({ item }: { item: CompanyEntry }) {
  const { icon, tone } = ENTRY_ICON[item.kind];
  return (
    <View style={[styles.entryIcon, { backgroundColor: TONES[tone].bg }]}>
      <Ionicons name={icon} size={17} color={TONES[tone].fg} />
    </View>
  );
}

function entryTitle(item: CompanyEntry) {
  switch (item.kind) {
    case "DELIVERY":
      return item.shop ? `Course pour ${item.shop}` : "Course livrée";
    case "DELIVERY_REVERSAL":
      return "Transport rendu au client";
    case "WITHDRAWAL":
      return `Retrait ${providerLabel(item.withdrawal?.provider ?? "")}`.trim();
    case "WITHDRAWAL_REVERSAL":
      return "Retrait refusé, argent remis";
    case "LOSS_CHARGE":
      return "Colis perdu ou abîmé";
  }
}

function entryFacts(item: CompanyEntry) {
  const status = item.withdrawal?.status;
  const sent =
    item.kind === "WITHDRAWAL" && item.withdrawal
      ? [
          item.withdrawal.phone,
          status === "PENDING" ? "en cours" : status === "FAILED" ? "refusé" : "envoyé",
          item.withdrawal.feeCents ? `frais ${formatMoney(item.withdrawal.feeCents, item.currency)}` : "",
        ]
      : [item.courier, item.commune];
  return [...sent, formatDayTime(item.createdAt)].filter(Boolean).join(" · ");
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: "800", letterSpacing: -0.4 },
  balance: { gap: 8, padding: 18 },
  label: { fontSize: 13, lineHeight: 18, fontWeight: "700" },
  amount: { fontSize: 34, lineHeight: 42, fontWeight: "800", letterSpacing: -0.6 },
  other: { fontSize: 18, lineHeight: 24, fontWeight: "800" },
  note: { fontSize: 13, lineHeight: 18, fontWeight: "500" },
  withdraw: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 14,
    minHeight: 50,
    marginTop: 4,
  },
  withdrawText: { fontSize: 15, lineHeight: 20, fontWeight: "800" },
  leftover: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  leftoverText: { flex: 1, fontSize: 13, lineHeight: 18, fontWeight: "600" },
  leftoverLink: { fontSize: 14, lineHeight: 19, fontWeight: "800" },
  results: { gap: 12 },
  stale: { opacity: 0.55 },
  gains: { fontSize: 24, lineHeight: 31, fontWeight: "800" },
  courier: { flexDirection: "row", alignItems: "center", gap: 12 },
  line: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  name: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: "800" },
  courierGain: { fontSize: 14, lineHeight: 20, fontWeight: "800" },
  sub: { fontSize: 12, lineHeight: 17, fontWeight: "500" },
  track: { height: 5, borderRadius: 3, marginTop: 8, backgroundColor: "rgba(127,127,140,0.18)", overflow: "hidden" },
  fill: { height: 5, borderRadius: 3 },
  entries: { gap: 0, paddingVertical: 2 },
  entry: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  entryIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  entryAmount: { fontSize: 15, lineHeight: 20, fontWeight: "800" },
});
