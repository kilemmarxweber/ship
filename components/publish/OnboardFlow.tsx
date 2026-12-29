import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState, type ComponentProps, type ComponentRef, type ReactNode } from "react";
import {
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";

import { LogoPicker } from "@/components/seller/LogoPicker";
import {
  EMPTY_SHOP_LOCATION,
  ShopLocationFields,
  shopLocationPayload,
  type ShopLocationDraft,
} from "@/components/seller/ShopLocationFields";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { api } from "@/src/api";
import { useSellerAge } from "@/src/birth-date";
import { useGuardedClose } from "@/src/nav/back";
import {
    APP_CURRENCIES,
    DEFAULT_FX_CDF,
    type AppCurrency,
} from "@/src/product-options";
import { useSession } from "@/src/session";
import { shopSocialPayload } from "@/src/shop-social";
import { colors, HAIRLINE, type ThemeColors } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { noShopReason, useWorkAccount } from "@/src/work-account";
import { friendlyError } from "@/src/errors";

type Block = "shop" | "place" | "money";

function Section({
  icon,
  title,
  hint,
  right,
  onPress,
  onY,
  children,
}: {
  icon: ComponentProps<typeof Ionicons>["name"];
  title: string;
  hint?: string;
  right?: ReactNode;
  /** Bloc repliable : toucher le titre. */
  onPress?: () => void;
  onY?: (y: number) => void;
  children?: ReactNode;
}) {
  const c = useColors();
  const styles = useMemo(() => makeOnboardStyles(c), [c]);
  const head = (
    <>
      <View style={styles.sectionIcon}>
        <Ionicons name={icon} size={18} color={c.primary} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.sectionTitle} accessibilityRole={onPress ? undefined : "header"}>
          {title}
        </Text>
        {hint ? <Text style={styles.sectionHint}>{hint}</Text> : null}
      </View>
      {right}
    </>
  );
  return (
    <View style={styles.section} onLayout={(e) => onY?.(e.nativeEvent.layout.y)}>
      {onPress ? (
        <Pressable onPress={onPress} style={styles.sectionHead} accessibilityRole="button">
          {head}
        </Pressable>
      ) : (
        <View style={styles.sectionHead}>{head}</View>
      )}
      {children}
    </View>
  );
}

