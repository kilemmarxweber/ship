/** « J'ai ça » : un vendeur répond à une demande, ou corrige son offre. */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { ShopPicker, type ShopPickerShop } from "@/components/profile/ShopPicker";
import { MediaStrip } from "@/components/publish/MediaStrip";
import { FormSheet } from "@/components/shop-users/PartnerForms";
import { FormInput } from "@/components/ui/FormInput";
import { PhoneField } from "@/components/ui/PhoneField";
import { api, ApiError } from "@/src/api";
import { reverseGeo } from "@/src/cities";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { getDeviceCoords } from "@/src/geo";
import { useChanged } from "@/src/nav/back";
import { isValidNational, splitPhone } from "@/src/phone";
import { priceToCents, sanitizePriceInput } from "@/src/product-options";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { WANTED_MARKET_KEY, wantedDetailKey, type WantedListItem, type WantedOffer } from "@/src/wanted";

type MyShop = ShopPickerShop & { isOccasionStall?: boolean };

export function WantedOfferForm({
  open,
  request,
  mine,
  onClose,
}: {
  open: boolean;
  request: WantedListItem;
  /** Offre déjà envoyée : elle est corrigée, jamais doublée. */
  mine?: WantedOffer;
  onClose: () => void;
}) {
  const c = useColors();
  const token = useSession((state) => state.token);
  const queryClient = useQueryClient();
  const needsShop = request.condition === "NEW_SHOP";

  const shopsQuery = useQuery({
    queryKey: ["my-shops", token ?? "guest"],
    enabled: open && needsShop && Boolean(token),
    queryFn: () => api<{ shops?: MyShop[] }>("/api/shops?mine=1"),
  });
  const profile = useQuery({
    queryKey: ["wanted-offer-phone", token ?? "guest"],
    enabled: open && Boolean(token) && !mine?.sellerPhone,
    staleTime: 60_000,
    queryFn: () => api<{ user?: { phone?: string | null } }>("/api/profile"),
  });
  const shops = (shopsQuery.data?.shops ?? []).filter((shop) => !shop.isOccasionStall);

  const [pickedShop, setPickedShop] = useState("");
  const [price, setPrice] = useState(mine ? String(mine.priceCents / 100) : "");
  // Tant que rien n'est saisi : le numéro de l'offre, sinon celui du compte.
  const [typedPhone, setTypedPhone] = useState<string | null>(null);
  const [message, setMessage] = useState(mine?.message ?? "");
  const [images, setImages] = useState<string[]>(mine?.images ?? []);
  const [commune, setCommune] = useState(mine?.sellerCommune ?? "");
  const [quartier, setQuartier] = useState(mine?.sellerQuartier ?? "");
  const [avenue, setAvenue] = useState("");
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);

  const phone = typedPhone ?? mine?.sellerPhone ?? profile.data?.user?.phone?.trim() ?? "";
  const shopId = pickedShop || (shops.find((shop) => shop.id === mine?.shop?.id) ?? shops[0])?.id || "";
  const priceCents = priceToCents(price);
  const dirty = useChanged(
    [price, typedPhone, message, images, commune, quartier, avenue, point, pickedShop],
    String(open),
  );
  const noShop = needsShop && shopsQuery.isSuccess && shops.length === 0;

  async function locate() {
    if (locating) return;
    setLocating(true);
    try {
      const position = await getDeviceCoords();
      setPoint({ lat: position.latitude, lng: position.longitude });
      const place = await reverseGeo(position.latitude, position.longitude).catch(() => null);
      if (place?.commune) setCommune(place.commune);
      if (place?.quartier) setQuartier(place.quartier);
      if (place?.avenue) setAvenue(place.avenue);
      showToast("Position enregistrée", "success");
    } catch {
      showToast("Position indisponible. Écris ta commune à la main.", "error");
    } finally {
      setLocating(false);
    }
  }

  async function send() {
    if (sending) return;
    if (priceCents < 100) {
      showToast("Indique un prix d’au moins 1 $", "error");
      return;
    }
    const parts = splitPhone(phone);
    if (!isValidNational(parts.country, parts.national)) {
      showToast("Vérifie ton numéro de téléphone", "error");
      return;
    }
    if (needsShop && !shopId) {
      showToast("Choisis ta boutique", "error");
      return;
    }
    setSending(true);
    try {
      await api(`/api/wanted/${request.id}/offers`, {
        method: "POST",
        body: JSON.stringify({
          priceCents,
          phone,
          message: message.trim() || null,
          images,
          shopId: needsShop ? shopId : null,
          commune: commune.trim() || null,
          quartier: quartier.trim() || null,
          avenue: avenue.trim() || null,
          lat: point?.lat ?? mine?.sellerLat ?? null,
          lng: point?.lng ?? mine?.sellerLng ?? null,
        }),
      });
      void queryClient.invalidateQueries({ queryKey: wantedDetailKey(request.id) });
      void queryClient.invalidateQueries({ queryKey: WANTED_MARKET_KEY });
      showToast(mine ? "Offre modifiée" : "Offre envoyée", "success");
      onClose();
    } catch (cause) {
      if (cause instanceof ApiError && cause.body.code === "KYC_REQUIRED") {
        showToast(cause.message, "error");
        onClose();
        router.push("/kyc" as Href);
        return;
      }
      showToast(cause instanceof Error ? friendlyError(cause) : "Offre impossible", "error");
    } finally {
      setSending(false);
    }
  }

  if (noShop) {
    return (
      <FormSheet
        open={open}
        title="J’ai ça"
        message="Cette demande concerne un article neuf : il faut une boutique pour y répondre."
        submitLabel="Créer ma boutique"
        onClose={onClose}
        onSubmit={() => {
          onClose();
          router.push("/shops/new" as Href);
        }}
      />
    );
  }

  return (
    <FormSheet
      open={open}
      title={mine ? "Modifier mon offre" : "J’ai ça"}
      message={`${request.title} · budget max ${formatMoney(request.budgetCents, request.currency)}`}
      submitLabel={mine ? "Enregistrer" : "Envoyer l’offre"}
      busy={sending}
      canSubmit={!uploading && priceCents >= 100 && Boolean(phone) && (!needsShop || Boolean(shopId))}
      dirty={dirty}
      onClose={onClose}
      onSubmit={() => void send()}
    >
      {needsShop ? (
        shopsQuery.isError ? (
          <Pressable onPress={() => void shopsQuery.refetch()} accessibilityRole="button">
            <Text style={{ color: c.primary }}>Boutiques indisponibles. Réessayer</Text>
          </Pressable>
        ) : shopsQuery.isPending ? (
          <ActivityIndicator color={c.primary} />
        ) : (
          <ShopPicker shops={shops} value={shopId} onChange={setPickedShop} />
        )
      ) : (
        <Text style={[styles.hint, { color: c.textMuted }]}>
          Pas besoin de boutique pour proposer une occasion.
        </Text>
      )}
      <FormInput
        label={`Ton prix (${request.currency ?? "USD"})`}
        value={price}
        onChangeText={(text: string) => setPrice(sanitizePriceInput(text))}
        placeholder="Ex. 45"
        keyboardType="decimal-pad"
      />
      {priceCents > request.budgetCents ? (
        <Text style={[styles.hint, { color: "#d97706" }]}>Ton prix dépasse le budget du client.</Text>
      ) : null}
      <View style={styles.block}>
        <Text style={[styles.label, { color: c.textMuted }]}>Téléphone de contact</Text>
        <PhoneField value={phone} onChange={setTypedPhone} palette={c} />
        <Text style={[styles.hint, { color: c.textMuted }]}>Seul le client de cette demande le voit.</Text>
      </View>
      <View style={styles.block}>
        <Text style={[styles.label, { color: c.textMuted }]}>Photos de l’article</Text>
        <MediaStrip
          urls={images}
          onChange={setImages}
          max={6}
          kind="images"
          busy={uploading}
          setBusy={setUploading}
          category={request.category}
        />
      </View>
      <FormInput
        label="Message (facultatif)"
        value={message}
        onChangeText={(text: string) => setMessage(text.slice(0, 1000))}
        placeholder="État, délai, précisions…"
        multiline
      />
      <Pressable
        onPress={() => void locate()}
        disabled={locating}
        style={[styles.locate, { borderColor: c.primary }]}
        accessibilityRole="button"
      >
        {locating ? <ActivityIndicator size="small" color={c.primary} /> : null}
        <Text style={{ color: c.primary, fontWeight: "800" }}>
          {point ? "Position enregistrée" : "Utiliser ma position"}
        </Text>
      </Pressable>
      <FormInput label="Commune" value={commune} onChangeText={setCommune} />
      <FormInput label="Quartier (facultatif)" value={quartier} onChangeText={setQuartier} />
      <FormInput label="Avenue (facultatif)" value={avenue} onChangeText={setAvenue} />
    </FormSheet>
  );
}

const styles = StyleSheet.create({
  block: { gap: 6 },
  label: { fontSize: 12, fontWeight: "700" },
  hint: { fontSize: 12, lineHeight: 17 },
  locate: {
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
});
