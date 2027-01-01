/**
 * « Que veux-tu publier ? » : deux côtés, « Je vends » et « Je cherche ».
 * Tablette couchée : la grande carte à gauche, les autres à droite.
 */
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useMaquette } from "@/components/maquette/kit";
import { ChoiceCard, type Choice } from "@/components/publish/ChoiceCard";
import { PROMO_NAME } from "@/src/creator";
import { usePrefs } from "@/src/prefs";
import { useColors } from "@/src/use-colors";
import { useEcran } from "@/src/useEcran";

const ORANGE = "#FF6B00";
const INK = "#1A0D03";
/** À partir de cette largeur, les cartes tiennent sur deux colonnes. */
const TWO_COLUMNS = 900;

type Side = "sell" | "search";
const SIDES: { value: Side; label: string }[] = [
  { value: "sell", label: "Je vends" },
  { value: "search", label: "Je cherche" },
];

const WHITE = { color: "#FFFFFF", ink: "#0B0B10", muted: "#55555F", iconColor: ORANGE } as const;

export function PublishChooser({
  hasShop,
  buyerOnly,
}: {
  hasShop: boolean;
  /** Compte qui achète seulement : pas de côté « Je vends ». */
  buyerOnly: boolean;
}) {
  const c = useColors();
  const m = useMaquette();
  const light = usePrefs((state) => state.theme) === "light";
  const insets = useSafeAreaInsets();
  const { width, height, large } = useEcran();
  const wide = large && width >= TWO_COLUMNS;
  /** Petit téléphone : cartes resserrées pour tout voir sans défiler. */
  const compact = !large && height < 700;
  const [side, setSide] = useState<Side>("sell");
  const searching = buyerOnly || side === "search";
  const edge = light ? c.cardBorder : undefined;

  const hero: Choice = searching
    ? {
        icon: "search", color: "#00C853", ink: "#03200E",
        title: "Je cherche", subtitle: "Dis ton budget, les Business te répondent.",
        onPress: () => router.setParams({ mode: "wanted" }),
      }
    : hasShop
      ? {
          icon: "videocam", color: ORANGE, ink: INK,
          title: "Ajout rapide", subtitle: "Filme, mets le prix, publie. Puis le suivant.",
          onPress: () => router.push("/quick-product" as Href),
        }
      : {
          icon: "images", color: ORANGE, ink: INK,
          title: "Publier un article", subtitle: "Photos ou vidéos, son, prix",
          onPress: () => router.setParams({ mode: "sell" }),
        };

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={[styles.content, large && styles.centered, { paddingBottom: insets.bottom + 96 }]}
      bounces={false}
      showsVerticalScrollIndicator={false}
    >
      <View style={[styles.column, large && (wide ? styles.columnWide : styles.columnLarge)]}>
        <Text style={[styles.heading, m.title, { color: c.text }]}>Que veux-tu publier ?</Text>

        {buyerOnly ? null : (
          <View style={[styles.toggle, { backgroundColor: light ? "#E4E4EB" : "#1E1E1E" }]} accessibilityRole="tablist">
            {SIDES.map((item) => {
              const on = item.value === side;
              return (
                <Pressable
                  key={item.value}
                  onPress={() => setSide(item.value)}
                  style={[styles.segment, on && { backgroundColor: ORANGE }]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[styles.segmentText, { color: on ? INK : c.text }]}>{item.label}</Text>
                </Pressable>
              );
            })}
          </View>
        )}

        <View style={[styles.cards, wide && styles.cardsWide]}>
          <ChoiceCard
            key={hero.title}
            {...hero}
            variant="hero"
            index={0}
            large={large}
            compact={compact}
            style={wide ? styles.half : styles.grow}
          />

          {searching ? (
            <ChoiceCard
              icon="list"
              {...WHITE}
              title="Mes demandes"
              subtitle="Tes demandes et les offres reçues"
              onPress={() => router.push({ pathname: "/", params: { feed: "search" } })}
              variant={wide ? "hero" : "row"}
              index={1}
              large={large}
              borderColor={edge}
              style={wide ? styles.half : undefined}
            />
          ) : (
            <View style={[styles.others, wide && styles.half]}>
              <ChoiceCard
                icon="radio-outline"
                {...WHITE}
                title="Vendre en live"
                subtitle="Montre tes articles en direct"
                onPress={() => router.push("/creator" as Href)}
                variant="row"
                index={1}
                borderColor={edge}
              />
              <View style={[styles.tiles, wide && styles.grow]}>
                {hasShop ? (
                  <ChoiceCard
                    icon="images-outline"
                    color="#00C853"
                    ink="#03200E"
                    title={"Publication\ndétaillée"}
                    subtitle="Photos ou vidéos, son, prix"
                    onPress={() => router.setParams({ mode: "sell" })}
                    variant="tile"
                    index={2}
                    compact={compact}
                    style={styles.half}
                  />
                ) : null}
                <ChoiceCard
                  icon="share-social"
                  color="#FFD0A6"
                  ink={INK}
                  title={PROMO_NAME.replace(" et ", "\net ")}
                  subtitle="Vends les articles des autres"
                  onPress={() => router.push("/earn" as Href)}
                  variant="tile"
                  index={3}
                  compact={compact}
                  style={styles.half}
                />
              </View>
            </View>
          )}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 10 },
  // Tablette : le bloc reste au centre, sans s'étirer sur toute la hauteur.
  centered: { justifyContent: "center", paddingHorizontal: 16 },
  column: { flexGrow: 1, width: "100%", alignSelf: "center" },
  columnLarge: { maxWidth: 640, maxHeight: 820 },
  columnWide: { maxWidth: 1024, maxHeight: 620 },
  heading: { fontSize: 26, paddingHorizontal: 4, paddingBottom: 16 },
  toggle: { flexDirection: "row", borderRadius: 30, padding: 4, marginBottom: 16 },
  segment: { flex: 1, minHeight: 44, borderRadius: 26, alignItems: "center", justifyContent: "center" },
  segmentText: { alignSelf: "stretch", textAlign: "center", fontSize: 15, fontWeight: "800" },
  cards: { flexGrow: 1, gap: 10 },
  cardsWide: { flexDirection: "row" },
  grow: { flexGrow: 1 },
  half: { flex: 1, minWidth: 0 },
  others: { gap: 10 },
  tiles: { flexDirection: "row", gap: 10 },
});
