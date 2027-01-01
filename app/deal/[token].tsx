import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PreorderTracker } from "@/components/shipdeal/PreorderTracker";
import { CityPicker } from "@/components/ui/CityPicker";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { PhoneField } from "@/components/ui/PhoneField";
import { ShipButton } from "@/components/ui/ShipButton";
import { api } from "@/src/api";
import { coverOf } from "@/src/media";
import { NO_CITY, type CityChoice } from "@/src/cities";
import { friendlyError } from "@/src/errors";
import { formatMoneyShort } from "@/src/format";
import { useSession } from "@/src/session";
import {
  etaLabel,
  isPreorder,
  variantLabel,
  type ShipDealDetail,
} from "@/src/shipdeal";
import { usePartnerAccount } from "@/src/work-account";
import { BRAND, HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { trustWords } from "@/src/shop-words";
import { useColors } from "@/src/use-colors";

const E164 = /^\+[0-9]{8,20}$/;

export default function DealPayScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const insets = useSafeAreaInsets();
  const c = useColors();
  const queryClient = useQueryClient();
  const sessionToken = useSession((s) => s.token);
  const openAuth = useSession((s) => s.openAuth);
  const [phone, setPhone] = useState("");
  const [paying, setPaying] = useState(false);
  const [mode, setMode] = useState<"PICKUP" | "DELIVERY">("PICKUP");
  const [city, setCity] = useState<CityChoice>(NO_CITY);

  const queryKey = ["shipdeal", token, sessionToken ?? "guest"];
  const dealQuery = useQuery({
    queryKey,
    enabled: Boolean(token && sessionToken),
    queryFn: async () => {
      const data = await api<{ deal: ShipDealDetail }>(`/api/shipdeals/token/${token}`);
      return data.deal;
    },
  });

  // Téléphone joignable du profil (jamais le numéro WhatsApp temporaire).
  useEffect(() => {
    if (!sessionToken) return;
    let alive = true;
    void api<{ user?: { phone?: string | null } }>("/api/profile")
      .then((data) => {
        const own = data.user?.phone?.trim();
        if (alive && own && E164.test(own)) setPhone((prev) => prev || own);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [sessionToken]);

  // Heure courante, rafraîchie chaque 30 s : le lien expire même écran ouvert.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const deal = dealQuery.data;
  const preorder = isPreorder(deal);
  const expired = deal?.expiresAt != null && new Date(deal.expiresAt).getTime() <= now;
  const partner = usePartnerAccount();
  const payable =
    deal &&
    !partner &&
    !expired &&
    !deal.orderId &&
    (deal.status === "PENDING" || deal.status === "ACCEPTED");

  function replaceDeal(next: ShipDealDetail) {
    queryClient.setQueryData(queryKey, next);
    void queryClient.invalidateQueries({ queryKey: ["my-preorders"] });
  }

  async function pay() {
    if (!deal || !payable) return;
    if (!E164.test(phone)) {
      showToast("Indique un téléphone joignable", "error");
      return;
    }
    if (!preorder && mode === "DELIVERY" && !city.name) {
      showToast("Choisis la ville de livraison", "error");
      return;
    }
    setPaying(true);
    try {
      const result = await api<{
        orderId: string | null;
        preorder?: boolean;
        deal?: ShipDealDetail;
      }>(`/api/shipdeals/token/${deal.token}/checkout`, {
        method: "POST",
        pin: {
          title: preorder ? "Payer la précommande" : "Payer l’offre",
          amounts: [{ currency: deal.currency, cents: preorder ? productCents : deal.totalCents }],
        },
        body: JSON.stringify({
          // Précommande : retrait ou livraison se choisit quand le colis est prêt.
          fulfillmentType: preorder ? "PICKUP" : mode,
          contactPhone: phone,
          deliveryCity: !preorder && mode === "DELIVERY" ? city.name : null,
          idempotencyKey: `shipdeal-${deal.id}-${Date.now()}`,
        }),
      });
      if (result.orderId) {
        showToast("Paiement confirmé", "success");
        router.replace(`/orders/${result.orderId}` as Href);
        return;
      }
      showToast("Précommande payée : tu seras prévenu à chaque étape", "success");
      if (result.deal) replaceDeal(result.deal);
      else void dealQuery.refetch();
    } catch (cause) {
      showToast(friendlyError(cause, "Paiement impossible"), "error");
      void dealQuery.refetch();
    } finally {
      setPaying(false);
    }
  }

  const shell = [styles.wrap, { backgroundColor: c.background, paddingTop: insets.top + 4 }];

  if (!sessionToken) {
    return (
      <View style={shell}>
        <IconBackButton color={c.text} />
        <View style={styles.center}>
          <Text style={[styles.lead, { color: c.text }]}>
            Connecte-toi avec le compte acheteur destinataire de l’offre.
          </Text>
          <ShipButton label="Se connecter" onPress={openAuth} />
        </View>
      </View>
    );
  }

  if (dealQuery.isLoading) {
    return (
      <View style={[shell, styles.center]}>
        <ActivityIndicator color={BRAND.green} />
      </View>
    );
  }

  if (dealQuery.isError || !deal) {
    return (
      <View style={shell}>
        <IconBackButton color={c.text} />
        <View style={styles.center}>
          <Ionicons name="lock-closed-outline" size={28} color={c.textMuted} />
          <Text style={[styles.lead, { color: c.text }]}>
            {friendlyError(dealQuery.error, "Offre inaccessible")}
          </Text>
        </View>
      </View>
    );
  }

  const image = coverOf(deal.product.images);
  const accent = preorder ? BRAND.orange : BRAND.green;
  const unitDiscount = Math.round(deal.discountCents / Math.max(1, deal.quantity));
  const variant = variantLabel(deal);
  const eta = etaLabel(deal.estimatedReadyAt);
  const productCents = deal.negotiatedCents * deal.quantity;
  const paidPreorder = preorder && deal.status === "PAID";

  return (
    <View style={shell}>
      <View style={styles.header}>
        <IconBackButton color={c.text} />
        <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
          {preorder ? "Précommande ShopDeal" : "ShopDeal privé"}
        </Text>
      </View>
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 32 }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={dealQuery.isRefetching}
            onRefresh={() => void dealQuery.refetch()}
            tintColor={accent}
          />
        }
      >
        <View style={[styles.card, { borderColor: accent, backgroundColor: c.card }]}>
          <View style={styles.productRow}>
            {image ? (
              <Image source={{ uri: image }} style={styles.thumb} />
            ) : (
              <View style={[styles.thumb, { backgroundColor: HAIRLINE }]} />
            )}
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[styles.productTitle, { color: c.text }]} numberOfLines={2}>
                {deal.product.title}
              </Text>
              <View style={styles.shopRow}>
                <Text style={[styles.shop, { color: c.textMuted }]} numberOfLines={1}>
                  {deal.shop.name}
                </Text>
                {deal.shop.verified ? (
                  <View style={styles.verified}>
                    <Ionicons name="shield-checkmark" size={12} color={c.emerald} />
                    <Text style={[styles.verifiedText, { color: c.emerald }]}>{trustWords(deal.shop.businessType).verifiedShort}</Text>
                  </View>
                ) : null}
              </View>
            </View>
          </View>

          <Row label="Prix initial">
            <Text style={[styles.strike, { color: c.textMuted }]}>
              {formatMoneyShort(deal.publicPriceCents, deal.currency)}
            </Text>
          </Row>
          <Row label="Réduction">
            <Text style={[styles.value, { color: c.emerald }]}>
              –{formatMoneyShort(unitDiscount, deal.currency)} ({deal.discountPercent} %)
            </Text>
          </Row>
          <Row label="Quantité">
            <Text style={[styles.value, { color: c.text }]}>{deal.quantity}</Text>
          </Row>
          {variant ? (
            <Row label="Variante">
              <Text style={[styles.value, { color: c.text }]}>{variant}</Text>
            </Row>
          ) : null}
          {preorder ? (
            <Row label="Disponibilité estimée">
              <Text style={[styles.value, { color: c.text }]}>{eta || "à confirmer"}</Text>
            </Row>
          ) : deal.shippingCents > 0 ? (
            <Row label="Livraison">
              <Text style={[styles.value, { color: c.text }]}>
                {formatMoneyShort(deal.shippingCents, deal.currency)}
              </Text>
            </Row>
          ) : null}
          <View style={[styles.divider, { backgroundColor: HAIRLINE }]} />
          <Row label="Prix négocié" strong>
            <Text style={[styles.big, { color: accent }]}>
              {formatMoneyShort(deal.negotiatedCents, deal.currency)}
            </Text>
          </Row>
          <Row label={preorder ? (paidPreorder ? "Payé" : "À payer maintenant") : "Total à payer"} strong>
            <Text style={[styles.value, { color: c.text, fontSize: 15 }]}>
              {formatMoneyShort(preorder ? productCents : deal.totalCents, deal.currency)}
            </Text>
          </Row>
          <Text style={[styles.exclusive, { color: c.textMuted }]}>
            {deal.display?.exclusiveLabel ?? "Offre réservée exclusivement à cet acheteur."}
          </Text>
        </View>

        {paidPreorder ? (
          <PreorderTracker deal={deal} onChanged={replaceDeal} />
        ) : payable ? (
          <View style={styles.form}>
            {preorder ? (
              <View style={[styles.how, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
                <Text style={[styles.howTitle, { color: c.text }]}>Comment marche la précommande</Text>
                {[
                  `Tu paies le produit maintenant : la somme est versée à ${trustWords(deal.shop.businessType).thisVerified} pour préparer ta commande.`,
                  `Le vendeur l’approvisionne${eta ? ` (estimation : ${eta}, pas une garantie)` : ""}. Tu es prévenu à chaque étape, retards compris.`,
                  "Colis prêt : retrait au Business, ou livraison avec des frais calculés à ce moment et payés à part.",
                  "Produit indisponible ou annulation acceptée : tu es remboursé en entier sur ton portefeuille.",
                ].map((line, index) => (
                  <View key={line} style={styles.howRow}>
                    <View style={[styles.howNum, { backgroundColor: BRAND.orange }]}>
                      <Text style={styles.howNumText}>{index + 1}</Text>
                    </View>
                    <Text style={[styles.howText, { color: c.textMuted }]}>{line}</Text>
                  </View>
                ))}
              </View>
            ) : (
              <View style={[styles.modes, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
                {(["PICKUP", "DELIVERY"] as const).map((item) => {
                  const on = mode === item;
                  return (
                    <Pressable
                      key={item}
                      onPress={() => setMode(item)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      style={[styles.mode, on && { backgroundColor: BRAND.green }]}
                    >
                      <Text style={[styles.modeText, { color: on ? "#000" : c.textMuted }]}>
                        {item === "PICKUP" ? "Retrait" : "Livraison"}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
            <Text style={[styles.label, { color: c.textMuted }]}>Téléphone joignable</Text>
            <PhoneField value={phone} onChange={setPhone} palette={c} accentColor={accent} />
            {!preorder && mode === "DELIVERY" ? (
              <>
                <Text style={[styles.label, { color: c.textMuted }]}>Ville</Text>
                <CityPicker value={city} onChange={setCity} palette={c} />
              </>
            ) : null}
            <ShipButton
              label={
                preorder
                  ? `Payer la précommande · ${formatMoneyShort(productCents, deal.currency)}`
                  : "Accepter et payer"
              }
              variant={preorder ? "orange" : "green"}
              icon="checkmark-circle"
              busy={paying}
              onPress={() => void pay()}
              style={{ marginTop: 10 }}
            />
          </View>
        ) : (
          <View style={[styles.blocked, { backgroundColor: c.card }]}>
            <Text style={[styles.blockedText, { color: c.textMuted }]}>
              {deal.status === "PAID"
                ? "Offre déjà payée."
                : partner
                  ? "Un compte partenaire de livraison ne fait pas d’achats."
                : expired || deal.status === "EXPIRED"
                  ? "Offre expirée : demande une nouvelle offre au vendeur."
                  : deal.status === "CANCELLED"
                    ? "Offre annulée par le vendeur."
                    : deal.status === "REJECTED"
                      ? "Offre refusée."
                      : "Offre non payable."}
            </Text>
            {deal.orderId ? (
              <ShipButton
                label="Voir ma commande"
                variant="green"
                icon="receipt"
                onPress={() => router.push(`/orders/${deal.orderId}` as Href)}
              />
            ) : null}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function Row({
  label,
  strong,
  children,
}: {
  label: string;
  strong?: boolean;
  children: ReactNode;
}) {
  const c = useColors();
  return (
    <View style={styles.row}>
      <Text
        style={[
          strong ? styles.rowStrong : styles.muted,
          { color: strong ? c.text : c.textMuted },
        ]}
      >
        {label}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, paddingHorizontal: 14 },
  header: { flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 8 },
  // Textes étirés (jamais ajustés à leur contenu) : certains Android
  // (OnePlus, OPPO…) mesurent le gras trop étroit et coupaient la fin.
  title: { fontSize: 17, fontWeight: "800", flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14, paddingHorizontal: 24 },
  lead: { textAlign: "center", fontSize: 15, lineHeight: 21 },
  body: { gap: 16 },
  card: { borderWidth: 1.5, borderRadius: 18, padding: 14, gap: 8 },
  productRow: { flexDirection: "row", gap: 12, marginBottom: 6 },
  thumb: { width: 64, height: 64, borderRadius: 12 },
  productTitle: { fontWeight: "800", fontSize: 15 },
  shopRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  shop: { fontSize: 12, flexShrink: 1 },
  verified: { flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 1 },
  verifiedText: { fontSize: 11, fontWeight: "700", flexShrink: 1 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 },
  muted: { fontSize: 13 },
  rowStrong: { fontSize: 13, fontWeight: "700" },
  strike: { textDecorationLine: "line-through", fontSize: 13, flex: 1, textAlign: "right" },
  value: { fontWeight: "700", fontSize: 13, flex: 1, textAlign: "right" },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
  big: { fontSize: 24, fontWeight: "800", flex: 1, textAlign: "right" },
  exclusive: { fontSize: 11, marginTop: 4 },
  form: { gap: 6 },
  how: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 },
  howTitle: { fontSize: 15, fontWeight: "800" },
  howRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  howNum: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  howNumText: { color: "#000", fontWeight: "900", fontSize: 12 },
  howText: { flex: 1, fontSize: 13, lineHeight: 19 },
  modes: { flexDirection: "row", gap: 4, borderWidth: 1, borderRadius: 14, padding: 4 },
  mode: { flex: 1, borderRadius: 10, minHeight: 40, justifyContent: "center" },
  modeText: { fontWeight: "800", textAlign: "center" },
  label: { fontSize: 12, fontWeight: "600", marginTop: 8 },
  input: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15 },
  blocked: { padding: 16, borderRadius: 14, gap: 12 },
  blockedText: { textAlign: "center", fontSize: 14 },
});
