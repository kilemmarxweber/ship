import { useFenetre } from "@/components/layout/Colonne";
import { Modal } from "@/components/ui/Modal";
import { askConfirm } from "@/src/confirm";
import { safeBack } from "@/src/nav";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { Ionicons } from "@expo/vector-icons";
import {
    keepPreviousData,
    useQuery,
    useQueryClient,
} from "@tanstack/react-query";
import { Image } from "expo-image";
import { useKeepAwake } from "expo-keep-awake";
import { LinearGradient } from "expo-linear-gradient";
import { type Href, router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
    ActivityIndicator,
    AppState,
    Keyboard,
    Platform,
    Pressable,
    Share,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BuySheet } from "@/components/feed/Sheets";
import { LiveComments } from "@/components/live/LiveComments";
import { LiveGiftSheet } from "@/components/live/LiveGiftSheet";
import { LiveGuestQueue } from "@/components/live/LiveGuestQueue";
import { LiveKitGate } from "@/components/live/LiveKitGate";
import {
    LIVE_PURCHASE_FX_MS,
    LiveLikeRise,
    type LiveFx,
} from "@/components/live/LiveLikeRise";
import {
    LiveCatalogSync,
    LiveFilterStrip,
    LiveFlipButton,
    LiveHostAvButtons,
    LiveKitVideo,
    LiveScreenShareBanner,
    LiveScreenShareHost,
} from "@/components/live/LiveMedia";
import { LiveCheckoutSheet } from "@/components/live/LiveCheckoutSheet";
import {
    LivePresentedCard,
    LiveProductsSheet,
} from "@/components/live/LiveProductsSheet";
import { PromoterHeader, PromoterPanel, usePromoterLive } from "@/components/live/PromoterHost";
import { LiveViewersSheet } from "@/components/live/LiveViewersSheet";
import { LiveWaiting } from "@/components/live/LiveWaiting";
import { SheetReduce } from "@/components/ui/SheetReduce";
import { api, ApiError, apiOrigin, apiPayment, mediaUrl } from "@/src/api";
import type { LiveCheckoutLine } from "@/src/cart-in-live";
import { compactCount, formatMoney } from "@/src/format";
import {
    formatLiveClock,
    type LiveChat,
    type LiveDetail,
    type LiveGuest,
    type LivePurchaseBurst,
    type LiveSfuToken,
    type LiveViewer,
} from "@/src/live";
import { isLiveRtcAvailable } from "@/src/live-rtc";
import {
    LIVE_STAGE_LAYOUTS,
    normalizeStageLayout,
} from "@/src/live-stage-layout";
import { isSellerOfShop, useMe } from "@/src/me";
import { usePageBack } from "@/src/nav/back";
import {
    clearPaymentIdempotencyKey,
    paymentIdempotencyKey,
} from "@/src/pay-idempotency";
import { openReport } from "@/src/report";
import { useSession } from "@/src/session";
import { colors } from "@/src/theme";
import { showToast } from "@/src/toast";
import type { Product } from "@/src/types";
import { openedInCreatorLive } from "@/src/creator-link";
import { friendlyError } from "@/src/errors";
import { usePartnerAccount } from "@/src/work-account";

function LiveKeepAwake() {
  useKeepAwake("shipshop-live");
  return null;
}

