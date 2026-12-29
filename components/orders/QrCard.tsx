import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { QrCode } from "@/components/ui/QrCode";
import { BRAND, palettes } from "@/src/theme";
import { useColors } from "@/src/use-colors";

/** Taille du QR quand la place le permet (et jamais plus grand). */
const QR_MAX = 212;
const QR_MIN = 150;
/** Cadre autour du QR : padding 10 + bordure 3, de chaque côté. */
const FRAME = 26;

const DELIVERY_STEPS = [
  "Le livreur scanne ce QR",
  "Tu vérifies ton colis",
  "Tu confirmes la réception",
];

export const PICKUP_STEPS = [
  "Présente ce QR en boutique",
  "Le vendeur le scanne",
  "Tu confirmes la réception",
];

/** « AB12CD » → « AB1 2CD » : plus facile à dicter ou à saisir. */
function groupCode(code: string) {
  const clean = code.replace(/\s+/g, "").toUpperCase();
  if (clean.length <= 4) return clean;
  const half = Math.ceil(clean.length / 2);
  return `${clean.slice(0, half)} ${clean.slice(half)}`;
}

/**
 * Code de remise. Volontairement sans export ni partage : ce code libère
 * le paiement, il ne doit être montré qu'en personne.
 *
 * Le QR rétrécit sur un écran étroit (ou en grand affichage) au lieu de
 * déborder de la carte. `light` : posé sur un fond clair fixe (suivi de
 * livraison), la carte reste claire même en thème sombre.
 */
export function QrCard({
  payload,
  code,
  hint,
  steps = DELIVERY_STEPS,
  light = false,
}: {
  payload: string;
  code?: string | null;
  hint?: string;
  steps?: string[];
  light?: boolean;
}) {
  const themed = useColors();
  const c = light ? palettes.light : themed;
  const isLight = c === palettes.light;
  const [inner, setInner] = useState(0);
  const qrSize = inner > 0 ? Math.max(QR_MIN, Math.min(QR_MAX, Math.floor(inner - FRAME))) : QR_MAX;
  return (
    <View
      style={[styles.card, { backgroundColor: c.card }]}
      onLayout={(event) => setInner(event.nativeEvent.layout.width - 2 * (16 + 1))}
    >
      <View style={styles.head}>
        <View style={styles.headIcon}>
          <MaterialCommunityIcons name="shield-lock" size={18} color="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: c.text }]}>Code de remise</Text>
          {hint ? <Text style={[styles.hint, { color: c.textMuted }]}>{hint}</Text> : null}
        </View>
      </View>

      <View style={styles.qrFrame}>
        <QrCode
          value={payload}
          size={qrSize}
          margin={1}
          accessibilityLabel="QR de remise du colis"
          center={
            <View style={styles.dot}>
              <Text style={styles.dotText}>K</Text>
            </View>
          }
        />
      </View>

      {code ? (
        <View style={[styles.codeBox, { backgroundColor: isLight ? "#F2FBF6" : c.fieldBg }]}>
          <Text style={[styles.codeLabel, { color: c.emerald }]}>CODE</Text>
          <Text
            style={[styles.code, { color: c.text }]}
            selectable={false}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
          >
            {groupCode(code)}
          </Text>
        </View>
      ) : null}

      <View style={styles.steps}>
        {steps.map((step, index) => (
          <View key={step} style={styles.step}>
            <View style={[styles.num, index === 1 && { backgroundColor: BRAND.orange }]}>
              <Text style={styles.numText}>{index + 1}</Text>
            </View>
            <Text style={[styles.stepText, { color: c.text }]}>{step}</Text>
          </View>
        ))}
      </View>

      <View style={styles.warn}>
        <MaterialCommunityIcons name="alert-circle-outline" size={16} color={BRAND.orange} />
        <Text style={[styles.warnText, { color: c.text }]}>
          Montre ce code seulement en face à face. Kwetu Shop ne te le demandera jamais par
          message ou par appel.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    padding: 16,
    gap: 14,
    borderWidth: 1,
    borderColor: "rgba(0,133,90,0.18)",
  },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  headIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: BRAND.greenDeep,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: "#0B2A1E", fontSize: 16, fontWeight: "900" },
  hint: { color: "#4A5A52", fontSize: 12, lineHeight: 17, marginTop: 1 },
  qrFrame: {
    alignSelf: "center",
    padding: 10,
    borderRadius: 18,
    borderWidth: 3,
    borderColor: BRAND.green,
    backgroundColor: "#fff",
  },
  dot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: BRAND.green,
    borderWidth: 3,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  dotText: {
    width: 28,
    lineHeight: 28,
    color: "#fff",
    fontWeight: "900",
    fontSize: 16,
    textAlign: "center",
    textAlignVertical: "center",
    includeFontPadding: false,
  },
  codeBox: {
    alignSelf: "center",
    maxWidth: "100%",
    alignItems: "center",
    backgroundColor: "#F2FBF6",
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 8,
  },
  codeLabel: { color: BRAND.greenDeep, fontSize: 10, fontWeight: "800", letterSpacing: 2 },
  code: {
    color: "#0B2A1E",
    fontSize: 28,
    fontWeight: "900",
    letterSpacing: 5,
    fontVariant: ["tabular-nums"],
  },
  steps: { gap: 8 },
  step: { flexDirection: "row", alignItems: "center", gap: 10 },
  num: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: BRAND.green,
    alignItems: "center",
    justifyContent: "center",
  },
  numText: { color: "#fff", fontWeight: "900", fontSize: 12 },
  // flex : 1 → une étape longue passe à la ligne au lieu de sortir de la carte.
  stepText: { flex: 1, color: "#1F2D27", fontSize: 13, fontWeight: "600" },
  warn: {
    flexDirection: "row",
    gap: 8,
    backgroundColor: "rgba(255,149,0,0.13)",
    borderRadius: 12,
    padding: 10,
  },
  warnText: { flex: 1, color: "#7A4A00", fontSize: 12, lineHeight: 17 },
});
