// Tâche GPS livreur : doit être définie au niveau module, au démarrage.
import "@/src/courier-tracking";
// Web : police des icônes déclarée avant le premier rendu.
import "@/src/icon-fonts";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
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
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { AuthSheet } from "@/components/auth/AuthSheet";
import { WelcomeHost } from "@/components/auth/WelcomeHost";
import { ReportSheet } from "@/components/report/ReportSheet";
import { BirthDateHost } from "@/components/auth/BirthDateHost";
import { TermsHost } from "@/components/auth/TermsHost";
import { EmailClaimHost } from "@/components/auth/EmailClaimHost";
import { NotificationsSetupHost } from "@/components/inbox/NotificationsSetupHost";
import { LaunchSplash } from "@/components/LaunchSplash";
import { ProductWallCaptureHost } from "@/components/media/ProductWallCaptureHost";
import { ToastHost } from "@/components/Toast";
import { useMotionEnabled } from "@/src/animations/motion.config";
import { DURATION } from "@/src/animations/motion.tokens";
import { api } from "@/src/api";
import { useCart } from "@/src/cart-store";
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
import { watchStoreUpdates } from "@/src/updates";
import { WorkAccountSync, restorePartnerAccount } from "@/src/work-account";

// Écran d'erreur traduit — jamais de stack / message système en prod.
export { AppErrorBoundary as ErrorBoundary } from "@/components/AppErrorBoundary";

initSentry();

SplashScreen.preventAutoHideAsync();

/** Temps mini pour lire « From Klambocore » après le paint React. */
const BRAND_HOLD_MS = 900;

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
    if (!token) return;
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
          api<{ user?: { locale?: string | null; theme?: string | null } }>(
            "/api/profile",
          ),
      })
      .then((data) => {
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
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: palette.background },
            // Navigation : glissement + fondu, retour natif au geste.
            animation: motionOn ? "ios_from_right" : "none",
            gestureEnabled: true,
            animationDuration: DURATION.slow - 60,
          }}
        >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="profile" />
          <Stack.Screen name="events/[id]" />
          <Stack.Screen name="tickets" />
          <Stack.Screen name="profile/ticket-scan" />
          <Stack.Screen name="profile/shipconnect" />
          <Stack.Screen name="profile/shipconnect-history" />
          <Stack.Screen name="profile/shipconnect-import" />
          <Stack.Screen name="profile/shipconnect-media" />
          <Stack.Screen name="profile/liked" />
          <Stack.Screen name="profile/favorites" />
          <Stack.Screen name="profile/notifications" />
          <Stack.Screen name="profile/delete-account" />
          <Stack.Screen name="auth/callback" />
          <Stack.Screen name="community" />
          <Stack.Screen name="live" />
          <Stack.Screen name="kyc" />
          <Stack.Screen name="wallet" />
          <Stack.Screen name="orders" />
          <Stack.Screen name="wanted/[id]" />
          <Stack.Screen name="ai-chat" />
          {/* Détail produit : montée douce depuis la carte. */}
          <Stack.Screen
            name="product/[id]"
            options={{ animation: motionOn ? "fade_from_bottom" : "none" }}
          />
          <Stack.Screen name="courier" />
          <Stack.Screen name="courier-scan" />
          <Stack.Screen name="notifications-onboarding" />
          <Stack.Screen name="seller/products" />
          <Stack.Screen name="seller/reports" />
          <Stack.Screen name="shops/index" />
          <Stack.Screen name="shops/new" />
          <Stack.Screen name="shops/contacts" />
          <Stack.Screen name="shops/orders" />
          <Stack.Screen name="shops/shipments" />
          <Stack.Screen name="shops/delivery" />
          <Stack.Screen name="shops/shipdeals" />
          <Stack.Screen name="shops/kyc" />
          <Stack.Screen name="shops/messaging" />
          <Stack.Screen name="shops/admin/[page]" />
          <Stack.Screen name="creator" />
          <Stack.Screen name="legal/index" />
          <Stack.Screen name="legal/cgu" />
          <Stack.Screen name="legal/aide" />
          <Stack.Screen name="legal/lexique" />
          <Stack.Screen name="legal/shiprewards" />
          <Stack.Screen name="legal/confidentialite" />
          <Stack.Screen name="legal/utilisation" />
          <Stack.Screen name="legal/vendeur" />
          <Stack.Screen name="legal/mentions-legales" />
          <Stack.Screen name="+not-found" />
        </Stack>
        <AuthSheet />
        {/* Juste après l'inscription : « Compte créé ! » (au lieu d'un toast). */}
        <WelcomeHost />
        <ReportSheet />
        <EmailClaimHost />
        {/* Après l'écran de lancement : question obligatoire si besoin. */}
        {showLaunch ? null : <BirthDateHost />}
        {/* Puis les CGU (ancien compte ou nouvelle version). */}
        {showLaunch ? null : <TermsHost />}
        {/* Une fois par compte : autoriser les notifications, choisir les alertes. */}
        {showLaunch ? null : <NotificationsSetupHost />}
        <ToastHost />
        <ProductWallCaptureHost />
        {showLaunch ? <LaunchSplash onPaint={onLaunchPaint} /> : null}
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

export default sentryWrap(RootLayout);
