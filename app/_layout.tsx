// Tâche GPS livreur : doit être définie au niveau module, au démarrage.
import "@/src/courier-tracking";
// Web : police des icônes déclarée avant le premier rendu.
import "@/src/icon-fonts";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
    focusManager,
    MutationCache,
    onlineManager,
    QueryCache,
    QueryClient,
    QueryClientProvider,
} from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { AuthSheet } from "@/components/auth/AuthSheet";
import { WelcomeHost } from "@/components/auth/WelcomeHost";
import { ReportSheet } from "@/components/report/ReportSheet";
import { BirthDateHost } from "@/components/auth/BirthDateHost";
import { TermsHost } from "@/components/auth/TermsHost";
import { PasswordChangeHost } from "@/components/auth/PasswordChangeHost";
import { EmailClaimHost } from "@/components/auth/EmailClaimHost";
import { NotificationsSetupHost } from "@/components/inbox/NotificationsSetupHost";
import { CallReturnFrame } from "@/components/calls/CallReturnBar";
import { LaunchSplash } from "@/components/LaunchSplash";
import { CadrePage } from "@/components/layout/Colonne";
import { ProductWallCaptureHost } from "@/components/media/ProductWallCaptureHost";
import { MontageRenderCard } from "@/components/montage/MontageRenderCard";
import { SwipeBack } from "@/components/nav/SwipeBack";
import { ToastHost } from "@/components/Toast";
import { ConfirmHost } from "@/components/ui/ConfirmHost";
import { PinPromptHost } from "@/components/wallet/PinPromptHost";
import { useMotionEnabled } from "@/src/animations/motion.config";
import { DURATION } from "@/src/animations/motion.tokens";
import { api } from "@/src/api";
import { useCart } from "@/src/cart-store";
import { flushCreatorVisits, setCreatorCode } from "@/src/creator-link";
import { humanizeError } from "@/src/errors";
import { initSentry, sentryWrap } from "@/src/monitoring/sentry";
import { hydrateOffline } from "@/src/offline/hydrate";
import { watchNetwork } from "@/src/offline/network";
import { injectSnapshots } from "@/src/offline/persist";
import { startSilentSync } from "@/src/offline/sync";
import { usePrefs } from "@/src/prefs";
import { usePushNotifications } from "@/src/push";
import { useSession } from "@/src/session";
import { paletteOf } from "@/src/theme";
import { progressiveScreenLayout, sameRouteId } from "@/src/screen-open";
import { watchStoreUpdates } from "@/src/updates";
import { WorkAccountSync, restorePartnerAccount } from "@/src/work-account";
import { onShopWrite } from "@/src/api";
import { useEcran } from "@/src/useEcran";
import { MY_SHOPS_KEY } from "@/src/my-shops";

/** Chaque page : son ouverture progressive, et sa colonne sur grand écran. */
function screenLayout(props: Parameters<typeof progressiveScreenLayout>[0]) {
  return <CadrePage route={props.route.name}>{progressiveScreenLayout(props)}</CadrePage>;
}

// Écran d'erreur traduit — jamais de stack / message système en prod.
export { AppErrorBoundary as ErrorBoundary } from "@/components/AppErrorBoundary";

initSentry();

SplashScreen.preventAutoHideAsync();

/** Temps mini pour lire « From Klambocore » après le paint React. */
const BRAND_HOLD_MS = 900;

// Application à l'arrière-plan : les relectures automatiques des écrans
// s'arrêtent. Le web le fait déjà seul ; les notifications ont leur propre voie.
if (Platform.OS !== "web") {
  focusManager.setEventListener((setFocused) => {
    const subscription = AppState.addEventListener("change", (state) => setFocused(state === "active"));
    return () => subscription.remove();
  });
}

onlineManager.setOnline(false);
onlineManager.setEventListener((setOnline) => {
  let active = true;
  let unsubscribe: (() => void) | undefined;
  void watchNetwork((online) => {
    if (active) setOnline(online);
  }).then((stop) => {
    unsubscribe = stop;
    if (!active) stop();
  });
  return () => {
    active = false;
    unsubscribe?.();
  };
});

const queryClient = new QueryClient({
  // Avant que l'écran ne lise `error.message` : message système → phrase claire.
  queryCache: new QueryCache({ onError: (error) => void humanizeError(error) }),
  mutationCache: new MutationCache({
    onError: (error) => void humanizeError(error),
  }),
  defaultOptions: {
    queries: {
      staleTime: 45_000,
      gcTime: 24 * 60 * 60 * 1000,
      networkMode: "online",
      retry: 1,
      refetchOnReconnect: true,
      refetchOnWindowFocus: false,
    },
  },
});
onShopWrite(() => void queryClient.invalidateQueries({ queryKey: MY_SHOPS_KEY }));

