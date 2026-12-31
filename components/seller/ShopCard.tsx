import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { businessSummary, ShopBusinessEditor } from "@/components/business/ShopBusinessEditor";
import { LogoPicker } from "@/components/seller/LogoPicker";
import { ShopIdentityEditor, type ShopIdentity } from "@/components/seller/ShopIdentityEditor";
import { ShopLocationEditor, type ShopLocation } from "@/components/seller/ShopLocationEditor";
import { ShopRateEditor } from "@/components/seller/ShopRateEditor";
import { ShopSocialEditor, socialSummary } from "@/components/seller/ShopSocialEditor";
import { Drawer } from "@/components/ui/Drawer";
import { api, mediaUrl } from "@/src/api";
import { STATUS_LOOK, type ShopBusiness } from "@/src/business";
import { useCities } from "@/src/cities";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import { DEFAULT_FX_CDF } from "@/src/product-options";
import { isTeamShop, ROLE_HINTS, ROLE_LABELS, shopCan, type ShopRole, type ShopTeamAccess } from "@/src/shop-roles";
import type { ShopSocialLinks } from "@/src/shop-social";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

export type Shop = ShopIdentity &
  ShopLocation &
  ShopSocialLinks &
  ShopBusiness &
  ShopTeamAccess & {
    id: string;
    currency?: string;
    fxCdfPerUsd?: number;
    isActive?: boolean;
    /** Sans e-mail quand le compte est équipier de la boutique. */
    owner?: { id: string; name: string; email?: string } | null;
    _count?: { products?: number };
    proUntil?: string | null;
  };

type ViewNode = ComponentRef<typeof View>;
type Section = "identity" | "business" | "place" | "rate" | "social";

export function isShopPro(shop: Shop) {
  return shop.proUntil != null && new Date(shop.proUntil) > new Date();
}

/**
 * Une boutique de la liste : une ligne courte ; ouverte, ses raccourcis et son
 * formulaire rangé en tiroirs (un seul ouvert à la fois).
 */
