/**
 * « Studio créateur » : lancer un live (la préparation est sur l'écran suivant)
 * et les cadeaux reçus.
 */
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BagArt, GiftArt } from "@/components/creator/LiveArt";
import { useMaquette } from "@/components/maquette/kit";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { PagedMore } from "@/components/ui/PagedMore";
import { formatMoney } from "@/src/format";
import { badgeKey, badgeLabel } from "@/src/growth";
import { useGrowthLive } from "@/src/growth-live";
import { useSession } from "@/src/session";
import { statusWord } from "@/src/status-words";
import { useColors } from "@/src/use-colors";
import { useEcran } from "@/src/useEcran";
import { usePaged } from "@/src/use-paged";

const INK = "#1A0D03";
const ORANGE = "#FF6B00";

export function CreatorStudioScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const m = useMaquette();
  const { width, height, large } = useEcran();
  const wide = large && width >= 900;
  /** Petit téléphone : le dessin se réduit pour que le bouton reste à l'écran. */
  const compact = !large && height < 700;
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  // Venu de « Vends en live » avec un Business déjà choisi.
  const { shopId } = useLocalSearchParams<{ shopId?: string }>();
  const { me, gifts, activeLive, canGoLive } = useGrowthLive();

  const received = gifts.data?.received ?? [];
  const pagedGifts = usePaged(received, String(received.length), 10);
  const badges = (me.data?.badges ?? []).filter((badge) => badge.active);
  /** Badge Influenceur (ou propriétaire de la plateforme) : tout est ouvert. */
  const monetised =
    Boolean(me.data?.isPlatformOwner) || badges.some((badge) => badge.kind === "INFLUENCER");

  const hero = activeLive
    ? {
        title: activeLive.status === "PAUSED" ? "Live en pause" : "Tu es en direct",
        text: activeLive.title,
        action: activeLive.status === "PAUSED" ? "Reprendre" : "Ouvrir",
        onPress: () => router.push(`/live/${activeLive.id}` as Href),
      }
    : canGoLive
      ? {
          title: "Lance un live",
          text: "Montre tes articles, vends en direct.",
          action: "Préparer mon live",
          onPress: () =>
            router.push((shopId ? `/live-setup?shopId=${encodeURIComponent(shopId)}` : "/live-setup") as Href),
        }
      : {
          title: "Lance un live",
          text: "Le live est ouvert aux vendeurs : crée ton Business pour montrer tes articles.",
          action: "Créer mon Business",
          onPress: () => router.push("/shops/new" as Href),
        };

  return (
    <ScrollView
      style={[styles.flex, { backgroundColor: c.background }]}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 16 },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <View style={[styles.column, large && (wide ? styles.columnWide : styles.columnLarge)]}>
        <View style={styles.head}>
          <IconBackButton color={c.text} style={[styles.back, { backgroundColor: c.card }]} />
          <View style={styles.pills}>
            {badges.map((badge, index) => (
              <View key={badgeKey(badge, index)} style={styles.pill}>
                <Text style={styles.pillText}>{badgeLabel(badge)}</Text>
              </View>
            ))}
          </View>
        </View>

        <Text style={[styles.title, m.title, { color: c.text }]}>Studio créateur</Text>

        {!token ? (
          <View style={styles.guest}>
            <Text style={[styles.lead, { color: c.textMuted }]}>Connecte-toi pour le studio créateur.</Text>
            <Pressable style={styles.button} onPress={openAuth} accessibilityRole="button">
              <Text style={styles.buttonText}>Se connecter</Text>
            </Pressable>
          </View>
        ) : me.isLoading ? (
          <ActivityIndicator color={c.primary} style={styles.loading} />
        ) : (
          <>
            {canGoLive || monetised ? (
              <View style={styles.status}>
                <Ionicons name="checkmark-circle" size={18} color="#00C853" />
                <Text style={[styles.statusText, { color: c.textMuted }]}>
                  {monetised
                    ? "Live, cadeaux et pub activés"
                    : "Live activé · pub rémunérée avec le badge Influenceur"}
                </Text>
              </View>
            ) : null}
            {me.data && !me.data.kycApproved && !me.data.isPlatformOwner ? (
              <Pressable onPress={() => router.push("/kyc" as Href)} accessibilityRole="link">
                <Text style={[styles.kyc, { color: c.primary }]}>Vérifie ton identité pour monétiser</Text>
              </Pressable>
            ) : null}

            <View style={[styles.cards, wide && styles.cardsWide]}>
              <View style={[styles.hero, wide ? styles.heroWide : styles.grow, compact && styles.heroCompact]}>
                <View style={styles.art}>
                  <BagArt width={large ? 340 : compact ? 190 : Math.min(300, width - 76)} waves />
                </View>
                <View style={styles.texts}>
                  <Text style={[styles.heroTitle, m.title]}>{hero.title}</Text>
                  <Text style={styles.heroText}>{hero.text}</Text>
                </View>
                <Pressable
                  onPress={hero.onPress}
                  style={({ pressed }) => [styles.button, { opacity: pressed ? 0.9 : 1 }]}
                  accessibilityRole="button"
                >
                  <Text style={styles.buttonText}>{hero.action}</Text>
                </Pressable>
              </View>

              <View style={[styles.gifts, wide && styles.giftsWide]}>
                <View style={styles.giftHead}>
                  <GiftArt />
                  <View style={styles.flexText}>
                    <Text style={[styles.giftTitle, m.title]}>Cadeaux reçus</Text>
                    {received.length === 0 ? (
                      <Text style={styles.giftEmpty}>
                        Aucun pour l’instant. Tes fans peuvent t’en envoyer pendant tes lives.
                      </Text>
                    ) : null}
                  </View>
                </View>
                {pagedGifts.visible.map((gift) => (
                  <View key={gift.id} style={styles.giftRow}>
                    <Text style={styles.giftName} numberOfLines={1}>
                      {gift.from.name} · {statusWord("gift", gift.kind)}
                    </Text>
                    <Text style={styles.giftAmount}>{formatMoney(gift.amountCents)}</Text>
                  </View>
                ))}
                <PagedMore hasMore={pagedGifts.hasMore} remaining={pagedGifts.remaining} onMore={pagedGifts.more} />
              </View>
            </View>
          </>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 12 },
  column: { flexGrow: 1, width: "100%", alignSelf: "center" },
  columnLarge: { maxWidth: 640 },
  columnWide: { maxWidth: 1024 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  back: { marginLeft: 0, borderRadius: 22 },
  pills: { flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 6, flexShrink: 1 },
  pill: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: "#FFD0A6" },
  pillText: { color: INK, fontSize: 13, fontWeight: "800", textAlign: "center", paddingHorizontal: 2 },
  title: { fontSize: 30, marginTop: 10 },
  guest: { gap: 12, marginTop: 14 },
  lead: { fontSize: 14, lineHeight: 20 },
  loading: { marginTop: 40 },
  status: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 },
  statusText: { flex: 1, minWidth: 0, fontSize: 13, lineHeight: 18, fontWeight: "600" },
  kyc: { fontSize: 13, fontWeight: "700", paddingVertical: 6 },
  cards: { flexGrow: 1, gap: 10, marginTop: 14 },
  cardsWide: { flexDirection: "row", alignItems: "flex-start" },
  grow: { flexGrow: 1 },
  hero: { borderRadius: 28, backgroundColor: ORANGE, padding: 18, gap: 14, minHeight: 390 },
  heroWide: { flex: 3, minWidth: 0, minHeight: 440 },
  heroCompact: { minHeight: 0, gap: 8 },
  art: { flexGrow: 1, alignItems: "center", justifyContent: "center" },
  texts: { gap: 4 },
  heroTitle: { color: INK, fontSize: 30, lineHeight: 35 },
  heroText: { color: INK, fontSize: 15, lineHeight: 20, fontWeight: "600" },
  button: {
    minHeight: 52,
    borderRadius: 999,
    backgroundColor: INK,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  buttonText: { alignSelf: "stretch", textAlign: "center", color: "#fff", fontSize: 16, fontWeight: "800" },
  gifts: { borderRadius: 24, backgroundColor: "#1C1C1E", padding: 18, gap: 10 },
  giftsWide: { flex: 2, minWidth: 0 },
  giftHead: { flexDirection: "row", alignItems: "center", gap: 16 },
  flexText: { flex: 1, minWidth: 0, gap: 4 },
  giftTitle: { color: "#fff", fontSize: 18 },
  giftEmpty: { color: "#BDBDC2", fontSize: 13, lineHeight: 18 },
  giftRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 34 },
  giftName: { flex: 1, minWidth: 0, color: "#fff", fontSize: 13, fontWeight: "600" },
  giftAmount: { color: "#00C853", fontSize: 14, fontWeight: "800" },
});
