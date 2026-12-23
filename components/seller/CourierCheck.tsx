import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ShipButton } from "@/components/ui/ShipButton";
import { api, mediaUrl } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { useColors } from "@/src/use-colors";

export const COLLECT_PREFIX = "SHIPSHOP-COLLECT:";

type Check = {
  reference: string;
  courier: { name: string; company: string | null; phone?: string | null; photo?: string | null };
  parcels: { orderId: string; title: string; quantity: number; options: string | null; ready: boolean; collected: boolean }[];
};

/** Résultat du scan d'un QR de collecte : qui est le livreur, quoi lui remettre. */
export function CourierCheck({ qr, onClose }: { qr: string; onClose: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const query = useQuery({
    queryKey: ["collect", qr],
    queryFn: () => api<Check>("/api/shops/collect", { method: "POST", body: JSON.stringify({ qr }) }),
    retry: false,
    gcTime: 0,
  });
  const data = query.data;
  const card = [styles.card, { backgroundColor: c.card, borderColor: c.cardBorder }];

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={{ padding: 16, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 32, gap: 12 }}
    >
      {query.isError ? (
        <Text style={[styles.title, { color: c.text }]}>{friendlyError(query.error)}</Text>
      ) : !data ? (
        <ActivityIndicator color={c.text} />
      ) : (
        <>
          <View style={card}>
            {data.courier.photo ? (
              <Image
                source={{ uri: mediaUrl(data.courier.photo) ?? undefined }}
                style={styles.photo}
                accessibilityLabel={`Photo de ${data.courier.name}`}
              />
            ) : (
              <Ionicons name="shield-checkmark" size={32} color="#16A34A" />
            )}
            <Text style={[styles.title, { color: c.text }]}>{data.courier.name}</Text>
            <Text style={{ color: c.textMuted }}>
              {[data.courier.company, data.courier.phone, data.reference].filter(Boolean).join(" · ")}
            </Text>
          </View>
          {data.parcels.map((parcel) => (
            <View key={parcel.orderId} style={card}>
              <Text style={[styles.item, { color: c.text }]}>
                {parcel.quantity} × {parcel.title}
              </Text>
              {parcel.options ? <Text style={{ color: c.textMuted }}>{parcel.options}</Text> : null}
              <Text style={{ color: parcel.collected ? "#16A34A" : c.textMuted }}>
                {parcel.collected ? "Déjà récupéré" : parcel.ready ? "Prêt à remettre" : "Préparez d’abord l’étiquette du colis"}
              </Text>
            </View>
          ))}
          <Text style={{ color: c.textMuted, textAlign: "center" }}>
            Remettez ces colis : le livreur scanne l’étiquette de chacun pour confirmer.
          </Text>
        </>
      )}
      <ShipButton label="Fermer" variant="green" onPress={onClose} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 4 },
  title: { fontSize: 17, fontWeight: "800" },
  item: { fontSize: 15, fontWeight: "700" },
  photo: { width: 96, height: 96, borderRadius: 48 },
});
