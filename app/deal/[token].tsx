import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconBackButton } from "@/components/ui/IconBackButton";
import { api } from "@/src/api";
import { formatMoneyShort } from "@/src/format";
import { useSession } from "@/src/session";
import { BRAND } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { friendlyError } from "@/src/errors";

type Deal = {
  id: string;
  token: string;
  status: string;
  publicPriceCents: number;
  negotiatedCents: number;
  discountCents: number;
  discountPercent: number;
  quantity: number;
  shippingCents: number;
  totalCents: number;
  currency: string;
  note: string | null;
  expiresAt: string | null;
  orderId: string | null;
  product: { id: string; title: string; images: string[] };
  shop: { id: string; name: string; verified: boolean };
  display: { exclusiveLabel: string };
};

export default function DealPayScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const insets = useSafeAreaInsets();
  const c = useColors();
  const sessionToken = useSession((s) => s.token);
  const openAuth = useSession((s) => s.openAuth);
  const [phone, setPhone] = useState("");
  const [paying, setPaying] = useState(false);
  const [mode, setMode] = useState<"PICKUP" | "DELIVERY">("PICKUP");
  const [city, setCity] = useState("Kinshasa");

  const dealQuery = useQuery({
    queryKey: ["shipdeal", token, sessionToken ?? "guest"],
    enabled: Boolean(token && sessionToken),
    queryFn: async () => {
      const data = await api<{ deal: Deal }>(`/api/shipdeals/token/${token}`);
      return data.deal;
    },
  });

  // Heure courante, rafraîchie chaque 30 s : le lien expire même écran ouvert.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const deal = dealQuery.data;
  const expired =
    deal?.expiresAt != null && new Date(deal.expiresAt).getTime() <= now;
  const payable =
    deal &&
    !expired &&
    !deal.orderId &&
    (deal.status === "PENDING" || deal.status === "ACCEPTED");

  async function pay() {
    if (!deal || !payable) return;
    const contactPhone = phone.trim();
    if (!/^\+?[0-9]{8,20}$/.test(contactPhone)) {
      showToast("Téléphone invalide", "error");
      return;
    }
    setPaying(true);
    try {
      const result = await api<{ orderId: string }>(
        `/api/shipdeals/token/${deal.token}/checkout`,
        {
          method: "POST",
          body: JSON.stringify({
            fulfillmentType: mode,
            contactPhone,
            deliveryCity: mode === "DELIVERY" ? city : null,
            idempotencyKey: `shipdeal-${deal.id}-${Date.now()}`,
          }),
        },
      );
      showToast("Paiement confirmé", "success");
      router.replace(`/orders/${result.orderId}` as Href);
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Paiement impossible",
        "error",
      );
      void dealQuery.refetch();
    } finally {
      setPaying(false);
    }
  }

  if (!sessionToken) {
    return (
      <View style={[styles.wrap, { paddingTop: insets.top + 8 }]}>
        <IconBackButton onPress={() => router.back()} />
        <View style={styles.center}>
          <Text style={[styles.lead, { color: c.text }]}>
            Connecte-toi avec le compte acheteur destinataire.
          </Text>
          <Pressable style={styles.authBtn} onPress={openAuth}>
            <Text style={styles.authText}>Se connecter</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (dealQuery.isLoading) {
    return (
      <View style={[styles.wrap, styles.center, { paddingTop: insets.top }]}>
        <ActivityIndicator color={BRAND.green} />
      </View>
    );
  }

  if (dealQuery.isError || !deal) {
    return (
      <View style={[styles.wrap, { paddingTop: insets.top + 8 }]}>
        <IconBackButton onPress={() => router.back()} />
        <View style={styles.center}>
          <Text style={{ color: "#ff6b6b", textAlign: "center" }}>
            {dealQuery.error instanceof Error
              ? dealQuery.error.message
              : "Offre inaccessible"}
          </Text>
        </View>
      </View>
    );
  }

  const image = deal.product.images[0];
  const unitDiscount = Math.round(
    deal.discountCents / Math.max(1, deal.quantity),
  );

  return (
    <View style={[styles.wrap, { paddingTop: insets.top + 4 }]}>
      <View style={styles.header}>
        <IconBackButton onPress={() => router.back()} />
        <Text style={[styles.title, { color: c.text }]}>ShipDeal privé</Text>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.card}>
          <View style={styles.productRow}>
            {image ? (
              <Image source={{ uri: image }} style={styles.thumb} />
            ) : (
              <View style={[styles.thumb, styles.thumbEmpty]} />
            )}
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.productTitle} numberOfLines={2}>
                {deal.product.title}
              </Text>
              <Text style={styles.shop}>
                {deal.shop.name}
                {deal.shop.verified ? " · Vérifié" : ""}
              </Text>
            </View>
          </View>

          <View style={styles.row}>
            <Text style={styles.muted}>Prix initial</Text>
            <Text style={styles.strike}>
              {formatMoneyShort(deal.publicPriceCents, deal.currency)}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.muted}>Réduction</Text>
            <Text style={styles.green}>
              –{formatMoneyShort(unitDiscount, deal.currency)} (
              {deal.discountPercent} %)
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.muted}>Quantité</Text>
            <Text style={styles.value}>{deal.quantity}</Text>
          </View>
          {deal.shippingCents > 0 ? (
            <View style={styles.row}>
              <Text style={styles.muted}>Livraison</Text>
              <Text style={styles.value}>
                {formatMoneyShort(deal.shippingCents, deal.currency)}
              </Text>
            </View>
          ) : null}
          <View style={styles.divider} />
          <View style={styles.row}>
            <Text style={styles.value}>Prix négocié</Text>
            <Text style={styles.big}>
              {formatMoneyShort(deal.negotiatedCents, deal.currency)}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.value}>Total à payer</Text>
            <Text style={styles.value}>
              {formatMoneyShort(deal.totalCents, deal.currency)}
            </Text>
          </View>
          <Text style={styles.exclusive}>{deal.display.exclusiveLabel}</Text>
        </View>

        {payable ? (
          <View style={styles.form}>
            <View style={styles.modes}>
              {(["PICKUP", "DELIVERY"] as const).map((item) => (
                <Pressable
                  key={item}
                  onPress={() => setMode(item)}
                  style={[styles.mode, mode === item && styles.modeActive]}
                >
                  <Text
                    style={[
                      styles.modeText,
                      mode === item && styles.modeTextActive,
                    ]}
                  >
                    {item === "PICKUP" ? "Retrait" : "Livraison"}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.label}>Téléphone</Text>
            <TextInput
              style={styles.input}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              placeholder="+243…"
              placeholderTextColor="#666"
            />
            {mode === "DELIVERY" ? (
              <>
                <Text style={styles.label}>Ville</Text>
                <TextInput
                  style={styles.input}
                  value={city}
                  onChangeText={setCity}
                  placeholderTextColor="#666"
                />
              </>
            ) : null}
            <Pressable
              style={[styles.payBtn, { opacity: paying ? 0.6 : 1 }]}
              disabled={paying}
              onPress={() => void pay()}
            >
              {paying ? (
                <ActivityIndicator color="#000" />
              ) : (
                <>
                  <Ionicons name="checkmark-circle" size={18} color="#000" />
                  <Text style={styles.payText}>Accepter et payer</Text>
                </>
              )}
            </Pressable>
          </View>
        ) : (
          <Text style={styles.blocked}>
            {deal.status === "PAID"
              ? "Offre déjà payée."
              : expired || deal.status === "EXPIRED"
                ? "Offre expirée."
                : deal.status === "CANCELLED"
                  ? "Offre annulée."
                  : "Offre non payable."}
          </Text>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: BRAND.black, paddingHorizontal: 14 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginBottom: 8,
  },
  title: { fontSize: 17, fontWeight: "700" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  lead: { textAlign: "center", paddingHorizontal: 24 },
  authBtn: {
    backgroundColor: BRAND.green,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  authText: { color: "#000", fontWeight: "800" },
  body: { paddingBottom: 40, gap: 16 },
  card: {
    borderWidth: 1.5,
    borderColor: BRAND.green,
    borderRadius: 18,
    padding: 14,
    gap: 8,
  },
  productRow: { flexDirection: "row", gap: 12, marginBottom: 6 },
  thumb: { width: 64, height: 64, borderRadius: 12 },
  thumbEmpty: { backgroundColor: "#1C1C1E" },
  productTitle: { color: "#fff", fontWeight: "700", fontSize: 15 },
  shop: { color: "#8E8E93", fontSize: 12 },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  muted: { color: "#8E8E93", fontSize: 13 },
  strike: {
    color: "#8E8E93",
    textDecorationLine: "line-through",
    fontSize: 13,
  },
  green: { color: BRAND.green, fontWeight: "700", fontSize: 13 },
  value: { color: "#fff", fontWeight: "600", fontSize: 13 },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255,255,255,0.12)",
    marginVertical: 4,
  },
  big: { color: BRAND.green, fontSize: 24, fontWeight: "800" },
  exclusive: { color: "#8E8E93", fontSize: 11, marginTop: 4 },
  form: { gap: 8 },
  modes: { flexDirection: "row", gap: 8 },
  mode: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#333",
    paddingVertical: 10,
    alignItems: "center",
  },
  modeActive: {
    borderColor: BRAND.orange,
    backgroundColor: "rgba(255,102,0,0.12)",
  },
  modeText: { color: "#8E8E93", fontWeight: "600" },
  modeTextActive: { color: BRAND.orange },
  label: { color: "#8E8E93", fontSize: 12, marginTop: 4 },
  input: {
    backgroundColor: "#1C1C1E",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: "#fff",
  },
  payBtn: {
    marginTop: 8,
    height: 52,
    borderRadius: 14,
    backgroundColor: BRAND.green,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  payText: { color: "#000", fontWeight: "800", fontSize: 16 },
  blocked: {
    color: "#8E8E93",
    textAlign: "center",
    padding: 16,
    borderRadius: 12,
    backgroundColor: "#1C1C1E",
  },
});
