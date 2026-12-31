import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Image } from "expo-image";
import type { ReactNode, Ref } from "react";
import { StyleSheet, Text, View } from "react-native";

import { QrCode } from "@/components/ui/QrCode";
import { mediaUrl } from "@/src/api";
import type { ViewInstance } from "@/src/export-doc";
import {
  POSTER_BASE_WIDTH,
  POSTER_COLORS,
  POSTER_LOGO,
  POSTER_RATIO,
  POSTER_SLOGAN,
  POSTER_STEPS,
  posterBadge,
  posterLocation,
  posterPitch,
  posterShortUrl,
  type ShopPosterData,
} from "@/src/shop-poster";

/**
 * Affiche « Scanne-moi » de la boutique, format A4 portrait.
 * Toutes les mesures sont proportionnelles à `width` : la capture en image
 * et le PDF (même gabarit, voir `shopPosterHtml`) restent identiques.
 */
/** Diamètre des cercles d'étape (unités du gabarit 360). */
const STEP_RING = 32;

export function ShopQrPoster({
  data,
  width,
  ref,
  actions,
}: {
  data: ShopPosterData;
  width: number;
  ref?: Ref<ViewInstance>;
  /**
   * Boutons posés sur la bande verte, à droite du lieu. Rendus hors de la
   * vue capturée : ils n'apparaissent ni dans l'image ni dans le PDF.
   */
  actions?: ReactNode;
}) {
  const k = width / POSTER_BASE_WIDTH;
  const s = (n: number) => n * k;
  const logo = mediaUrl(data.logoUrl);

  return (
    <View style={{ width, height: width * POSTER_RATIO }}>
      <View
        ref={ref}
        collapsable={false}
        style={[styles.poster, { width, height: width * POSTER_RATIO }]}
      >
        <View
          style={[
            styles.head,
            { padding: s(16), paddingHorizontal: s(18), gap: s(12) },
          ]}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={[styles.row, { gap: s(5) }]}>
              {data.verified ? (
                <MaterialCommunityIcons
                  name="check-decagram"
                  size={s(12)}
                  color="#fff"
                />
              ) : null}
              <Text
                style={[
                  styles.badge,
                  { fontSize: s(9.5), letterSpacing: s(1) },
                ]}
              >
                {posterBadge(data)}
              </Text>
            </View>
            <Text
              style={[
                styles.name,
                { fontSize: s(28), lineHeight: s(30), marginTop: s(4) },
              ]}
              numberOfLines={2}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
            >
              {data.name}
            </Text>
          </View>
          {logo ? (
            <Image
              source={{ uri: logo }}
              style={{
                width: s(48),
                height: s(48),
                borderRadius: s(24),
                borderWidth: s(3),
                borderColor: "#fff",
                backgroundColor: "#fff",
              }}
              contentFit="cover"
            />
          ) : null}
        </View>

        <View
          style={[
            styles.body,
            { paddingHorizontal: s(18), paddingVertical: s(14) },
          ]}
        >
          <View style={[styles.row, { alignItems: "flex-start", gap: s(10) }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { fontSize: s(26) }]}>
                Scanne-moi !
              </Text>
              <Text
                style={[
                  styles.pitch,
                  { fontSize: s(12), lineHeight: s(17), marginTop: s(6) },
                ]}
                numberOfLines={3}
              >
                {posterPitch(data)}
              </Text>
            </View>
            <Image
              source={POSTER_LOGO}
              style={{ width: s(64), height: s(64) }}
              contentFit="contain"
              accessibilityLabel="Kwetu Shop"
            />
          </View>

          <View style={styles.qrWrap}>
            <View
              style={[
                styles.qrBox,
                { borderWidth: s(4), borderRadius: s(20), padding: s(10) },
              ]}
            >
              <QrCode
                value={data.url}
                size={s(124)}
                margin={1}
                accessibilityLabel={`Code QR de ${data.name}`}
                center={
                  <View
                    style={[
                      styles.dot,
                      {
                        width: s(36),
                        height: s(36),
                        borderRadius: s(18),
                        borderWidth: s(3),
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.dotText,
                        { fontSize: s(18), lineHeight: s(30), width: s(30) },
                      ]}
                    >
                      K
                    </Text>
                  </View>
                }
              />
            </View>
            <Text
              style={[styles.url, { fontSize: s(10), marginTop: s(8) }]}
              numberOfLines={1}
            >
              {posterShortUrl(data.url)}
            </Text>
          </View>

          {/* Stepper : cercles numérotés reliés par une ligne, texte centré dessous. */}
          <View style={[styles.stepper, { marginTop: s(12) }]}>
            {POSTER_STEPS.map((step, index) => (
              <View key={step.n} style={styles.stepCol}>
                {index > 0 ? (
                  <View
                    style={[
                      styles.stepLine,
                      {
                        top: s(STEP_RING / 2) - s(1.5),
                        height: s(3),
                        right: "50%",
                        backgroundColor: step.color,
                      },
                    ]}
                  />
                ) : null}
                {index < POSTER_STEPS.length - 1 ? (
                  <View
                    style={[
                      styles.stepLine,
                      {
                        top: s(STEP_RING / 2) - s(1.5),
                        height: s(3),
                        left: "50%",
                        backgroundColor: POSTER_STEPS[index + 1].color,
                      },
                    ]}
                  />
                ) : null}
                <View
                  style={[
                    styles.num,
                    {
                      width: s(STEP_RING),
                      height: s(STEP_RING),
                      borderRadius: s(STEP_RING / 2),
                      borderWidth: s(3),
                      borderColor: POSTER_COLORS.body,
                      backgroundColor: step.color,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.numText,
                      { fontSize: s(15), lineHeight: s(26), width: s(26) },
                    ]}
                  >
                    {step.n}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.step,
                    { fontSize: s(10.5), lineHeight: s(13), marginTop: s(5) },
                  ]}
                  numberOfLines={2}
                >
                  {step.label}
                </Text>
              </View>
            ))}
          </View>
        </View>

        <View
          style={[
            styles.foot,
            {
              paddingHorizontal: s(18),
              paddingTop: s(12),
              paddingBottom: s(14),
            },
          ]}
        >
          <View style={[styles.row, { gap: s(5) }]}>
            <MaterialCommunityIcons
              name="map-marker"
              size={s(14)}
              color="#fff"
            />
            <Text
              style={[styles.loc, { fontSize: s(14), lineHeight: s(18) }]}
              numberOfLines={1}
            >
              {posterLocation(data)}
            </Text>
          </View>
          <Text
            style={[
              styles.slogan,
              { fontSize: s(12.5), lineHeight: s(16), marginTop: s(8) },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {data.slogan?.trim() || POSTER_SLOGAN}
          </Text>
        </View>
      </View>
      {actions ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.actions,
            // Dernière rangée centrée sur la ligne du slogan (bas + demi-ligne).
            { right: s(10), bottom: s(14) + s(8) - 13 },
          ]}
        >
          {actions}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  poster: { backgroundColor: POSTER_COLORS.body, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center" },
  head: {
    backgroundColor: POSTER_COLORS.orange,
    flexDirection: "row",
    alignItems: "center",
  },
  badge: { color: "#fff", fontWeight: "800", opacity: 0.95, flexShrink: 1 },
  name: { color: "#fff", fontWeight: "900" },
  body: { flex: 1, minHeight: 0 },
  title: { color: "#fff", fontWeight: "900" },
  pitch: { color: "rgba(255,255,255,0.82)" },
  qrWrap: {
    flex: 1,
    minHeight: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  qrBox: { backgroundColor: "#fff", borderColor: POSTER_COLORS.orange },
  dot: {
    backgroundColor: POSTER_COLORS.green,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  dotText: {
    color: "#fff",
    fontWeight: "900",
    textAlign: "center",
    textAlignVertical: "center",
    includeFontPadding: false,
  },
  url: { color: "rgba(255,255,255,0.6)" },
  num: { alignItems: "center", justifyContent: "center" },
  numText: {
    color: "#fff",
    fontWeight: "900",
    textAlign: "center",
    includeFontPadding: false,
  },
  stepper: { flexDirection: "row" },
  stepCol: { flex: 1, alignItems: "center" },
  stepLine: { position: "absolute", width: "50%", opacity: 0.8 },
  step: { color: "#fff", fontWeight: "800", textAlign: "center" },
  foot: { backgroundColor: POSTER_COLORS.green },
  loc: { color: "#fff", fontWeight: "900", flexShrink: 1 },
  actions: {
    position: "absolute",
    width: 26 * 2 + 4,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    alignContent: "flex-end",
  },
  slogan: { color: "#fff", fontWeight: "800", fontStyle: "italic" },
});
