import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { goBack, useLeaveGuard } from "@/src/nav/back";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { EventPoster } from "@/components/events/EventPoster";
import { EventWhen } from "@/components/events/EventWhen";
import { LiveEntry } from "@/components/events/LiveEntry";
import { haptic } from "@/src/animations/haptics";
import { api, apiPayment } from "@/src/api";
import { eventWhen } from "@/src/event-live";
import { formatMoney } from "@/src/format";
import { convertCents, eventFxRates } from "@/src/fx";
import { useT } from "@/src/i18n";
import {
  clearPaymentIdempotencyKey,
  paymentIdempotencyKey,
} from "@/src/pay-idempotency";
import { cachedPublicEvent, eventQuery } from "@/src/public-events";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { parseWalletCurrency } from "@/src/wallet";
import { friendlyError } from "@/src/errors";
import { usePartnerAccount } from "@/src/work-account";

const BAR_HEIGHT = 76;

export function EventScreen({ eventId }: { eventId: string }) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const c = useColors();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const queryClient = useQueryClient();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const policyY = useRef(0);
  const [typeId, setTypeId] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  useLeaveGuard({ busy });

  // Affichage immédiat avec la liste publique déjà en cache, puis rafraîchi.
  const event = useQuery({
    ...eventQuery(eventId),
    placeholderData: () => cachedPublicEvent(queryClient, eventId),
  });
  const wallet = useQuery({
    queryKey: ["wallet", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () =>
      api<{ displayCurrency?: string; wallet?: { currency?: string } }>(
        "/api/wallet",
      ),
  });
  const displayCurrency = parseWalletCurrency(
    wallet.data?.displayCurrency ?? wallet.data?.wallet?.currency,
  );
  const row = event.data?.event;
  const selected = typeId ?? row?.ticketTypes[0]?.id ?? null;
  const selectedType = row?.ticketTypes.find((type) => type.id === selected);
  const fx = eventFxRates(row);
  const fromCents =
    row?.fromPriceCents ??
    (row?.ticketTypes.length
      ? Math.min(...row.ticketTypes.map((type) => type.priceCents))
      : null);
  const price = (cents: number) =>
    row
      ? formatMoney(
          convertCents(cents, row.currency, displayCurrency, fx),
          displayCurrency,
        )
      : "";

  // Petite secousse + surbrillance du bloc politique quand on achète sans cocher.
  const shake = useSharedValue(0);
  const glow = useSharedValue(0);
  const policyAnim = useAnimatedStyle(() => ({
    transform: [{ translateX: shake.value }],
  }));
  const glowAnim = useAnimatedStyle(() => ({ opacity: glow.value }));
  const check = useSharedValue(0);
  const checkAnim = useAnimatedStyle(() => ({
    transform: [{ scale: 0.6 + check.value * 0.4 }],
    opacity: check.value,
  }));

  function toggleAccepted() {
    const next = !accepted;
    setAccepted(next);
    haptic(next ? "toggleOn" : "toggleOff");
    check.set(withSpring(next ? 1 : 0, { damping: 14, stiffness: 260 }));
    glow.set(withTiming(0, { duration: 150 }));
  }

  function nudgePolicy() {
    haptic("warning");
    showToast(t("ticketAccept"), "info");
    scrollRef.current?.scrollTo({
      y: Math.max(0, policyY.current - 120),
      animated: true,
    });
    glow.set(
      withSequence(
        withTiming(1, { duration: 140 }),
        withTiming(0.55, { duration: 900 }),
      ),
    );
    shake.set(
      withSequence(
        withTiming(-8, { duration: 50 }),
        withTiming(8, { duration: 50 }),
        withTiming(-6, { duration: 50 }),
        withTiming(6, { duration: 50 }),
        withTiming(0, { duration: 50 }),
      ),
    );
  }

  async function buy() {
    if (busy) return;
    if (!token) {
      openAuth();
      return;
    }
    if (!row || !selected) return;
    if (!accepted) {
      nudgePolicy();
      return;
    }
    haptic("tap");
    setBusy(true);
    const intent = `ticket:${row.id}:${selected}`;
    const key = await paymentIdempotencyKey(intent);
    try {
      const data = await apiPayment<{ tickets?: { id: string }[] }>(
        `/api/events/${row.id}/checkout`,
        {
          method: "POST",
          idempotencyKey: key,
          replayScope: "TICKET",
          pin: {
            title: "Acheter le billet",
            amounts: selectedType ? [{ currency: row.currency, cents: selectedType.priceCents }] : [],
          },
          body: JSON.stringify({
            ticketTypeId: selected,
            qty: 1,
            acceptedNonRefundable: true,
          }),
        },
      );
      await clearPaymentIdempotencyKey(intent);
      void queryClient.invalidateQueries({ queryKey: ["tickets"] });
      void queryClient.invalidateQueries({ queryKey: ["wallet"] });
      const first = data.tickets?.[0]?.id;
      haptic("success");
      showToast("Billet acheté 🎉", "success");
      router.push((first ? `/tickets/${first}` : "/tickets") as Href);
    } catch (error) {
      haptic("error");
      showToast(
        error instanceof Error ? friendlyError(error) : "Achat impossible",
      );
    } finally {
      setBusy(false);
    }
  }

  const loading = !row && event.isPending;
  const ready = Boolean(row && selected);
  /** Partenaire de livraison : il consulte l'événement, sans acheter. */
  const partner = usePartnerAccount();

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingTop: insets.top + 12,
          padding: 16,
          gap: 12,
          paddingBottom: insets.bottom + BAR_HEIGHT + 24,
        }}
      >
        <Pressable
          onPress={() => goBack()}
          accessibilityRole="button"
          accessibilityLabel="Retour"
          hitSlop={8}
          style={{ minWidth: 44, minHeight: 44, justifyContent: "center" }}
        >
          <Ionicons name="chevron-back" size={22} color={c.text} />
        </Pressable>
        {row ? (
          <EventPoster
            eventId={row.id}
            imageUrl={row.imageUrl}
            title={row.title}
            organizerName={row.organizerName}
            kind={row.organizerKind}
            tall
            priceLabel={fromCents != null && !row.over ? `dès ${price(fromCents)}` : null}
            buyLabel={partner || row.over ? null : "Acheter billet"}
            style={styles.cover}
          />
        ) : (
          <View style={[styles.cover, { backgroundColor: c.card }]} />
        )}

        {loading ? (
          <View style={{ gap: 10 }}>
            <View style={[styles.skel, { width: "40%", backgroundColor: c.card }]} />
            <View
              style={[styles.skel, { width: "80%", height: 24, backgroundColor: c.card }]}
            />
            <View style={[styles.skel, { width: "60%", backgroundColor: c.card }]} />
            <View
              style={[styles.skel, { height: 52, borderRadius: 14, backgroundColor: c.card }]}
            />
            <View
              style={[styles.skel, { height: 52, borderRadius: 14, backgroundColor: c.card }]}
            />
          </View>
        ) : null}

        {row ? (
          <>
            <Text style={[styles.kicker, { color: c.textMuted }]}>
              {row.organizerKind === "ORGANIZATION" ? "Organisation" : "Artiste"} ·{" "}
              {row.organizerName}
            </Text>
            <Text style={[styles.title, { color: c.text }]}>{row.title}</Text>
            <View style={styles.metaRow}>
              <Ionicons name="location-outline" size={15} color={c.textMuted} />
              <Text style={{ color: c.textMuted, flex: 1 }}>
                {[row.venue, row.city].filter(Boolean).join(", ")}
              </Text>
            </View>
            <EventWhen startsAt={row.startsAt} live={row.liveEnabled && !row.over} />
            {row.description ? (
              <Text style={{ color: c.textMuted, lineHeight: 20 }}>
                {row.description}
              </Text>
            ) : null}

            <LiveEntry eventId={row.id} />

            {row.over ? (
              <View style={[styles.closed, { backgroundColor: c.card, borderColor: c.cardBorder }]}>
                <Text style={{ color: c.text, fontWeight: "800", textAlign: "center" }}>
                  Événement terminé : les billets ne sont plus en vente.
                </Text>
              </View>
            ) : (
              <>
            <Text style={[styles.section, { color: c.text }]}>
              {partner ? "Billets" : "Choisis ton billet"}
            </Text>
            {row.ticketTypes.map((type) => {
              const on = !partner && selected === type.id;
              return (
                <Pressable
                  key={type.id}
                  disabled={partner}
                  onPress={() => {
                    if (!on) haptic("select");
                    setTypeId(type.id);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  style={({ pressed }) => [
                    styles.type,
                    {
                      borderColor: on ? c.emerald : c.cardBorder,
                      backgroundColor: on ? `${c.emerald}14` : c.card,
                      transform: [{ scale: pressed ? 0.98 : 1 }],
                    },
                  ]}
                >
                  <View style={styles.typeLeft}>
                    <View
                      style={[
                        styles.radio,
                        { borderColor: on ? c.emerald : c.textMuted },
                      ]}
                    >
                      {on ? (
                        <View
                          style={[styles.radioDot, { backgroundColor: c.emerald }]}
                        />
                      ) : null}
                    </View>
                    <Text style={{ color: c.text, fontWeight: "700", flexShrink: 1 }}>
                      {type.name}
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end", gap: 2 }}>
                    <Text style={{ color: c.emerald, fontWeight: "800" }}>
                      {price(type.priceCents)}
                    </Text>
                    {row.currency !== displayCurrency ? (
                      <Text style={{ color: c.textMuted, fontSize: 11 }}>
                        {formatMoney(type.priceCents, row.currency)}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
            <Text style={{ color: c.textMuted, fontSize: 11 }}>
              Taux du jour figé · 1 $US = {fx.cdfPerUsd} CDF
              {row.currency !== displayCurrency
                ? ` · prix affichés en ${displayCurrency}`
                : ""}
            </Text>
              </>
            )}

            <Animated.View
              style={[policyAnim, (partner || row.over) && styles.gone]}
              onLayout={(e) => {
                policyY.current = e.nativeEvent.layout.y;
              }}
            >
              <Animated.View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  styles.policyGlow,
                  { borderColor: c.primary },
                  glowAnim,
                ]}
              />
              <Pressable
                onPress={toggleAccepted}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: accepted }}
                accessibilityLabel={`${t("ticketPolicyAgree")}. ${t("ticketNonRefundable")}`}
                style={({ pressed }) => [
                  styles.policy,
                  {
                    backgroundColor: accepted ? `${c.emerald}14` : c.card,
                    borderColor: accepted ? c.emerald : c.cardBorder,
                    transform: [{ scale: pressed ? 0.985 : 1 }],
                  },
                ]}
              >
                <View
                  style={[
                    styles.policyIcon,
                    { backgroundColor: `${c.emerald}22` },
                  ]}
                >
                  <Ionicons name="shield-checkmark" size={22} color={c.emerald} />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={[styles.policyTitle, { color: c.text }]}>
                    {t("ticketPolicyTitle")}
                  </Text>
                  <Text style={{ color: c.textMuted, fontSize: 13, lineHeight: 18 }}>
                    {t("ticketNonRefundable")}
                  </Text>
                  <Text
                    style={{
                      color: accepted ? c.emerald : c.primary,
                      fontSize: 13,
                      fontWeight: "800",
                      marginTop: 4,
                    }}
                  >
                    {accepted ? `✓ ${t("ticketPolicyAccepted")}` : t("ticketPolicyAgree")}
                  </Text>
                </View>
                <View
                  style={[
                    styles.box,
                    {
                      borderColor: accepted ? c.emerald : c.textMuted,
                      backgroundColor: accepted ? c.emerald : "transparent",
                    },
                  ]}
                >
                  <Animated.View style={checkAnim}>
                    <Ionicons name="checkmark" size={18} color="#04140E" />
                  </Animated.View>
                </View>
              </Pressable>
            </Animated.View>
          </>
        ) : null}
      </ScrollView>

      <View
        style={[
          styles.bar,
          (partner || row?.over) && styles.gone,
          {
            paddingBottom: insets.bottom + 12,
            backgroundColor: c.background,
            borderTopColor: c.cardBorder,
          },
        ]}
      >
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.textMuted, fontSize: 12 }} numberOfLines={1}>
            {selectedType?.name ?? "Billet"}
            {row ? ` · ${eventWhen(row.startsAt)}` : ""}
          </Text>
          <Text style={{ color: c.text, fontSize: 18, fontWeight: "800" }}>
            {selectedType ? price(selectedType.priceCents) : "…"}
          </Text>
        </View>
        <Pressable
          disabled={busy || !ready}
          onPress={() => void buy()}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy || !ready }}
          style={({ pressed }) => [
            styles.buy,
            {
              backgroundColor: c.emerald,
              opacity: !ready ? 0.4 : accepted ? 1 : 0.65,
              transform: [{ scale: pressed ? 0.97 : 1 }],
            },
          ]}
        >
          {busy ? (
            <ActivityIndicator color="#04140E" />
          ) : (
            <>
              <Ionicons name="ticket" size={18} color="#04140E" />
              <Text style={styles.buyText}>{t("ticketBuy")}</Text>
            </>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  gone: { display: "none" },
  closed: { padding: 14, borderRadius: 14, borderWidth: 1 },
  cover: { width: "100%", height: 240, borderRadius: 20 },
  kicker: { fontSize: 12, textTransform: "uppercase", fontWeight: "700" },
  title: { fontSize: 24, fontWeight: "800", includeFontPadding: false },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  section: { fontSize: 16, fontWeight: "800", marginTop: 8 },
  skel: { height: 14, borderRadius: 7 },
  type: {
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 14,
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  typeLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  policy: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  policyGlow: { borderRadius: 18, borderWidth: 2, margin: -3 },
  policyIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  policyTitle: { fontSize: 15, fontWeight: "800" },
  box: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  buy: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 14,
    minHeight: 50,
    paddingHorizontal: 28,
  },
  buyText: { color: "#04140E", fontWeight: "800", fontSize: 16 },
});
