import { IconBackButton } from "@/components/ui/IconBackButton";
import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Pager } from "@/components/ui/Pager";
import { SearchField } from "@/components/ui/SearchField";
import { ShipButton } from "@/components/ui/ShipButton";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { useSession } from "@/src/session";
import { delayText, MODE_LABEL } from "@/src/shipments";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import {
  saveTransport,
  transportKey,
  useTransportAdmin,
  type DestinationPartner,
  type Provider,
  type Rate,
  type TransportData,
  type TransportRoute,
} from "@/src/transport-admin";
import { useColors } from "@/src/use-colors";

import { DefaultPrice, PartnerSheet, ProviderSheet, RateSheet, RouteSheet, type Save } from "./TransportSheets";

type Tab = "routes" | "providers" | "partners" | "defaults";
const TABS: { key: Tab; label: string }[] = [
  { key: "routes", label: "Routes" },
  { key: "providers", label: "Transporteurs" },
  { key: "partners", label: "Partenaires" },
  { key: "defaults", label: "Tarifs généraux" },
];

type Open =
  | { what: "route" }
  | { what: "rate"; route: TransportRoute; rate: Rate | null }
  | { what: "provider"; provider: Provider | null }
  | { what: "partner"; partner: DestinationPartner | null };

const KIND_LABEL = { REGIONAL: "Régionale", INTERCITY: "Interurbaine", INTERNATIONAL: "Internationale" } as const;

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return Math.round(12_742 * Math.asin(Math.sqrt(h)));
}