export function OnboardFlow({
  onBack,
  onCreated,
}: {
  onBack: () => void;
  onCreated: () => void;
}) {
  const c = useColors();
  const styles = useMemo(() => makeOnboardStyles(c), [c]);
  const queryClient = useQueryClient();
  const token = useSession((state) => state.token);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [logo, setLogo] = useState<string | null>(null);
  const [currency, setCurrency] = useState<AppCurrency>("USD");
  const [fx, setFx] = useState(String(DEFAULT_FX_CDF));
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [location, setLocation] = useState<ShopLocationDraft>(EMPTY_SHOP_LOCATION);
  const [submitted, setSubmitted] = useState(false);
  const [socialsOpen, setSocialsOpen] = useState(false);
  const leave = useGuardedClose(onBack, { dirty: Boolean(name.trim() || description.trim() || logo), busy });
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const tops = useRef<Record<Block, number>>({ shop: 0, place: 0, money: 0 });
  const [tiktok, setTiktok] = useState("");
  const [facebook, setFacebook] = useState("");
  const [instagram, setInstagram] = useState("");
  const [x, setX] = useState("");
  const sellerAge = useSellerAge();
  const { work } = useWorkAccount();
  const noShop = noShopReason(work);
  const closedShop = noShop ? null : (work?.closedShopMessage ?? null);

  const nameMissing = name.trim().length < 2;

  async function submit() {
    setSubmitted(true);
    // Premier bloc incomplet : on y amène, le message est sous le champ.
    const missing: Block | null = nameMissing ? "shop" : !location.cityId ? "place" : !confirmed ? "money" : null;
    if (missing) {
      scroll.current?.scrollTo({ y: Math.max(0, tops.current[missing] - 8), animated: true });
      return;
    }
    setBusy(true);
    try {
      await api("/api/seller/onboard", {
        method: "POST",
        body: JSON.stringify({
          shopName: name.trim(),
          description: description.trim() || undefined,
          logoUrl: logo || undefined,
          currency,
          fxCdfPerUsd: Number.parseInt(fx, 10) || DEFAULT_FX_CDF,
          fxConfirmed: true,
          ...shopLocationPayload(location),
          ...shopSocialPayload({ tiktok, facebook, instagram, x }),
        }),
      });
      await queryClient.invalidateQueries({
        queryKey: ["my-shops", token ?? "guest"],
      });
      await queryClient.refetchQueries({
        queryKey: ["my-shops", token ?? "guest"],
      });
      showToast("Boutique créée", "success");
      onCreated();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Boutique impossible",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  // Livreur, partenaire ou boutique fermée : le serveur refuse la boutique.
  if (noShop || closedShop) {
    return (
      <ScrollView contentContainerStyle={styles.wrap}>
        <IconBackButton color={c.text} onPress={onBack} />
        <Text style={styles.title}>Devenir Business</Text>
        <View style={styles.ageCard}>
          <Ionicons name={noShop ? "bicycle" : "lock-closed"} size={28} color={c.primary} />
          <Text style={styles.ageTitle}>{noShop ? "Pas de boutique avec ce compte" : "Boutique fermée"}</Text>
          <Text style={[styles.lead, styles.ageText]}>{noShop ?? closedShop}</Text>
        </View>
        <Pressable style={styles.ctaPress} onPress={onBack}>
          <View style={[styles.cta, { backgroundColor: c.primary }]}>
            <Text style={styles.ctaText}>Retour</Text>
          </View>
        </Pressable>
      </ScrollView>
    );
  }

  // Compte mineur (sous la majorité du pays, jamais moins de 18 ans) : pas
  // de formulaire, le serveur refuserait la boutique. Le compte reste actif.
  if (sellerAge.underage) {
    return (
      <ScrollView contentContainerStyle={styles.wrap}>
        <IconBackButton color={c.text} onPress={onBack} />
        <Text style={styles.title}>Devenir Business</Text>
        <View style={styles.ageCard}>
          <Ionicons name="storefront-outline" size={28} color={c.primary} />
          <Text style={styles.ageTitle}>
            Boutique réservée aux {sellerAge.minAge} ans et plus
          </Text>
          <Text style={[styles.lead, styles.ageText]}>
            Il faut avoir {sellerAge.minAge} ans dans ton pays pour vendre sur
            Kwetu Shop. Ton compte reste actif : tu peux acheter, suivre des
            boutiques et commander.
          </Text>
        </View>
        <Pressable style={styles.ctaPress} onPress={onBack}>
          <View style={[styles.cta, { backgroundColor: c.primary }]}>
            <Text style={styles.ctaText}>Retour</Text>
          </View>
        </Pressable>
      </ScrollView>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={styles.wrap}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <IconBackButton color={c.text} onPress={leave} />
        <Text style={styles.title}>Créer mon Business</Text>
        <Text style={styles.lead}>
          Le nom, le pays et la ville suffisent pour commencer. Tu pourras compléter le reste plus tard.
        </Text>

        <Section
          icon="storefront-outline"
          title="Ton business"
          right={<LogoPicker url={logo} onChange={setLogo} onBusy={setMediaBusy} disabled={busy} />}
          onY={(y) => (tops.current.shop = y)}
        >
          <View style={styles.cell}>
            <Text style={styles.label}>
              Nom business<Text style={styles.star}> *</Text>
            </Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Ex. Maison Amina"
              placeholderTextColor={c.textMuted}
              maxLength={80}
              style={[styles.input, submitted && nameMissing && styles.inputError]}
              accessibilityLabel="Nom business"
            />
            {submitted && nameMissing ? (
              <Text style={styles.error}>Donne un nom d’au moins 2 lettres</Text>
            ) : null}
          </View>
          <View style={styles.cell}>
            <Text style={styles.label}>
              Description<Text style={styles.optional}> (facultatif)</Text>
            </Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Ce que tu vends, en une phrase"
              placeholderTextColor={c.textMuted}
              maxLength={500}
              style={[styles.input, styles.area]}
              multiline
            />
          </View>
        </Section>

        <Section
          icon="location-outline"
          title="Où est-il ?"
          hint="La ville décide des livraisons possibles."
          onY={(y) => (tops.current.place = y)}
        >
          <ShopLocationFields value={location} onChange={setLocation} showErrors={submitted} />
        </Section>

        <Section
          icon="cash-outline"
          title="Monnaie et taux"
          hint="Tes prix s’affichent dans cette monnaie."
          onY={(y) => (tops.current.money = y)}
        >
          <View style={styles.row}>
            {APP_CURRENCIES.map((item) => (
              <Pressable
                key={item}
                onPress={() => setCurrency(item)}
                style={[styles.chip, currency === item && styles.chipOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: currency === item }}
              >
                <Text style={[styles.chipText, currency === item && styles.chipTextOn]}>{item}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.cell}>
            <Text style={styles.label}>Taux du jour : 1 $US en CDF</Text>
            <TextInput
              value={fx}
              onChangeText={setFx}
              keyboardType="number-pad"
              maxLength={6}
              style={styles.input}
              accessibilityLabel="Taux du jour, CDF pour 1 dollar"
            />
          </View>
          <Pressable
            onPress={() => setConfirmed((value) => !value)}
            style={styles.check}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: confirmed }}
          >
            <Ionicons
              name={confirmed ? "checkbox" : "square-outline"}
              size={22}
              color={confirmed ? c.primary : c.textMuted}
            />
            <Text style={styles.checkText}>Je valide le taux du jour</Text>
          </Pressable>
          {submitted && !confirmed ? (
            <Text style={styles.error}>Coche la case pour valider le taux</Text>
          ) : null}
        </Section>

        <Section
          icon="share-social-outline"
          title="Réseaux sociaux"
          hint="Facultatif : TikTok, Instagram, Facebook, X"
          onPress={() => setSocialsOpen((open) => !open)}
          right={<Ionicons name={socialsOpen ? "chevron-up" : "chevron-down"} size={20} color={c.textMuted} />}
        >
          {socialsOpen ? (
            <>
              <TextInput
                value={tiktok}
                onChangeText={setTiktok}
                placeholder="TikTok — @compte ou lien"
                placeholderTextColor={c.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
              />
              <TextInput
                value={instagram}
                onChangeText={setInstagram}
                placeholder="Instagram — @compte ou lien"
                placeholderTextColor={c.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
              />
              <TextInput
                value={facebook}
                onChangeText={setFacebook}
                placeholder="Facebook — page ou lien"
                placeholderTextColor={c.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
              />
              <TextInput
                value={x}
                onChangeText={setX}
                placeholder="X — @compte ou lien"
                placeholderTextColor={c.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
              />
            </>
          ) : null}
        </Section>
      </ScrollView>

      <Pressable
        style={[styles.ctaPress, (busy || mediaBusy) && { opacity: 0.7 }]}
        disabled={busy || mediaBusy}
        onPress={() => void submit()}
        accessibilityRole="button"
      >
        <View style={[styles.cta, { backgroundColor: c.primary }]}>
          <Text style={styles.ctaText}>{busy ? "Création…" : "Créer mon Business"}</Text>
        </View>
      </Pressable>
    </View>
  );
}

function makeOnboardStyles(c: ThemeColors = colors) {
  return StyleSheet.create({
    wrap: { gap: 14, paddingBottom: 24 },
    title: { color: c.text, fontSize: 26, fontWeight: "800" },
    lead: { color: c.textMuted, lineHeight: 20, marginBottom: 6 },
    section: {
      gap: 14,
      padding: 16,
      borderRadius: 18,
      backgroundColor: c.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: HAIRLINE,
    },
    sectionHead: { flexDirection: "row", alignItems: "center", gap: 12 },
    sectionIcon: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "rgba(127,127,140,0.14)",
    },
    sectionTitle: { color: c.text, fontSize: 16, fontWeight: "800" },
    sectionHint: { color: c.textMuted, fontSize: 12, lineHeight: 17 },
    cell: { gap: 6 },
    label: { color: c.text, fontWeight: "700", fontSize: 13 },
    optional: { color: c.textMuted, fontWeight: "400" },
    star: { color: "#FF453A" },
    error: { color: "#FF453A", fontSize: 12 },
    input: {
      minHeight: 48,
      backgroundColor: "rgba(127,127,140,0.12)",
      borderRadius: 12,
      color: c.text,
      fontSize: 15,
      paddingHorizontal: 12,
      paddingVertical: 12,
      borderWidth: 1,
      borderColor: "transparent",
    },
    inputError: { borderColor: "#FF453A" },
    area: { minHeight: 88, textAlignVertical: "top" },
    row: { flexDirection: "row", gap: 8 },
    chip: {
      flex: 1,
      minHeight: 46,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "rgba(127,127,140,0.12)",
    },
    chipOn: { backgroundColor: c.primary },
    chipText: { color: c.text, fontWeight: "800" },
    chipTextOn: { color: c.primaryForeground },
    check: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
    checkText: { color: c.text, fontWeight: "600" },
    ctaPress: { width: "100%", paddingTop: 10 },
    cta: {
      width: "100%",
      borderRadius: 16,
      paddingVertical: 14,
      alignItems: "center",
    },
    ctaText: { color: c.primaryForeground, fontWeight: "800" },
    ageCard: {
      alignItems: "center",
      gap: 8,
      backgroundColor: c.card,
      borderRadius: 18,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: HAIRLINE,
      padding: 20,
      marginTop: 6,
    },
    ageTitle: {
      color: c.text,
      fontSize: 17,
      fontWeight: "800",
      textAlign: "center",
    },
    ageText: { textAlign: "center", marginBottom: 0 },
  });
}
