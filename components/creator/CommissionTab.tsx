import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { MButton, useMaquette } from "@/components/maquette/kit";
import { api, mediaUrl } from "@/src/api";
import { percentLabel } from "@/src/creator";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { coverOf } from "@/src/media";
import { showToast } from "@/src/toast";

const PRESETS = [5, 10, 15, 20];
const SUGGESTED = 10;

export type CommissionProduct = {
  id: string;
  shopId: string;
  title: string;
  priceCents: number;
  currency: string;
  creatorCommissionBps?: number | null;
  images?: string[];
  quantity?: number;
  shop?: { name?: string } | null;
};

/**
 * Écran « Commission des promoteurs » de la maquette : ce que le client qui fait
 * vendre gagne sur un article, et ce que la vente rapporte à chacun.
 */
export function CommissionTab({ product, onChanged }: { product: CommissionProduct; onChanged?: () => void }) {
  const m = useMaquette();
  const queryClient = useQueryClient();
  const current = product.creatorCommissionBps ?? 0;
  const [percent, setPercent] = useState(current ? current / 100 : SUGGESTED);
  const [byLink, setByLink] = useState(true);
  const [busy, setBusy] = useState(false);
  // Taux réel du Business aujourd'hui, pas un chiffre écrit ici.
  const fee = useQuery({
    queryKey: ["shop-fee-rate", product.shopId],
    queryFn: () => api<{ feeBps: number }>(`/api/shops/fee-rate?shopId=${product.shopId}`),
  });

  const bps = Math.round(percent * 100);
  const wanted = byLink ? bps : 0;
  const price = product.priceCents;
  const promo = Math.floor((price * bps) / 10_000);
  const platform = typeof fee.data?.feeBps === "number" ? Math.floor((price * fee.data.feeBps) / 10_000) : null;
  const seller = platform == null ? null : Math.max(0, price - platform - promo);
  const money = (cents: number) => formatMoney(cents, product.currency);
  const clamp = (value: number) => Math.min(50, Math.max(1, value));
  const cover = coverOf(product.images ?? []);

  async function run(task: () => Promise<string>) {
    setBusy(true);
    try {
      showToast(await task(), "success");
      await Promise.all(
        ["product-tools", "commission", "product", "creator-products"].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      );
      onChanged?.();
    } catch (error) {
      showToast(friendlyError(error, "Commission non enregistrée"), "error");
    } finally {
      setBusy(false);
    }
  }

  const save = () =>
    run(async () => {
      await api(`/api/products/${product.id}`, { method: "PATCH", body: JSON.stringify({ creatorCommissionBps: wanted }) });
      return wanted ? `Article ouvert au partage (${percentLabel(wanted)})` : "Partage fermé sur cet article";
    });

  async function saveAll() {
    const sure = await askConfirm({
      title: `Appliquer ${percentLabel(bps)} à tout le Business ?`,
      message: "Tous tes articles actuels prendront cette commission. Les prochains restent à régler.",
      confirmLabel: "Appliquer",
      destructive: false,
    });
    if (!sure) return;
    await run(async () => {
      const result = await api<{ updated: number }>("/api/shops/creator-commission", {
        method: "PUT",
        body: JSON.stringify({ shopId: product.shopId, creatorCommissionBps: bps }),
      });
      return `${result.updated} article(s) mis à jour`;
    });
  }

  const round = (label: string, step: number, name: string) => (
    <Pressable
      onPress={() => setPercent(clamp(percent + step))}
      style={[styles.round, { backgroundColor: m.track }]}
      accessibilityRole="button"
      accessibilityLabel={name}
    >
      <Text style={[styles.roundText, { color: m.text }]}>{label}</Text>
    </Pressable>
  );
  const line = (color: string, label: string, value: number | null) => (
    <View style={styles.line}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.lineLabel, { color: m.text }]}>{label}</Text>
      <Text style={[styles.lineValue, { color: m.text }]}>{value == null ? "…" : money(value)}</Text>
    </View>
  );

  return (
    <View style={styles.wrap}>
      <View style={[styles.product, { backgroundColor: m.surface }]}>
        <View style={[styles.photo, { backgroundColor: m.tile }]}>
          {cover ? (
            <Image source={{ uri: mediaUrl(cover) ?? undefined }} style={styles.fill} contentFit="cover" />
          ) : (
            <Ionicons name="image-outline" size={20} color={m.muted} />
          )}
        </View>
        <View style={styles.grow}>
          <Text style={[styles.name, { color: m.text }]} numberOfLines={2}>
            {product.title}
          </Text>
          <Text style={[styles.meta, { color: m.muted }]} numberOfLines={1}>
            {[product.shop?.name, product.quantity != null ? `${product.quantity} en stock` : null].filter(Boolean).join(" · ")}
          </Text>
        </View>
        <Text style={[styles.price, { color: m.green }]}>{money(price)}</Text>
      </View>

      <View style={styles.block}>
        <Text style={[styles.question, { color: m.muted }]}>Combien gagne le client qui fait vendre ?</Text>
        <View style={[styles.stepper, { borderColor: m.orange, backgroundColor: m.orangeTint }]}>
          {round("−", -1, "Baisser la commission")}
          <Text style={[styles.percent, m.title, { color: m.text }]} accessibilityLiveRegion="polite">
            {percentLabel(bps)}
          </Text>
          {round("+", 1, "Augmenter la commission")}
        </View>
        <View style={styles.presets}>
          {PRESETS.map((value) => {
            const on = percent === value;
            return (
              <Pressable
                key={value}
                onPress={() => setPercent(value)}
                style={[styles.preset, { borderColor: on ? m.orange : m.border, borderWidth: on ? 2 : 1 }]}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
              >
                <Text style={[styles.presetText, { color: m.text }]}>{value} %</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: m.surface, borderColor: m.line }]}>
        <Text style={[styles.heading, { color: m.text }]}>Sur une vente à {money(price)}</Text>
        {seller != null ? (
          <View style={styles.bar}>
            <View style={[styles.barStart, { flex: Math.max(1, seller), backgroundColor: m.green }]} />
            <View style={{ flex: Math.max(1, promo), backgroundColor: m.orange }} />
            <View style={[styles.barEnd, { flex: Math.max(1, platform!), backgroundColor: m.muted }]} />
          </View>
        ) : null}
        {line(m.green, "Tu reçois", seller)}
        {line(m.orange, "Client promoteur", promo)}
        {line(m.muted, `Kuetu Shop${fee.data?.feeBps != null ? ` (${percentLabel(fee.data.feeBps)})` : ""}`, platform)}
      </View>

      <View style={[styles.options, { backgroundColor: m.surface }]}>
        <Pressable
          onPress={() => setByLink((value) => !value)}
          style={[styles.option, { borderBottomColor: m.track, borderBottomWidth: 1 }]}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: byLink }}
        >
          <Text style={[styles.optionText, { color: m.text }]}>Partage par lien</Text>
          <Ionicons name={byLink ? "checkbox" : "square-outline"} size={24} color={byLink ? m.green : m.muted} />
        </Pressable>
        <View style={styles.option}>
          <View style={styles.grow}>
            <Text style={[styles.liveText, { color: m.text }]}>Vente en live avec mon catalogue</Text>
            <Text style={[styles.meta, { color: m.muted }]}>Tu acceptes chaque promoteur et tu fixes sa part. Elle vaut aussi pour ses liens.</Text>
          </View>
        </View>
      </View>

      <View style={styles.footer}>
        <Text style={[styles.hint, { color: m.muted }]}>Tu paies seulement quand la commande est livrée.</Text>
        <MButton
          m={m}
          label={current ? "Enregistrer pour ce produit" : "Activer pour ce produit"}
          onPress={() => void save()}
          busy={busy}
          disabled={wanted === current}
        />
        <MButton m={m} kind="link" label="Appliquer à tout le Business" onPress={() => void saveAll()} disabled={busy || !byLink} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, gap: 14 },
  grow: { flex: 1, minWidth: 0, gap: 3 },
  product: { flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: 14 },
  photo: { width: 52, height: 52, borderRadius: 10, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  fill: { width: "100%", height: "100%" },
  name: { fontSize: 15, fontWeight: "600" },
  meta: { fontSize: 13, lineHeight: 18 },
  price: { fontSize: 18, fontWeight: "700" },
  block: { gap: 10 },
  question: { fontSize: 13, fontWeight: "600" },
  stepper: {
    minHeight: 60,
    borderRadius: 14,
    borderWidth: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
  },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  roundText: { fontSize: 22, textAlign: "center" },
  percent: { flex: 1, textAlign: "center", fontSize: 30 },
  presets: { flexDirection: "row", gap: 8 },
  preset: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  presetText: { alignSelf: "stretch", textAlign: "center", fontSize: 14, fontWeight: "600" },
  card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 12 },
  heading: { fontSize: 14, fontWeight: "600" },
  bar: { flexDirection: "row", gap: 3, height: 10 },
  barStart: { borderTopLeftRadius: 5, borderBottomLeftRadius: 5 },
  barEnd: { borderTopRightRadius: 5, borderBottomRightRadius: 5 },
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  lineLabel: { flex: 1, fontSize: 14 },
  lineValue: { fontSize: 16, fontWeight: "700" },
  options: { borderRadius: 14 },
  option: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 8 },
  optionText: { flex: 1, fontSize: 14, fontWeight: "500" },
  liveText: { fontSize: 14, fontWeight: "500" },
  footer: { gap: 6, marginTop: "auto" },
  hint: { fontSize: 12, lineHeight: 17, textAlign: "center" },
});