/** Équipe Kuetu Shop : routes entre villes et pays, tarifs, transporteurs, partenaires à l'arrivée. */
export function TransportAdminScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((state) => state.token);
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("routes");
  const [search, setSearch] = useState("");
  /** Recherche envoyée au serveur, après une courte pause de frappe. */
  const [query, setQuery] = useState("");
  const [routesPage, setRoutesPage] = useState(1);
  const [partnersPage, setPartnersPage] = useState(1);
  const [providersPage, setProvidersPage] = useState(1);
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim());
      setRoutesPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);
  const q = useTransportAdmin({ routesPage, partnersPage, search: query });
  const [open, setOpen] = useState<Open | null>(null);
  const [busy, setBusy] = useState(false);

  const save: Save = async (method, body, done) => {
    setBusy(true);
    try {
      await saveTransport(method, body);
      showToast(done, "success");
      await queryClient.invalidateQueries({ queryKey: transportKey(token) });
      return null;
    } catch (error) {
      return friendlyError(error, "Échec de l’enregistrement");
    } finally {
      setBusy(false);
    }
  };
  /** Bouton direct, sans fenêtre : la raison d'un refus s'affiche en notification. */
  const apply: Save = async (...args) => {
    const refused = await save(...args);
    if (refused) showToast(refused, "error");
    return refused;
  };
  const close = () => setOpen(null);
  const data = q.data;

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32, paddingHorizontal: 16, gap: 14 }}
        keyboardShouldPersistTaps="handled"
      >
        <IconBackButton color={c.text} />
        <View style={styles.headRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: c.text }]}>Transport</Text>
            <Text style={[styles.lead, { color: c.textMuted }]}>Routes entre villes et pays, tarifs, partenaires</Text>
          </View>
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push("/shops/admin/shipments" as Href)}
            style={[styles.linkBtn, { borderColor: HAIRLINE }]}
          >
            <Ionicons name="stats-chart-outline" size={16} color={c.primary} />
            <Text style={{ color: c.primary, fontWeight: "800", fontSize: 12 }}>Expéditions</Text>
          </Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {TABS.map((item) => {
            const on = tab === item.key;
            return (
              <Pressable
                key={item.key}
                accessibilityRole="tab"
                aria-selected={on}
                onPress={() => setTab(item.key)}
                style={[styles.tab, { borderColor: on ? c.primary : HAIRLINE }, on && { backgroundColor: `${c.primary}1F` }]}
              >
                <Text style={{ color: on ? c.primary : c.textMuted, fontSize: 13, fontWeight: "800" }}>{item.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {q.isError ? (
          <View style={{ gap: 10 }}>
            <Text style={{ color: c.text, fontSize: 14 }}>{friendlyError(q.error, "Les routes n’ont pas pu être chargées.")}</Text>
            <ShipButton label="Réessayer" variant="ghost" onPress={() => void q.refetch()} />
          </View>
        ) : !data ? (
          <ActivityIndicator color={c.primary} style={{ marginTop: 24 }} />
        ) : tab === "routes" ? (
          <Routes
            data={data}
            busy={busy || q.isPlaceholderData}
            apply={apply}
            onOpen={setOpen}
            search={search}
            onSearch={setSearch}
            onPage={setRoutesPage}
          />
        ) : tab === "providers" ? (
          <Providers data={data} busy={busy} apply={apply} onOpen={setOpen} page={providersPage} onPage={setProvidersPage} />
        ) : tab === "partners" ? (
          <Partners data={data} busy={busy || q.isPlaceholderData} apply={apply} onOpen={setOpen} onPage={setPartnersPage} />
        ) : (
          <View style={{ gap: 10 }}>
            <Text style={[styles.small, { color: c.textMuted }]}>
              Prix proposé quand on ajoute un moyen à une route du pays. Le changer ne modifie aucune route existante.
              Entre deux pays, rien n’est proposé : le prix est fixé route par route, ou sur devis.
            </Text>
            {data.defaults.map((value) => (
              <DefaultPrice key={`${value.mode}-${value.pricePerKgCents}-${value.currency}`} value={value} busy={busy} save={apply} />
            ))}
          </View>
        )}
      </ScrollView>

      {data && open?.what === "route" ? <RouteSheet defaults={data.defaults} onClose={close} save={save} /> : null}
      {data && open?.what === "rate" ? (
        <RateSheet
          route={open.route}
          rate={open.rate}
          providers={data.providers}
          defaults={data.defaults}
          onClose={close}
          save={save}
        />
      ) : null}
      {open?.what === "provider" ? <ProviderSheet provider={open.provider} onClose={close} save={save} /> : null}
      {data && open?.what === "partner" ? (
        <PartnerSheet partner={open.partner} companies={data.companies} onClose={close} save={save} />
      ) : null}
    </View>
  );
}

type ListProps = {
  data: TransportData;
  busy: boolean;
  apply: Save;
  onOpen: (open: Open) => void;
  onPage: (page: number) => void;
};

const pagesOf = (total: number, size: number) => Math.max(1, Math.ceil(total / size));

/** Désactiver retire une offre aux clients : on demande avant. */
const confirmOff = (title: string) =>
  askConfirm({ title, message: "Plus proposé aux nouveaux colis. Tu pourras le réactiver.", confirmLabel: "Désactiver" });

function Routes({
  data,
  busy,
  apply,
  onOpen,
  onPage,
  search,
  onSearch,
}: ListProps & { search: string; onSearch: (text: string) => void }) {
  const c = useColors();
  const routes = data.routes;
  return (
    <View style={{ gap: 10 }}>
      <ShipButton label="Nouvelle route" icon="add" onPress={() => onOpen({ what: "route" })} />
      {data.routesCount > 6 ? (
        <SearchField value={search} onChangeText={onSearch} placeholder="Chercher une ville" />
      ) : null}
      {routes.length === 0 ? (
        <Empty>
          {data.routesCount === 0
            ? "Aucune route : pour l’instant, les colis ne partent pas vers une autre ville."
            : "Aucune route pour cette ville."}
        </Empty>
      ) : null}
      {routes.map((route) => (
        <RouteCard key={route.id} route={route} providers={data.providers} busy={busy} apply={apply} onOpen={onOpen} />
      ))}
      <Pager page={data.routesPage} pages={pagesOf(data.routesTotal, data.pageSize)} busy={busy} onPage={onPage} />
      <Text style={[styles.small, { color: c.textMuted }]}>
        Sans route active, rien n’est proposé ni facturé entre deux villes : les clients voient un refus.
      </Text>
    </View>
  );
}

/** Pourquoi ce tarif ne s'applique pas aujourd'hui, ou null s'il s'applique. */
function rateState(rate: Rate) {
  if (!rate.isActive) return "désactivé";
  const today = new Date().toISOString().slice(0, 10);
  if (rate.validFrom && rate.validFrom > today) return `à partir du ${rate.validFrom}`;
  if (rate.validTo && rate.validTo < today) return "expiré";
  return null;
}

function RouteCard({
  route,
  providers,
  busy,
  apply,
  onOpen,
}: {
  route: TransportRoute;
  providers: Provider[];
  busy: boolean;
  apply: Save;
  onOpen: (open: Open) => void;
}) {
  const c = useColors();
  const { fromCity, toCity, kind } = route;
  const closed = [fromCity, toCity].find((city) => !city.isActive);
  const otherKind = kind === "REGIONAL" ? "INTERCITY" : "REGIONAL";
  return (
    <Card>
      <View style={{ opacity: route.isActive ? 1 : 0.6, gap: 2 }}>
        <Text style={[styles.rowTitle, { color: c.text }]}>{`${fromCity.name} → ${toCity.name}`}</Text>
        <Text style={[styles.small, { color: c.textMuted }]}>
          {[
            KIND_LABEL[kind],
            `${km(fromCity, toCity).toLocaleString("fr-FR")} km`,
            route.isActive ? null : "désactivée",
            closed ? `${closed.name} est désactivée` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </Text>
      </View>
      {route.rates.length === 0 ? (
        <Text style={[styles.small, { color: c.textMuted }]}>Aucun moyen : cette route n’est pas proposée.</Text>
      ) : (
        route.rates.map((rate) => {
          const provider = providers.find((p) => p.id === rate.providerId);
          const details = [
            provider ? `${provider.name}${provider.isActive ? "" : " (désactivé)"}` : null,
            rate.minCents ? `minimum ${formatMoney(rate.minCents, rate.currency)}` : null,
            delayText(rate.minDays, rate.maxDays),
            rate.volumetricDivisor ? `volume ÷ ${rate.volumetricDivisor}` : null,
            rate.customsCents != null ? `douane ${formatMoney(rate.customsCents, rate.currency)}` : null,
            rateState(rate),
          ].filter(Boolean);
          return (
            <View key={rate.id} style={[styles.rate, { borderTopColor: HAIRLINE }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityHint="Modifier ce tarif"
                onPress={() => onOpen({ what: "rate", route, rate })}
                style={{ flex: 1, gap: 2 }}
              >
                <View style={styles.line}>
                  <Text style={{ color: c.text, fontSize: 14, fontWeight: "800", flex: 1 }}>{MODE_LABEL[rate.mode]}</Text>
                  <Text style={{ color: c.text, fontSize: 14 }}>
                    {rate.pricePerKgCents == null ? "Sur devis" : `${formatMoney(rate.pricePerKgCents, rate.currency)} / kg`}
                  </Text>
                </View>
                {details.length ? <Text style={[styles.small, { color: c.textMuted }]}>{details.join(" · ")}</Text> : null}
              </Pressable>
              <Toggle
                active={rate.isActive}
                busy={busy}
                onPress={async () => {
                  const name = `${MODE_LABEL[rate.mode]}, ${fromCity.name} vers ${toCity.name}`;
                  if (rate.isActive && !(await confirmOff(`Désactiver le tarif ${name} ?`))) return;
                  void apply(
                    "PATCH",
                    { type: "rate", id: rate.id, rate: { isActive: !rate.isActive } },
                    rate.isActive ? "Tarif désactivé" : "Tarif réactivé",
                  );
                }}
              />
            </View>
          );
        })
      )}
      <View style={styles.actions}>
        <Action label="Ajouter un moyen" onPress={() => onOpen({ what: "rate", route, rate: null })} />
        {kind === "INTERNATIONAL" ? null : (
          <Action
            label={`Passer en ${KIND_LABEL[otherKind].toLowerCase()}`}
            disabled={busy}
            onPress={() => void apply("PATCH", { type: "route", id: route.id, kind: otherKind }, "Type de route modifié")}
          />
        )}
        <Action
          label={route.isActive ? "Désactiver la route" : "Réactiver la route"}
          disabled={busy}
          onPress={async () => {
            if (route.isActive && !(await confirmOff(`Désactiver la route ${fromCity.name} vers ${toCity.name} ?`))) return;
            void apply(
              "PATCH",
              { type: "route", id: route.id, isActive: !route.isActive },
              route.isActive ? "Route désactivée" : "Route réactivée",
            );
          }}
        />
      </View>
    </Card>
  );
}

function Providers({ data, busy, apply, onOpen, onPage, page }: ListProps & { page: number }) {
  const c = useColors();
  const shown = Math.min(page, pagesOf(data.providers.length, data.pageSize));
  const providers = data.providers.slice((shown - 1) * data.pageSize, shown * data.pageSize);
  return (
    <View style={{ gap: 10 }}>
      <ShipButton label="Nouveau transporteur" icon="add" onPress={() => onOpen({ what: "provider", provider: null })} />
      {data.providers.length === 0 ? <Empty>Aucun transporteur enregistré : un tarif peut rester « non précisé ».</Empty> : null}
      {providers.map((provider) => (
        <Card key={provider.id}>
          <View style={{ opacity: provider.isActive ? 1 : 0.6, gap: 2 }}>
            <Text style={[styles.rowTitle, { color: c.text }]}>{provider.name}</Text>
            <Text style={[styles.small, { color: c.textMuted }]}>
              {[provider.modes.map((mode) => MODE_LABEL[mode]).join(", "), provider.phone, provider.isActive ? null : "désactivé"]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            {provider.note ? <Text style={[styles.small, { color: c.textMuted }]}>{provider.note}</Text> : null}
          </View>
          <View style={styles.actions}>
            <Action label="Modifier" onPress={() => onOpen({ what: "provider", provider })} />
            <Action
              label={provider.isActive ? "Désactiver" : "Réactiver"}
              disabled={busy}
              onPress={async () => {
                if (provider.isActive && !(await confirmOff(`Désactiver le transporteur ${provider.name} ?`))) return;
                void apply(
                  "PATCH",
                  { type: "provider", id: provider.id, isActive: !provider.isActive },
                  provider.isActive ? "Transporteur désactivé" : "Transporteur réactivé",
                );
              }}
            />
          </View>
        </Card>
      ))}
      <Pager page={shown} pages={pagesOf(data.providers.length, data.pageSize)} onPage={onPage} />
    </View>
  );
}

function Partners({ data, busy, apply, onOpen, onPage }: ListProps) {
  const c = useColors();
  return (
    <View style={{ gap: 10 }}>
      <Text style={[styles.small, { color: c.textMuted }]}>
        Une société de livraison reçoit les colis venus d’autres villes. Sans partenaire, le client retire son colis
        auprès du transporteur.
      </Text>
      <ShipButton label="Nouveau partenaire" icon="add" onPress={() => onOpen({ what: "partner", partner: null })} />
      {data.partners.length === 0 ? <Empty>Aucun partenaire à l’arrivée pour l’instant.</Empty> : null}
      {data.partners.map((partner) => {
        const missing = [partner.zones ? null : "aucune zone de livraison", partner.couriers ? null : "aucun livreur"].filter(Boolean);
        const active = partner.isActive && partner.companyActive;
        return (
          <Card key={partner.id}>
            <View style={{ opacity: active ? 1 : 0.6, gap: 2 }}>
              <Text style={[styles.rowTitle, { color: c.text }]}>{`${partner.name} · ${partner.city.name}`}</Text>
              <Text style={[styles.small, { color: c.textMuted }]}>
                {[partner.address, partner.phone, partner.isActive ? null : "désactivé", partner.companyActive ? null : "société inactive"]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
              <Text style={[styles.small, { color: c.text }]}>
                {missing.length ? `Retrait sur place seulement : ${missing.join(", ")}` : "Retrait sur place et livraison à domicile"}
              </Text>
            </View>
            <View style={styles.actions}>
              <Action label="Modifier" onPress={() => onOpen({ what: "partner", partner })} />
              <Action
                label={partner.isActive ? "Désactiver" : "Réactiver"}
                disabled={busy}
                onPress={async () => {
                  if (partner.isActive && !(await confirmOff(`Désactiver le partenaire ${partner.name} ?`))) return;
                  void apply(
                    "PATCH",
                    { type: "partner", id: partner.id, isActive: !partner.isActive },
                    partner.isActive ? "Partenaire désactivé" : "Partenaire réactivé",
                  );
                }}
              />
            </View>
          </Card>
        );
      })}
      <Pager page={data.partnersPage} pages={pagesOf(data.partnersTotal, data.pageSize)} busy={busy} onPage={onPage} />
    </View>
  );
}

function Card({ children }: { children: ReactNode }) {
  const c = useColors();
  return <View style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}>{children}</View>;
}

function Empty({ children }: { children: ReactNode }) {
  const c = useColors();
  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
      <Text style={{ color: c.textMuted, fontSize: 14 }}>{children}</Text>
    </View>
  );
}

function Action({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.action, disabled && { opacity: 0.5 }]}
    >
      <Text style={{ color: c.primary, fontSize: 13, fontWeight: "800" }}>{label}</Text>
    </Pressable>
  );
}

function Toggle({ active, busy, onPress }: { active: boolean; busy: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="switch"
      aria-checked={active}
      accessibilityLabel={active ? "Actif" : "Désactivé"}
      disabled={busy}
      onPress={onPress}
      hitSlop={8}
      style={styles.toggle}
    >
      <Ionicons name={active ? "toggle" : "toggle-outline"} size={30} color={active ? c.primary : c.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  headRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  title: { fontSize: 24, fontWeight: "800" },
  lead: { fontSize: 13, marginTop: 2 },
  linkBtn: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 40, paddingHorizontal: 12, borderWidth: 1, borderRadius: 12 },
  tabs: { gap: 8 },
  tab: { minHeight: 40, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, justifyContent: "center" },
  small: { fontSize: 12, lineHeight: 17 },
  card: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 },
  rowTitle: { fontSize: 15, fontWeight: "800" },
  line: { flexDirection: "row", alignItems: "baseline", gap: 12 },
  rate: { flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, paddingTop: 8 },
  actions: { flexDirection: "row", flexWrap: "wrap", columnGap: 16 },
  action: { minHeight: 40, justifyContent: "center" },
  toggle: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
});
