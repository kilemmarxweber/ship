/**
 * Android 11 et moins (API < 31) : textes coupés sur la dernière lettre
 * (« Suivant » → « Suivan »), surtout dans les boutons.
 *
 * Cause : Roboto n'a pas de graisse 800 sur ces versions (et beaucoup de
 * constructeurs remplacent la police système). Android dessine alors un
 * gras de synthèse plus large que la largeur mesurée par React Native, et
 * le mode de coupure « highQuality » aggrave l'écart.
 *
 * Correctif, appliqué une seule fois au démarrage et seulement sur ces
 * versions (Android 12+ et iOS ne changent pas) :
 * - `textBreakStrategy="simple"` par défaut : mesure = rendu ;
 * - graisses 800 / 900 → `bold` (vraie graisse de la police, pas de synthèse).
 * Une valeur passée explicitement à un <Text> reste prioritaire.
 */
import { createElement } from "react";
import { Platform, StyleSheet, type TextProps, type TextStyle } from "react-native";

const HEAVY = new Set<TextStyle["fontWeight"] | number>([
  "800",
  "900",
  800,
  900,
  "heavy",
  "black",
]);

export const isLegacyAndroidText =
  Platform.OS === "android" &&
  typeof Platform.Version === "number" &&
  Platform.Version < 31;

type TextComponent = ((props: TextProps) => React.ReactNode) & {
  displayName?: string;
  __shipshopTextFix?: boolean;
};

/** Style corrigé, ou le style d'origine s'il n'y a rien à changer. */
export function legacySafeTextStyle(style: TextProps["style"]): TextProps["style"] {
  if (!style) return style;
  const flat = StyleSheet.flatten(style);
  if (flat && HEAVY.has(flat.fontWeight)) return [style, { fontWeight: "bold" }];
  return style;
}

function install() {
  // Le code de l'app lit `require("react-native").Text` à chaque rendu : on
  // remplace ce getter (l'export `default` du module Text, lui, est figé).
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const RN = require("react-native") as { Text: TextComponent };
  const Original = RN.Text;
  if (!Original || Original.__shipshopTextFix) return;

  const SafeText: TextComponent = (props) =>
    createElement(Original, {
      textBreakStrategy: "simple",
      ...props,
      style: legacySafeTextStyle(props.style),
    });
  SafeText.displayName = "Text";
  SafeText.__shipshopTextFix = true;

  try {
    Object.defineProperty(RN, "Text", {
      configurable: true,
      enumerable: true,
      get: () => SafeText,
    });
  } catch (error) {
    console.warn("[text-fix] not applied", error);
  }
}

if (isLegacyAndroidText) install();