function RootLayout() {
  // Police locale — évite le timeout CDN / CORS « material-community » sur web.
  useFonts({
    ...Ionicons.font,
  });
  const hydrate = useSession((state) => state.hydrate);
  const token = useSession((state) => state.token);
  const refreshCart = useCart((state) => state.refresh);
  const hydratePrefs = usePrefs((state) => state.hydrate);
  const applyRemote = usePrefs((state) => state.applyRemote);
  const theme = usePrefs((state) => state.theme);
  const palette = paletteOf(theme);
  // Transitions natives (thread UI) ; aucune si animations réduites.
  const motionOn = useMotionEnabled();
  /**
   * Tablette, Fold ouvert : l'écran tourne. Téléphone, Fold fermé : portrait,
   * comme avant (app.json laisse libre, le verrou est ici).
   */
  const { large } = useEcran();
  const [showLaunch, setShowLaunch] = useState(true);
  usePushNotifications(queryClient);
  const bootReady = useRef(false);
  const splashPainted = useRef(false);
  const brandShownAt = useRef(0);
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const tryDismissLaunch = useCallback(() => {
    if (!bootReady.current || !splashPainted.current) return;
    const elapsed = Date.now() - brandShownAt.current;
    const wait = Math.max(0, BRAND_HOLD_MS - elapsed);
    if (dismissTimer.current) clearTimeout(dismissTimer.current);
    dismissTimer.current = setTimeout(() => {
      setShowLaunch(false);
    }, wait);
  }, []);

  const onLaunchPaint = useCallback(() => {
    splashPainted.current = true;
    brandShownAt.current = Date.now();
    void SplashScreen.hideAsync().catch(() => undefined);
    tryDismissLaunch();
  }, [tryDismissLaunch]);

  useEffect(() => {
    let stopSync: (() => void) | undefined;
    void Promise.all([hydrate(), hydratePrefs()])
      .then(() => hydrateOffline(queryClient))
      .then(restorePartnerAccount)
      .catch(() => undefined)
      .finally(() => {
        bootReady.current = true;
        stopSync = startSilentSync(queryClient);
        tryDismissLaunch();
      });
    // Filet : si onPaint rate, on retire quand même le splash natif.
    const safety = setTimeout(() => {
      void SplashScreen.hideAsync().catch(() => undefined);
      bootReady.current = true;
      splashPainted.current = true;
      if (!brandShownAt.current) brandShownAt.current = Date.now();
      tryDismissLaunch();
    }, 4000);
    return () => {
      stopSync?.();
      clearTimeout(safety);
      if (dismissTimer.current) clearTimeout(dismissTimer.current);
    };
  }, [hydrate, hydratePrefs, tryDismissLaunch]);

  useEffect(() => {
    injectSnapshots(queryClient, token);
  }, [token]);

  useEffect(() => {
    // Compte changé : ne jamais partager avec le code du précédent.
    setCreatorCode(null);
    if (!token) return;
    void flushCreatorVisits();
    // Langue choisie sur l'écran de connexion : elle devient celle du compte.
    const chosen = usePrefs.getState().pendingLocale;
    if (chosen) {
      usePrefs.setState({ pendingLocale: null });
      void api("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({ locale: chosen }),
      }).catch(() => undefined);
    }
    // Même clé que les écrans : une seule requête au lancement.
    void queryClient
      .fetchQuery({
        queryKey: ["profile", token],
        queryFn: () =>
          api<{
            user?: {
              locale?: string | null;
              theme?: string | null;
              creatorCode?: string | null;
            };
          }>("/api/profile"),
      })
      .then((data) => {
        if (useSession.getState().token === token) {
          setCreatorCode(data.user?.creatorCode);
        }
        if (data.user) {
          void applyRemote({
            locale: chosen ?? data.user.locale,
            theme: data.user.theme,
          });
        }
      })
      .catch(() => undefined);
  }, [applyRemote, token]);

  useEffect(() => {
    if (__DEV__) return;
    return watchStoreUpdates();
  }, []);

  useEffect(() => {
    void refreshCart();
  }, [token, refreshCart]);

  return (
    <GestureHandlerRootView
      style={{ flex: 1, backgroundColor: palette.background }}
    >
      <QueryClientProvider client={queryClient}>
        <WorkAccountSync />
        <StatusBar style={theme === "light" ? "dark" : "light"} />
        {/* Ouverture d'une page : contenu monté à la fin du glissement, page
            déjà ouverte ramenée telle quelle (voir src/screen-open). */}
        {/* Appel réduit : bandeau « revenir à l'appel » qui pousse l'app vers le bas. */}
        <CallReturnFrame enabled={!showLaunch}>
        {/* Doigt depuis le bord gauche = flèche Retour, sur tous les écrans. */}
        <SwipeBack>
        <Stack
          screenLayout={screenLayout}
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: palette.background },
            // Navigation : glissement + fondu, retour natif au geste.
            animation: motionOn ? "ios_from_right" : "none",
            gestureEnabled: true,
            orientation: large ? "default" : "portrait_up",
            animationDuration: DURATION.slow - 60,
          }}
        >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="profile" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="events/[id]" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="tickets" />
          <Stack.Screen name="profile/ticket-scan" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="profile/shipconnect" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="profile/shipconnect-history" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="profile/shipconnect-import" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="profile/shipconnect-media" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="profile/liked" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="profile/favorites" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="profile/notifications" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="profile/delete-account" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="profile/wallet-pin" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="pin-reset/[token]" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="auth/callback" />
          <Stack.Screen name="community" dangerouslySingular={sameRouteId} />
          {/* Le direct reste en portrait, sur tous les appareils. */}
          <Stack.Screen name="live" options={{ orientation: "portrait_up" }} />
          <Stack.Screen name="kyc" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="wallet" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="orders" />
          <Stack.Screen name="wanted/[id]" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="wanted/[id]/edit" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="ai-chat" dangerouslySingular={sameRouteId} />
          {/* Détail produit : montée douce depuis la carte. */}
          <Stack.Screen
            name="product/[id]"
            options={{ animation: motionOn ? "fade_from_bottom" : "none" }}
            dangerouslySingular={sameRouteId}
          />
          <Stack.Screen name="courier" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="courier-scan" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="notifications-onboarding" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="seller/products" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="seller/reports" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="shops/index" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="shops/new" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="shops/contacts" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="shops/orders" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="shops/shipments" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="shops/delivery" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="shops/shipdeals" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="shops/kyc" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="shops/messaging" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="shops/team" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="shops/promoters" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="shops/lots" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="businesses" />
          <Stack.Screen name="shops/invitations" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="shops/admin/[page]" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="creator" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="earn" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="earn-live" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="gains" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="commission/[id]" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="quick-product" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="legal/index" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="legal/cgu" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="legal/aide" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="legal/lexique" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="legal/shiprewards" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="legal/confidentialite" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="legal/utilisation" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="legal/vendeur" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="legal/mentions-legales" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="ar/index" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="deal/[token]" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="partner/index" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="partner/access" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="partner/courier" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="partner/couriers" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="partner/shipment" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="seller/boost/index" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="seller/boost/[id]" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="shop/[slug]" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="shops/scan" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="shops/users/index" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="shops/users/list" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="shops/users/courier" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="shops/users/customer" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="shops/users/partner" dangerouslySingular={sameRouteId} />
          <Stack.Screen name="shops/users/seller" dangerouslySingular={sameRouteId} />
          {/* Appel audio : monte du bas, glisser vers le bas = réduire. */}
          <Stack.Screen
            name="call/[id]"
            options={{
              animation: motionOn ? "slide_from_bottom" : "none",
              gestureDirection: "vertical",
            }}
            dangerouslySingular={sameRouteId}
          />
          <Stack.Screen name="+not-found" />
        </Stack>
        </SwipeBack>
        </CallReturnFrame>
        <AuthSheet />
        {/* Juste après l'inscription : « Compte créé ! » (au lieu d'un toast). */}
        <WelcomeHost />
        <ReportSheet />
        <EmailClaimHost />
        {/* Après l'écran de lancement : question obligatoire si besoin. */}
        {showLaunch ? null : <BirthDateHost />}
        {/* Puis les CGU (ancien compte ou nouvelle version). */}
        {showLaunch ? null : <TermsHost />}
        {/* Mot de passe provisoire (compte créé par une organisation) à remplacer. */}
        {showLaunch ? null : <PasswordChangeHost />}
        {/* Une fois par compte : autoriser les notifications, choisir les alertes. */}
        {showLaunch ? null : <NotificationsSetupHost />}
        {/* Vidéo MP4 de l'article qui vient d'être publié : avancement, partage. */}
        {showLaunch ? null : <MontageRenderCard />}
        {/* Code PIN demandé au moment de payer. */}
        <PinPromptHost />
        {/* « Voulez-vous vraiment… ? » avant d'annuler ou de supprimer. */}
        <ConfirmHost />
        <ToastHost />
        <ProductWallCaptureHost />
        {showLaunch ? <LaunchSplash onPaint={onLaunchPaint} /> : null}
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

export default sentryWrap(RootLayout);
