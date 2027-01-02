import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ShopStoryViewer } from "@/components/discover/ShopStoryViewer";
import { useFenetre } from "@/components/layout/Colonne";
import { Modal } from "@/components/ui/Modal";
import { friendlyError } from "@/src/errors";
import {
  publishShopStories,
  shopStoriesKey,
  useShopStories,
} from "@/src/shop-stories";
import { BRAND, darkColors, lightColors, type ThemeColors } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

/**
 * « Ma story » : voir les stories actives de la boutique et, si le vendeur y
 * est autorisé, publier les médias sélectionnés en story (72 h).
 */
export function MyStorySheet({
  open,
  onClose,
  shopId,
  shopName,
  shopLogoUrl,
  media,
  mediaBusy,
}: {
  open: boolean;
  onClose: () => void;
  shopId: string;
  shopName?: string;
  shopLogoUrl?: string | null;
  /** Médias déjà uploadés dans le studio. */
  media: string[];
  mediaBusy: boolean;
}) {
  const fenetre = useFenetre();
  const styles = useStyles();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const stories = useShopStories(open ? shopId : null);
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState(false);
  const count = stories.data?.stories.length ?? 0;
  const canPost = Boolean(stories.data?.canPost);
  // Seuls les médias déjà envoyés au serveur (pas les fichiers locaux).
  const uploaded = media.filter(
    (url) => /^https?:\/\//i.test(url) || url.startsWith("/"),
  );

  async function publish() {
    if (busy || !uploaded.length) return;
    setBusy(true);
    try {
      await publishShopStories({ shopId, media: uploaded });
      await queryClient.invalidateQueries({ queryKey: shopStoriesKey(shopId) });
      void queryClient.invalidateQueries({ queryKey: ["story-shops"] });
      showToast(
        uploaded.length > 1
          ? `${uploaded.length} stories publiées (72 h)`
          : "Story publiée (72 h)",
        "success",
      );
      setViewing(true);
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Story impossible",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Modal
        visible={open && !viewing}
        transparent
        animationType="slide"
        onRequestClose={onClose}
        statusBarTranslucent
      >
        <Pressable style={[styles.backdrop, fenetre.fond]} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, 16) + 8 },
            fenetre.feuille,
          ]}
        >
          <View style={styles.grab} />
          <Text style={styles.title}>Ma story</Text>
          <Text style={styles.sub}>
            {shopName ? `${shopName} · ` : ""}visible 72 h, au toucher de ton
            avatar sur le mur
          </Text>

          {stories.isLoading ? (
            <ActivityIndicator
              color={BRAND.orange}
              style={{ marginVertical: 18 }}
            />
          ) : (
            <>
              <Row
                icon="play-circle"
                title={
                  count ? `Voir ma story (${count})` : "Aucune story active"
                }
                subtitle={
                  count
                    ? "Comme tes clients la voient"
                    : "Publie un média pour démarrer"
                }
                disabled={!count}
                onPress={() => setViewing(true)}
              />
              {canPost ? (
                <Row
                  icon="add-circle"
                  title={
                    uploaded.length
                      ? `Publier en story (${uploaded.length} média${uploaded.length > 1 ? "s" : ""})`
                      : "Ajoute d’abord une photo ou vidéo"
                  }
                  subtitle="Les médias sélectionnés dans le studio"
                  disabled={!uploaded.length || mediaBusy || busy}
                  busy={busy || mediaBusy}
                  onPress={() => void publish()}
                />
              ) : stories.data ? (
                <View style={styles.locked}>
                  <Ionicons name="lock-closed" size={16} color={c.textMuted} />
                  <Text style={styles.lockedText}>
                    Seul le vendeur de ce Business peut publier des stories.
                  </Text>
                </View>
              ) : null}
            </>
          )}
        </View>
      </Modal>

      <ShopStoryViewer
        shopId={open && viewing ? shopId : null}
        fallbackName={shopName}
        fallbackLogoUrl={shopLogoUrl}
        onClose={() => {
          setViewing(false);
          onClose();
        }}
      />
    </>
  );
}

function Row({
  icon,
  title,
  subtitle,
  disabled,
  busy,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  disabled?: boolean;
  busy?: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.row, disabled && { opacity: 0.45 }]}
      accessibilityRole="button"
      accessibilityLabel={title}
    >
      <View style={styles.rowIcon}>
        {busy ? (
          <ActivityIndicator color={BRAND.orange} />
        ) : (
          <Ionicons name={icon} size={22} color={BRAND.orange} />
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.rowSub} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
    </Pressable>
  );
}

function useStyles() {
  return useColors() === lightColors ? SHEETS.light : SHEETS.dark;
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: {
    backgroundColor: c.sheet,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 10,
    gap: 10,
  },
  grab: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.fieldBorder,
    marginBottom: 4,
  },
  title: { color: c.text, fontSize: 20, fontWeight: "900" },
  sub: { color: c.textMuted, fontSize: 12, marginBottom: 4 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: c.fieldBg,
    borderWidth: 1,
    borderColor: c.cardBorder,
  },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,122,26,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { color: c.text, fontSize: 15, fontWeight: "800" },
  rowSub: { color: c.textMuted, fontSize: 12, marginTop: 2 },
  locked: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: 14,
    backgroundColor: "rgba(127,127,140,0.12)",
  },
  lockedText: { flex: 1, color: c.textMuted, fontSize: 13 },
});

const SHEETS = {
  light: makeStyles(lightColors),
  dark: makeStyles(darkColors),
};
