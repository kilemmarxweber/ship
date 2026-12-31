import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useMemo, useState } from "react";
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

import { BoostProgressCard } from "@/components/seller/boost/BoostProgressCard";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";
import { api } from "@/src/api";
import { fmtInt, type BoostCampaign } from "@/src/boost-api";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { BRAND, HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

/*
 * Outils commerce d'un produit (même API que le site) :
 * - Réduction ShipRewards : POST/DELETE /api/products/:id/promo
 * - ShipBoost : GET/POST /api/products/:id/boost (payé avec le solde)
 * - ShipCreator : PATCH /api/products/:id { creatorCommissionBps }
 * Textes étirés (flex: 1) : jamais ajustés à leur contenu (gras coupé sur
 * certains Android OnePlus / OPPO).
 */

export type ProductToolsTab = "promo" | "boost" | "creator";
const NO_TABS: readonly ProductToolsTab[] = [];

type ToolProduct = {
  id: string;
  title: string;
  priceCents: number;
  currency: string;
  compareAtCents?: number | null;
  promoPercent?: number | null;
  creatorCommissionBps?: number | null;
};

type PromoInfo = {
  promo: {
    percent: number;
    tier: string | null;
    compareAtCents: number;
    priceCents: number;
  } | null;
};

type BoostInfo = {
  currency: string;
  walletCents: number | null;
  packs: { days: number; priceCents: number }[];
  active: {
    id: string;
    zoneLabel: string;
    endsAt: string;
    days: number;
    impressions: number;
    clicks: number;
    source: string;
    /** ShipBoost v2 : progression mesurée + estimation (non garantie) */
    campaign?: BoostCampaign;
  }[];
  lifetime: { boosts: number; impressions: number; clicks: number };
  history?: (BoostCampaign & { hasReport?: boolean })[];
  goalPerDay?: number;
};

type Zone = {
  country: string;
  city: string;
  commune?: string;
  quartier?: string;
  /** Zone stricte : jamais d'élargissement de secours */
  strict?: boolean;
};

/** Barème ShipRewards (shop/src/lib/shiprewards/tiers.ts). */
const TIERS = [
  { min: 5, max: 9, name: "Light", points: 50, boostHours: 0 },
  { min: 10, max: 14, name: "Standard", points: 120, boostHours: 48 },
  { min: 15, max: 19, name: "Forte", points: 250, boostHours: 72 },
  { min: 20, max: 100, name: "Flash", points: 500, boostHours: 72 },
];
const FLAG_PERCENT = 70;
const QUICK_PERCENTS = [5, 10, 15, 20, 30];
const DURATIONS = [
  { label: "24 h", hours: 24 },
  { label: "3 jours", hours: 72 },
  { label: "7 jours", hours: 168 },
  { label: "14 jours", hours: 336 },
  { label: "30 jours", hours: 720 },
];
const CREATOR_PERCENTS = [0, 5, 10, 15, 20];

function tierFor(percent: number) {
  return TIERS.find((t) => percent >= t.min && percent <= t.max) ?? null;
}

function discounted(cents: number, percent: number) {
  const p = Math.min(90, Math.max(1, Math.round(percent)));
  return Math.max(100, Math.floor((cents * (100 - p)) / 100));
}

function packLabel(days: number) {
  if (days === 1) return "1 jour";
  if (days === 365) return "1 an";
  if (days === 180) return "6 mois";
  return `${days} jours`;
}

function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function newKey() {
  return `app-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function ProductToolsSheet({
  productId,
  initialTab = "promo",
  onClose,
  onChanged,
  hide = NO_TABS,
}: {
  productId: string | null;
  initialTab?: ProductToolsTab;
  onClose: () => void;
  onChanged?: () => void;
  /**
   * Onglets que le rôle ne peut pas utiliser : ShopBoost (payé avec le solde du
   * propriétaire), Réduction (sans « promo.manage »).
   */
  hide?: readonly ProductToolsTab[];
}) {
  const shown = (["promo", "creator", "boost"] as const).filter((key) => !hide.includes(key));
  const firstTab = hide.includes(initialTab) ? (shown[0] ?? "creator") : initialTab;
  return (
    <Modal
      visible={Boolean(productId)}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      {productId ? (
        // Clé = produit + onglet demandé : l'onglet repart de la bonne valeur.
        <ToolsBody
          key={`${productId}:${firstTab}`}
          productId={productId}
          initialTab={firstTab}
          onClose={onClose}
          onChanged={onChanged}
          hide={hide}
        />
      ) : null}
    </Modal>
  );
}

function ToolsBody({
  productId,
  initialTab,
  onClose,
  onChanged,
  hide,
}: {
  productId: string;
  initialTab: ProductToolsTab;
  onClose: () => void;
  onChanged?: () => void;
  hide: readonly ProductToolsTab[];
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<ProductToolsTab>(initialTab);

  const productQ = useQuery({
    queryKey: ["product-tools", productId],
    staleTime: 0,
    queryFn: () => api<{ product?: ToolProduct }>(`/api/products/${productId}`),
  });
  const product = productQ.data?.product;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={styles.wrap}
    >
      <Pressable
        style={styles.dim}
        onPress={onClose}
        accessibilityLabel="Fermer"
      />
      <View
        style={[
          styles.sheet,
          { backgroundColor: c.sheet, paddingBottom: insets.bottom + 12 },
        ]}
      >
        <View style={styles.grab} />
        <View style={styles.head}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
              Promo et visibilité
            </Text>
            <Text
              style={[styles.muted, { color: c.textMuted }]}
              numberOfLines={1}
            >
              {product
                ? `${product.title} · ${formatMoney(product.priceCents, product.currency)}`
                : " "}
            </Text>
          </View>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Fermer">
            <Ionicons name="close" size={24} color={c.textMuted} />
          </Pressable>
        </View>

        <View style={[styles.tabs, { borderColor: HAIRLINE }]}>
          {(
            [
              ["promo", "Réduction", "pricetag"],
              ["boost", "ShopBoost", "flash"],
              ["creator", "ShopCreator", "people"],
            ] as const
          )
            .filter(([key]) => !hide.includes(key))
            .map(([key, label, icon]) => {
            const on = tab === key;
            return (
              <Pressable
                key={key}
                onPress={() => setTab(key)}
                style={[styles.tab, on && { backgroundColor: c.primary }]}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
              >
                <Text
                  style={[
                    styles.tabText,
                    { color: on ? c.primaryForeground : c.text },
                  ]}
                  numberOfLines={1}
                >
                  <Ionicons
                    name={on ? icon : (`${icon}-outline` as const)}
                    size={14}
                    color={on ? c.primaryForeground : c.text}
                  />{" "}
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {!product ? (
          <View style={styles.loading}>
            {productQ.isError ? (
              <Text style={{ color: c.textMuted }}>Produit indisponible</Text>
            ) : (
              <ActivityIndicator color={c.primary} />
            )}
          </View>
        ) : (
          <ScrollView
            style={{ flexGrow: 0 }}
            contentContainerStyle={{ gap: 12, paddingBottom: 6 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {tab === "promo" ? (
              <PromoTab product={product} onChanged={onChanged} />
            ) : tab === "boost" ? (
              <BoostTab product={product} />
            ) : (
              <CreatorTab
                key={String(product.creatorCommissionBps ?? 0)}
                product={product}
                onChanged={onChanged}
              />
            )}
          </ScrollView>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

/* ─── Réduction ShipRewards ─────────────────────────────────────────── */

function PromoTab({
  product,
  onChanged,
}: {
  product: ToolProduct;
  onChanged?: () => void;
}) {
  const c = useColors();
  const queryClient = useQueryClient();
  const [percentText, setPercentText] = useState("10");
  const [permanent, setPermanent] = useState(false);
  const [hours, setHours] = useState(72);
  const [busy, setBusy] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);

  const promoQ = useQuery({
    queryKey: ["product-promo", product.id],
    staleTime: 0,
    queryFn: () => api<PromoInfo>(`/api/products/${product.id}/promo`),
  });
  const active = promoQ.data?.promo ?? null;

  const percent = Math.min(
    90,
    Math.max(0, Math.round(Number(percentText) || 0)),
  );
  const tier = tierFor(percent);
  const preview =
    percent >= 1 ? discounted(product.priceCents, percent) : product.priceCents;

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: ["product-promo", product.id],
      }),
      queryClient.invalidateQueries({
        queryKey: ["product-tools", product.id],
      }),
      queryClient.invalidateQueries({ queryKey: ["product", product.id] }),
      queryClient.invalidateQueries({ queryKey: ["seller-products"] }),
    ]);
    onChanged?.();
  }

  async function start() {
    if (percent < 1 || busy) return;
    setBusy(true);
    try {
      const startsAt = new Date();
      await api(`/api/products/${product.id}/promo`, {
        method: "POST",
        body: JSON.stringify({
          percent,
          mode: permanent ? "permanent" : "period",
          startsAt: startsAt.toISOString(),
          endsAt: permanent
            ? undefined
            : new Date(startsAt.getTime() + hours * 3_600_000).toISOString(),
          clientIdempotencyKey: newKey(),
        }),
      });
      showToast(`Réduction de ${percent} % activée`, "success");
      await refresh();
    } catch (error) {
      showToast(friendlyError(error, "Réduction impossible"), "error");
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    setBusy(true);
    try {
      await api(`/api/products/${product.id}/promo`, { method: "DELETE" });
      setConfirmStop(false);
      showToast("Réduction arrêtée", "success");
      await refresh();
    } catch (error) {
      showToast(friendlyError(error, "Arrêt impossible"), "error");
    } finally {
      setBusy(false);
    }
  }

  if (promoQ.isPending) {
    return (
      <ActivityIndicator color={c.primary} style={{ marginVertical: 24 }} />
    );
  }

  if (active) {
    const activeTier = tierFor(active.percent);
    return (
      <>
        <View style={[styles.card, styles.okCard]}>
          <Text style={[styles.cardTitle, { color: c.text }]}>
            −{active.percent} % en cours
            {activeTier ? ` · palier ${activeTier.name}` : ""}
          </Text>
          <Text style={[styles.body, { color: c.text }]}>
            {formatMoney(active.compareAtCents, product.currency)} →{" "}
            {formatMoney(active.priceCents, product.currency)}
          </Text>
          <Text style={[styles.muted, { color: c.textMuted }]}>
            Une seule réduction active par produit. Arrête-la pour en lancer une
            autre.
          </Text>
        </View>
        <Pressable
          onPress={() => setConfirmStop(true)}
          disabled={busy}
          style={[styles.secondary, { borderColor: HAIRLINE }]}
        >
          <Text style={[styles.secondaryText, { color: c.text }]}>
            Arrêter la réduction
          </Text>
        </Pressable>
        <ConfirmDialog
          open={confirmStop}
          title="Arrêter la réduction ?"
          message="Le prix d’origine revient tout de suite. Les points déjà gagnés restent acquis."
          confirmLabel="Arrêter"
          busy={busy}
          onCancel={() => setConfirmStop(false)}
          onConfirm={() => void stop()}
        />
      </>
    );
  }

  return (
    <>
      <Text style={[styles.body, { color: c.textMuted }]}>
        Baisse ton prix et gagne des ShopPoints, du ShopCash (10 % de la remise,
        versé à la vente) et de la visibilité dans le fil.
      </Text>

      <Text style={[styles.label, { color: c.text }]}>Réduction</Text>
      <View style={styles.row}>
        <TextInput
          value={percentText}
          onChangeText={(v) =>
            setPercentText(v.replace(/[^0-9]/g, "").slice(0, 2))
          }
          keyboardType="number-pad"
          style={[
            styles.percentInput,
            { color: c.text, borderColor: HAIRLINE },
          ]}
          accessibilityLabel="Pourcentage de réduction"
        />
        <Text style={[styles.unit, { color: c.text }]}>%</Text>
        <View style={styles.chips}>
          {QUICK_PERCENTS.map((p) => (
            <Chip
              key={p}
              label={`${p} %`}
              on={percent === p}
              onPress={() => setPercentText(String(p))}
            />
          ))}
        </View>
      </View>

      <Text style={[styles.label, { color: c.text }]}>Durée</Text>
      <View style={styles.chips}>
        {DURATIONS.map((d) => (
          <Chip
            key={d.hours}
            label={d.label}
            on={!permanent && hours === d.hours}
            onPress={() => {
              setPermanent(false);
              setHours(d.hours);
            }}
          />
        ))}
        <Chip
          label="Sans fin"
          on={permanent}
          onPress={() => setPermanent(true)}
        />
      </View>

      <View style={[styles.card, { borderColor: HAIRLINE }]}>
        <Text style={[styles.cardTitle, { color: c.text }]}>
          {formatMoney(product.priceCents, product.currency)} →{" "}
          {formatMoney(preview, product.currency)}
        </Text>
        {tier ? (
          <Text style={[styles.body, { color: c.text }]}>
            Palier {tier.name} : +{tier.points} ShopPoints
            {tier.boostHours ? ` · mise en avant ${tier.boostHours} h` : ""}
            {tier.name === "Standard"
              ? " · −1 pt de commission sur 10 ventes"
              : ""}
            {tier.name === "Flash" ? " · 3 Flash max par semaine" : ""}
          </Text>
        ) : (
          <Text style={[styles.body, { color: c.textMuted }]}>
            Moins de 5 % : réduction possible, mais sans récompense ShopRewards.
          </Text>
        )}
        {percent > FLAG_PERCENT ? (
          <Text style={[styles.body, { color: "#D97706" }]}>
            Plus de 70 % : la promo sera vérifiée par l’équipe avant toute
            récompense.
          </Text>
        ) : null}
        <Text style={[styles.muted, { color: c.textMuted }]}>
          Le prix barré est le prix le plus haut des 14 derniers jours.
        </Text>
      </View>

      <Primary
        label={busy ? "…" : `Activer −${percent || 0} %`}
        disabled={busy || percent < 1}
        onPress={() => void start()}
      />
      <Pressable
        onPress={() => router.push("/legal/shiprewards" as Href)}
        style={styles.link}
      >
        <Text style={[styles.linkText, { color: BRAND.greenDeep }]}>
          Comment marche ShopRewards ?
        </Text>
      </Pressable>
    </>
  );
}

/* ─── ShipBoost ─────────────────────────────────────────────────────── */

function BoostTab({ product }: { product: ToolProduct }) {
  const c = useColors();
  const queryClient = useQueryClient();
  const [days, setDays] = useState<number | null>(null);
  const [zones, setZones] = useState<Zone[]>([]);
  const [targeted, setTargeted] = useState(false);
  const [country, setCountry] = useState("RDC");
  const [city, setCity] = useState("Kinshasa");
  const [commune, setCommune] = useState("");
  const [quartier, setQuartier] = useState("");
  const [strict, setStrict] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const boostQ = useQuery({
    queryKey: ["product-boost", product.id],
    staleTime: 0,
    queryFn: () => api<BoostInfo>(`/api/products/${product.id}/boost`),
  });
  const geoQ = useQuery({
    queryKey: ["geo-kinshasa"],
    enabled: targeted,
    staleTime: 60 * 60 * 1000,
    queryFn: () =>
      api<{ communes?: { name: string; quartiers: string[] }[] }>(
        "/api/geo/kinshasa",
      ),
  });
  const info = boostQ.data;
  const pack = info?.packs.find((p) => p.days === days) ?? null;
  const zoneCount = targeted ? zones.length : 1;
  const total = pack ? pack.priceCents * Math.max(1, zoneCount) : 0;
  const short =
    info?.walletCents != null && pack ? info.walletCents < total : false;

  const isKinshasa = city.trim().toLowerCase() === "kinshasa";
  const communeHints = useMemo(() => {
    if (!isKinshasa) return [];
    const q = commune.trim().toLowerCase();
    return (geoQ.data?.communes ?? [])
      .map((x) => x.name)
      .filter((name) => !q || name.toLowerCase().includes(q))
      .slice(0, 8);
  }, [geoQ.data, commune, isKinshasa]);

  function addZone() {
    if (!country.trim() || !city.trim()) {
      showToast("Pays et ville sont obligatoires", "warning");
      return;
    }
    const zone: Zone = {
      country: country.trim(),
      city: city.trim(),
      commune: commune.trim() || undefined,
      quartier: quartier.trim() || undefined,
      ...(strict ? { strict: true } : {}),
    };
    const key = JSON.stringify(zone).toLowerCase();
    if (zones.some((z) => JSON.stringify(z).toLowerCase() === key)) {
      showToast("Zone déjà ajoutée", "info");
      return;
    }
    setZones((prev) => [...prev, zone]);
    setCommune("");
    setQuartier("");
  }

  async function pay() {
    if (!pack || busy) return;
    setBusy(true);
    try {
      const res = await api<{ extended?: number; created?: number }>(
        `/api/products/${product.id}/boost`,
        {
          method: "POST",
          pin: {
            title: "Payer ShopBoost",
            amounts: info ? [{ currency: info.currency, cents: total }] : [],
          },
          body: JSON.stringify({
            days: pack.days,
            zones: targeted ? zones : undefined,
            expectedTotalCents: total,
          }),
        },
      );
      setConfirm(false);
      setDays(null);
      showToast(
        res.extended && !res.created
          ? "ShopBoost prolongé"
          : "ShopBoost activé",
        "success",
      );
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["product-boost", product.id],
        }),
        queryClient.invalidateQueries({ queryKey: ["wallet"] }),
      ]);
    } catch (error) {
      setConfirm(false);
      showToast(friendlyError(error, "Boost impossible"), "error");
    } finally {
      setBusy(false);
    }
  }

  if (boostQ.isPending) {
    return (
      <ActivityIndicator color={c.primary} style={{ marginVertical: 24 }} />
    );
  }
  if (!info) {
    return (
      <Text style={[styles.body, { color: c.textMuted }]}>
        ShopBoost indisponible pour ce produit.
      </Text>
    );
  }

  return (
    <>
      <Text style={[styles.body, { color: c.textMuted }]}>
        Ton produit apparaît en carte « Sponsorisé » dans le fil des clients de
        la zone choisie, et revient après 5 à 10 contenus parcourus, sans
        lasser. Seules les vues réelles (carte affichée au moins 1 s) comptent.
        Payé avec ton solde Kwetu Shop.
      </Text>

      {info.active.length ? (
        <View style={{ gap: 8 }}>
          <Text style={[styles.cardTitle, { color: c.text }]}>
            Boost en cours
          </Text>
          {info.active.map((b) =>
            b.campaign ? (
              <View key={b.id} style={{ gap: 4 }}>
                <Text style={[styles.muted, { color: c.textMuted }]} numberOfLines={1}>
                  {b.zoneLabel}
                </Text>
                <BoostProgressCard
                  compact
                  campaign={b.campaign}
                  onPress={() => router.push(`/seller/boost/${b.id}` as Href)}
                />
              </View>
            ) : (
              <Text key={b.id} style={[styles.body, { color: c.text }]}>
                {b.zoneLabel} · jusqu’au {shortDate(b.endsAt)} · {b.impressions}{" "}
                vues · {b.clicks} clics
              </Text>
            ),
          )}
          <Text style={[styles.muted, { color: c.textMuted }]}>
            Racheter un pack sur la même zone prolonge le boost.
          </Text>
        </View>
      ) : null}
      {info.history?.length ? (
        <Pressable
          onPress={() => router.push("/seller/boost" as Href)}
          style={[styles.secondary, { borderColor: HAIRLINE }]}
          accessibilityRole="button"
        >
          <Text style={[styles.secondaryText, { color: c.text }]}>
            Campagnes terminées et rapports ({info.history.length})
          </Text>
        </Pressable>
      ) : null}

      <Text style={[styles.label, { color: c.text }]}>Où le montrer ?</Text>
      <View style={styles.chips}>
        <Chip
          label="Partout"
          on={!targeted}
          onPress={() => setTargeted(false)}
        />
        <Chip
          label="Zones choisies"
          on={targeted}
          onPress={() => setTargeted(true)}
        />
      </View>
      {targeted ? (
        <View style={[styles.card, { borderColor: HAIRLINE }]}>
          <View style={styles.row}>
            <Field value={country} onChange={setCountry} placeholder="Pays" />
            <Field value={city} onChange={setCity} placeholder="Ville" />
          </View>
          <View style={styles.row}>
            <Field
              value={commune}
              onChange={setCommune}
              placeholder="Commune (option)"
            />
            <Field
              value={quartier}
              onChange={setQuartier}
              placeholder="Quartier (option)"
            />
          </View>
          {communeHints.length && !communeHints.includes(commune.trim()) ? (
            <View style={styles.chips}>
              {communeHints.map((name) => (
                <Chip
                  key={name}
                  label={name}
                  on={false}
                  onPress={() => setCommune(name)}
                  small
                />
              ))}
            </View>
          ) : null}
          <View style={styles.chips}>
            <Chip
              label={strict ? "Zone stricte ✓" : "Zone stricte"}
              on={strict}
              small
              onPress={() => setStrict((v) => !v)}
            />
          </View>
          <Text style={[styles.muted, { color: c.textMuted }]}>
            {strict
              ? "Diffusé uniquement dans cette zone, même si l’audience y est faible."
              : "Si l’audience manque, la diffusion peut s’élargir à la même ville (jamais au-delà)."}
          </Text>
          <Pressable
            onPress={addZone}
            style={[styles.secondary, { borderColor: HAIRLINE }]}
          >
            <Text style={[styles.secondaryText, { color: c.text }]}>
              Ajouter cette zone
            </Text>
          </Pressable>
          {zones.length ? (
            <View style={styles.chips}>
              {zones.map((z, i) => (
                <Chip
                  key={`${i}-${z.city}-${z.commune ?? ""}`}
                  label={`${[z.quartier, z.commune, z.city].filter(Boolean).join(", ")}${z.strict ? " · stricte" : ""} ✕`}
                  on
                  small
                  onPress={() =>
                    setZones((prev) => prev.filter((_, j) => j !== i))
                  }
                />
              ))}
            </View>
          ) : (
            <Text style={[styles.muted, { color: c.textMuted }]}>
              Ajoute au moins une zone (chaque zone est facturée).
            </Text>
          )}
        </View>
      ) : null}

      <Text style={[styles.label, { color: c.text }]}>Durée</Text>
      <View style={{ gap: 6 }}>
        {info.packs.map((p) => {
          const on = days === p.days;
          return (
            <Pressable
              key={p.days}
              onPress={() => setDays(p.days)}
              style={[
                styles.pack,
                {
                  borderColor: on ? c.primary : HAIRLINE,
                  backgroundColor: on ? "rgba(255,102,0,0.08)" : "transparent",
                },
              ]}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
            >
              <Text style={[styles.packText, { color: c.text }]}>
                {packLabel(p.days)}
              </Text>
              <Text style={[styles.packPrice, { color: c.text }]}>
                {formatMoney(p.priceCents, info.currency)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {pack && info.goalPerDay ? (
        <Text style={[styles.muted, { color: c.textMuted }]}>
          Objectif : ~{fmtInt(pack.days * info.goalPerDay)} impressions visibles
          {targeted && zones.length > 1 ? " par zone" : ""}. Estimation selon
          l’audience disponible, non garantie.
        </Text>
      ) : null}

      {info.walletCents != null ? (
        <Text
          style={[styles.muted, { color: short ? "#D92D20" : c.textMuted }]}
        >
          Solde disponible : {formatMoney(info.walletCents, info.currency)}
          {short ? " · insuffisant" : ""}
        </Text>
      ) : (
        <Text style={[styles.muted, { color: c.textMuted }]}>
          Le boost est débité du solde du propriétaire de la boutique.
        </Text>
      )}

      {short ? (
        <Primary
          label="Recharger mon solde"
          onPress={() => router.push("/wallet" as Href)}
        />
      ) : (
        <Primary
          label={
            pack
              ? `Payer ${formatMoney(total, info.currency)}`
              : "Choisis une durée"
          }
          disabled={!pack || busy || (targeted && zones.length === 0)}
          onPress={() => setConfirm(true)}
        />
      )}
      <ConfirmDialog
        open={confirm}
        title="Confirmer le ShopBoost ?"
        message={
          pack
            ? `${packLabel(pack.days)} · ${targeted ? `${zones.length} zone(s)` : "toutes zones"} · ${formatMoney(total, info.currency)} débités de ton solde.`
            : undefined
        }
        confirmLabel="Payer"
        destructive={false}
        busy={busy}
        onCancel={() => setConfirm(false)}
        onConfirm={() => void pay()}
      />
    </>
  );
}

/* ─── ShipCreator ───────────────────────────────────────────────────── */

function CreatorTab({
  product,
  onChanged,
}: {
  product: ToolProduct;
  onChanged?: () => void;
}) {
  const c = useColors();
  const queryClient = useQueryClient();
  const current = (product.creatorCommissionBps ?? 0) / 100;
  const [percentText, setPercentText] = useState(String(current));
  const [busy, setBusy] = useState(false);

  const value = Math.min(
    50,
    Math.max(0, Number(percentText.replace(",", ".")) || 0),
  );
  const bps = Math.round(value * 100);
  const perSale = Math.floor((product.priceCents * bps) / 10_000);

  async function save() {
    setBusy(true);
    try {
      await api(`/api/products/${product.id}`, {
        method: "PATCH",
        body: JSON.stringify({ creatorCommissionBps: bps }),
      });
      showToast(
        bps > 0
          ? `Produit ouvert aux créateurs (${value} %)`
          : "Produit fermé aux créateurs",
        "success",
      );
      await queryClient.invalidateQueries({
        queryKey: ["product-tools", product.id],
      });
      onChanged?.();
    } catch (error) {
      showToast(friendlyError(error, "Commission non enregistrée"), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Text style={[styles.body, { color: c.textMuted }]}>
        Les créateurs qui recommandent ton produit touchent une commission sur
        chaque vente venue de leur lien. Elle est retenue sur ton crédit quand
        l’argent est libéré.
      </Text>
      <View
        style={[
          styles.card,
          current > 0 ? styles.okCard : { borderColor: HAIRLINE },
        ]}
      >
        <Text style={[styles.cardTitle, { color: c.text }]}>
          {current > 0
            ? `Ouvert aux créateurs · ${current} %`
            : "Fermé aux créateurs"}
        </Text>
      </View>

      <Text style={[styles.label, { color: c.text }]}>Commission créateur</Text>
      <View style={styles.row}>
        <TextInput
          value={percentText}
          onChangeText={(v) =>
            setPercentText(v.replace(/[^0-9.,]/g, "").slice(0, 5))
          }
          keyboardType="decimal-pad"
          style={[
            styles.percentInput,
            { color: c.text, borderColor: HAIRLINE },
          ]}
          accessibilityLabel="Commission créateur en pourcentage"
        />
        <Text style={[styles.unit, { color: c.text }]}>%</Text>
        <View style={styles.chips}>
          {CREATOR_PERCENTS.map((p) => (
            <Chip
              key={p}
              label={p === 0 ? "Fermer" : `${p} %`}
              on={value === p}
              onPress={() => setPercentText(String(p))}
            />
          ))}
        </View>
      </View>
      <Text style={[styles.muted, { color: c.textMuted }]}>
        {bps > 0
          ? `Soit ${formatMoney(perSale, product.currency)} par vente au prix actuel (50 % maximum).`
          : "À 0 %, le produit n’est pas proposé aux créateurs."}
      </Text>
      <Primary
        label={busy ? "…" : "Enregistrer"}
        disabled={busy || bps === (product.creatorCommissionBps ?? 0)}
        onPress={() => void save()}
      />
    </>
  );
}

/* ─── Petits éléments ───────────────────────────────────────────────── */

function Chip({
  label,
  on,
  onPress,
  small,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  small?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.chip,
        small && styles.chipSmall,
        {
          borderColor: on ? c.primary : HAIRLINE,
          backgroundColor: on ? "rgba(255,102,0,0.12)" : "transparent",
        },
      ]}
    >
      <Text style={[styles.chipText, { color: c.text }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function Field({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  const c = useColors();
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={c.textMuted}
      style={[styles.field, { color: c.text, borderColor: HAIRLINE }]}
    />
  );
}

function Primary({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.primary,
        { backgroundColor: c.primary, opacity: disabled ? 0.5 : 1 },
      ]}
      accessibilityRole="button"
    >
      <Text style={[styles.primaryText, { color: c.primaryForeground }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: "flex-end" },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: {
    maxHeight: "90%",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 12,
  },
  grab: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: HAIRLINE,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  title: { fontSize: 18, fontWeight: "800" },
  tabs: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: 14,
    padding: 3,
    gap: 3,
  },
  tab: {
    flex: 1,
    justifyContent: "center",
    paddingVertical: 9,
    borderRadius: 11,
  },
  tabText: {
    alignSelf: "stretch",
    textAlign: "center",
    fontSize: 12.5,
    fontWeight: "800",
  },
  loading: { paddingVertical: 32, alignItems: "center" },
  body: { fontSize: 13.5, lineHeight: 19 },
  muted: { fontSize: 12, lineHeight: 17 },
  label: { fontSize: 14, fontWeight: "800" },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  percentInput: {
    width: 64,
    height: 44,
    borderWidth: 1,
    borderRadius: 12,
    textAlign: "center",
    fontSize: 18,
    fontWeight: "800",
  },
  unit: { fontSize: 16, fontWeight: "800", marginRight: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, flexShrink: 1 },
  // Pastilles étirées (flexGrow) : le texte a toujours de la marge.
  chip: {
    flexGrow: 1,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipSmall: { paddingHorizontal: 12, paddingVertical: 5 },
  chipText: {
    alignSelf: "stretch",
    textAlign: "center",
    fontSize: 13,
    fontWeight: "700",
  },
  card: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 6 },
  okCard: {
    borderColor: "rgba(0,200,83,0.45)",
    backgroundColor: "rgba(0,200,83,0.07)",
  },
  cardTitle: { fontSize: 15, fontWeight: "800" },
  field: {
    flex: 1,
    minWidth: 130,
    height: 42,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    fontSize: 14,
  },
  pack: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  packText: { flex: 1, fontSize: 14, fontWeight: "700" },
  packPrice: { flex: 1, textAlign: "right", fontSize: 14, fontWeight: "800" },
  secondary: {
    borderWidth: 1,
    borderRadius: 12,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryText: {
    alignSelf: "stretch",
    textAlign: "center",
    fontSize: 14,
    fontWeight: "700",
  },
  primary: {
    height: 50,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: {
    alignSelf: "stretch",
    textAlign: "center",
    fontSize: 15,
    fontWeight: "800",
  },
  link: { alignSelf: "center", paddingVertical: 6 },
  linkText: { fontSize: 13, fontWeight: "700" },
});
