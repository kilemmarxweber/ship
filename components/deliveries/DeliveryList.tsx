/**
 * Liste de courses d'un livreur ou d'un partenaire, page par page : article,
 * boutique, commune, date, et le gain (livreur) ou le livreur (partenaire).
 */
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ChangeCourierSheet } from "@/components/deliveries/ChangeCourierSheet";
import { Badge, Card, EmptyState, ErrorState, Loading } from "@/components/shop-users/ui";
import { PagedMore } from "@/components/ui/PagedMore";
import { mediaUrl } from "@/src/api";
import { dayFilterText, type DayFilter } from "@/src/day-filter";
import {
  formatDayTime,
  useDeliveries,
  type Delivery,
  type DeliveryScope,
  type DeliveryState,
} from "@/src/deliveries";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { thumbUrl } from "@/src/media-thumb";
import { plural } from "@/src/shop-users";
import { useColors } from "@/src/use-colors";

const THUMB = 54;

export function DeliveryList({
  scope,
  state,
  filter,
}: {
  scope: DeliveryScope;
  state: DeliveryState;
  filter: DayFilter;
}) {
  const c = useColors();
  const list = useDeliveries(scope, state, filter);
  const when = dayFilterText(filter);
  const [changing, setChanging] = useState<Delivery | null>(null);

  if (list.isLoading) return <Loading />;
  if (list.isError && !list.data) {
    return <ErrorState message={friendlyError(list.error)} onRetry={() => void list.refetch()} />;
  }
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const total = list.data?.pages[0]?.total ?? 0;
  if (!items.length) {
    return (
      <EmptyState
        icon={state === "ongoing" ? "bicycle" : "checkmark-done-circle"}
        title={
          (state === "ongoing" ? "Aucune course en cours" : "Aucune course livrée") + (when ? ` ${when}` : "")
        }
        body={when ? "« Tout » affiche toutes les dates." : undefined}
      />
    );
  }
  return (
    <>
      <Text style={[styles.count, { color: c.textMuted }]}>
        {state === "ongoing"
          ? plural(total, "course en cours", "courses en cours")
          : plural(total, "course livrée", "courses livrées")}
        {when ? ` ${when}` : ""}
      </Text>
      {items.map((item) => (
        <DeliveryRow
          key={item.id}
          item={item}
          state={state}
          showCourier={!scope.courierId}
          onChangeCourier={() => setChanging(item)}
        />
      ))}
      {/* Montée seulement quand on change de livreur : rien à rendre sinon. */}
      {changing ? (
        <ChangeCourierSheet orderId={changing.id} title={changing.title} onClose={() => setChanging(null)} />
      ) : null}
      {list.isFetchingNextPage ? (
        <Loading />
      ) : (
        <PagedMore
          hasMore={Boolean(list.hasNextPage)}
          remaining={total - items.length}
          onMore={() => void list.fetchNextPage()}
        />
      )}
    </>
  );
}

function DeliveryRow({
  item,
  state,
  showCourier,
  onChangeCourier,
}: {
  item: Delivery;
  state: DeliveryState;
  showCourier: boolean;
  onChangeCourier: () => void;
}) {
  const c = useColors();
  const image = thumbUrl(mediaUrl(item.image), THUMB);
  const date =
    state === "delivered" && item.deliveredAt
      ? `Livrée le ${formatDayTime(item.deliveredAt)}`
      : `Commandée le ${formatDayTime(item.orderedAt)}`;
  return (
    <Card style={styles.card}>
      {image ? (
        <Image source={{ uri: image }} style={styles.thumb} contentFit="cover" />
      ) : (
        <View style={[styles.thumb, styles.noThumb]}>
          <Ionicons name="cube-outline" size={22} color={c.textMuted} />
        </View>
      )}
      <View style={styles.body}>
        <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
          {item.title}
          {item.quantity > 1 ? ` × ${item.quantity}` : ""}
        </Text>
        <Text style={[styles.meta, { color: c.textMuted }]}>
          {item.commune ? `${item.shop} → ${item.commune}` : item.shop}
        </Text>
        {showCourier && item.courier ? (
          <Text style={[styles.courier, { color: c.text }]}>Livreur : {item.courier.name}</Text>
        ) : null}
        {showCourier && state === "ongoing" && item.canChangeCourier ? (
          <Pressable
            onPress={onChangeCourier}
            style={[styles.change, { borderColor: c.primary }]}
            accessibilityRole="button"
            hitSlop={4}
          >
            <Ionicons name="swap-horizontal" size={15} color={c.primary} />
            <Text style={[styles.changeText, { color: c.primary }]}>Changer de livreur</Text>
          </Pressable>
        ) : null}
        <Text style={[styles.meta, { color: c.textMuted }]}>{date}</Text>
        <View style={styles.foot}>
          {state === "ongoing" ? (
            <Badge tone="orange" label={item.stageLabel} />
          ) : item.confirmed ? (
            <Badge tone="green" icon="checkmark-circle" label="Livrée" />
          ) : (
            <Badge tone="orange" icon="time" label="Le client doit confirmer" />
          )}
          {item.gainCents !== undefined ? (
            <Text style={[styles.gain, { color: c.emerald }]}>{formatMoney(item.gainCents, item.currency)}</Text>
          ) : null}
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  count: { fontSize: 13, lineHeight: 18, fontWeight: "700" },
  card: { flexDirection: "row", alignItems: "flex-start", gap: 12, padding: 12 },
  thumb: { width: THUMB, height: THUMB, borderRadius: 12 },
  noThumb: { alignItems: "center", justifyContent: "center", backgroundColor: "rgba(127,127,140,0.14)" },
  body: { flex: 1, minWidth: 0, gap: 3 },
  title: { fontSize: 15, lineHeight: 20, fontWeight: "800" },
  meta: { fontSize: 12, lineHeight: 17, fontWeight: "500" },
  courier: { fontSize: 13, lineHeight: 18, fontWeight: "700" },
  foot: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 6, marginTop: 3 },
  gain: { fontSize: 15, fontWeight: "800" },
  change: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: 34,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    marginVertical: 2,
  },
  changeText: { fontSize: 13, fontWeight: "800" },
});
