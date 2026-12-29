import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { Tabs } from "@/components/deliveries/Tabs";
import { EmptyState, ErrorState } from "@/components/shop-users/ui";
import { api, mediaUrl } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { useSession } from "@/src/session";
import { SHIPMENT_STATUS_LABEL, type ShipmentStatus, type ShipmentView } from "@/src/shipments";
import { screenHref } from "@/src/shop-users";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

type Scope = "open" | "done";
type Answer = {
  shipments: ShipmentView[];
  depots: { id: string; city: string; address: string; phone: string | null }[];
};

const SCOPES = [
  { key: "open", label: "En cours" },
  { key: "done", label: "Terminés" },
] as const satisfies readonly { key: Scope; label: string }[];

/** Ce que le partenaire doit faire ensuite. */
const NEXT: Partial<Record<ShipmentStatus, string>> = {
  ARRIVED: "À récupérer chez le transporteur",
  TO_DELIVER: "Choisir un livreur",
};
const GROUPS: { title: string; statuses: ShipmentStatus[] }[] = [
  { title: "À faire", statuses: ["TO_DELIVER", "ARRIVED"] },
  { title: "Attendus", statuses: ["IN_TRANSIT"] },
  { title: "À remettre au client", statuses: ["AT_PARTNER"] },
  { title: "Chez un livreur", statuses: ["DELIVERING"] },
];

/** Colis venus d'autres villes, confiés à ce partenaire (même liste que le site). */
export function PartnerParcels({ companyId }: { companyId: string }) {
  const c = useColors();
  const token = useSession((state) => state.token);
  const [scope, setScope] = useState<Scope>("open");
  const listQ = useQuery({
    queryKey: ["shipments", "partner", companyId, scope, token ?? "guest"],
    enabled: Boolean(token),
    refetchInterval: 15_000,
    queryFn: () => api<Answer>(`/api/partners/${encodeURIComponent(companyId)}/shipments?scope=${scope}`),
  });

  if (!listQ.data) {
    return listQ.isError ? (
      <ErrorState
        message={friendlyError(listQ.error, "Colis impossibles à charger.")}
        onRetry={() => void listQ.refetch()}
      />
    ) : (
      <ActivityIndicator color={c.primary} style={{ marginTop: 24 }} />
    );
  }
  const { shipments, depots } = listQ.data;
  if (depots.length === 0 && shipments.length === 0 && scope === "open") {
    return (
      <EmptyState
        icon="cube-outline"
        title="Pas encore de point de retrait"
        body="L’équipe Kwetu Shop peut vous confier les colis qui arrivent d’autres villes : contactez-la pour ouvrir un point de retrait."
      />
    );
  }
  const groups: { title: string | null; statuses: ShipmentStatus[] }[] =
    scope === "open" ? GROUPS : [{ title: null, statuses: ["RECEIVED", "CANCELLED"] }];
  return (
    <>
      {depots.map((depot) => (
        <Text key={depot.id} style={[styles.note, { color: c.textMuted }]}>
          Point de retrait à {depot.city} : {depot.address}
        </Text>
      ))}
      <Tabs options={SCOPES} value={scope} onChange={setScope} />
      {shipments.length === 0 ? (
        <EmptyState
          icon="cube-outline"
          title={scope === "open" ? "Aucun colis en cours" : "Aucun colis terminé"}
          body={scope === "open" ? "Les colis en route vers votre ville apparaissent ici." : undefined}
        />
      ) : null}
      {groups.map(({ title, statuses }) => {
        const rows = shipments.filter((row) => statuses.includes(row.status));
        if (rows.length === 0) return null;
        return (
          <View key={title ?? "done"} style={{ gap: 10 }}>
            {title ? (
              <Text accessibilityRole="header" style={[styles.group, { color: c.text }]}>
                {title} <Text style={{ color: c.textMuted }}>({rows.length})</Text>
              </Text>
            ) : null}
            {rows.map((row) => (
              <ParcelRow key={row.id} row={row} />
            ))}
          </View>
        );
      })}
    </>
  );
}

function ParcelRow({ row }: { row: ShipmentView }) {
  const c = useColors();
  const [first] = row.orders;
  const next = NEXT[row.status];
  const image = mediaUrl(row.orders.find((order) => order.image)?.image);
  const title = `${first?.title ?? "Colis"}${row.orders.length > 1 ? ` + ${row.orders.length - 1}` : ""}`;
  const state = next ?? row.delivery.courier?.stageLabel ?? SHIPMENT_STATUS_LABEL[row.status];
  return (
    <Pressable
      onPress={() => router.push(screenHref("/partner/shipment", { id: row.id }))}
      accessibilityRole="button"
      accessibilityLabel={`${title}, de ${row.from}, ${state}`}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: c.card, borderColor: HAIRLINE },
        pressed && { opacity: 0.75 },
      ]}
    >
      {image ? (
        <Image source={{ uri: image }} style={styles.thumb} contentFit="cover" />
      ) : (
        <View style={[styles.thumb, styles.noImage]}>
          <Ionicons name="cube-outline" size={20} color={c.textMuted} />
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ color: c.text, fontSize: 14, fontWeight: "800" }} numberOfLines={2}>
          {title}
        </Text>
        <Text style={[styles.meta, { color: c.textMuted }]}>
          De {row.from} · pour {row.recipient?.name}
        </Text>
        <Text style={[styles.meta, { color: next ? c.primary : c.text, fontWeight: "800" }]}>{state}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 13, lineHeight: 18, fontWeight: "500" },
  group: { fontSize: 14, fontWeight: "800" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
  },
  thumb: { width: 52, height: 52, borderRadius: 12 },
  noImage: { alignItems: "center", justifyContent: "center", backgroundColor: "rgba(127,127,140,0.2)" },
  meta: { fontSize: 12, lineHeight: 17 },
});
