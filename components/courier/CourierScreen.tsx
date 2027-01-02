import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CameraView, useCameraPermissions } from "expo-camera";
import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
    ActivityIndicator,
    AppState,
    Linking,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  CollectCard,
  MissionCard,
  TransferCard,
  type CourierCollect,
  type CourierMission,
  OfferCard,
  RunCard,
  type CourierOffer,
  type CourierRun,
  type CourierTransfer,
} from "@/components/courier/MissionCards";
import { useFenetre } from "@/components/layout/Colonne";
import { Modal } from "@/components/ui/Modal";
import { QrCode } from "@/components/ui/QrCode";
import { DateFilter } from "@/components/deliveries/DateFilter";
import { DeliveryList } from "@/components/deliveries/DeliveryList";
import { Tabs } from "@/components/deliveries/Tabs";
import { ParcelMap } from "@/components/orders/ParcelMap";
import { Hero } from "@/components/shop-users/DetailScroll";
import { Badge, EmptyState, ErrorState } from "@/components/shop-users/ui";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { PhotoInput } from "@/components/ui/PhotoInput";
import { ApiError, api } from "@/src/api";
import {
    courierLocationPermissions,
    flushCourierPoints,
    pendingPointCount,
    profileForStage,
    requestCourierLocationPermissions,
    startCourierTracking,
    stopCourierTracking,
    watchCourierForeground,
    type TrackingMode,
} from "@/src/courier-tracking";
import { ALL_DAYS, dayFilterText, inDayRange, type DayFilter } from "@/src/day-filter";
import { formatDayTime, type DeliveryState } from "@/src/deliveries";
import { formatMoney } from "@/src/format";
import { openDeviceLocationSettings } from "@/src/geo";
import { readHandoverProof } from "@/src/handover";
import { captureKycPhoto } from "@/src/kyc-upload";
import { useT } from "@/src/i18n";
import { useGuardedClose } from "@/src/nav/back";
import { useSession } from "@/src/session";
import { BRAND, HAIRLINE, palettes, type ThemeColors } from "@/src/theme";
import { showToast } from "@/src/toast";
import { friendlyError } from "@/src/errors";
import { plural } from "@/src/shop-users";
import { usePrefs } from "@/src/prefs";
import { useColors } from "@/src/use-colors";

type Job = {
  id: string;
  status: string;
  stage: string;
  stageLabel: string;
  gpsActive: boolean;
  courierAtStoreAt?: string | null;
  returnDeclaredAt?: string | null;
  /** La boutique accepte que le colis revienne (absent : ancien serveur). */
  returnAuthorized?: boolean;
  createdAt?: string;
  quantity?: number;
  /** Ce que touche le livreur (serveur à jour). */
  gainCents?: number;
  currency?: string;
  shippingCents: number;
  shippingFeeCents?: number;
  deliveryAddress: string | null;
  deliveryCommune: string | null;
  deliveryLat: number | null;
  deliveryLng: number | null;
  product: { title: string; images: string[] };
  /** Où prendre le colis : la boutique, ou un partenaire (`partner`) si le colis vient d'une autre ville. */
  shop: {
    name: string;
    lat?: number | null;
    lng?: number | null;
    phone?: string | null;
    address?: string | null;
    partner?: boolean;
  };
  buyer?: { name?: string | null; phone?: string | null };
  /** Étiquette ShipDelivery de la boutique (null : pas d'étiquette). */
  parcel?: { ready: boolean; readyAt?: string | null; scannedAt?: string | null } | null;
};

type CourierMe = {
  courier?: {
    id: string;
    name?: string;
    lat?: number;
    lng?: number;
    lastLat?: number | null;
    lastLng?: number | null;
    available?: boolean;
    zone?: string | null;
    partner?: string | null;
    /** Courses payées à sa société : aucun gain à montrer. */
    paidToCompany?: boolean;
  };
  jobs?: Job[];
  /** Tournées à plusieurs colis : un QR de collecte par achat (absent : ancien serveur). */
  collections?: {
    reference: string;
    qrPayload: string;
    stops: { shopId: string; name: string; parcels: number; collected: number }[];
  }[];
  /** Absents : ancien serveur. */
  missions?: CourierMission[];
  offers?: CourierOffer[];
  collects?: CourierCollect[];
  runs?: CourierRun[];
  transfers?: CourierTransfer[];
  wallet?: { currency?: string; courierCents?: number };
};

type Action =
  | "accept"
  | "arrive_store"
  | "pickup"
  | "start"
  | "arrive"
  | "deliver"
  | "fail"
  | "return";

const INCIDENTS: { key: string; label: string }[] = [
  { key: "CUSTOMER_ABSENT", label: "Client absent / injoignable" },
  { key: "WRONG_ADDRESS", label: "Adresse introuvable" },
  { key: "REFUSED", label: "Colis refusé" },
  { key: "PACKAGE_DAMAGED", label: "Colis endommagé" },
  { key: "MISSING_PARCEL", label: "Colis manquant" },
  { key: "VEHICLE", label: "Panne de la moto" },
  { key: "SAFETY", label: "Problème de sécurité" },
  { key: "OTHER", label: "Autre" },
];

