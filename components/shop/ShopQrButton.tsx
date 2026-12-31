import { Ionicons } from "@expo/vector-icons";
import { useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ShopQrPoster } from "@/components/shop/ShopQrPoster";
import { ExportActions } from "@/components/ui/ExportActions";
import { Modal } from "@/components/ui/Modal";
import { mediaUrl } from "@/src/api";
import type { ViewInstance } from "@/src/export-doc";
import { shopPosterHtml, type ShopPosterData } from "@/src/shop-poster";
import { useColors } from "@/src/use-colors";
import { ofShop } from "@/src/shop-words";

/**
 * Bouton QR de la boutique : ouvre l'affiche « Scanne-moi » prête à
 * imprimer (PDF A4) ou à partager (image).
 */
export function ShopQrButton({
  shopUrl,
  shopName,
  logoUrl,
  verified = false,
  kind,
  description,
  location,
  iconColor,
  bare = false,
  style,
}: {
  shopUrl: string;
  shopName: string;
  logoUrl?: string | null;
  verified?: boolean;
  kind?: ShopPosterData["kind"];
  description?: string | null;
  location?: string | null;
  iconColor?: string;
  bare?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const posterRef = useRef<ViewInstance>(null);
  const color = iconColor ?? c.text;
  const posterWidth = Math.min(width - 32, 420);

  const data: ShopPosterData = {
    name: shopName,
    url: shopUrl,
    logoUrl,
    verified,
    kind,
    description,
    location,
  };
  const fileName = `affiche-${shopName}`;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Affiche QR ${ofShop(kind)}`}
        hitSlop={8}
        onPress={() => setOpen(true)}
        style={[
          bare ? styles.bare : styles.iconBtn,
          !bare && {
            borderColor: "rgba(127,127,140,0.22)",
            backgroundColor: c.card,
          },
          style,
        ]}
      >
        <Ionicons name="qr-code-outline" size={18} color={color} />
      </Pressable>

      <Modal
        visible={open}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setOpen(false)}
      >
        <View style={[styles.root, { paddingTop: insets.top }]}>
          <View style={styles.top}>
            <Text style={styles.topTitle}>Affiche {ofShop(kind)}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Fermer"
              hitSlop={8}
              onPress={() => setOpen(false)}
              style={styles.close}
            >
              <Ionicons name="close" size={24} color="#fff" />
            </Pressable>
          </View>
          <ScrollView
            contentContainerStyle={{
              alignItems: "center",
              paddingHorizontal: 16,
              paddingBottom: insets.bottom + 24,
              gap: 16,
            }}
          >
            <View style={styles.paper}>
              <ShopQrPoster
                ref={posterRef}
                data={data}
                width={posterWidth}
                actions={
                  <ExportActions
                    compact
                    viewRef={posterRef}
                    fileName={fileName}
                    pdfFromView
                    buildHtml={() => shopPosterHtml(data, mediaUrl(logoUrl))}
                    extra={[
                      {
                        key: "link",
                        icon: "link-variant",
                        label: "Partager le lien",
                        run: async () => {
                          await Share.share({
                            title: shopName,
                            message: `${shopName}\n${shopUrl}`,
                          });
                        },
                      },
                    ]}
                  />
                }
              />
            </View>
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  bare: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  root: { flex: 1, backgroundColor: "#0E0E10" },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingLeft: 20,
    paddingRight: 8,
    minHeight: 56,
  },
  topTitle: { color: "#fff", fontSize: 18, fontWeight: "800" },
  close: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  paper: {
    borderRadius: 6,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.5,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
});
