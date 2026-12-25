import { useQuery } from "@tanstack/react-query";
import {
    Redirect,
    router,
    useFocusEffect,
    useLocalSearchParams,
    type Href,
} from "expo-router";
import { useCallback } from "react";
import {
    ActivityIndicator,
    BackHandler,
    KeyboardAvoidingView,
    Platform,
    StyleSheet,
    Text,
    View,
} from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ChoiceCard } from "@/components/publish/ChoiceCard";
import { OnboardFlow } from "@/components/publish/OnboardFlow";
import { SellFlow, type SellShop } from "@/components/publish/SellFlow";
import { WantedFlow } from "@/components/publish/WantedFlow";
import { api } from "@/src/api";
import { useRequireSession } from "@/src/require-session";
import { useColors } from "@/src/use-colors";
import { noShopReason, usePartnerAccount, useWorkAccount } from "@/src/work-account";

export default function PublishScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { token, allowed } = useRequireSession();
  const params = useLocalSearchParams<{ mode?: string; shopId?: string }>();
  const mode = typeof params.mode === "string" ? params.mode : undefined;
  const initialShopId =
    typeof params.shopId === "string" ? params.shopId : undefined;

  const shops = useQuery({
    queryKey: ["my-shops", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<{ shops?: SellShop[]; mainShopId?: string | null }>("/api/shops?mine=1"),
  });
  const shopList = shops.data?.shops ?? [];
  const hasShop = shopList.length > 0;
  /** Livreur sans boutique : il achète, il ne vend pas. */
  const { work } = useWorkAccount();
  const buyerOnly = !hasShop && noShopReason(work) !== null;
  const partner = usePartnerAccount();
  const sellStudio = mode === "sell" && hasShop && !shops.isLoading;
  const immersive = mode === "sell" || mode === "wanted" || mode === "onboard";

  function goChooser() {
    router.replace("/publish");
  }

  /** « Publier un article » sans boutique : formulaire de création. */
  const onboarding =
    allowed && mode === "sell" && !shops.isLoading && !hasShop;

  // Android : le bouton retour du téléphone suivait la règle des onglets
  // (retour au premier onglet = Accueil). Il fait maintenant comme « Retour ».
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "android" || !onboarding) return;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        router.replace("/publish");
        return true;
      });
      return () => sub.remove();
    }, [onboarding]),
  );

  // Partenaire de livraison : ni vente, ni « Je cherche ».
  if (partner) return <Redirect href="/" />;

  // Ancienne adresse de « Devenir Business ». Dans un onglet, l'écran
  // d'origine était refermé et Retour finissait sur l'Accueil : la création
  // de boutique est maintenant un écran empilé, /shops/new.
  if (mode === "onboard") return <Redirect href={"/shops/new" as Href} />;

  if (sellStudio) {
    return (
      <View style={[styles.flex, { backgroundColor: c.background }]}>
        <SellFlow
          shops={shopList}
          initialShopId={initialShopId ?? shops.data?.mainShopId ?? undefined}
          onBack={goChooser}
          onNeedShop={() => router.setParams({ mode: "sell" })}
        />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: c.background }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View
        style={[
          styles.wrap,
          {
            backgroundColor: c.background,
            paddingTop: insets.top + 16,
            paddingBottom: immersive
              ? Math.max(insets.bottom, 16) + 16
              : insets.bottom + 88,
          },
        ]}
      >
        {!allowed ? (
          <View style={styles.center}>
            <ActivityIndicator color={c.primary} />
          </View>
        ) : mode === "wanted" ? (
          <WantedFlow onBack={goChooser} />
        ) : mode === "sell" && shops.isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator color={c.primary} />
            <Text style={[styles.text, { color: c.textMuted }]}>
              Chargement de tes boutiques…
            </Text>
          </View>
        ) : mode === "sell" && !hasShop ? (
          <OnboardFlow
            onBack={goChooser}
            onCreated={() => router.setParams({ mode: "sell" })}
          />
        ) : (
          <View style={styles.chooser}>
            <Animated.View
              entering={FadeInDown.springify().damping(16)}
              style={styles.hero}
            >
              <Text style={[styles.kicker, { color: c.primary }]}>
                Publication
              </Text>
              <Text style={[styles.title, { color: c.text }]}>
                Que veux-tu publier ?
              </Text>
              <Text
                style={[styles.text, { color: c.textMuted, textAlign: "left" }]}
              >
                {buyerOnly
                  ? "Demande ce que tu cherches : les vendeurs te répondent."
                  : "Publie un article, ou demande ce que tu cherches — tout le monde voit les demandes."}
              </Text>
            </Animated.View>
            {buyerOnly ? null : (
              <ChoiceCard
                icon="bag-add"
                title="Publier un article"
                subtitle="Photos ou vidéos, son, prix — puis tu publies"
                delay={40}
                onPress={() => router.setParams({ mode: "sell" })}
              />
            )}
            <ChoiceCard
              icon="search"
              tint={c.emerald}
              title="Je cherche"
              subtitle="Budget, neuf ou occasion — les Business te répondent"
              delay={110}
              onPress={() => router.setParams({ mode: "wanted" })}
            />
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: {
    flex: 1,
    paddingHorizontal: 20,
  },
  center: { flex: 1, justifyContent: "center", alignItems: "center", gap: 12 },
  chooser: { gap: 14, marginTop: 8 },
  hero: { gap: 8, marginBottom: 4 },
  kicker: {
    fontWeight: "800",
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: "uppercase",
  },
  title: { fontSize: 26, fontWeight: "800" },
  text: {
    lineHeight: 22,
    textAlign: "center",
  },
});
