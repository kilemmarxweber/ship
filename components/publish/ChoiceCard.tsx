import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";

import { useMaquette } from "@/components/maquette/kit";

export type Choice = {
  icon: keyof typeof Ionicons.glyphMap;
  /** Fond de la carte, texte posé dessus, sous-titre et icône (le texte par défaut). */
  color: string;
  ink: string;
  muted?: string;
  iconColor?: string;
  /** Un « \n » coupe le titre comme sur la maquette. */
  title: string;
  subtitle: string;
  onPress: () => void;
};

/**
 * Une carte de « Que veux-tu publier ? ».
 * hero : la grande, icône dans un rond en haut et texte en bas ;
 * row : un bandeau, icône à droite ; tile : demi-largeur, icône en haut.
 */
export function ChoiceCard({
  variant,
  icon,
  color,
  ink,
  muted,
  iconColor,
  title,
  subtitle,
  onPress,
  index,
  large,
  compact,
  borderColor,
  style,
}: Choice & {
  variant: "hero" | "row" | "tile";
  /** Rang d'apparition. */
  index: number;
  /** Tablette : texte un peu plus grand. */
  large?: boolean;
  /** Petit téléphone : grande carte et demi-cartes moins hautes. */
  compact?: boolean;
  /** Carte claire sur fond clair : un trait la détache. */
  borderColor?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const m = useMaquette();
  const hero = variant === "hero";
  const row = variant === "row";
  return (
    <Animated.View entering={FadeInDown.delay(index * 35).duration(240)} style={style}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title.replace("\n", " ")}. ${subtitle}`}
        onPress={onPress}
        style={({ pressed }) => [
          styles.card,
          hero ? styles.hero : row ? styles.row : styles.tile,
          compact && (hero ? styles.heroCompact : row ? null : styles.tileCompact),
          { backgroundColor: color, opacity: pressed ? 0.92 : 1 },
          borderColor ? { borderWidth: 1, borderColor } : null,
        ]}
      >
        {hero ? (
          <View style={[styles.round, { backgroundColor: ink }]}>
            <Ionicons name={icon} size={30} color={color} />
          </View>
        ) : row ? null : (
          <Ionicons name={icon} size={36} color={iconColor ?? ink} />
        )}
        <View style={row ? styles.rowTexts : styles.texts}>
          <Text
            style={[
              hero ? styles.titleHero : styles.title,
              hero && large && styles.titleHeroLarge,
              m.title,
              { color: ink },
            ]}
          >
            {title}
          </Text>
          <Text style={[hero ? styles.subHero : styles.sub, { color: muted ?? ink }]}>{subtitle}</Text>
        </View>
        {row ? <Ionicons name={icon} size={40} color={iconColor ?? ink} /> : null}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { flexGrow: 1, borderRadius: 26 },
  hero: { minHeight: 210, padding: 22, justifyContent: "space-between", gap: 20 },
  row: { minHeight: 74, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 22, paddingVertical: 14 },
  tile: { minHeight: 170, padding: 16, justifyContent: "space-between", gap: 14 },
  heroCompact: { minHeight: 164, padding: 16, gap: 10 },
  tileCompact: { minHeight: 140, padding: 14, gap: 8 },
  round: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center" },
  texts: { alignSelf: "stretch", gap: 5 },
  rowTexts: { flex: 1, minWidth: 0, gap: 3 },
  titleHero: { fontSize: 30, lineHeight: 35 },
  titleHeroLarge: { fontSize: 36, lineHeight: 42 },
  title: { fontSize: 20, lineHeight: 24 },
  subHero: { maxWidth: 320, fontSize: 15, lineHeight: 20, fontWeight: "600" },
  sub: { fontSize: 13, lineHeight: 18, fontWeight: "600" },
});
