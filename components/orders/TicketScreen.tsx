import { coverOf } from "@/src/media";
import { variantLabel } from "@/src/variant";
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { Redirect, router } from "expo-router";
import { safeBack } from "@/src/nav";
import { useMemo } from "react";
import {
    ActivityIndicator,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { QrCard } from "@/components/orders/QrCard";
import { orderRefreshMs, qrStillNeeded } from "@/src/order-live";
import { statusLabel } from "@/src/orders";
import { HomeButton } from "@/components/ui/HomeButton";
import { api } from "@/src/api";
import { useSession } from "@/src/session";
import type { ThemeColors } from "@/src/theme";
import { useColors } from "@/src/use-colors";

type Ticket = {
  id: string;
  code: string;
  qrPayload: string;
  completedAt: string | null;
  shipment?: { id: string; status: string } | null;
  shop: { id: string; name: string };
  orders: {
    id: string;
    status: string;
    optionColor?: string | null;
    optionSize?: string | null;
    product: { title: string; images: string[] };
    pickupReceipt: {
      scannedAt: string | null;
      redeemedAt: string | null;
      qrPayload?: string | null;
    } | null;
  }[];
};

export function TicketScreen({ ticketId }: { ticketId: string }) {
  const insets = useSafeAreaInsets();
  const token = useSession((state) => state.token);
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const ticketQuery = useQuery({
    queryKey: ["handover", ticketId, token ?? "guest"],
    enabled: Boolean(token && ticketId),
    queryFn: () => api<{ handover: Ticket }>(`/api/handovers/${ticketId}`),
    // Chaque scan de la boutique se voit sans recharger l'écran.
    refetchInterval: (query) => orderRefreshMs(query.state.data?.handover.orders ?? []),
  });

  const ticket = ticketQuery.data?.handover;

  if (ticketQuery.isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.emerald} />
      </View>
    );
  }

  if (!ticket) {
    return (
      <View style={[styles.center, { paddingTop: insets.top + 24 }]}>
        <Text style={styles.title}>QR introuvable</Text>
        <Pressable
          onPress={() => safeBack()}
          accessibilityRole="button"
          accessibilityLabel="Retour"
          hitSlop={8}
          style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
      </View>
    );
  }

  // Colis vers une autre ville : il se suit sur la commande. Le QR ne sert
  // qu'à la fin, au livreur du partenaire qui l'apporte au client.
  if (ticket.shipment && ticket.shipment.status !== "DELIVERING" && ticket.orders[0]) {
    return <Redirect href={{ pathname: "/orders/[id]", params: { id: ticket.orders[0].id } }} />;
  }

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{
        paddingTop: insets.top + 8,
        paddingBottom: insets.bottom + 32,
        paddingHorizontal: 16,
        gap: 14,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Pressable accessibilityLabel="Retour" style={styles.back} onPress={() => safeBack()}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <HomeButton color={colors.text} />
      </View>
      <Text style={styles.title}>QR boutique</Text>
      <Text style={styles.sub}>
        @{ticket.shop.name} — valable jusqu’au dernier article
      </Text>

      {ticket.completedAt ? (
        <Text style={styles.done}>
          Boutique terminée — plus d’article à remettre
        </Text>
      ) : !qrStillNeeded(ticket.orders) ? (
        <Text style={styles.sub}>
          QR scanné : confirme la réception sur l’article.
        </Text>
      ) : !ticket.qrPayload ? (
        <Text style={styles.sub}>
          Le code s’affiche uniquement sur le téléphone de l’acheteur.
        </Text>
      ) : (
        <QrCard
          payload={ticket.qrPayload}
          code={ticket.code}
          hint="Présente ce QR en boutique ou au livreur pour la remise."
        />
      )}

      {ticket.orders.map((item) => {
        const cancelled = ["CANCELLED", "REFUNDED"].includes(item.status);
        const done =
          cancelled ||
          Boolean(item.pickupReceipt?.redeemedAt) ||
          ["DELIVERED", "PICKED_UP"].includes(item.status);
        const payload = item.pickupReceipt?.qrPayload ?? ticket.qrPayload;
        const cover = coverOf(item.product.images);
        return (
          <Pressable
            key={item.id}
            style={styles.row}
            onPress={() =>
              router.push({
                pathname: "/orders/[id]",
                params: { id: item.id },
              })
            }
          >
            {cover ? (
              <Image
                source={{ uri: cover }}
                style={styles.thumb}
                contentFit="cover"
              />
            ) : (
              <View style={styles.thumb} />
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.itemTitle} numberOfLines={1}>
                {item.product.title}
              </Text>
              {variantLabel(item) ? (
                <Text style={styles.itemMeta} numberOfLines={1}>{variantLabel(item)}</Text>
              ) : null}
              <Text style={styles.itemMeta}>
                {cancelled
                  ? statusLabel(item.status)
                  : done
                  ? "Remis"
                  : item.pickupReceipt?.scannedAt
                    ? "À confirmer"
                    : "À remettre"}
              </Text>
            </View>
            {!done && item.pickupReceipt?.scannedAt ? (
              <Ionicons name="time" size={18} color={colors.emerald} />
            ) : !done && payload ? (
              <Ionicons name="qr-code" size={18} color={colors.emerald} />
            ) : cancelled ? (
              <Ionicons name="close-circle" size={18} color={colors.muted} />
            ) : (
              <Ionicons name="checkmark-circle" size={18} color={colors.emerald} />
            )}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  center: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingRight: 16,
    overflow: "visible",
    minWidth: 44,
    minHeight: 44,

  },
  title: { color: colors.text, fontSize: 26, fontWeight: "800" },
  sub: { color: colors.muted, marginTop: -8 },
  done: { color: colors.emerald, fontWeight: "700" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 10,
  },
  thumb: { width: 44, height: 44, borderRadius: 10, backgroundColor: "rgba(127,127,140,0.2)" },
  itemTitle: { color: colors.text, fontWeight: "700" },
  itemMeta: { color: colors.muted, fontSize: 12, marginTop: 2 },
  });
}