const STAGE_ORDER = [
  "ASSIGNED",
  "COURIER_ARRIVING_AT_STORE",
  "PICKED_UP",
  "IN_TRANSIT",
  "NEAR_DESTINATION",
  "ARRIVED",
];

/** Étiquette préparée par la boutique : le retrait passe par le scanner. */
function withParcelScan(
  job: Job,
  actions: { action: Action; label: string; icon: string }[],
  scanLabel: string,
) {
  if (!job.parcel) return actions;
  return actions.map((item) =>
    item.action === "pickup" ? { ...item, label: scanLabel, icon: "barcode-scan" } : item,
  );
}

function primaryActions(job: Job): { action: Action; label: string; icon: string }[] {
  const place = job.shop.partner ? "au point de retrait" : "au Business";
  switch (job.stage) {
    case "ASSIGNED":
      return [
        { action: "accept", label: "Accepter la course", icon: "check-circle-outline" },
        { action: "pickup", label: "Colis récupéré", icon: "package-variant-closed" },
      ];
    case "COURIER_ARRIVING_AT_STORE":
      return job.courierAtStoreAt
        ? [{ action: "pickup", label: "Colis récupéré", icon: "package-variant-closed" }]
        : [
            { action: "arrive_store", label: `Je suis ${place}`, icon: "storefront-outline" },
            { action: "pickup", label: "Colis récupéré", icon: "package-variant-closed" },
          ];
    case "PICKED_UP":
      return [{ action: "start", label: "Démarrer le trajet", icon: "moped" }];
    case "IN_TRANSIT":
    case "NEAR_DESTINATION":
      return [{ action: "arrive", label: "Je suis chez le client", icon: "home-map-marker" }];
    case "ARRIVED":
      return [{ action: "deliver", label: "Confirmer la livraison", icon: "qrcode-scan" }];
    case "DELIVERY_FAILED":
      // Demandé : la suite appartient à celui qui reprend le colis.
      return job.returnDeclaredAt
        ? []
        : [{ action: "return", label: `Demander le retour ${place}`, icon: "keyboard-return" }];
    default:
      return [];
  }
}

function gainOf(job: Job) {
  return job.gainCents ?? Math.max(0, job.shippingCents - (job.shippingFeeCents || 50));
}

/**
 * Espace livreur : courses en cours et livrées, filtrées par date, et gains.
 * C'est aussi le profil d'un compte livreur (`onSettings` affiche ⚙).
 */
