import { Image } from "expo-image";
import { useState } from "react";
import { Platform, StyleSheet, View, type ViewStyle } from "react-native";
import Svg, {
    Circle,
    Defs,
    G,
    Path,
    RadialGradient,
    Stop,
} from "react-native-svg";

import type { MakeupLayer } from "@/src/makeup";
import type { FaceZones, LibraryModel } from "@/src/model-library";

/** Coordonnées SVG : 1000 × (1000 / ratio). */
const W = 1000;

function pathOf(points: [number, number][], h: number) {
  if (points.length < 3) return "";
  return (
    points
      .map(([x, y], i) => `${i === 0 ? "M" : "L"}${(x * W).toFixed(1)},${(y * h).toFixed(1)}`)
      .join(" ") + " Z"
  );
}

function ZoneLayer({
  layer,
  zones,
  h,
  index,
}: {
  layer: MakeupLayer;
  zones: FaceZones;
  h: number;
  index: number;
}) {
  const common = { fill: layer.hex, fillOpacity: layer.opacity };
  switch (layer.zone) {
    case "lips":
      return (
        <G>
          {/* Lèvres = contour extérieur moins la bouche (evenodd). */}
          <Path
            d={`${pathOf(zones.lipsOuter, h)} ${pathOf(zones.lipsInner, h)}`}
            fillRule="evenodd"
            stroke={layer.hex}
            strokeOpacity={layer.opacity * 0.35}
            strokeWidth={3}
            strokeLinejoin="round"
            {...common}
          />
          {layer.gloss ? (
            <Path
              d={pathOf(zones.lipsOuter, h)}
              fill="#FFFFFF"
              fillOpacity={0.08}
            />
          ) : null}
        </G>
      );
    case "lids":
      return (
        <G>
          <Path d={pathOf(zones.leftLid, h)} strokeLinejoin="round" {...common} />
          <Path d={pathOf(zones.rightLid, h)} strokeLinejoin="round" {...common} />
        </G>
      );
    case "cheeks": {
      const id = `cheek-${index}`;
      const cheek = (c: FaceZones["leftCheek"], key: string) => (
        <Circle
          key={key}
          cx={c.x * W}
          cy={c.y * h}
          r={c.r * W}
          fill={`url(#${id})`}
        />
      );
      return (
        <G>
          <Defs>
            <RadialGradient id={id} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={layer.hex} stopOpacity={layer.opacity} />
              <Stop offset="1" stopColor={layer.hex} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          {cheek(zones.leftCheek, "l")}
          {cheek(zones.rightCheek, "r")}
          {layer.gloss ? (
            <>
              <Circle cx={zones.leftCheek.x * W} cy={zones.leftCheek.y * h - zones.leftCheek.r * W * 0.4} r={zones.leftCheek.r * W * 0.35} fill="#FFFFFF" fillOpacity={0.07} />
              <Circle cx={zones.rightCheek.x * W} cy={zones.rightCheek.y * h - zones.rightCheek.r * W * 0.4} r={zones.rightCheek.r * W * 0.35} fill="#FFFFFF" fillOpacity={0.07} />
            </>
          ) : null}
        </G>
      );
    }
    case "face":
      // Teint : voile sur l'ovale, sans les yeux ni la bouche.
      return (
        <Path
          d={`${pathOf(zones.faceOval, h)} ${pathOf(zones.lipsOuter, h)} ${pathOf(zones.leftLid, h)} ${pathOf(zones.rightLid, h)}`}
          fillRule="evenodd"
          {...common}
        />
      );
    default:
      return null;
  }
}

/**
 * Cadre de la photo dans un conteneur w×h :
 * - `focus` : zoom sur le visage (ovale ≈ 62 % de la hauteur, centré) ;
 * - sinon : « cover » classique.
 * La photo et le calque SVG partagent exactement ce cadre → zones alignées.
 */
export function photoBox(
  model: Pick<LibraryModel, "ratio" | "faceZones">,
  w: number,
  h: number,
  focus: boolean,
) {
  const ratio = model.ratio ?? 0.75;
  const oval = model.faceZones?.faceOval;
  if (focus && oval && oval.length > 2) {
    const xs = oval.map(([x]) => x);
    const ys = oval.map(([, y]) => y);
    const fh = Math.max(...ys) - Math.min(...ys);
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
    const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    let imgH = (0.62 * h) / Math.max(fh, 0.05);
    let imgW = imgH * ratio;
    if (imgW < w) {
      imgW = w; // jamais de bande vide sur les côtés
      imgH = imgW / ratio;
    }
    const left = Math.min(0, Math.max(w - imgW, w / 2 - cx * imgW));
    const top = Math.min(0, Math.max(h - imgH, h / 2 - cy * imgH));
    return { left, top, width: imgW, height: imgH };
  }
  const cover = Math.max(w / ratio, h);
  const imgW = cover * ratio;
  return { left: (w - imgW) / 2, top: 0, width: imgW, height: cover };
}

/**
 * Photo d'un modèle de la bibliothèque avec le maquillage appliqué.
 * Remplit son conteneur ; `focus` zoome sur le visage.
 */
export function MakeupFace({
  model,
  layers,
  focus = true,
  style,
}: {
  model: LibraryModel;
  layers: MakeupLayer[];
  focus?: boolean;
  style?: ViewStyle;
}) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const ratio = model.ratio ?? 0.75;
  const vh = W / ratio;
  const zones = model.faceZones;
  // Multiply : la texture de la peau reste visible sous la couleur (web).
  const blend =
    Platform.OS === "web" ? ({ mixBlendMode: "multiply" } as ViewStyle) : null;
  const box = size ? photoBox(model, size.w, size.h, focus) : null;

  return (
    <View
      style={[styles.frame, style]}
      onLayout={(e) =>
        setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })
      }
    >
      {box && model.source !== null ? (
        <View style={[styles.box, box]}>
          <Image source={model.source} style={StyleSheet.absoluteFill} contentFit="fill" />
          {zones ? (
            <View style={[StyleSheet.absoluteFill, blend]} pointerEvents="none">
              <Svg
                width="100%"
                height="100%"
                viewBox={`0 0 ${W} ${vh.toFixed(0)}`}
                preserveAspectRatio="none"
              >
                {layers.map((layer, i) => (
                  <ZoneLayer key={`${layer.zone}-${i}`} layer={layer} zones={zones} h={vh} index={i} />
                ))}
              </Svg>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: "hidden", backgroundColor: "#151518" },
  box: { position: "absolute" },
});
