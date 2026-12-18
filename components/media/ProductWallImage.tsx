import { Image, type ImageContentFit, type ImageProps } from "expo-image";
import { useState } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { SkeletonShimmer } from "@/components/motion/SkeletonShimmer";
import { PRODUCT_WALL_BG } from "@/src/product-wall-image";

type Props = {
  uri: string;
  style?: StyleProp<ViewStyle>;
  /** Forcé : sinon cover stable (pas de clin d’œil). */
  contentFit?: ImageContentFit;
  recyclingKey?: string;
  blurBackdrop?: boolean;
  /** Reflet de chargement tant que l'image n'est pas affichée. */
  loader?: boolean;
  onLoad?: ImageProps["onLoad"];
  onError?: ImageProps["onError"];
};

const ratioCache = new Map<string, number>();

/**
 * Affichage produit stable type v27 : cover par défaut.
 * Paysage déjà mesuré (`ratio > 1`) : contain sans setState au 1er paint.
 */
export function ProductWallImage({
  uri,
  style,
  contentFit,
  recyclingKey,
  blurBackdrop = true,
  loader = false,
  onLoad,
  onError,
}: Props) {
  // Par URL : une cellule recyclée (FlashList) repart en chargement.
  const [shownUri, setShownUri] = useState<string | null>(null);
  const ratio = ratioCache.get(uri) ?? null;
  const wide = ratio !== null && ratio > 1;
  const fit: ImageContentFit = contentFit ?? (wide ? "contain" : "cover");

  return (
    <View style={[styles.frame, style]}>
      {blurBackdrop && fit === "contain" ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          contentPosition="center"
          blurRadius={36}
          cachePolicy="memory-disk"
          recyclingKey={`${recyclingKey ?? uri}-bg`}
        />
      ) : null}
      <Image
        source={{ uri }}
        style={StyleSheet.absoluteFill}
        contentFit={fit}
        contentPosition={fit === "contain" ? "center" : "top"}
        cachePolicy="memory-disk"
        recyclingKey={recyclingKey ?? uri}
        onLoad={(event) => {
          const nextW = event.source.width;
          const nextH = event.source.height;
          if (nextW > 0 && nextH > 0) {
            ratioCache.set(uri, nextW / nextH);
          }
          setShownUri(uri);
          onLoad?.(event);
        }}
        onError={(event) => {
          // Image absente : on montre le fond de la carte, pas un reflet sans fin.
          setShownUri(uri);
          onError?.(event);
        }}
      />
      {loader && shownUri !== uri ? (
        <SkeletonShimmer
          width="100%"
          height="100%"
          radius={0}
          tone="media"
          style={StyleSheet.absoluteFill}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    overflow: "hidden",
    backgroundColor: PRODUCT_WALL_BG,
  },
});
