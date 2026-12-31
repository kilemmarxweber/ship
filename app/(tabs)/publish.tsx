import { useQuery } from "@tanstack/react-query";
import {
    Redirect,
    router,
    useLocalSearchParams,
    type Href,
} from "expo-router";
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
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PendingBusinessCard, type WaitingShop } from "@/components/business/PendingBusinessCard";
import { ChoiceCard } from "@/components/publish/ChoiceCard";
import { OnboardFlow } from "@/components/publish/OnboardFlow";
import { SellFlow, type SellShop } from "@/components/publish/SellFlow";
import { WantedFlow } from "@/components/publish/WantedFlow";
import { useWantedTheme } from "@/components/wanted/wanted-theme";
import { api } from "@/src/api";
import { useRequireSession } from "@/src/require-session";
import { myShopKinds } from "@/src/shop-kind";
import { loadingMyShop } from "@/src/shop-words";
import { useColors } from "@/src/use-colors";
import { shopCan, type ShopTeamAccess } from "@/src/shop-roles";
import { noShopReason, usePartnerAccount, useWorkAccount } from "@/src/work-account";
import { myShopsQuery } from "@/src/my-shops";

export default function PublishScreen() {
  const c = useColors();
  const { T } = useWantedTheme();
  const insets = useSafeAreaInsets();
  const { token, allowed } = useRequireSession();
  const params = useLocalSearchParams<{ mode?: string; shopId?: string; text?: string }>();
  const mode = typeof params.mode === "string" ? params.mode : undefined;
  const initialShopId =
    typeof params.shopId === "string" ? params.shopId : undefined;

  const shops = useQuery({
    // Avec les boutiques d'équipe où le rôle permet de publier.
    ...myShopsQuery<{
      shops?: (SellShop & ShopTeamAccess)[];
      pendingShops?: WaitingShop[];
      mainShopId?: string | null;
    }>(token, { team: true }),
    enabled: Boolean(token),
    select: (data) => ({ ...data, shops: (data.shops ?? []).filter((shop) => shopCan(shop, "catalog.write")) }),
  });
  const shopList = shops.data?.shops ?? [];
  const hasShop = shopList.length > 0;
  /** Business en attente de vérification : rien à publier tant qu'il n'est pas validé. */
  const waiting = shops.data?.pendingShops ?? [];
  /** Livreur sans boutique : il achète, il ne vend pas. */
  const { work } = useWorkAccount();
  const buyerOnly = !hasShop && noShopReason(work) !== null;
  const partner = usePartnerAccount();
  const sellStudio = mode === "sell" && hasShop && !shops.isLoading;
  const immersive = mode === "sell" || mode === "wanted" || mode === "onboard";

  function goChooser() {
    router.replace("/publish");
  }

  /** « Je cherche » : Retour ramène aux demandes, pas au choix « publier ». */
  function goWanted() {
    router.setParams({ mode: "" });
    router.replace({ pathname: "/", params: { feed: "search" } });
  }

  /** « Publier un article » sans boutique : formulaire de création. */
  const onboarding =
    allowed && mode === "sell" && !shops.isLoading && !hasShop;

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
      style={[styles.flex, { backgroundColor: mode === "wanted" ? T.bg : c.background }]}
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
          // « Je cherche » : même fond et mêmes marges que son panneau.
          mode === "wanted" && { backgroundColor: T.bg, paddingHorizontal: 16 },
        ]}
      >
        {!allowed ? (
          <View style={styles.center}>
            <ActivityIndicator color={c.primary} />
          </View>
        ) : mode === "wanted" ? (
          <WantedFlow
            key={typeof params.text === "string" ? params.text : ""}
            initialText={typeof params.text === "string" ? params.text : undefined}
            onBack={goWanted}
          />
        ) : mode === "sell" && shops.isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator color={c.primary} />
            <Text style={[styles.text, { color: c.textMuted }]}>
              {loadingMyShop(myShopKinds(token))}
            </Text>
          </View>
        ) : mode === "sell" && !hasShop && waiting.length ? (
          <ScrollView contentContainerStyle={styles.waiting} showsVerticalScrollIndicator={false}>
            <Text style={[styles.title, { color: c.text }]}>Ton Business est en vérification</Text>
            <Text style={[styles.text, { color: c.textMuted, textAlign: "left" }]}>
              Tu pourras publier tes articles dès que l’équipe Kuetu Shop l’aura validé.
            </Text>
            {waiting.map((shop) => (
              <PendingBusinessCard key={shop.id} shop={shop} onChanged={() => void shops.refetch()} />
            ))}
            <Pressable
              onPress={() => router.push("/shops/new" as Href)}
              style={[styles.waitingButton, { borderColor: c.primary }]}
              accessibilityRole="button"
            >
              <Text style={[styles.waitingButtonText, { color: c.primary }]}>Créer un autre Business</Text>
            </Pressable>
            <Pressable onPress={goChooser} style={styles.waitingBack} accessibilityRole="button">
              <Text style={[styles.waitingButtonText, { color: c.textMuted }]}>Retour</Text>
            </Pressable>
          </ScrollView>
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
            {hasShop && !buyerOnly ? (
              <ChoiceCard
                icon="videocam"
                title="Ajout rapide"
                subtitle="Filme, mets le prix, publie — puis le suivant"
                delay={75}
                onPress={() => router.push("/quick-product" as Href)}
              />
            ) : null}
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
  waiting: { gap: 14, paddingBottom: 24 },
  waitingButton: { minHeight: 50, borderRadius: 16, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  waitingBack: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  waitingButtonText: { alignSelf: "stretch", textAlign: "center", fontWeight: "800" },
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