export function LiveScreen({ liveId }: { liveId: string }) {
  const fenetre = useFenetre();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const me = useMe();
  const [chat, setChat] = useState("");
  const [busy, setBusy] = useState(false);
  const [buyProduct, setBuyProduct] = useState<Product | null>(null);
  /** Produit dont la fiche complète (tailles, couleurs) se charge. */
  const [buyingId, setBuyingId] = useState<string | null>(null);
  /** Paiement ouvert par-dessus le direct. */
  const [checkout, setCheckout] = useState<LiveCheckoutLine | null>(null);
  const [bagOpen, setBagOpen] = useState(false);
  /**
   * Liste produits côté viewer : ouverte par lui (sac) ou quand le vendeur
   * montre la sienne. `follow` = suit le défilement / produit du vendeur.
   */
  const [viewerSheet, setViewerSheet] = useState({ open: false, follow: false });
  /** Liste à rouvrir après l'achat (deux Modal ne se superposent pas sur iOS). */
  const [resumeSheet, setResumeSheet] = useState<{ follow: boolean } | null>(
    null,
  );
  const [lastShared, setLastShared] = useState(false);
  /**
   * Invité sur scène : cam / micro voulus localement, le temps que le
   * serveur confirme (un poll parti avant l'écriture ne les contredit pas).
   */
  const [avHold, setAvHold] = useState<{ camera?: boolean; mic?: boolean }>(
    {},
  );
  const avHoldTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [peerCatalog, setPeerCatalog] = useState<{
    open: boolean;
    presentedProductId: string | null;
    scrollY: number;
  }>({ open: false, presentedProductId: null, scrollY: 0 });
  const [localPresented, setLocalPresented] = useState<string | null>(null);
  const [localScroll, setLocalScroll] = useState(0);
  const [giftOpen, setGiftOpen] = useState(false);
  /** Partenaire de livraison : il regarde, sans acheter ni offrir. */
  const partner = usePartnerAccount();
  const [layoutPickerOpen, setLayoutPickerOpen] = useState(false);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [localViewers, setLocalViewers] = useState<LiveViewer[]>([]);
  const [localViewerCount, setLocalViewerCount] = useState<number | null>(null);
  const [localQualifiedCount, setLocalQualifiedCount] = useState(0);
  const [hostDenied, setHostDenied] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [chatVisible, setChatVisible] = useState(true);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [localChats, setLocalChats] = useState<LiveChat[]>([]);
  const [stageFx, setStageFx] = useState<LiveFx[]>([]);
  const skipLikeFx = useRef(0);
  const skipGiftFx = useRef(0);
  /** Cadeaux / achats déjà joués (ids serveur) : chacun une seule fois. */
  const seenFx = useRef(new Set<string>());
  /** Prochain créneau libre : les achats s'enchaînent sans se chevaucher. */
  const purchaseSlot = useRef(0);
  const lastTap = useRef(0);
  const prevPending = useRef(0);
  const sessionKey = token ?? "guest";
  const rtcAvailable = isLiveRtcAvailable();

  const spawnFx = useCallback(
    (
      kind: LiveFx["kind"],
      amountCents?: number,
      purchase?: LivePurchaseBurst,
      durationMs = 2100,
    ) => {
      const id = `fx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setStageFx((prev) => [
        ...prev.slice(-3),
        { id, kind, amountCents, purchase },
      ]);
      setTimeout(() => {
        setStageFx((prev) => prev.filter((row) => row.id !== id));
      }, durationMs);
    },
    [],
  );

  /**
   * Effets envoyés par le serveur (cadeau, achat d'un viewer) : joués chez
   * tout le monde. Au premier chargement on marque l'existant comme vu.
   */
  const playStageBursts = useCallback(
    (next: LiveDetail, play: boolean) => {
      const seen = seenFx.current;
      const gift = next.lastGiftBurst;
      if (gift?.id && !seen.has(gift.id)) {
        seen.add(gift.id);
        if (play && Date.now() - skipGiftFx.current > 900) {
          spawnFx("gift", gift.amountCents);
        }
      }
      for (const purchase of next.purchaseBursts ?? []) {
        if (seen.has(purchase.id)) continue;
        seen.add(purchase.id);
        if (!play) continue;
        const now = Date.now();
        const start = Math.max(now, purchaseSlot.current);
        purchaseSlot.current = start + LIVE_PURCHASE_FX_MS;
        setTimeout(() => {
          spawnFx(
            "purchase",
            purchase.amountCents,
            purchase,
            LIVE_PURCHASE_FX_MS,
          );
        }, start - now);
      }
    },
    [spawnFx],
  );

  const liveQuery = useQuery({
    queryKey: ["live", liveId, sessionKey],
    queryFn: async () => {
      const seen = queryClient.getQueryData(["live", liveId, sessionKey]);
      const qs = seen ? "" : "?countView=1";
      const data = await api<{ live: LiveDetail }>(
        `/api/growth/lives/${liveId}${qs}`,
      );
      if (data.live) playStageBursts(data.live, Boolean(seen));
      return data;
    },
    refetchInterval: (query) =>
      query.state.data?.live?.status === "ENDED" ? false : 1200,
  });

  const live = liveQuery.data?.live;
  // Boutique qui diffuse (même sans produit présenté).
  const shop = live?.shop ?? live?.product?.shop;
  const isHost = Boolean(
    !hostDenied &&
    live &&
    ((me.data?.id && live.user?.id === me.data.id) ||
      // Live d'un promoteur : le Business présenté n'en est pas le diffuseur.
      (!live.creatorPromo &&
        shop?.id &&
        isSellerOfShop(me.data, {
          id: shop.id,
          ownerUserId: live.user?.id,
        }))),
  );
  const ended = live?.status === "ENDED";
  const paused = live?.status === "PAUSED";
  // Promoteur diffusant pour un autre Business : sa propre vue (ShopCreator).
  const promoterHost = isHost && Boolean(live?.creatorPromo);
  const promo = usePromoterLive(liveId, promoterHost && !ended);
  const [panelHeight, setPanelHeight] = useState(0);
  const hostPending = Boolean(token && me.isLoading && !hostDenied);
  const showPaused = paused && !isHost && !hostPending;
  const shopName = shop?.name?.trim() || "Business";
  const shopAvatar = mediaUrl(shop?.logoUrl);

  const sfuQuery = useQuery({
    queryKey: ["live-sfu", liveId, sessionKey],
    enabled: Boolean(live && !ended),
    staleTime: 4 * 60_000,
    placeholderData: keepPreviousData,
    retry: 2,
    queryFn: () => api<LiveSfuToken>(`/api/growth/lives/${liveId}/sfu-token`),
  });
  const sfu = sfuQuery.data?.token && sfuQuery.data.url ? sfuQuery.data : null;
  const sfuReady = Boolean(sfu);
  const canPublish = Boolean(isHost || sfu?.canPublish);

  const applyLive = useCallback(
    (next: LiveDetail) => {
      queryClient.setQueryData<{ live: LiveDetail }>(
        ["live", liveId, sessionKey],
        (prev) => {
          const before = prev?.live;
          playStageBursts(next, Boolean(before));
          if (before) {
            const likeDelta = (next.likeCount ?? 0) - (before.likeCount ?? 0);
            if (likeDelta > 0 && Date.now() - skipLikeFx.current > 900) {
              spawnFx("like");
            }
          }
          return {
            live: {
              ...(prev?.live ?? next),
              ...next,
              user: next.user ?? prev?.live.user,
              product: next.product ?? prev?.live.product,
              chats: Array.isArray(next.chats)
                ? next.chats
                : (prev?.live.chats ?? next.chats),
              guests: Array.isArray(next.guests)
                ? next.guests
                : (prev?.live.guests ?? next.guests),
              myGuest:
                next.myGuest !== undefined
                  ? next.myGuest
                  : (prev?.live.myGuest ?? next.myGuest),
              overlays: Array.isArray(next.overlays)
                ? next.overlays
                : (prev?.live.overlays ?? next.overlays),
              catalogOpen:
                typeof next.catalogOpen === "boolean"
                  ? next.catalogOpen
                  : Boolean(prev?.live.catalogOpen),
              presentedProductId:
                next.presentedProductId !== undefined
                  ? next.presentedProductId
                  : (prev?.live.presentedProductId ?? null),
              catalogScrollY:
                typeof next.catalogScrollY === "number"
                  ? next.catalogScrollY
                  : (prev?.live.catalogScrollY ?? 0),
              catalogProducts: Array.isArray(next.catalogProducts)
                ? next.catalogProducts
                : (prev?.live.catalogProducts ?? next.catalogProducts),
              lastGiftBurst:
                next.lastGiftBurst !== undefined
                  ? next.lastGiftBurst
                  : (prev?.live.lastGiftBurst ?? null),
              purchaseBursts: Array.isArray(next.purchaseBursts)
                ? next.purchaseBursts
                : (prev?.live.purchaseBursts ?? []),
              shop: next.shop !== undefined ? next.shop : prev?.live.shop,
            },
          };
        },
      );
    },
    [liveId, playStageBursts, queryClient, sessionKey, spawnFx],
  );

  const hostPost = useCallback(
    async (body: Record<string, unknown>) => {
      try {
        const data = await api<{
          live?: LiveDetail;
          guests?: LiveGuest[];
          guest?: LiveGuest;
        }>(`/api/growth/lives/${liveId}`, {
          method: "POST",
          body: JSON.stringify(body),
        });
        if (data.live) applyLive(data.live);
        if (data.guests || data.guest) {
          queryClient.setQueryData<{ live: LiveDetail }>(
            ["live", liveId, sessionKey],
            (prev) =>
              prev
                ? {
                    live: {
                      ...prev.live,
                      guests: data.guests ?? prev.live.guests,
                      myGuest:
                        body.action === "guest_accept" ||
                        body.action === "guest_refuse"
                          ? prev.live.myGuest
                          : (data.guest ?? prev.live.myGuest),
                    },
                  }
                : prev,
          );
        }
        return true;
      } catch (cause) {
        if (
          cause instanceof ApiError &&
          (String(body.action ?? "").startsWith("guest_") ||
            body.action === "catalog" ||
            body.action === "stage_layout" ||
            body.action === "guest_join_lock")
        ) {
          showToast(cause.message, "error");
          return false;
        }
        if (cause instanceof ApiError && cause.status === 403) {
          setHostDenied(true);
        }
        return false;
      }
    },
    [applyLive, liveId, queryClient, sessionKey],
  );

  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      (event) => setKeyboardHeight(event.endCoordinates.height),
    );
    const hide = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setKeyboardHeight(0),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    if (!ended) return;
    void queryClient.invalidateQueries({ queryKey: ["lives"] });
    void queryClient.invalidateQueries({ queryKey: ["growth-lives"] });
  }, [ended, queryClient]);

  useEffect(() => {
    if (!live?.startedAt) return;
    const start = new Date(live.startedAt).getTime();
    const beat = () =>
      setElapsed(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    beat();
    const timer = setInterval(beat, 1000);
    return () => clearInterval(timer);
  }, [live?.startedAt]);

  useEffect(() => {
    if (!isHost || ended) return;
    const beat = () => {
      void hostPost({ action: "heartbeat", reason: "auto_resume" });
    };
    beat();
    const timer = setInterval(beat, 15_000);
    const app = AppState.addEventListener("change", (state) => {
      if (state === "active") beat();
    });
    return () => {
      clearInterval(timer);
      app.remove();
    };
  }, [ended, hostPost, isHost]);

  // Présence viewers — compte exact + liste (host)
  useEffect(() => {
    if (!live?.id || ended) return;
    let cancelled = false;
    const peerKey = me.data?.id ?? `anon:${sessionKey}`;
    const ping = async () => {
      try {
        const data = await api<{
          viewerCount?: number;
          qualifiedViewerCount?: number;
          viewers?: LiveViewer[];
        }>(`/api/growth/lives/${liveId}/presence`, {
          method: "POST",
          body: JSON.stringify({
            peerKey,
            displayName: "Viewer",
          }),
        });
        if (cancelled) return;
        if (typeof data.viewerCount === "number") {
          setLocalViewerCount(data.viewerCount);
        }
        if (typeof data.qualifiedViewerCount === "number") {
          setLocalQualifiedCount(data.qualifiedViewerCount);
        }
        if (data.viewers) setLocalViewers(data.viewers);
      } catch {
        /* offline / table absente */
      }
    };
    void ping();
    const timer = setInterval(() => void ping(), 20_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
      void api(`/api/growth/lives/${liveId}/presence`, {
        method: "POST",
        body: JSON.stringify({ action: "leave", peerKey }),
      }).catch(() => undefined);
    };
  }, [ended, live?.id, liveId, me.data?.id, sessionKey]);

  const wasOnStage = useRef(false);
  useEffect(() => {
    const onStage = live?.myGuest?.status === "ON_STAGE";
    if (isHost || onStage === wasOnStage.current) {
      wasOnStage.current = onStage;
      return;
    }
    wasOnStage.current = onStage;
    // Monte → jeton qui publie ; descend → jeton spectateur (cam / micro
    // coupés, son repassé en mode média).
    void queryClient.invalidateQueries({
      queryKey: ["live-sfu", liveId, sessionKey],
    });
  }, [isHost, live?.myGuest?.status, liveId, queryClient, sessionKey]);

  useEffect(() => {
    return () => {
      if (avHoldTimer.current) clearTimeout(avHoldTimer.current);
    };
  }, []);

  const myGuest = live?.myGuest ?? null;
  const onStageGuest = !isHost && myGuest?.status === "ON_STAGE";
  const stageCount =
    live?.guests?.filter((row) => row.status === "ON_STAGE").length ?? 0;
  // ≥ 2 invités : parole à tour de rôle, le vendeur la donne.
  const micLocked = onStageGuest && stageCount >= 2 && !myGuest?.hasFloor;
  const guestCameraOn = avHold.camera ?? (myGuest?.cameraOn !== false);
  const guestMicOn = avHold.mic ?? (myGuest?.micOn !== false && !micLocked);
  const publishCamera = isHost
    ? live?.cameraOn !== false
    : onStageGuest && guestCameraOn;
  const publishMic = isHost ? live?.micOn !== false : onStageGuest && guestMicOn;

  /** Invité : cam / micro → actions invité (le serveur refuse camera / mic). */
  async function setGuestAv(kind: "camera" | "mic", next: boolean) {
    setAvHold((cur) => ({ ...cur, [kind]: next }));
    if (avHoldTimer.current) clearTimeout(avHoldTimer.current);
    const ok = await hostPost(
      kind === "camera"
        ? { action: "guest_camera", cameraOn: next }
        : { action: "guest_mic", micOn: next },
    );
    if (!ok) {
      // Refusé : retour à l'état serveur (le message est déjà affiché).
      setAvHold((cur) => {
        const rest = { ...cur };
        delete rest[kind];
        return rest;
      });
      return;
    }
    avHoldTimer.current = setTimeout(() => setAvHold({}), 2500);
  }

  async function raiseHand() {
    if (myGuest?.handRaised) {
      showToast("Main levée — attends que le vendeur te donne la parole", "info");
      return;
    }
    const ok = await hostPost({ action: "guest_raise_hand" });
    if (ok) {
      showToast("Main levée — le vendeur va te donner la parole", "success");
    }
  }

  /** Achat : fiche complète d'abord (tailles, couleurs, stock). */
  async function openBuy(product: Product) {
    if (buyingId) return;
    if (viewerSheet.open) {
      setResumeSheet({ follow: viewerSheet.follow });
      setViewerSheet((cur) => ({ ...cur, open: false }));
    }
    if (live?.creatorPromo) openedInCreatorLive(product.id, liveId);
    setBuyingId(product.id);
    let full = product;
    try {
      const data = await api<{ product?: Product }>(
        `/api/products/${product.id}`,
      );
      if (data.product) {
        full = {
          ...product,
          ...data.product,
          colors: data.product.colors ?? [],
          sizes: data.product.sizes ?? [],
          shop: { ...product.shop, ...data.product.shop },
        };
      }
    } catch {
      /* fiche partielle : l'achat reste possible */
    }
    setBuyingId(null);
    setBuyProduct(full);
  }

  function endCheckout(paid: boolean) {
    setCheckout(null);
    // Abandon : la liste d'où l'on venait se rouvre. Payé : retour à la vidéo.
    if (!paid && resumeSheet) setViewerSheet({ open: true, follow: resumeSheet.follow });
    setResumeSheet(null);
  }

  function closeBuy() {
    setBuyProduct(null);
    if (resumeSheet) {
      setViewerSheet({ open: true, follow: resumeSheet.follow });
      setResumeSheet(null);
    }
  }

  const pendingCount =
    live?.guests?.filter((row) => row.status === "PENDING").length ?? 0;
  useEffect(() => {
    if (!isHost) return;
    if (pendingCount > prevPending.current) {
      showToast("Quelqu’un veut monter au live", "info");
    }
    prevPending.current = pendingCount;
  }, [isHost, pendingCount]);

  async function sendChat() {
    const body = chat.trim();
    if (!body) return;
    if (!token) {
      openAuth();
      return;
    }
    setBusy(true);
    try {
      await api(`/api/growth/lives/${liveId}`, {
        method: "POST",
        body: JSON.stringify({ action: "chat", body }),
      });
      setChat("");
      setLocalChats((prev) => [
        ...prev,
        {
          id: `local-${Date.now()}`,
          body,
          user: {
            id: me.data?.id ?? "me",
            name: isHost ? shopName : "Toi",
          },
        },
      ]);
      await liveQuery.refetch();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Message impossible",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  async function sendLike() {
    if (!token) {
      openAuth();
      return;
    }
    if (isHost) return;
    skipLikeFx.current = Date.now();
    spawnFx("like");
    try {
      const data = await api<{ likeCount?: number }>(
        `/api/growth/lives/${liveId}`,
        {
          method: "POST",
          body: JSON.stringify({ action: "like" }),
        },
      );
      if (typeof data.likeCount === "number") {
        queryClient.setQueryData<{ live: LiveDetail }>(
          ["live", liveId, sessionKey],
          (prev) =>
            prev ? { live: { ...prev.live, likeCount: data.likeCount } } : prev,
        );
      }
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "J’aime impossible",
        "error",
      );
    }
  }

  async function sendGift(amountCents: number) {
    if (!token) {
      openAuth();
      return;
    }
    const intent = `live-gift-${liveId}`;
    setBusy(true);
    try {
      const key = await paymentIdempotencyKey(intent);
      const sent = await apiPayment<{
        lastGiftBurst?: { id?: string } | null;
      }>(`/api/growth/lives/${liveId}`, {
        method: "POST",
        body: JSON.stringify({
          action: "gift",
          amountCents,
          kind: "CUSTOM",
        }),
        idempotencyKey: key,
        replayScope: "GIFT",
        pin: { title: "Envoyer un cadeau", amounts: [{ currency: "USD", cents: amountCents }] },
      });
      await clearPaymentIdempotencyKey(intent);
      setGiftOpen(false);
      skipGiftFx.current = Date.now();
      // Déjà joué ici : le prochain poll ne le rejoue pas.
      if (sent?.lastGiftBurst?.id) seenFx.current.add(sent.lastGiftBurst.id);
      spawnFx("gift", amountCents);
      await liveQuery.refetch();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Cadeau impossible",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  async function endLive() {
    setBusy(true);
    try {
      await api(`/api/growth/lives/${liveId}`, {
        method: "POST",
        body: JSON.stringify({ action: "end" }),
      });
      void queryClient.invalidateQueries({ queryKey: ["lives"] });
      // Le studio repropose « Préparer mon live », pas ce live fini.
      void queryClient.removeQueries({ queryKey: ["growth-lives"] });
      Keyboard.dismiss();
      // Le promoteur va voir ce que son direct lui rapporte.
      router.replace(promoterHost ? "/gains" as Href : "/");
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Fin du live impossible",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  function goHome() {
    Keyboard.dismiss();
    safeBack();
  }

  // Hôte : quitter l'écran, c'est terminer le live (question posée).
  usePageBack(isHost && !ended ? () => void onStopPress() : undefined);
  async function onStopPress() {
    if (busy || hostPending) return;
    if (isHost && !ended) {
      const sure = await askConfirm({
        title: "Terminer le live ?",
        message: "Les spectateurs ne pourront plus le suivre.",
        confirmLabel: "Terminer",
      });
      if (sure) await endLive();
      return;
    }
    goHome();
  }

  async function shareLive() {
    try {
      await Share.share({
        message: `${live?.user?.name ?? "Créateur"} est en live — ${live?.title ?? "Kuetu Shop"}\n${apiOrigin()}/live/${liveId}`,
      });
    } catch {
      /* cancelled */
    }
  }

  const onRemoteCatalog = useCallback(
    (next: {
      open: boolean;
      presentedProductId: string | null;
      scrollY?: number;
    }) => {
      setPeerCatalog((prev) => ({
        open: next.open,
        presentedProductId: next.presentedProductId,
        scrollY: typeof next.scrollY === "number" ? next.scrollY : prev.scrollY,
      }));
    },
    [],
  );

  const sharedCatalog = Boolean(live?.catalogOpen) || peerCatalog.open;
  // Viewer : la liste s'ouvre quand le vendeur montre la sienne ; elle se
  // referme avec la sienne seulement si le viewer la suivait. Il peut la
  // fermer, l'ouvrir lui-même (sac) et la parcourir quand il veut.
  if (!isHost && lastShared !== sharedCatalog) {
    setLastShared(sharedCatalog);
    if (sharedCatalog && !viewerSheet.open && !buyProduct && !resumeSheet && !checkout) {
      setViewerSheet({ open: true, follow: true });
    } else if (!sharedCatalog && viewerSheet.follow) {
      setViewerSheet({ open: false, follow: false });
    }
  }
  const presentedProductId = isHost
    ? (localPresented ?? live?.presentedProductId ?? null)
    : !sharedCatalog
      ? null
      : peerCatalog.open
        ? peerCatalog.presentedProductId
        : (live?.presentedProductId ?? null);
  const catalogScrollY = isHost
    ? localScroll
    : peerCatalog.open
      ? peerCatalog.scrollY
      : (live?.catalogScrollY ?? 0);

  useEffect(() => {
    if (!isHost || !bagOpen) return;
    const timer = setTimeout(() => {
      void hostPost({ action: "catalog", open: true, scrollY: localScroll });
    }, 450);
    return () => clearTimeout(timer);
  }, [bagOpen, hostPost, isHost, localScroll]);

  const catalogSheetOpen = isHost ? bagOpen : viewerSheet.open;

  const featured: Product | null = live?.product
    ? {
        id: live.product.id,
        title: live.product.title,
        description: live.product.description ?? null,
        priceCents: live.product.priceCents,
        currency: live.product.currency,
        images: live.product.images,
        colors: [],
        sizes: [],
        likesCount: 0,
        commentsCount: 0,
        likedByMe: false,
        shop: {
          id: live.product.shop?.id ?? "",
          name: live.product.shop?.name ?? "",
          slug: live.product.shop?.slug ?? "",
        },
      }
    : null;

  if (liveQuery.isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#00D68F" />
      </View>
    );
  }

  if (!live) {
    return (
      <View style={styles.center}>
        <Text style={styles.endedTitle}>Live introuvable</Text>
        <IconBackButton color="#F5F7FA" style={styles.missingBack} />
      </View>
    );
  }

  const serverChats = live.chats ?? [];
  const chats = [
    ...serverChats,
    ...localChats.filter(
      (row) =>
        !serverChats.some(
          (item) => item.body === row.body && item.user.id === row.user.id,
        ),
    ),
  ];
  const composerBottom = keyboardHeight > 0 ? keyboardHeight : 0;
  // Clavier ouvert : le catalogue laisse la place à la saisie.
  const showPanel = promoterHost && !ended && keyboardHeight === 0;
  /** Navigateur (ou build sans vidéo) : la vidéo ne viendra pas. */
  const noVideo = Boolean(!ended && token && sfu && !rtcAvailable);
  /** Ma caméra est dans le direct : le retournement est en haut. */
  const filming = canPublish && (isHost || onStageGuest) && !ended;
  const room = (
    <>
      {live && !ended ? <LiveKeepAwake /> : null}
      <View style={styles.root} collapsable={false}>
        {promoterHost ? (
          <PromoterHeader
            top={insets.top}
            name={live.user?.name?.trim() || "Promoteur"}
            shopName={shopName}
            state={ended ? "ended" : paused ? "paused" : "live"}
            viewers={localViewerCount ?? live.viewerCount ?? live.viewerPeak ?? 0}
            data={promo.data}
            onFinish={() => void onStopPress()}
            onViewers={() => setViewersOpen(true)}
            tool={filming ? <LiveFlipButton style={styles.flipBtnPromoter} /> : null}
          />
        ) : (
          <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
            {shopAvatar ? (
              <Image source={{ uri: shopAvatar }} style={styles.avatar} />
            ) : (
              <View style={styles.avatar} />
            )}
            <Text style={styles.shopName} numberOfLines={1}>
              {shopName}
            </Text>
            <Pressable
              onPress={() => void onStopPress()}
              accessibilityRole="button"
              accessibilityLabel={
                ended
                  ? "Live terminé, quitter"
                  : isHost
                    ? "Arrêter le live"
                    : "Quitter le live"
              }
              style={[
                styles.livePill,
                showPaused && { backgroundColor: "#F59E0B" },
                ended && { backgroundColor: "rgba(255,255,255,0.28)" },
              ]}
            >
              <Ionicons name={ended ? "radio" : "stop"} size={11} color="#fff" />
              <Text style={styles.livePillText}>{ended ? "FINI" : "STOP"}</Text>
            </Pressable>
            <View style={styles.metaPill}>
              <Ionicons name="time-outline" size={12} color="#fff" />
              <Text style={styles.metaText}>{formatLiveClock(elapsed)}</Text>
            </View>
            <Pressable
              style={styles.metaPill}
              onPress={() => setViewersOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Voir les spectateurs"
            >
              <Ionicons name="eye" size={12} color="#fff" />
              <Text style={styles.metaText}>
                {compactCount(
                  localViewerCount ?? live.viewerCount ?? live.viewerPeak ?? 0,
                )}
              </Text>
            </Pressable>
            {filming ? <LiveFlipButton style={styles.flipBtn} /> : null}
          </View>
        )}

        {isHost && !ended ? (
          <View
            style={[styles.guestQueue, { top: insets.top + (promoterHost ? 108 : 58) }]}
            pointerEvents="box-none"
          >
            <LiveGuestQueue
              pending={(live.guests ?? []).filter(
                (row) => row.status === "PENDING",
              )}
              busy={busy}
              onAccept={(guestId) => {
                void (async () => {
                  setBusy(true);
                  const ok = await hostPost({
                    action: "guest_accept",
                    guestId,
                  });
                  setBusy(false);
                  if (ok) showToast("Invité sur scène", "success");
                })();
              }}
              onRefuse={(guestId) => {
                void (async () => {
                  setBusy(true);
                  await hostPost({ action: "guest_refuse", guestId });
                  setBusy(false);
                })();
              }}
            />
          </View>
        ) : null}

        {ended ? (
          <View style={styles.statusBox} pointerEvents="box-none">
            <Text style={styles.statusTitle}>Live terminé</Text>
            <Text style={styles.statusBody}>
              {live.statusMessage ?? "Le diffuseur a arrêté le live."}
            </Text>
            <Pressable style={styles.resume} onPress={goHome}>
              <Text style={styles.resumeText}>Quitter</Text>
            </Pressable>
          </View>
        ) : null}

        {showPaused ? (
          <View style={styles.statusBox} pointerEvents="box-none">
            <Text style={styles.statusTitle}>Live en pause</Text>
            {live.statusMessage ? (
              <Text style={styles.statusBody}>{live.statusMessage}</Text>
            ) : null}
          </View>
        ) : null}

        {!ended && token && sfuQuery.isError ? (
          <View style={styles.statusBox} pointerEvents="box-none">
            <Text style={styles.statusTitle}>Vidéo et son indisponibles</Text>
            <Text style={styles.statusBody}>
              {sfuQuery.error instanceof Error
                ? sfuQuery.error.message
                : "Réessaie la connexion au live"}
            </Text>
          </View>
        ) : null}
        {noVideo && !paused ? (
          <View style={styles.statusBox} pointerEvents="box-none">
            <Text style={[styles.statusTitle, styles.statusCenter]}>
              {Platform.OS === "web" ? "Pas de vidéo dans le navigateur" : "Caméra et micro indisponibles"}
            </Text>
            <Text style={styles.statusBody}>
              {Platform.OS !== "web"
                ? "Relance le build de développement pour activer la vidéo"
                : isHost
                  ? "Pour filmer ton live, ouvre Kuetu Shop sur ton téléphone."
                  : "Pour voir la vidéo, ouvre Kuetu Shop sur ton téléphone. Le chat et les achats marchent ici."}
            </Text>
          </View>
        ) : null}
        {paused && isHost && !ended ? (
          <View style={styles.resumeWrap} pointerEvents="box-none">
            <Pressable
              style={styles.resume}
              onPress={() => void hostPost({ action: "resume" })}
            >
              <Ionicons name="play" size={16} color="#05140F" />
              <Text style={styles.resumeText}>Reprendre</Text>
            </Pressable>
          </View>
        ) : null}

        {!token && !ended && !sfuReady ? (
          <Pressable style={styles.authBanner} onPress={openAuth}>
            <Text style={styles.authBannerText}>
              Connecte-toi pour voir la vidéo et entendre le son
            </Text>
          </Pressable>
        ) : null}

        {sfuQuery.isError && !ended ? (
          <View style={styles.authBanner}>
            <Text style={styles.authBannerText}>
              Vidéo indisponible — le chat et le Business restent actifs
            </Text>
          </View>
        ) : null}

        {isHost && canPublish && !ended ? (
          <LiveScreenShareBanner enabled liveId={liveId} />
        ) : null}

        <Pressable
          style={styles.stage}
          onPress={() => {
            const now = Date.now();
            if (now - lastTap.current < 280) {
              lastTap.current = 0;
              void sendLike();
              return;
            }
            lastTap.current = now;
          }}
        >
          {/* Sans vidéo possible : le message ci-dessus reste seul au centre. */}
          {noVideo ? (
            <View style={styles.stage} />
          ) : sfuReady ? (
            <LiveKitVideo
              isHost={isHost}
              hostUserId={live.user?.id}
              cameraOn={live.cameraOn !== false}
              hostAvatar={shopAvatar}
              ended={ended}
              paused={paused}
              stageLayout={live.stageLayout}
              onKickPlayback={() => void sfuQuery.refetch()}
            />
          ) : ended || paused ? (
            <View style={styles.stage} />
          ) : (
            <LiveWaiting
              avatar={shopAvatar}
              isHost={isHost}
              onRetry={() => void sfuQuery.refetch()}
            />
          )}
          <LinearGradient
            colors={["rgba(0,0,0,0.35)", "transparent", "rgba(0,0,0,0.4)"]}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
        </Pressable>

        <View
          style={[
            styles.bottom,
            {
              bottom: composerBottom,
              // Le panneau du promoteur gère lui-même le bas de l'écran.
              paddingBottom: showPanel ? 0 : composerBottom > 0 ? 8 : insets.bottom + 8,
            },
          ]}
          pointerEvents="box-none"
        >
          {!isHost &&
          !ended &&
          presentedProductId &&
          !viewerSheet.open &&
          !buyProduct ? (
            <LivePresentedCard
              liveId={liveId}
              shopId={shop?.id}
              seed={live.catalogProducts}
              featured={featured}
              productId={presentedProductId}
              buying={buyingId === presentedProductId}
              onOpen={() => setViewerSheet({ open: true, follow: true })}
              onBuy={partner ? undefined : (product) => void openBuy(product)}
            />
          ) : null}
          {live.creatorPromo && !isHost ? (
            <View style={styles.promoPill}>
              <Text style={styles.metaText}>
                {live.user?.name?.trim() || "Le promoteur"} touche une
                commission sur les ventes
              </Text>
            </View>
          ) : null}
          {chatVisible ? (
            <LiveComments chats={chats} hostUserId={live.user?.id} />
          ) : null}

          {/* Filtres du diffuseur ; avec le panneau, la colonne de boutons descend à droite. */}
          {!ended ? <LiveFilterStrip insetRight={showPanel ? 150 : 0} /> : null}

          <View style={styles.composerRow}>
            <Pressable
              style={styles.iconBtn}
              onPress={() => setChatVisible((value) => !value)}
            >
              <Ionicons
                name={
                  chatVisible ? "chatbubble-ellipses" : "chatbubble-outline"
                }
                size={18}
                color="#fff"
              />
            </Pressable>
            <TextInput
              value={chat}
              onChangeText={setChat}
              placeholder="Commenter…"
              placeholderTextColor="rgba(255,255,255,0.45)"
              style={styles.input}
              editable={!ended && !busy}
              onSubmitEditing={() => void sendChat()}
              returnKeyType="send"
            />
            <Pressable onPress={() => void sendChat()} hitSlop={8}>
              <Ionicons name="send" size={18} color="#00D68F" />
            </Pressable>
          </View>
          {showPanel ? (
            <PromoterPanel
              shopName={shopName}
              data={promo.data}
              loading={promo.isLoading}
              presentedId={presentedProductId}
              bottom={insets.bottom}
              onHeight={setPanelHeight}
              onPresent={(productId) => {
                setLocalPresented(productId);
                void hostPost({ action: "catalog", open: Boolean(productId), presentedProductId: productId });
              }}
            />
          ) : null}
        </View>

        <View
          style={[
            styles.rail,
            {
              bottom:
                (composerBottom > 0 ? composerBottom : insets.bottom) + 118,
            },
            // Panneau ouvert : la colonne se replie au lieu de sortir de l'écran.
            showPanel && [styles.railAbovePanel, { top: insets.top + 108, bottom: panelHeight + 68 }],
          ]}
          pointerEvents="box-none"
        >
          {promoterHost ? null : (
            <Pressable
              style={styles.railBtn}
              onPress={() => {
                if (!isHost) {
                  // Le viewer ouvre la boutique quand il veut ; il suit le
                  // vendeur seulement si celui-ci montre sa liste.
                  setViewerSheet({ open: true, follow: sharedCatalog });
                  return;
                }
                setBagOpen(true);
                void hostPost({ action: "catalog", open: true });
              }}
              accessibilityRole="button"
              accessibilityLabel="Produits du Business"
            >
              <Ionicons name="bag-handle" size={20} color="#fff" />
              {!isHost && live.showcaseProductIds?.length ? (
                <Text style={styles.railCount}>{live.showcaseProductIds.length}</Text>
              ) : null}
            </Pressable>
          )}
          {!isHost ? (
            <Pressable style={styles.railBtn} onPress={() => void sendLike()}>
              <Ionicons name="heart" size={22} color="#FF5BA0" />
              <Text style={styles.railCount}>
                {compactCount(live.likeCount ?? 0)}
              </Text>
            </Pressable>
          ) : (
            <View style={styles.railBtn}>
              <Ionicons name="heart" size={20} color="#FF5BA0" />
              <Text style={styles.railCount}>
                {compactCount(live.likeCount ?? 0)}
              </Text>
            </View>
          )}
          {!isHost && partner ? null : !isHost ? (
            <Pressable
              style={styles.railBtn}
              onPress={() => {
                if (!token) {
                  openAuth();
                  return;
                }
                setGiftOpen(true);
              }}
            >
              <Ionicons name="gift" size={20} color="#7dffb3" />
            </Pressable>
          ) : (
            <View style={styles.railBtn}>
              <Ionicons name="gift" size={18} color="#7dffb3" />
              <Text style={styles.railCount}>
                {formatMoney(live.giftCents ?? 0)}
              </Text>
            </View>
          )}
          {!isHost && !ended ? (
            <Pressable
              style={[
                styles.railBtn,
                live.myGuest?.status === "PENDING" && styles.railBtnWait,
                live.myGuest?.status === "ON_STAGE" && styles.railBtnOn,
                live.guestJoinLocked &&
                  live.myGuest?.status !== "ON_STAGE" &&
                  live.myGuest?.status !== "PENDING" &&
                  styles.railBtnWait,
              ]}
              onPress={() => {
                if (!token) {
                  openAuth();
                  return;
                }
                const status = live.myGuest?.status;
                if (
                  live.guestJoinLocked &&
                  status !== "PENDING" &&
                  status !== "ON_STAGE"
                ) {
                  showToast(
                    "Live host-only — le diffuseur a fermé les montées",
                    "info",
                  );
                  return;
                }
                void (async () => {
                  setBusy(true);
                  if (status === "PENDING") {
                    await hostPost({ action: "guest_cancel" });
                    showToast("Demande annulée", "info");
                  } else if (status === "ON_STAGE") {
                    await hostPost({ action: "guest_leave" });
                    showToast("Hors scène", "info");
                  } else {
                    const ok = await hostPost({ action: "guest_request" });
                    if (ok)
                      showToast("Demande envoyée au diffuseur", "success");
                  }
                  setBusy(false);
                  await liveQuery.refetch();
                })();
              }}
            >
              <Ionicons
                name={
                  live.myGuest?.status === "ON_STAGE"
                    ? "mic"
                    : live.myGuest?.status === "PENDING"
                      ? "hourglass"
                      : live.guestJoinLocked
                        ? "lock-closed"
                        : "person-add"
                }
                size={20}
                color={
                  live.myGuest?.status === "PENDING" ||
                  (live.guestJoinLocked && live.myGuest?.status !== "ON_STAGE")
                    ? "#FBBF24"
                    : "#fff"
                }
              />
            </Pressable>
          ) : null}
          <Pressable style={styles.railBtn} onPress={() => void shareLive()}>
            <Ionicons name="share-social" size={20} color="#fff" />
          </Pressable>
          {!isHost ? (
            <Pressable
              style={styles.railBtn}
              onPress={() =>
                openReport({ type: "LIVE", id: liveId, label: live?.title ?? null })
              }
              accessibilityRole="button"
              accessibilityLabel="Signaler ce live"
            >
              <Ionicons name="flag-outline" size={19} color="#fff" />
            </Pressable>
          ) : null}
          {canPublish && (isHost || onStageGuest) ? (
            <>
              <LiveHostAvButtons
                micLocked={micLocked}
                onMicLocked={() => void raiseHand()}
                onCamera={(enabled) => {
                  if (isHost) {
                    void hostPost({ action: "camera", cameraOn: enabled });
                  } else {
                    void setGuestAv("camera", enabled);
                  }
                }}
                onMic={(enabled) => {
                  if (isHost) {
                    void hostPost({ action: "mic", micOn: enabled });
                  } else {
                    void setGuestAv("mic", enabled);
                  }
                }}
              />
              {isHost ? <LiveScreenShareHost enabled liveId={liveId} /> : null}
              {isHost ? (
                <Pressable
                  style={[
                    styles.railBtn,
                    live.guestJoinLocked && styles.railBtnWait,
                  ]}
                  onPress={() => {
                    void (async () => {
                      setBusy(true);
                      const locked = !live.guestJoinLocked;
                      const ok = await hostPost({
                        action: "guest_join_lock",
                        locked,
                      });
                      setBusy(false);
                      if (ok) {
                        showToast(
                          locked
                            ? "Montées fermées — live host-only"
                            : "Montées ouvertes — viewers peuvent demander",
                          "info",
                        );
                        await liveQuery.refetch();
                      }
                    })();
                  }}
                  accessibilityLabel={
                    live.guestJoinLocked
                      ? "Ouvrir les montées viewers"
                      : "Fermer les montées (host-only)"
                  }
                >
                  <Ionicons
                    name={live.guestJoinLocked ? "lock-closed" : "lock-open"}
                    size={20}
                    color={live.guestJoinLocked ? "#FBBF24" : "#fff"}
                  />
                </Pressable>
              ) : null}
              {isHost ? (
                <Pressable
                  style={styles.railBtn}
                  onPress={() => setLayoutPickerOpen(true)}
                  accessibilityLabel="Disposition scène"
                >
                  <Ionicons name="grid-outline" size={20} color="#fff" />
                </Pressable>
              ) : null}
            </>
          ) : null}
        </View>
        <LiveLikeRise events={stageFx} />
        <LiveCatalogSync
          isHost={isHost}
          open={catalogSheetOpen}
          presentedProductId={presentedProductId}
          scrollY={catalogScrollY}
          onRemote={onRemoteCatalog}
        />

        <LiveProductsSheet
          open={catalogSheetOpen}
          liveId={liveId}
          shopId={shop?.id}
          isHost={isHost}
          featured={featured}
          presentedProductId={presentedProductId}
          scrollY={catalogScrollY}
          seed={live.catalogProducts}
          showcaseIds={live.showcaseProductIds}
          follow={!isHost && viewerSheet.follow && sharedCatalog}
          hostSharing={sharedCatalog}
          buyingId={buyingId}
          onFollowChange={(follow) =>
            setViewerSheet((cur) => ({ ...cur, follow: follow && sharedCatalog }))
          }
          onScroll={isHost ? setLocalScroll : undefined}
          onClose={() => {
            if (!isHost) {
              setViewerSheet({ open: false, follow: false });
              return;
            }
            setBagOpen(false);
            setLocalPresented(null);
            setLocalScroll(0);
            void hostPost({ action: "catalog", open: false });
          }}
          onView={(product) => {
            if (isHost) {
              setLocalPresented(product.id);
              void hostPost({
                action: "catalog",
                open: true,
                presentedProductId: product.id,
              });
            }
          }}
          onClearView={() => {
            setLocalPresented(null);
            if (isHost) {
              void hostPost({
                action: "catalog",
                open: true,
                presentedProductId: null,
              });
            }
          }}
          onBuy={isHost || partner ? undefined : (product) => void openBuy(product)}
        />
        <LiveGiftSheet
          open={giftOpen}
          busy={busy}
          onClose={() => setGiftOpen(false)}
          onSend={(amount) => void sendGift(amount)}
        />
        <LiveViewersSheet
          open={viewersOpen}
          onClose={() => setViewersOpen(false)}
          viewerCount={
            localViewerCount ?? live.viewerCount ?? live.viewerPeak ?? 0
          }
          qualifiedCount={localQualifiedCount || live.qualifiedViewerCount || 0}
          viewers={localViewers.length ? localViewers : (live.viewers ?? [])}
        />
        <Modal
          visible={layoutPickerOpen && isHost && !ended}
          animationType="slide"
          transparent
          statusBarTranslucent
          onRequestClose={() => setLayoutPickerOpen(false)}
        >
          <View style={styles.layoutFrame}>
            <Pressable
              style={styles.layoutBackdrop}
              onPress={() => setLayoutPickerOpen(false)}
            />
            <View
              style={[
                styles.layoutSheet,
                { paddingBottom: Math.max(insets.bottom, 14) + 8 },
                fenetre.feuille,
              ]}
            >
              <SheetReduce onPress={() => setLayoutPickerOpen(false)} />
              <Text style={styles.layoutTitle}>Disposition scène</Text>
              <Text style={styles.layoutSub}>
                Placement des invités — visible pour tout le monde
              </Text>
              {LIVE_STAGE_LAYOUTS.map((row) => {
                const active =
                  normalizeStageLayout(live.stageLayout) === row.id;
                return (
                  <Pressable
                    key={row.id}
                    disabled={busy}
                    style={[styles.layoutRow, active && styles.layoutRowOn]}
                    onPress={() => {
                      void (async () => {
                        setBusy(true);
                        const ok = await hostPost({
                          action: "stage_layout",
                          layout: row.id,
                        });
                        setBusy(false);
                        if (ok) {
                          setLayoutPickerOpen(false);
                          showToast(`Disposition « ${row.label} »`, "success");
                          await liveQuery.refetch();
                        }
                      })();
                    }}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.layoutRowTitle}>
                        {row.label}
                        {active ? " · actif" : ""}
                      </Text>
                      <Text style={styles.layoutRowHint}>{row.hint}</Text>
                    </View>
                    {active ? (
                      <Ionicons
                        name="checkmark-circle"
                        size={20}
                        color="#00D68F"
                      />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        </Modal>
        {checkout ? (
          <LiveCheckoutSheet line={checkout} keyboardHeight={keyboardHeight} onClose={endCheckout} />
        ) : null}
        <BuySheet
          product={buyProduct}
          onCheckout={(line) => {
            setBuyProduct(null);
            setCheckout(line);
          }}
          onClose={closeBuy}
          onAdded={() => {
            closeBuy();
            showToast("Ajouté au panier", "success");
          }}
        />
      </View>
    </>
  );

  if (sfu) {
    return (
      <LiveKitGate
        url={sfu.url}
        token={sfu.token}
        canPublish={canPublish}
        isHost={isHost}
        hostUserId={live.user?.id}
        connect={!ended}
        paused={paused}
        // Host : ses réglages ; invité : les siens (pas ceux du vendeur).
        cameraOn={publishCamera}
        micOn={publishMic}
      >
        {room}
      </LiveKitGate>
    );
  }

  return room;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#050508" },
  center: {
    flex: 1,
    backgroundColor: "#050508",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  top: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 10,
    zIndex: 20,
    elevation: 28,
  },
  guestQueue: {
    position: "absolute",
    left: 12,
    right: 72,
    zIndex: 46,
    elevation: 46,
  },
  shopName: {
    flex: 1,
    minWidth: 0,
    color: "#fff",
    fontWeight: "800",
    fontSize: 14,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#333",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
  },
  flipBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  flipBtnPromoter: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(0,0,0,0.7)",
    alignItems: "center",
    justifyContent: "center",
  },
  livePill: {
    backgroundColor: colors.live,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  livePillText: { color: "#fff", fontWeight: "800", fontSize: 10 },
  promoPill: {
    alignSelf: "flex-start",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  metaPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.45)",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  metaText: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 11,
    fontVariant: ["tabular-nums"],
  },
  stage: { ...StyleSheet.absoluteFill, backgroundColor: "#050508" },
  statusBox: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    gap: 8,
    zIndex: 16,
  },
  statusTitle: { color: "#fff", fontSize: 22, fontWeight: "800" },
  statusCenter: { alignSelf: "stretch", textAlign: "center" },
  statusBody: {
    color: "rgba(255,255,255,0.72)",
    textAlign: "center",
    lineHeight: 20,
  },
  endedTitle: { color: "#fff", fontSize: 20, fontWeight: "800" },
  missingBack: { marginLeft: 0 },
  resumeWrap: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  resume: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#00D68F",
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  resumeText: { color: "#05140F", fontWeight: "800" },
  authBanner: {
    position: "absolute",
    left: 16,
    right: 16,
    top: 92,
    zIndex: 22,
    backgroundColor: "rgba(0,0,0,0.65)",
    borderRadius: 14,
    padding: 10,
  },
  authBannerText: {
    color: "#fff",
    textAlign: "center",
    fontWeight: "700",
    fontSize: 12,
  },
  bottom: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 12,
    gap: 8,
    zIndex: 20,
    elevation: 20,
    backgroundColor: "transparent",
  },
  composerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(255,255,255,0.1)",
    borderRadius: 16,
    paddingHorizontal: 8,
    minHeight: 48,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  input: { flex: 1, color: "#fff", fontSize: 15, paddingVertical: 10 },
  rail: {
    position: "absolute",
    right: 10,
    alignItems: "center",
    gap: 10,
    overflow: "visible",
    zIndex: 40,
    elevation: 40,
  },
  railAbovePanel: {
    width: 152,
    flexDirection: "column",
    flexWrap: "wrap-reverse",
    justifyContent: "flex-end",
    alignContent: "flex-start",
  },
  railBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  railBtnWait: {
    borderColor: "rgba(251,191,36,0.7)",
    backgroundColor: "rgba(251,191,36,0.18)",
  },
  railBtnOn: {
    borderColor: "#00D68F",
    backgroundColor: "rgba(0,214,143,0.22)",
  },
  railCount: {
    color: "#fff",
    fontSize: 9,
    fontWeight: "800",
    marginTop: -2,
  },
  layoutFrame: { flex: 1, justifyContent: "flex-end" },
  layoutBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  layoutSheet: {
    backgroundColor: "#12121A",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 10,
    borderTopWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  layoutTitle: { color: "#fff", fontSize: 17, fontWeight: "800" },
  layoutSub: {
    color: "rgba(255,255,255,0.55)",
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 2,
  },
  layoutRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  layoutRowOn: {
    borderColor: "rgba(0,214,143,0.55)",
    backgroundColor: "rgba(0,214,143,0.12)",
  },
  layoutRowTitle: { color: "#fff", fontSize: 15, fontWeight: "800" },
  layoutRowHint: {
    color: "rgba(255,255,255,0.5)",
    fontSize: 12,
    fontWeight: "600",
    lineHeight: 16,
  },
});