export function CourierScreen({ onSettings }: { onSettings?: () => void }) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const c = useColors();
  const styles = useStyles();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<DeliveryState>("ongoing");
  const [day, setDay] = useState<DayFilter>(ALL_DAYS);
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [mode, setMode] = useState<TrackingMode>("off");
  const [needsAlways, setNeedsAlways] = useState(false);
  const [deliverJob, setDeliverJob] = useState<Job | null>(null);
  const [incidentJob, setIncidentJob] = useState<Job | null>(null);
  const [pending, setPending] = useState(0);

  const me = useQuery({
    queryKey: ["courier-me", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<CourierMe>("/api/courier/me"),
    refetchInterval: 6000,
    retry: false,
  });

  const courier = me.data?.courier;
  const jobs = useMemo(() => me.data?.jobs ?? [], [me.data?.jobs]);
  const shown = jobs.filter((job) => inDayRange(job.createdAt, day));
  const hidden = jobs.length - shown.length;
  const open = shown.find((job) => job.id === openId) ?? shown[0] ?? null;
  const account = useQuery({
    queryKey: ["profile", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<{ user?: { image?: string | null } }>("/api/profile"),
  });

  // Course qui pilote la fréquence GPS : la plus avancée parmi les actives.
  const trackedStage = useMemo(() => {
    const active = jobs.filter((job) => job.gpsActive);
    if (!active.length) return null;
    return active.reduce((best, job) =>
      STAGE_ORDER.indexOf(job.stage) > STAGE_ORDER.indexOf(best.stage) ? job : best,
    ).stage;
  }, [jobs]);

  // Suivi GPS limité aux courses actives ; arrêt automatique sinon.
  useEffect(() => {
    if (!courier?.id) return;
    if (!trackedStage) {
      void stopCourierTracking();
      return;
    }
    let stopForeground: (() => void) | null = null;
    let cancelled = false;
    void (async () => {
      const perms = await courierLocationPermissions();
      setNeedsAlways(perms.foreground && !perms.background);
      const next = await startCourierTracking(courier.id, profileForStage(trackedStage)).catch(
        () => "foreground" as TrackingMode,
      );
      if (cancelled) return;
      setMode(next);
      if (next === "foreground") stopForeground = watchCourierForeground(courier.id);
    })();
    return () => {
      cancelled = true;
      stopForeground?.();
    };
  }, [courier?.id, trackedStage]);

  // Renvoi du tampon hors ligne pendant que l'écran est ouvert.
  useEffect(() => {
    if (!trackedStage) return;
    const timer = setInterval(() => {
      void flushCourierPoints().finally(() => setPending(pendingPointCount()));
    }, 15_000);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void flushCourierPoints();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [trackedStage]);

  const here = useMemo(() => {
    if (!courier) return null;
    if (typeof courier.lastLat === "number" && typeof courier.lastLng === "number") {
      return { lat: courier.lastLat, lng: courier.lastLng };
    }
    if (typeof courier.lat === "number" && typeof courier.lng === "number") {
      return { lat: courier.lat, lng: courier.lng };
    }
    return null;
  }, [courier]);

  async function run(
    job: Job,
    action: Action,
    extra: Record<string, unknown> = {},
  ): Promise<boolean> {
    setBusy(`${job.id}:${action}`);
    try {
      await flushCourierPoints();
      await api(`/api/courier/jobs/${job.id}/stage`, {
        method: "POST",
        body: JSON.stringify({ action, ...extra }),
      });
      await me.refetch();
      if (action === "deliver") void queryClient.invalidateQueries({ queryKey: ["deliveries"] });
      return true;
    } catch (cause) {
      // Étiquette créée entre-temps par la boutique : retrait par scan.
      if (cause instanceof ApiError && cause.body.code === "PARCEL_SCAN_REQUIRED") {
        void me.refetch();
        router.push("/courier-scan");
        return false;
      }
      showToast(cause instanceof Error ? friendlyError(cause) : "Action impossible", "error");
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function enableAlways() {
    const perms = await requestCourierLocationPermissions();
    if (!perms.servicesEnabled) {
      await openDeviceLocationSettings();
      return;
    }
    setNeedsAlways(perms.foreground && !perms.background);
    if (courier?.id && trackedStage) {
      setMode(await startCourierTracking(courier.id, profileForStage(trackedStage)));
    }
  }

  if (!token) {
    return (
      <View style={[styles.center, { paddingTop: insets.top + 24 }]}>
        <Text style={styles.title}>Courses</Text>
        <Pressable style={styles.cta} onPress={openAuth}>
          <Text style={styles.ctaText}>Se connecter</Text>
        </Pressable>
      </View>
    );
  }

  if (me.isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={c.primary} />
      </View>
    );
  }

  const topBar = (
    <View style={styles.topBar}>
      <IconBackButton color={c.text} />
      {onSettings ? (
        <Pressable
          style={styles.settings}
          onPress={onSettings}
          accessibilityRole="button"
          accessibilityLabel="Paramètres"
          hitSlop={6}
        >
          <Ionicons name="settings-outline" size={20} color={c.text} />
        </Pressable>
      ) : null}
    </View>
  );

  if (!courier) {
    const unknown = !(me.error instanceof ApiError) || me.error.status !== 404;
    return (
      <View style={[styles.root, { paddingTop: insets.top + 8, paddingHorizontal: 16 }]}>
        {topBar}
        {unknown && me.error ? (
          <ErrorState message={friendlyError(me.error)} onRetry={() => void me.refetch()} />
        ) : (
          <EmptyState
            icon="bicycle"
            title="Pas de compte livreur"
            body="Cet espace est réservé aux livreurs ajoutés par un partenaire de livraison."
          />
        )}
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom + 32,
          paddingHorizontal: 16,
          gap: 12,
        }}
      >
        {topBar}
        <Hero
          name={courier.name ?? "Livreur"}
          image={account.data?.user?.image ?? null}
          line={[courier.partner, courier.zone].filter(Boolean).join(" · ") || "Livreur"}
          badges={
            courier.available === undefined ? undefined : courier.available ? (
              <Badge tone="green" label="Disponible" />
            ) : (
              <Badge tone="orange" label="En pause : pas de nouvelle course" />
            )
          }
        />

        {/* Payé par sa société : le bloc ne reste que pour d'anciens gains à retirer. */}
        {courier.paidToCompany && !me.data?.wallet?.courierCents ? null : (
          <View style={styles.wallet}>
            <View style={styles.walletBody}>
              <Text style={styles.walletLabel}>Mes gains</Text>
              <Text style={styles.walletValue}>
                {formatMoney(me.data?.wallet?.courierCents ?? 0, me.data?.wallet?.currency)}
              </Text>
            </View>
            <Pressable
              style={styles.withdraw}
              onPress={() => router.push("/wallet")}
              accessibilityRole="button"
              accessibilityLabel="Retirer mes gains"
            >
              <Text style={styles.withdrawText}>Retirer</Text>
            </Pressable>
          </View>
        )}

        <Pressable
          style={styles.scanBtn}
          onPress={() => router.push("/courier-scan")}
          accessibilityRole="button"
          accessibilityLabel={t("parcelScanTitle")}
        >
          <MaterialCommunityIcons name="barcode-scan" size={20} color="#04281c" />
          <Text style={styles.scanBtnText}>{t("parcelScanTitle")}</Text>
        </Pressable>

        {me.data?.collections?.map((mission) => (
          <CollectionCard key={mission.reference} mission={mission} />
        ))}
        {me.data?.transfers?.map((transfer) => <TransferCard key={transfer.orderId} transfer={transfer} />)}
        {me.data?.collects?.map((collect) => (
          <CollectCard
            key={collect.id}
            collect={collect}
            paidToCompany={Boolean(courier.paidToCompany)}
            onDone={() => void me.refetch()}
          />
        ))}
        {me.data?.runs?.map((run) => (
          <RunCard key={run.id} run={run} paidToCompany={Boolean(courier.paidToCompany)} onDone={() => void me.refetch()} />
        ))}
        {me.data?.offers?.map((offer) => (
          <OfferCard key={offer.id} offer={offer} paidToCompany={Boolean(courier.paidToCompany)} onDone={() => void me.refetch()} />
        ))}
        {/* Une course seule et déjà acceptée n'a rien à ajouter à sa carte. */}
        {me.data?.missions
          ?.filter((mission) => mission.canAccept || mission.canCede || mission.offered || mission.jobIds.length > 1)
          .map((mission) => <MissionCard key={mission.id} mission={mission} onDone={() => void me.refetch()} />)}

        <Tabs
          options={[
            { key: "ongoing", label: jobs.length ? `En cours (${jobs.length})` : "En cours" },
            { key: "delivered", label: "Livrées" },
          ]}
          value={tab}
          onChange={setTab}
        />
        <DateFilter value={day} onChange={setDay} />

        {tab === "delivered" ? <DeliveryList scope={{}} state="delivered" filter={day} /> : null}

        {tab === "ongoing" && trackedStage ? (
          <GpsBanner
            mode={mode}
            needsAlways={needsAlways}
            pending={pending}
            onEnable={() => void enableAlways()}
          />
        ) : null}

        {tab === "ongoing" && hidden > 0 ? (
          <Pressable style={styles.hiddenJobs} onPress={() => setDay(ALL_DAYS)} accessibilityRole="button">
            <Text style={styles.hiddenText}>
              {plural(hidden, "course en cours", "courses en cours")} à une autre date
            </Text>
            <Text style={styles.hiddenLink}>Tout voir</Text>
          </Pressable>
        ) : null}

        {(tab === "ongoing" ? shown : []).map((job) => {
          const selected = open?.id === job.id;
          const actions = withParcelScan(job, primaryActions(job), t("parcelScanAction"));
          const canReport = STAGE_ORDER.includes(job.stage);
          return (
            <Pressable
              key={job.id}
              style={[styles.job, selected && styles.jobOn]}
              onPress={() => setOpenId(job.id)}
            >
              <View style={styles.jobHead}>
                <Text style={styles.jobTitle} numberOfLines={2}>
                  {job.product.title}
                  {(job.quantity ?? 1) > 1 ? ` × ${job.quantity}` : ""}
                </Text>
                <View style={styles.stagePill}>
                  <Text style={styles.stagePillText}>{job.stageLabel}</Text>
                </View>
              </View>
              <Row icon="storefront-outline" text={job.shop.name} />
              {job.shop.partner && job.shop.address ? (
                <Row icon="package-variant" text={`À prendre : ${job.shop.address}`} />
              ) : null}
              {job.parcel && !job.parcel.scannedAt ? (
                <Text style={[styles.parcel, job.parcel.ready ? styles.parcelReady : styles.parcelWait]}>
                  {job.parcel.ready ? t("parcelScanReadyAtShop") : t("parcelScanWaitingShop")}
                </Text>
              ) : null}
              {job.deliveryAddress ? (
                <Row
                  icon="map-marker-outline"
                  text={`${job.deliveryAddress}${job.deliveryCommune ? ` · ${job.deliveryCommune}` : ""}`}
                />
              ) : null}
              {job.buyer?.name ? (
                <Row icon="account-outline" text={job.buyer.name} />
              ) : null}
              <View style={styles.jobFoot}>
                <Text style={styles.meta}>
                  {job.createdAt ? `Commandée le ${formatDayTime(job.createdAt)}` : ""}
                </Text>
                {courier.paidToCompany ? null : (
                  <Text style={styles.gain}>Gain {formatMoney(gainOf(job), job.currency)}</Text>
                )}
              </View>

              <View style={styles.quick}>
                {/* Discussion avec le client (sa société la lit). */}
                <QuickBtn
                  icon="message-text-outline"
                  label="Message"
                  onPress={() => router.push(`/orders/${job.id}/chat` as never)}
                />
                {job.buyer?.phone ? (
                  <QuickBtn
                    icon="phone"
                    label="Client"
                    onPress={() => void Linking.openURL(`tel:${job.buyer?.phone}`)}
                  />
                ) : null}
                {job.shop.phone ? (
                  <QuickBtn
                    icon="storefront-outline"
                    label={job.shop.partner ? "Retrait" : "Business"}
                    onPress={() => void Linking.openURL(`tel:${job.shop.phone}`)}
                  />
                ) : null}
                {job.deliveryLat != null && job.deliveryLng != null ? (
                  <QuickBtn
                    icon="navigation-variant"
                    label="Itinéraire"
                    onPress={() => {
                      const target =
                        ["ASSIGNED", "COURIER_ARRIVING_AT_STORE"].includes(job.stage) &&
                        job.shop.lat != null &&
                        job.shop.lng != null
                          ? `${job.shop.lat},${job.shop.lng}`
                          : `${job.deliveryLat},${job.deliveryLng}`;
                      void Linking.openURL(
                        `https://www.google.com/maps/dir/?api=1&destination=${target}&travelmode=driving`,
                      );
                    }}
                  />
                ) : null}
                {canReport ? (
                  <QuickBtn
                    icon="alert-outline"
                    label="Incident"
                    onPress={() => setIncidentJob(job)}
                  />
                ) : null}
              </View>

              {job.stage === "DELIVERY_FAILED" && job.returnDeclaredAt ? (
                <Text style={{ color: "#f59e0b", fontWeight: "800", fontSize: 12, lineHeight: 17 }}>
                  {job.returnAuthorized
                    ? `Retour autorisé : rapporte le colis ${job.shop.partner ? "au point de retrait" : "au Business"}. Il reste sous ta responsabilité jusqu’à la confirmation de sa réception.`
                    : `Retour demandé : garde le colis en attendant l’accord ${job.shop.partner ? "du point de retrait" : "du Business"}.`}
                </Text>
              ) : null}

              {actions.map((item) => {
                const key = `${job.id}:${item.action}`;
                return (
                  <Pressable
                    key={item.action}
                    style={[styles.go, busy === key && { opacity: 0.6 }]}
                    disabled={Boolean(busy)}
                    onPress={() => {
                      if (item.action === "deliver") setDeliverJob(job);
                      else if (item.action === "pickup" && job.parcel) router.push("/courier-scan");
                      else void run(job, item.action);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={item.label}
                  >
                    <MaterialCommunityIcons
                      name={item.icon as keyof typeof MaterialCommunityIcons.glyphMap}
                      size={20}
                      color="#04281c"
                    />
                    <Text style={styles.goText}>{busy === key ? "…" : item.label}</Text>
                  </Pressable>
                );
              })}
              {job.stage === "DELIVERED" ? (
                <Text style={styles.meta}>Remis · en attente de la confirmation du client</Text>
              ) : null}
            </Pressable>
          );
        })}

        {tab === "ongoing" && shown.length === 0 ? (
          <EmptyState
            icon="bicycle"
            title={["Aucune course en cours", dayFilterText(day)].filter(Boolean).join(" ")}
            body={hidden > 0 ? undefined : "Les nouvelles courses apparaissent ici dès qu’on te les confie."}
          />
        ) : null}

        {tab === "ongoing" && open && open.deliveryLat != null && open.deliveryLng != null ? (
          <ParcelMap
            mode="courier"
            live={open.gpsActive}
            courier={here}
            destination={{ lat: open.deliveryLat, lng: open.deliveryLng }}
            label={open.stageLabel}
          />
        ) : null}
      </ScrollView>

      <DeliverSheet
        key={deliverJob?.id ?? "deliver"}
        job={deliverJob}
        onClose={() => setDeliverJob(null)}
        onDone={async (job, proofUrl) => {
          const ok = await run(job, "deliver", proofUrl ? { proofUrl } : {});
          if (ok) {
            showToast("Livraison confirmée", "success");
            setDeliverJob(null);
          }
        }}
      />
      <IncidentSheet
        key={incidentJob?.id ?? "incident"}
        job={incidentJob}
        onClose={() => setIncidentJob(null)}
        onSubmit={async (job, type, note, photo, stop) => {
          if (stop) {
            const ok = await run(job, "fail", { incidentType: type, note, proofUrl: photo });
            if (ok) setIncidentJob(null);
            return;
          }
          try {
            await api(`/api/courier/jobs/${job.id}/incident`, {
              method: "POST",
              body: JSON.stringify({ type, note, photoUrl: photo }),
            });
            showToast("Incident signalé", "success");
            setIncidentJob(null);
          } catch (cause) {
            showToast(cause instanceof Error ? friendlyError(cause) : "Échec", "error");
          }
        }}
      />
    </View>
  );
}

/** QR montré à chaque boutique de la tournée : il prouve qui est le livreur. */
function CollectionCard({ mission }: { mission: NonNullable<CourierMe["collections"]>[number] }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ backgroundColor: c.card, borderColor: c.cardBorder, borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 }}>
      <Text style={{ color: c.text, fontSize: 15, fontWeight: "800" }}>Collecte {mission.reference}</Text>
      {mission.stops.map((stop) => (
        <Text key={stop.shopId} style={{ color: stop.collected === stop.parcels ? "#16A34A" : c.textMuted }}>
          {stop.name} · {stop.collected}/{stop.parcels} colis récupéré(s)
        </Text>
      ))}
      <Pressable onPress={() => setOpen((on) => !on)} accessibilityRole="button">
        <Text style={{ color: c.text, fontWeight: "800" }}>
          {open ? "Masquer le QR de collecte" : "Afficher mon QR de collecte"}
        </Text>
      </Pressable>
      {open ? (
        <View style={{ alignSelf: "center", backgroundColor: "#FFFFFF", padding: 10, borderRadius: 10 }}>
          <QrCode value={mission.qrPayload} size={220} accessibilityLabel="QR de collecte" />
        </View>
      ) : null}
    </View>
  );
}

function GpsBanner({
  mode,
  needsAlways,
  pending,
  onEnable,
}: {
  mode: TrackingMode;
  needsAlways: boolean;
  pending: number;
  onEnable: () => void;
}) {
  const styles = useStyles();
  const ok = mode === "background";
  return (
    <View style={[styles.gps, ok ? styles.gpsOk : styles.gpsWarn]}>
      <MaterialCommunityIcons
        name={ok ? "crosshairs-gps" : "crosshairs-question"}
        size={20}
        color={ok ? BRAND.green : "#fbbf24"}
      />
      <View style={{ flex: 1 }}>
        <Text style={styles.gpsTitle}>
          {ok
            ? "Position partagée avec le client"
            : mode === "foreground"
              ? "Position partagée seulement écran ouvert"
              : "Position non partagée"}
        </Text>
        <Text style={styles.gpsText}>
          {ok
            ? "Le suivi continue écran éteint et s’arrête à la fin de la course."
            : needsAlways
              ? "Autorise la position « Toujours » pour que le client te suive écran éteint."
              : "Active la localisation pour que le client suive la course."}
          {pending > 0 ? ` · ${pending} point(s) en attente de réseau` : ""}
        </Text>
      </View>
      {!ok ? (
        <Pressable onPress={onEnable} style={styles.gpsBtn} accessibilityRole="button">
          <Text style={styles.gpsBtnText}>Activer</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Row({ icon, text }: { icon: string; text: string }) {
  const c = useColors();
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <MaterialCommunityIcons
        name={icon as keyof typeof MaterialCommunityIcons.glyphMap}
        size={15}
        color={c.textMuted}
      />
      <Text style={styles.meta} numberOfLines={2}>
        {text}
      </Text>
    </View>
  );
}

function QuickBtn({
  icon,
  label,
  onPress,
}: {
  icon: string;
  label: string;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable style={styles.quickBtn} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <MaterialCommunityIcons
        name={icon as keyof typeof MaterialCommunityIcons.glyphMap}
        size={18}
        color={BRAND.green}
      />
      <Text style={styles.quickText}>{label}</Text>
    </Pressable>
  );
}

/** Un QR refusé reste souvent devant la caméra : il n'est pas renvoyé tout de suite. */
const SAME_QR_MS = 5000;

/**
 * Remise au client : code / QR du client (preuve fiable, route handover
 * existante) puis photo facultative.
 */
function DeliverSheet({
  job,
  onClose,
  onDone,
}: {
  job: Job | null;
  onClose: () => void;
  onDone: (job: Job, proofUrl: string | null) => Promise<void>;
}) {
  const fenetre = useFenetre();
  const c = useColors();
  const styles = useStyles();
  const [code, setCode] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [step, setStep] = useState<"idle" | "code" | "photo" | "send">("idle");
  const [permission, requestPermission] = useCameraPermissions();
  // La caméra renvoie le même QR plusieurs fois par seconde.
  const seen = useRef({ raw: "", until: 0 });
  const close = useGuardedClose(onClose, { dirty: Boolean(photo), busy: step !== "idle" });

  if (!job) return null;
  const current = job;

  function onScan(raw: string) {
    if (!raw || (raw === seen.current.raw && Date.now() < seen.current.until)) return;
    seen.current = { raw, until: Date.now() + SAME_QR_MS };
    const proof = readHandoverProof(raw, "camera");
    if ("error" in proof) showToast(proof.error, "error");
    else void submit(raw);
  }

  async function submit(scanned?: string) {
    const raw = (scanned ?? code).trim();
    if (!raw) {
      showToast("Scanne le QR du client, ou saisis le code affiché dessous", "error");
      return;
    }
    setStep("code");
    try {
      await api("/api/orders/handover/confirm", {
        method: "POST",
        // Toujours la course ouverte : le QR d'un autre colis est refusé.
        body: JSON.stringify(
          /^(\{|CHIPSHOP)/.test(raw)
            ? { orderId: current.id, qrPayload: raw }
            : { orderId: current.id, code: raw },
        ),
      });
    } catch (cause) {
      // Déjà scanné : on continue vers la confirmation.
      if (!(cause instanceof ApiError && cause.status === 409)) {
        showToast(cause instanceof Error ? friendlyError(cause) : "Code non reconnu", "error");
        setStep("idle");
        return;
      }
    }
    setStep("send");
    await onDone(current, photo);
    setStep("idle");
  }

  async function takePhoto() {
    setStep("photo");
    try {
      const url = await captureKycPhoto("back");
      if (url) setPhoto(url);
    } catch (cause) {
      showToast(cause instanceof Error ? friendlyError(cause) : "Photo impossible", "error");
    } finally {
      setStep("idle");
    }
  }

  return (
    <Modal transparent animationType="slide" visible onRequestClose={close}>
      <Pressable style={[styles.backdrop, fenetre.fond]} onPress={close} />
      <View style={[styles.modal, fenetre.feuille]}>
        <Text style={styles.modalTitle}>Remettre le colis</Text>
        <Text style={styles.modalHint}>
          Demande au client d’ouvrir sa commande, puis scanne son QR ou saisis le code affiché dessous.
        </Text>
        {permission?.granted ? (
          <View style={styles.camera}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={step === "idle" ? ({ data }) => onScan(data ?? "") : undefined}
            />
          </View>
        ) : permission ? (
          <Pressable
            style={styles.secondary}
            accessibilityRole="button"
            onPress={() => void (permission.canAskAgain ? requestPermission() : Linking.openSettings())}
          >
            <MaterialCommunityIcons name="qrcode-scan" size={18} color={c.text} />
            <Text style={styles.secondaryText}>
              {permission.canAskAgain ? "Scanner le QR du client" : "Autoriser la caméra dans les réglages"}
            </Text>
          </Pressable>
        ) : null}
        <TextInput
          value={code}
          onChangeText={setCode}
          placeholder="Code de remise"
          placeholderTextColor={c.textMuted}
          autoCapitalize="characters"
          style={styles.input}
        />
        <Pressable style={styles.secondary} onPress={() => void takePhoto()} disabled={step !== "idle"}>
          <MaterialCommunityIcons name="camera-outline" size={18} color={c.text} />
          <Text style={styles.secondaryText}>
            {step === "photo" ? "…" : photo ? "Photo ajoutée ✓" : "Photo du colis remis (facultatif)"}
          </Text>
        </Pressable>
        <Pressable
          style={[styles.go, step !== "idle" && { opacity: 0.6 }]}
          disabled={step !== "idle"}
          onPress={() => void submit()}
        >
          <Text style={styles.goText}>
            {step === "code" || step === "send" ? "…" : "Confirmer la livraison"}
          </Text>
        </Pressable>
      </View>
    </Modal>
  );
}

function IncidentSheet({
  job,
  onClose,
  onSubmit,
}: {
  job: Job | null;
  onClose: () => void;
  onSubmit: (job: Job, type: string, note: string, photo: string | null, stop: boolean) => Promise<void>;
}) {
  const fenetre = useFenetre();
  const c = useColors();
  const styles = useStyles();
  const [type, setType] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const close = useGuardedClose(onClose, { dirty: Boolean(note.trim() || photos.length), busy: sending });

  if (!job) return null;
  const current = job;

  async function send(stop: boolean) {
    if (!type) {
      showToast("Choisis un motif", "error");
      return;
    }
    setSending(true);
    await onSubmit(current, type, note.trim(), photos[0] ?? null, stop);
    setSending(false);
  }

  return (
    <Modal transparent animationType="slide" visible onRequestClose={close}>
      <Pressable style={[styles.backdrop, fenetre.fond]} onPress={close} />
      <View style={[styles.modal, fenetre.feuille]}>
        <Text style={styles.modalTitle}>Signaler un incident</Text>
        <View style={styles.chips}>
          {INCIDENTS.map((item) => (
            <Pressable
              key={item.key}
              onPress={() => setType(item.key)}
              style={[styles.chip, type === item.key && styles.chipOn]}
            >
              <Text style={[styles.chipText, type === item.key && styles.chipTextOn]}>
                {item.label}
              </Text>
            </Pressable>
          ))}
        </View>
        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder="Détails (facultatif)"
          placeholderTextColor={c.textMuted}
          multiline
          style={[styles.input, { minHeight: 70 }]}
        />
        <PhotoInput photos={photos} onChange={setPhotos} />
        <Pressable style={styles.secondary} disabled={sending} onPress={() => void send(false)}>
          <Text style={styles.secondaryText}>Signaler et continuer la course</Text>
        </Pressable>
        <Pressable
          style={[styles.danger, sending && { opacity: 0.6 }]}
          disabled={sending}
          onPress={() => void send(true)}
        >
          <Text style={styles.dangerText}>{sending ? "…" : "Livraison impossible"}</Text>
        </Pressable>
        <Text style={styles.modalHint}>
          « Livraison impossible » arrête la course. Garde le colis : tu demanderas ensuite son retour{" "}
          {current.shop.partner ? "au point de retrait" : "au Business"}.
        </Text>
      </View>
    </Modal>
  );
}

const makeStyles = (c: ThemeColors) => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.background },
  scroll: { flex: 1, backgroundColor: c.background },
  center: {
    flex: 1,
    backgroundColor: c.background,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  settings: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: HAIRLINE,
    backgroundColor: c.card,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: c.text, fontSize: 26, fontWeight: "800" },
  scanBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: BRAND.green,
    borderRadius: 14,
    paddingHorizontal: 14,
    minHeight: 48,
  },
  scanBtnText: { color: "#04281c", fontWeight: "800", fontSize: 15 },
  hiddenJobs: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 14,
    backgroundColor: "rgba(255,102,0,0.12)",
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  hiddenText: { color: c.text, flex: 1, fontSize: 13, lineHeight: 18, fontWeight: "600" },
  hiddenLink: { color: c.primary, fontSize: 13, fontWeight: "800" },
  parcel: { fontSize: 12, fontWeight: "700", alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, overflow: "hidden" },
  parcelReady: { color: "#04281c", backgroundColor: BRAND.green },
  parcelWait: { color: "#fbbf24", backgroundColor: "rgba(251,191,36,0.14)" },
  wallet: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: HAIRLINE,
    borderRadius: 18,
    padding: 16,
  },
  walletBody: { flex: 1, minWidth: 0 },
  walletLabel: { color: c.textMuted, fontSize: 13, fontWeight: "700" },
  walletValue: { color: c.emerald, fontSize: 26, fontWeight: "800" },
  withdraw: {
    minHeight: 44,
    borderRadius: 14,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.primary,
  },
  withdrawText: { color: c.primaryForeground, fontSize: 14, fontWeight: "800" },
  gps: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
  },
  gpsOk: { borderColor: "rgba(0,200,83,0.35)", backgroundColor: "rgba(0,200,83,0.08)" },
  gpsWarn: { borderColor: "rgba(251,191,36,0.4)", backgroundColor: "rgba(251,191,36,0.08)" },
  gpsTitle: { color: c.text, fontWeight: "800", fontSize: 13 },
  gpsText: { color: c.textMuted, fontSize: 12, marginTop: 2, lineHeight: 17 },
  gpsBtn: { backgroundColor: "#fbbf24", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  gpsBtnText: { color: "#1f1300", fontWeight: "800", fontSize: 12 },
  job: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: HAIRLINE,
    backgroundColor: c.card,
    padding: 14,
    gap: 6,
  },
  jobOn: { borderColor: "rgba(0,200,83,0.45)" },
  jobHead: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  jobTitle: { color: c.text, fontSize: 15, lineHeight: 20, fontWeight: "800", flex: 1 },
  jobFoot: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  gain: { color: c.emerald, fontSize: 15, fontWeight: "800" },
  stagePill: {
    backgroundColor: "rgba(0,200,83,0.14)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  stagePillText: { color: c.emerald, fontSize: 11, fontWeight: "800" },
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  meta: { color: c.textMuted, fontSize: 13, lineHeight: 18, flexShrink: 1 },
  quick: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  quickBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: HAIRLINE,
    paddingHorizontal: 10,
    minHeight: 40,
  },
  quickText: { color: c.text, fontSize: 12, fontWeight: "700" },
  go: {
    marginTop: 8,
    backgroundColor: BRAND.green,
    borderRadius: 14,
    paddingVertical: 13,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  goText: { color: "#04281c", fontWeight: "800" },
  cta: {
    backgroundColor: BRAND.green,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  ctaText: { color: "#04281c", fontWeight: "800" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)" },
  modal: {
    backgroundColor: c.sheet,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 18,
    paddingBottom: 34,
    gap: 12,
  },
  modalTitle: { color: c.text, fontSize: 20, fontWeight: "800" },
  modalHint: { color: c.textMuted, lineHeight: 19 },
  camera: { height: 200, borderRadius: 14, overflow: "hidden", backgroundColor: "#000" },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: HAIRLINE,
    color: c.text,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  secondary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: HAIRLINE,
    paddingVertical: 12,
  },
  secondaryText: { color: c.text, fontWeight: "700" },
  danger: {
    backgroundColor: "#DC2626",
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: "center",
  },
  dangerText: { color: "#fff", fontWeight: "800" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: HAIRLINE,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipOn: { borderColor: BRAND.green, backgroundColor: "rgba(0,200,83,0.14)" },
  chipText: { color: c.text, fontSize: 13 },
  chipTextOn: { color: c.emerald, fontWeight: "800" },
});

const STYLES = { light: makeStyles(palettes.light), dark: makeStyles(palettes.dark) };

function useStyles() {
  return STYLES[usePrefs((state) => state.theme)];
}