export function ShopCard({
  shop,
  open,
  showOwner,
  proBusy,
  onToggle,
  onReveal,
  onSaved,
  onPro,
}: {
  shop: Shop;
  open: boolean;
  /** Owner plateforme : la liste mélange les boutiques de plusieurs vendeurs. */
  showOwner: boolean;
  proBusy: boolean;
  onToggle: () => void;
  /** Ramène cet élément à l'écran si l'ouverture l'a fait sortir. */
  onReveal: (node: ViewNode | null, opened: boolean) => void;
  onSaved: () => Promise<void>;
  onPro: () => void;
}) {
  const c = useColors();
  const { data: places } = useCities();
  const [section, setSection] = useState<{ key: Section; open: boolean } | null>(null);
  const row = useRef<ViewNode>(null);
  const identityHead = useRef<ViewNode>(null);
  const businessHead = useRef<ViewNode>(null);
  const placeHead = useRef<ViewNode>(null);
  const rateHead = useRef<ViewNode>(null);
  const socialHead = useRef<ViewNode>(null);

  useEffect(() => {
    if (open) onReveal(row.current, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seulement à l'ouverture
  }, [open]);
  useEffect(() => {
    if (!section) return;
    const heads = { identity: identityHead, business: businessHead, place: placeHead, rate: rateHead, social: socialHead };
    onReveal(heads[section.key].current, section.open);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seulement quand un tiroir bouge
  }, [section]);

  const logo = mediaUrl(shop.logoUrl);
  const products = shop._count?.products ?? 0;
  const city = places?.cities.find((item) => item.id === shop.cityId)?.name ?? "";
  const address = [shop.address, shop.quartier, shop.commune, city].filter(Boolean).join(", ");
  const pro = isShopPro(shop);
  /** Réglages, argent, ShopPro : propriétaire (ou équipe Kuetu Shop) seulement. */
  const owns = shopCan(shop, "owner");
  const role = isTeamShop(shop) ? (shop.myRole as ShopRole) : null;
  const [leaving, setLeaving] = useState(false);

  const drawer = (key: Section) => ({
    open: section?.key === key && section.open,
    onToggle: () => setSection({ key, open: !(section?.key === key && section.open) }),
  });
  const savedIn = (key: Section) => async () => {
    await onSaved();
    setSection({ key, open: false });
  };

  /** Le logo s'enregistre dès qu'il est choisi, sans passer par le formulaire. */
  async function saveLogo(next: string | null) {
    await api(`/api/shops/${encodeURIComponent(shop.slug)}`, {
      method: "PATCH",
      body: JSON.stringify({ logoUrl: next }),
    });
    showToast(next ? "Logo mis à jour" : "Logo retiré", "success");
    await onSaved();
  }

  async function leave() {
    const sure = await askConfirm({
      title: "Quitter l’équipe ?",
      message: `Tu n’auras plus accès à ${shop.name}. Il faudra une nouvelle invitation pour revenir.`,
      confirmLabel: "Quitter",
      destructive: true,
    });
    if (!sure) return;
    setLeaving(true);
    try {
      await api(`/api/shops/${encodeURIComponent(shop.slug)}/team/me`, { method: "DELETE" });
      showToast(`Tu as quitté l’équipe de ${shop.name}`, "success");
      await onSaved();
    } catch (cause) {
      showToast(friendlyError(cause, "Impossible de quitter l’équipe"), "error");
    } finally {
      setLeaving(false);
    }
  }

  // Équipier : seulement ce que son rôle permet.
  const shortcuts = (
    [
      { label: "Entrer", icon: "storefront-outline", href: `/boutique?shop=${shop.slug}`, show: true },
      {
        label: "Produits",
        icon: "cube-outline",
        href: `/seller/products?shopId=${shop.id}`,
        show: shopCan(shop, "catalog.read"),
      },
      { label: "Publier", icon: "add", href: `/publish?mode=sell&shopId=${shop.id}`, show: shopCan(shop, "catalog.write") },
    ] as const
  ).filter((item) => item.show);

  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: open ? c.primary : HAIRLINE }]}>
      <Pressable
        ref={row}
        onPress={onToggle}
        style={styles.row}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Gérer ${shop.name}`}
      >
        {logo ? (
          <Image source={{ uri: logo }} style={styles.logo} contentFit="cover" />
        ) : (
          <View style={[styles.logo, styles.initial, { backgroundColor: c.primary }]}>
            <Text style={{ color: c.primaryForeground, fontWeight: "800" }}>
              {shop.name.slice(0, 1).toUpperCase()}
            </Text>
          </View>
        )}
        <View style={styles.texts}>
          <Text style={[styles.name, { color: c.text }]} numberOfLines={open ? undefined : 1}>
            {shop.name}
          </Text>
          <Text style={[styles.sub, { color: c.textMuted }]} numberOfLines={1}>
            {[
              shop.typeDisabled
                ? "Type désactivé"
                : shop.businessStatus && shop.businessStatus !== "ACTIVE"
                ? STATUS_LOOK[shop.businessStatus].label
                : shop.isActive === false
                  ? "Hors ligne"
                  : "",
              role ? ROLE_LABELS[role] : "",
              `${products} produit${products > 1 ? "s" : ""}`,
              pro ? "ShopPro" : "",
              showOwner ? shop.owner?.name : city,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </View>
        {shop.cityId ? null : (
          <Ionicons name="alert-circle" size={18} color="#f5a524" accessibilityLabel="Ville à indiquer" />
        )}
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={20} color={c.textMuted} />
      </Pressable>

      {open ? (
        <>
          <View style={styles.actions}>
            {shortcuts.map((item) => (
              <Pressable
                key={item.label}
                onPress={() => router.push(item.href as Href)}
                style={styles.action}
                accessibilityRole="button"
              >
                <Ionicons name={item.icon} size={16} color={c.text} />
                <Text style={[styles.actionText, { color: c.text }]}>{item.label}</Text>
              </Pressable>
            ))}
          </View>

          {role ? (
            <View style={[styles.pro, styles.top]}>
              <Ionicons name="id-card-outline" size={20} color={c.primary} />
              <View style={styles.texts}>
                <Text style={[styles.proTitle, { color: c.text }]}>Ton rôle : {ROLE_LABELS[role]}</Text>
                <Text style={[styles.sub, { color: c.textMuted }]}>
                  {ROLE_HINTS[role]}
                  {shop.owner?.name ? ` Boutique de ${shop.owner.name}.` : ""}
                </Text>
              </View>
              <Pressable onPress={() => void leave()} disabled={leaving} accessibilityRole="button" hitSlop={8}>
                <Text style={[styles.proAction, { color: "#FF453A" }]}>{leaving ? "…" : "Quitter"}</Text>
              </Pressable>
            </View>
          ) : null}

          {shopCan(shop, "team.manage") ? (
            <Pressable
              onPress={() => router.push(`/shops/team?shopId=${shop.id}` as Href)}
              style={styles.pro}
              accessibilityRole="button"
            >
              <Ionicons name="people-outline" size={20} color={c.primary} />
              <View style={styles.texts}>
                <Text style={[styles.proTitle, { color: c.text }]}>Équipe</Text>
                <Text style={[styles.sub, { color: c.textMuted }]}>Invite des personnes et choisis leur rôle</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
            </Pressable>
          ) : null}

          {shopCan(shop, "promo.manage") ? (
            <Pressable
              onPress={() => router.push(`/shops/promoters?shopId=${shop.id}` as Href)}
              style={styles.pro}
              accessibilityRole="button"
            >
              <Ionicons name="megaphone-outline" size={20} color={c.primary} />
              <View style={styles.texts}>
                <Text style={[styles.proTitle, { color: c.text }]}>Promoteurs en live</Text>
                <Text style={[styles.sub, { color: c.textMuted }]}>
                  Accepte ou refuse ceux qui veulent présenter tes produits
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
            </Pressable>
          ) : null}

          {owns ? (
            <>
            <Drawer
              icon="storefront-outline"
              title="Ton business"
              hint={[shop.contactPhone, shop.contactEmail].filter(Boolean).join(" · ") || "Aucun contact indiqué"}
              right={<LogoPicker url={shop.logoUrl ?? null} onChange={saveLogo} />}
              headRef={identityHead}
              {...drawer("identity")}
            >
              <ShopIdentityEditor
                key={JSON.stringify([shop.name, shop.contactPhone, shop.contactEmail])}
                shop={shop}
                onSaved={savedIn("identity")}
              />
            </Drawer>
            <Drawer
              icon="briefcase-outline"
              title="Type et vitrine"
              hint={businessSummary(shop)}
              headRef={businessHead}
              {...drawer("business")}
            >
              <ShopBusinessEditor
                key={JSON.stringify([shop.businessType?.id, shop.businessInfo, shop.mainCategories, shop.coverUrl])}
                shop={shop}
                onSaved={savedIn("business")}
              />
            </Drawer>
            <Drawer
              icon="location-outline"
              title="Localisation"
              hint={shop.cityId ? address || "Ville indiquée" : "Ville à indiquer : livraison impossible"}
              warning={!shop.cityId}
              headRef={placeHead}
              {...drawer("place")}
            >
              <ShopLocationEditor
                key={JSON.stringify([shop.cityId, shop.commune, shop.quartier, shop.address])}
                shop={shop}
                onSaved={savedIn("place")}
              />
            </Drawer>
            <Drawer
              icon="cash-outline"
              title="Taux du jour"
              hint={`1 $US = ${(shop.fxCdfPerUsd ?? DEFAULT_FX_CDF).toLocaleString("fr-FR")} CDF · prix en ${shop.currency ?? "USD"}`}
              headRef={rateHead}
              {...drawer("rate")}
            >
              <ShopRateEditor key={shop.fxCdfPerUsd} shop={shop} onSaved={savedIn("rate")} />
            </Drawer>
            <Drawer
              icon="share-social-outline"
              title="Réseaux sociaux"
              hint={socialSummary(shop)}
              headRef={socialHead}
              {...drawer("social")}
            >
              <ShopSocialEditor
                key={JSON.stringify([shop.tiktokUrl, shop.instagramUrl, shop.facebookUrl, shop.xUrl])}
                shop={shop}
                onSaved={savedIn("social")}
              />
            </Drawer>

            <Pressable
              onPress={onPro}
              disabled={proBusy}
              style={[styles.pro, proBusy && { opacity: 0.6 }]}
              accessibilityRole="button"
              accessibilityState={{ busy: proBusy }}
            >
              <Ionicons name="star-outline" size={20} color={c.primary} />
              <View style={styles.texts}>
                <Text style={[styles.proTitle, { color: c.text }]}>ShopPro</Text>
                <Text style={[styles.sub, { color: c.textMuted }]}>
                  {pro
                    ? `Actif jusqu’au ${new Date(shop.proUntil as string).toLocaleDateString("fr-FR")}`
                    : "10 $US par mois"}
                </Text>
              </View>
              <Text style={[styles.proAction, { color: c.text }]}>
                {proBusy ? "…" : pro ? "Prolonger" : "Activer"}
              </Text>
            </Pressable>
            </>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 62,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  logo: { width: 42, height: 42, borderRadius: 12 },
  initial: { alignItems: "center", justifyContent: "center" },
  texts: { flex: 1, minWidth: 0, gap: 1 },
  name: { fontSize: 15, fontWeight: "800" },
  sub: { fontSize: 12, lineHeight: 17 },
  actions: { flexDirection: "row", gap: 8, paddingHorizontal: 14, paddingBottom: 14 },
  action: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: "rgba(127,127,140,0.14)",
  },
  actionText: { fontSize: 13, fontWeight: "700" },
  pro: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: HAIRLINE,
  },
  proTitle: { fontSize: 14, fontWeight: "700" },
  top: { alignItems: "flex-start" },
  proAction: { fontSize: 13, fontWeight: "800" },
});
