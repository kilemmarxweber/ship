/**
 * Android : fin de texte coupée (« Montant » → « Montan », « Demander la
 * suppression » → « Demander la », « En attente » → « En atte… »).
 *
 * Cause : sans `fontFamily`, React Native MESURE le texte avec la police par
 * défaut d'Android (`Typeface.DEFAULT`, Roboto) mais le DESSINE avec celle du
 * TextView, que certains constructeurs remplacent (OnePlus Sans, OPPO Sans,
 * polices de thème…). Le texte dessiné est plus large que sa boîte : le
 * dernier mot passe sur une ligne invisible ou la dernière lettre saute. La
 * mise en page des écrans n'y est pour rien. Voir `CustomStyleSpan.apply` et
 * `TextLayoutManager.updateTextPaint` : sans famille, la police vient de
 * `paint.typeface`, différente entre la mesure et le dessin.
 *
 * Correctif, installé une seule fois au démarrage, avant tout rendu (premier
 * import de `index.ts`) : chaque <Text> et <TextInput> Android reçoit une
 * famille système explicite. Mesure et dessin utilisent alors la même police
 * sur tous les téléphones. iOS et web ne changent pas.
 *
 * Graisses : avec une famille nommée, Android ne garde que « normal » ou
 * « gras » (seuil 700, `TypefaceStyle.nearestStyle`). Pour garder celles du
 * design, on prend l'alias système qui porte la graisse de base, et le gras
 * y ajoute 300 : medium (500) + gras = 800, light (300) + gras = 600. Le rendu
 * est celui que React Native mesure déjà : Roboto à la graisse demandée.
 *
 * Restent prioritaires : une `fontFamily` passée au <Text> (icônes, police de
 * marque), et la famille héritée par un <Text> imbriqué qui ne fixe pas sa
 * graisse. Non couverts : `Animated.Text` de react-native (il importe le Text
 * interne ; seulement des emojis dans l'app). Celui de Reanimated est couvert.
 *
 * Android 11 et moins (API < 31), en plus, comme avant : `textBreakStrategy`
 * « simple » et graisses 800 / 900 ramenées à `bold`.
 */
import { createElement, useContext, type ReactNode } from "react";
import {
  Platform,
  StyleSheet,
  unstable_TextAncestorContext,
  type TextInputProps,
  type TextProps,
  type TextStyle,
} from "react-native";

type Style = TextProps["style"];

export const isAndroidText = Platform.OS === "android";

export const isLegacyAndroidText =
  isAndroidText &&
  typeof Platform.Version === "number" &&
  Platform.Version < 31;

const NAMED_WEIGHTS: Record<string, number> = {
  ultralight: 100,
  thin: 100,
  light: 300,
  normal: 400,
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
  condensedBold: 700,
  heavy: 800,
  black: 900,
};

/** Graisse numérique, ou `null` si absente / inconnue. */
export function weightOf(value: TextStyle["fontWeight"] | undefined): number | null {
  if (value == null) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value in NAMED_WEIGHTS) return NAMED_WEIGHTS[value];
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

type Face = Readonly<Pick<TextStyle, "fontFamily" | "fontWeight">>;

const face = (fontFamily: string, fontWeight?: "normal" | "bold"): Face =>
  Object.freeze(fontWeight ? { fontFamily, fontWeight } : { fontFamily });

// Objets figés et partagés : aucun style recréé à chaque rendu.
const FACES = {
  plain: face("sans-serif"),
  w100: face("sans-serif-thin", "normal"),
  w300: face("sans-serif-light", "normal"),
  w400: face("sans-serif", "normal"),
  w500: face("sans-serif-medium", "normal"),
  w600: face("sans-serif-light", "bold"), // 300 + 300
  w700: face("sans-serif", "bold"), // 400 + 300
  w800: face("sans-serif-medium", "bold"), // 500 + 300
  w900: face("sans-serif-black", "normal"),
};

/** Famille système Android qui rend exactement la graisse `weight`. */
export function androidFace(weight: number | null): Face {
  if (weight == null) return FACES.plain;
  if (weight < 150) return FACES.w100;
  if (weight < 350) return FACES.w300;
  if (weight < 450) return FACES.w400;
  if (weight < 550) return FACES.w500;
  if (weight < 650) return FACES.w600;
  if (weight < 750) return FACES.w700;
  if (weight < 850) return FACES.w800;
  return FACES.w900;
}

/**
 * Style Android sûr : même police à la mesure et au dessin. `nested` : le
 * <Text> est dans un autre <Text> et hérite de sa famille s'il ne fixe pas
 * sa propre graisse.
 */
export function androidSafeTextStyle(style: Style, nested = false): Style {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  if (flat.fontFamily) return style;
  let weight = weightOf(flat.fontWeight);
  if (isLegacyAndroidText && weight != null && weight >= 800) weight = 700;
  if (nested && weight == null) return style;
  return style ? [style, androidFace(weight)] : androidFace(weight);
}

type Component<P> = ((props: P) => ReactNode) & {
  displayName?: string;
  __shipshopTextFix?: boolean;
};

function install() {
  // Metro lit `require("react-native").Text` au chargement de chaque module
  // (`Text = _reactNative.Text`) : on remplace ce getter avant tout le reste.
  // L'export `default` du module Text, lui, est figé.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const RN = require("react-native") as {
    Text: Component<TextProps>;
    TextInput: Component<TextInputProps>;
  };

  const OriginalText = RN.Text;
  if (OriginalText && !OriginalText.__shipshopTextFix) {
    const SafeText: Component<TextProps> = (props) => {
      const nested = useContext(unstable_TextAncestorContext);
      return createElement(OriginalText, {
        ...(isLegacyAndroidText ? { textBreakStrategy: "simple" as const } : null),
        ...props,
        style: androidSafeTextStyle(props.style, nested),
      });
    };
    SafeText.displayName = "Text";
    SafeText.__shipshopTextFix = true;
    replaceExport(RN, "Text", SafeText);
  }

  const OriginalInput = RN.TextInput;
  if (OriginalInput && !OriginalInput.__shipshopTextFix) {
    const SafeTextInput: Component<TextInputProps> = (props) =>
      createElement(OriginalInput, {
        ...props,
        style: androidSafeTextStyle(props.style as Style) as TextInputProps["style"],
      });
    // Statiques (`TextInput.State`, utilisé par des bibliothèques clavier).
    for (const key of Object.keys(OriginalInput)) {
      if (key === "$$typeof" || key === "render" || key === "displayName") continue;
      (SafeTextInput as unknown as Record<string, unknown>)[key] = (
        OriginalInput as unknown as Record<string, unknown>
      )[key];
    }
    SafeTextInput.displayName = "TextInput";
    SafeTextInput.__shipshopTextFix = true;
    replaceExport(RN, "TextInput", SafeTextInput);
  }
}

function replaceExport(target: object, name: string, value: unknown) {
  try {
    Object.defineProperty(target, name, {
      configurable: true,
      enumerable: true,
      get: () => value,
    });
  } catch (error) {
    console.warn(`[text-fix] ${name} not patched`, error);
  }
}

if (isAndroidText) install();
