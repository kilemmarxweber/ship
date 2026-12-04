import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Polyline } from "react-native-svg";

import {
  KINSHASA,
  TILE_HEADERS,
  TILE_SIZE,
  bearingDeg,
  fitView,
  latToY,
  lonToX,
  project,
  tilesFor,
  type MapPoint,
} from "@/components/orders/ParcelMap";
import { RIDER_MARKER_SIZE, RiderMarker } from "@/components/orders/RiderMarker";
import { BRAND } from "@/src/theme";

/** Fond clair façon « navigation » (Carto Voyager), repli OSM. */
const LIGHT_TILE_HOSTS = [
  (z: number, x: number, y: number) =>
    `https://basemaps.cartocdn.com/rastertiles/voyager/${z}/${x}/${y}@2x.png`,
  (z: number, x: number, y: number) =>
    `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
];

const MIN_ZOOM = 10;
const MAX_ZOOM = 18;
const PAD_TOP = 120;
const PAD_BOTTOM = 40;

function xToLon(x: number, zoom: number) {
  return (x / (TILE_SIZE * 2 ** zoom)) * 360 - 180;
}

function yToLat(y: number, zoom: number) {
  const n = Math.PI - (2 * Math.PI * y) / (TILE_SIZE * 2 ** zoom);
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

export type TrackingMapProps = {
  courier: (MapPoint & { heading?: number | null }) | null;
  destination: MapPoint | null;
  shop?: MapPoint | null;
  route?: MapPoint[] | null;
  live: boolean;
  stale?: boolean;
  /** Marge basse occupée par la feuille (pour cadrer au-dessus). */
  bottomInset?: number;
};

export function TrackingMap({
  courier,
  destination,
  shop,
  route,
  live,
  stale,
  bottomInset = 0,
}: TrackingMapProps) {
  const [box, setBox] = useState({ width: 360, height: 520 });
  const [hostIndex, setHostIndex] = useState(0);
  const [follow, setFollow] = useState(true);
  const [manual, setManual] = useState<{ center: MapPoint; zoom: number } | null>(null);
  const [display, setDisplay] = useState<MapPoint | null>(courier);
  const [facing, setFacing] = useState<"left" | "right">("right");
  const displayRef = useRef<MapPoint | null>(courier);

  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const scale = useSharedValue(1);

  const courierLat = courier?.lat;
  const courierLng = courier?.lng;
  const heading = courier?.heading;

  // Déplacement fluide du livreur entre deux positions serveur.
  useEffect(() => {
    if (courierLat == null || courierLng == null) return;
    const to = { lat: courierLat, lng: courierLng };
    const from = displayRef.current ?? to;
    const nextFacing =
      heading != null && heading >= 0
        ? heading > 180
          ? "left"
          : "right"
        : Math.abs(from.lat - to.lat) + Math.abs(from.lng - to.lng) > 0.00002
          ? bearingDeg(from, to) > 180
            ? "left"
            : "right"
          : null;
    const start = Date.now();
    const duration = 1200;
    let frame = 0;
    let facingSet = false;
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / duration);
      const ease = 1 - (1 - t) ** 3;
      const next = {
        lat: from.lat + (to.lat - from.lat) * ease,
        lng: from.lng + (to.lng - from.lng) * ease,
      };
      displayRef.current = next;
      if (nextFacing && !facingSet) {
        facingSet = true;
        setFacing(nextFacing);
      }
      setDisplay(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [courierLat, courierLng, heading]);

  const usableHeight = Math.max(200, box.height - PAD_TOP - PAD_BOTTOM - bottomInset);

  const autoCamera = useMemo(() => {
    const points: MapPoint[] = [];
    if (courierLat != null && courierLng != null) points.push({ lat: courierLat, lng: courierLng });
    if (destination) points.push(destination);
    if (!points.length && shop) points.push(shop);
    if (points.length === 1 && shop && courierLat == null) points.push(shop);
    const view = fitView(points.length ? points : [KINSHASA], box.width, usableHeight);
    // Décale le centre pour que la zone utile soit au-dessus de la feuille.
    const shiftY = (PAD_TOP - PAD_BOTTOM - bottomInset) / 2;
    const cy = latToY(view.center.lat, view.zoom) - shiftY;
    return {
      center: { lat: yToLat(cy, view.zoom), lng: view.center.lng },
      zoom: Math.min(view.zoom, 17),
    };
  }, [courierLat, courierLng, destination, shop, box.width, usableHeight, bottomInset]);

  const camera = follow || !manual ? autoCamera : manual;
  const { center, zoom } = camera;

  const tiles = useMemo(
    () => tilesFor(center, zoom, box.width, box.height),
    [center, zoom, box.width, box.height],
  );
  const tileUrl = LIGHT_TILE_HOSTS[Math.min(hostIndex, LIGHT_TILE_HOSTS.length - 1)];

  const commitPan = useCallback(
    (dx: number, dy: number) => {
      const cx = lonToX(center.lng, zoom) - dx;
      const cy = latToY(center.lat, zoom) - dy;
      setManual({ center: { lat: yToLat(cy, zoom), lng: xToLon(cx, zoom) }, zoom });
      setFollow(false);
      tx.set(0);
      ty.set(0);
    },
    [center, zoom, tx, ty],
  );

  const commitZoom = useCallback(
    (factor: number) => {
      const delta = factor > 1.25 ? 1 : factor < 0.8 ? -1 : 0;
      scale.set(1);
      if (!delta) return;
      setManual({ center, zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom + delta)) });
      setFollow(false);
    },
    [center, zoom, scale],
  );

  const pan = Gesture.Pan()
    .minDistance(6)
    .onChange((e) => {
      tx.set(tx.get() + e.changeX);
      ty.set(ty.get() + e.changeY);
    })
    .onEnd(() => {
      runOnJS(commitPan)(tx.get(), ty.get());
    });
  const pinch = Gesture.Pinch()
    .onChange((e) => {
      scale.set(e.scale);
    })
    .onEnd((e) => {
      runOnJS(commitZoom)(e.scale);
    });
  const gestures = Gesture.Simultaneous(pan, pinch);

  const layerStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.get() },
      { translateY: ty.get() },
      { scale: scale.get() },
    ],
  }));

  function recenter() {
    setFollow(true);
    setManual(null);
    tx.set(withTiming(0));
    ty.set(withTiming(0));
  }

  const shownCourier = useMemo(
    () =>
      courierLat != null && courierLng != null
        ? (display ?? { lat: courierLat, lng: courierLng })
        : null,
    [display, courierLat, courierLng],
  );
  const courierXY = shownCourier ? project(shownCourier, center, zoom, box.width, box.height) : null;
  const destXY = destination ? project(destination, center, zoom, box.width, box.height) : null;
  const shopXY = shop && !shownCourier ? project(shop, center, zoom, box.width, box.height) : null;

  const routePoints = useMemo(() => {
    const path = route && route.length > 1 ? [...route] : [];
    if (!path.length) return "";
    // Le tracé part de la position affichée (animée) du livreur.
    if (shownCourier) path[0] = shownCourier;
    return path
      .map((p) => project(p, center, zoom, box.width, box.height))
      .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(" ");
  }, [route, shownCourier, center, zoom, box.width, box.height]);

  const waitingPath =
    !routePoints && shopXY && destXY
      ? `${shopXY.x},${shopXY.y} ${destXY.x},${destXY.y}`
      : "";

  return (
    <View
      style={styles.wrap}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        if (width > 0 && height > 0) setBox({ width, height });
      }}
    >
      <GestureDetector gesture={gestures}>
        <Animated.View style={[StyleSheet.absoluteFill, layerStyle]}>
          {tiles.map((tile) => (
            <Image
              key={`${hostIndex}-${tile.key}`}
              source={{ uri: tileUrl(zoom, tile.x, tile.y), headers: TILE_HEADERS }}
              style={[styles.tile, { left: tile.left, top: tile.top }]}
              contentFit="cover"
              cachePolicy="memory-disk"
              transition={0}
              onError={() =>
                setHostIndex((i) => Math.min(i + 1, LIGHT_TILE_HOSTS.length - 1))
              }
            />
          ))}
          <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
            {routePoints ? (
              <>
                <Polyline
                  points={routePoints}
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth={10}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                <Polyline
                  points={routePoints}
                  fill="none"
                  stroke={BRAND.green}
                  strokeWidth={5.5}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </>
            ) : null}
            {waitingPath ? (
              <Polyline
                points={waitingPath}
                fill="none"
                stroke={BRAND.greenDeep}
                strokeWidth={3}
                strokeDasharray="2 8"
                strokeLinecap="round"
              />
            ) : null}
          </Svg>
          {destXY ? (
            <View
              pointerEvents="none"
              style={[styles.destWrap, { left: destXY.x - 26, top: destXY.y - 66 }]}
            >
              <View style={styles.destBubble}>
                <Ionicons name="home" size={22} color={BRAND.greenDeep} />
              </View>
              <View style={styles.destStem} />
              <View style={styles.destDot} />
            </View>
          ) : null}
          {shopXY ? (
            <View
              pointerEvents="none"
              style={[styles.shopWrap, { left: shopXY.x - 20, top: shopXY.y - 20 }]}
            >
              <Ionicons name="storefront" size={18} color="#FFFFFF" />
            </View>
          ) : null}
          {courierXY ? (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: courierXY.x - RIDER_MARKER_SIZE / 2,
                top: courierXY.y - RIDER_MARKER_SIZE + 10,
              }}
            >
              <RiderMarker facing={facing} live={live && !stale} dimmed={stale} />
            </View>
          ) : null}
        </Animated.View>
      </GestureDetector>

      <Text style={styles.attrib}>© OpenStreetMap · © CARTO</Text>

      <Pressable
        onPress={recenter}
        style={[styles.recenter, { bottom: bottomInset + 16 }, follow && styles.recenterOn]}
        accessibilityRole="button"
        accessibilityLabel="Recentrer la carte sur le livreur"
        hitSlop={6}
      >
        <Ionicons name="locate" size={22} color={follow ? BRAND.greenDeep : "#1F2933"} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, overflow: "hidden", backgroundColor: "#EEF1EC" },
  tile: { position: "absolute", width: TILE_SIZE, height: TILE_SIZE },
  attrib: {
    position: "absolute",
    left: 8,
    bottom: 4,
    fontSize: 9,
    color: "rgba(0,0,0,0.5)",
    backgroundColor: "rgba(255,255,255,0.7)",
    paddingHorizontal: 5,
    borderRadius: 4,
  },
  destWrap: { position: "absolute", width: 52, alignItems: "center" },
  destBubble: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  destStem: { width: 2, height: 8, backgroundColor: BRAND.greenDeep },
  destDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: BRAND.green,
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  shopWrap: {
    position: "absolute",
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: BRAND.greenDeep,
    borderWidth: 3,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    elevation: 4,
  },
  recenter: {
    position: "absolute",
    right: 16,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.16,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  recenterOn: { borderWidth: 2, borderColor: "rgba(0,133,90,0.25)" },
});
