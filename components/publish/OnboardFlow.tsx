import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { BusinessFieldsForm } from "@/components/business/BusinessFieldsForm";
import { BusinessTypePicker } from "@/components/business/BusinessTypePicker";
import { CoverPicker } from "@/components/business/CoverPicker";
import {
  DEFAULT_HOURS,
  HoursFields,
  hoursError,
  hoursPayload,
  hoursText,
  type HoursDraft,
} from "@/components/business/HoursFields";
import { LogoPicker } from "@/components/seller/LogoPicker";
import {
  EMPTY_SHOP_LOCATION,
  ShopLocationFields,
  shopLocationPayload,
  type ShopLocationDraft,
} from "@/components/seller/ShopLocationFields";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { PhoneField } from "@/components/ui/PhoneField";
import { api, ApiError, mediaUrl } from "@/src/api";
import { useSellerAge } from "@/src/birth-date";
import {
  businessIcon,
  businessInfoErrors,
  infoForType,
  infoText,
  useBusinessTypes,
  type BusinessInfo,
  type BusinessType,
  type ShopBusiness,
} from "@/src/business";
import { useCities } from "@/src/cities";
import { friendlyError } from "@/src/errors";
import { useMe } from "@/src/me";
import { useGuardedClose, usePageBack } from "@/src/nav/back";
import { kvGet, kvSet } from "@/src/offline/db";
import { APP_CURRENCIES, DEFAULT_FX_CDF, type AppCurrency } from "@/src/product-options";
import { useSession } from "@/src/session";
import { shopSocialPayload } from "@/src/shop-social";
import { CATEGORY_GROUPS, categoryLabel, type ThemeColors } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { noShopReason, useWorkAccount } from "@/src/work-account";
import { myShopsQuery } from "@/src/my-shops";

const GLYPHS = Ionicons.glyphMap as Record<string, number>;
const MAIN_CATEGORIES_MAX = 8;

const STEPS = [
  { label: "Type", title: "Quel type d’établissement ?", hint: "Les questions suivantes s’adaptent à ton choix." },
  { label: "Identité", title: "Nom et identité", hint: "Le nom est unique sur Kwetu Shop." },
  { label: "Activité", title: "Ton activité", hint: "Seulement ce qui compte pour ce type d’établissement." },
  { label: "Adresse", title: "Coordonnées et adresse", hint: "La ville décide des livraisons possibles." },
  { label: "Horaires", title: "Horaires d’ouverture", hint: "Montrés aux clients sur leurs commandes." },
  { label: "Visuel", title: "Logo et couverture", hint: "Facultatif : une belle vitrine attire plus de clients." },
  { label: "Vérifier", title: "Vérifier et créer", hint: "Touche une section pour la modifier." },
] as const;
const LAST = STEPS.length - 1;

type Draft = {
  v: 1;
  step: number;
  typeId: string | null;
  name: string;
  description: string;
  currency: AppCurrency;
  fx: string;
  /** Jour où le taux a été validé : un taux d'hier se revalide. */
  fxConfirmedOn: string | null;
  info: BusinessInfo;
  categories: string[];
  /** Catégories déjà touchées : un autre type ne les remplace plus. */
  categoriesTouched: boolean;
  location: ShopLocationDraft;
  contactPhone: string;
  contactEmail: string;
  socials: { tiktok: string; facebook: string; instagram: string; x: string };
  hours: HoursDraft;
  logo: string | null;
  cover: string | null;
};

const EMPTY_DRAFT: Draft = {
  v: 1,
  step: 0,
  typeId: null,
  name: "",
  description: "",
  currency: "USD",
  fx: String(DEFAULT_FX_CDF),
  fxConfirmedOn: null,
  info: {},
  categories: [],
  categoriesTouched: false,
  location: EMPTY_SHOP_LOCATION,
  contactPhone: "",
  contactEmail: "",
  socials: { tiktok: "", facebook: "", instagram: "", x: "" },
  hours: DEFAULT_HOURS,
  logo: null,
  cover: null,
};

const today = () => new Date().toISOString().slice(0, 10);

function loadDraft(key: string): Draft | null {
  try {
    const raw = kvGet(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Draft>;
    if (parsed?.v !== 1) return null;
    return {
      ...EMPTY_DRAFT,
      ...parsed,
      location: { ...EMPTY_SHOP_LOCATION, ...parsed.location },
      socials: { ...EMPTY_DRAFT.socials, ...parsed.socials },
      hours: { ...DEFAULT_HOURS, ...parsed.hours },
      step: Math.min(Math.max(0, Number(parsed.step) || 0), LAST),
    };
  } catch {
    return null;
  }
}

function draftIsEmpty(draft: Draft) {
  return !draft.typeId && !draft.name.trim() && !draft.description.trim() && !draft.logo && !draft.cover;
}

type MyShops = { shops?: ShopBusiness[]; pendingShops?: ShopBusiness[] };

/**
 * « Devenir Business » : 7 étapes, du type d'établissement à la vérification.
 * Le brouillon est gardé sur le téléphone à chaque saisie. Un type vérifié
 * (pharmacie…) crée un Business fermé, ouvert après validation de l'équipe.
 */
export function OnboardFlow({ onBack, onCreated }: { onBack: () => void; onCreated: () => void }) {
  const c = useColors();
  const styles = useMemo(() => makeStyles(c), [c]);
  const sellerAge = useSellerAge();
  const { work } = useWorkAccount();
  const me = useMe();
  const noShop = noShopReason(work);
  const closedShop = noShop ? null : (work?.closedShopMessage ?? null);

  // Livreur, partenaire ou boutique fermée : le serveur refuse la boutique.
  if (noShop || closedShop || sellerAge.underage) {
    const title = noShop ? "Pas de Business avec ce compte" : closedShop ? "Business fermé" : `Business réservé aux ${sellerAge.minAge} ans et plus`;
    const text =
      noShop ??
      closedShop ??
      `Il faut avoir ${sellerAge.minAge} ans dans ton pays pour vendre sur Kwetu Shop. Ton compte reste actif : tu peux acheter, suivre des Business et commander.`;
    return (
      <ScrollView contentContainerStyle={styles.wrap}>
        <IconBackButton color={c.text} onPress={onBack} />
        <Text style={styles.title}>Devenir Business</Text>
        <View style={styles.blocked}>
          <Ionicons name={noShop ? "bicycle" : closedShop ? "lock-closed" : "storefront-outline"} size={28} color={c.primary} />
          <Text style={styles.blockedTitle}>{title}</Text>
          <Text style={styles.blockedText}>{text}</Text>
        </View>
        <Pressable style={styles.ctaPress} onPress={onBack} accessibilityRole="button">
          <View style={[styles.cta, { backgroundColor: c.primary }]}>
            <Text style={styles.ctaText}>Retour</Text>
          </View>
        </Pressable>
      </ScrollView>
    );
  }

  if (me.isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={c.primary} />
      </View>
    );
  }
  // Un brouillon par compte : un autre compte sur ce téléphone ne le voit pas.
  const draftKey = `business-draft:v1:${me.data?.id ?? "device"}`;
  return <BusinessWizard key={draftKey} draftKey={draftKey} onBack={onBack} onCreated={onCreated} />;
}

function BusinessWizard({
  draftKey,
  onBack,
  onCreated,
}: {
  draftKey: string;
  onBack: () => void;
  onCreated: () => void;
}) {
  const c = useColors();
  const styles = useMemo(() => makeStyles(c), [c]);
  const queryClient = useQueryClient();
  const token = useSession((state) => state.token);
  const typesQ = useBusinessTypes();
  const types = useMemo(() => typesQ.data ?? [], [typesQ.data]);
  const cities = useCities();
  const myShops = useQuery({
    ...myShopsQuery<MyShops>(token),
    enabled: Boolean(token),
  });

  const [restored] = useState(() => loadDraft(draftKey));
  const [draft, setDraft] = useState<Draft>(() => restored ?? EMPTY_DRAFT);
  const [showRestored, setShowRestored] = useState(() => Boolean(restored && !draftIsEmpty(restored)));
  const [tried, setTried] = useState<Record<number, boolean>>({});
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [socialsOpen, setSocialsOpen] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const step = draft.step;

  const update = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));
  const go = (next: number) => {
    update({ step: Math.min(Math.max(0, next), LAST) });
    scroll.current?.scrollTo({ y: 0, animated: false });
  };

  // Brouillon gardé à chaque saisie (un peu après la dernière frappe).
  useEffect(() => {
    if (busy) return;
    const timer = setTimeout(() => kvSet(draftKey, draftIsEmpty(draft) ? "" : JSON.stringify(draft)), 400);
    return () => clearTimeout(timer);
  }, [draft, draftKey, busy]);

  const leave = useGuardedClose(onBack, { busy });
  const back = () => (step > 0 ? go(step - 1) : leave());
  usePageBack(back);

  const type = types.find((item) => item.id === draft.typeId) ?? null;
  const fields = type?.fields ?? [];
  const info = infoForType(fields, draft.info);
  const infoErrors = { ...businessInfoErrors(fields, info), ...serverErrors };
  const fxConfirmed = draft.fxConfirmedOn === today();

  // Nom libre ? Vérifié un instant après la frappe ; la création revérifie.
  const [checkedName, setCheckedName] = useState(draft.name.trim());
  useEffect(() => {
    const timer = setTimeout(() => setCheckedName(draft.name.trim()), 450);
    return () => clearTimeout(timer);
  }, [draft.name]);
  const nameQ = useQuery({
    queryKey: ["shop-name", checkedName.toLowerCase()],
    enabled: checkedName.length >= 2,
    staleTime: 30_000,
    queryFn: () =>
      api<{ available: boolean; message?: string }>(
        `/api/seller/onboard/name?name=${encodeURIComponent(checkedName)}`,
      ),
  });
  const nameCurrent = checkedName === draft.name.trim();
  const nameTaken = nameCurrent && nameQ.data?.available === false ? (nameQ.data.message ?? "Nom déjà pris") : null;

  const recentIds = useMemo(() => {
    const list = [...(myShops.data?.shops ?? []), ...(myShops.data?.pendingShops ?? [])];
    return [...new Set(list.map((shop) => shop.businessType?.id).filter((id): id is string => Boolean(id)))];
  }, [myShops.data]);

  const city = cities.data?.cities.find((item) => item.id === draft.location.cityId) ?? null;

  /** Ce qui bloque une étape (null : on peut continuer). */
  function stepIssue(index: number): string | null {
    switch (index) {
      case 0:
        return type ? null : "Choisis un type d’établissement";
      case 1:
        if (draft.name.trim().length < 2) return "Donne un nom d’au moins 2 lettres";
        if (nameTaken) return nameTaken;
        return fxConfirmed ? null : "Valide le taux du jour";
      case 2:
        return Object.keys(infoErrors).length ? "Complète les champs obligatoires" : null;
      case 3:
        if (!draft.location.cityId) return "Choisis le pays et la ville";
        if (draft.contactEmail.trim() && !/^\S+@\S+\.\S+$/.test(draft.contactEmail.trim())) return "E-mail invalide";
        return null;
      case 4:
        return hoursError(draft.hours);
      default:
        return null;
    }
  }

  function next() {
    const issue = stepIssue(step);
    if (issue) {
      setTried((current) => ({ ...current, [step]: true }));
      showToast(issue, "error");
      return;
    }
    go(step + 1);
  }

  function pickType(picked: BusinessType) {
    setServerErrors({});
    update({
      typeId: picked.id,
      // Catégories proposées par le type, tant que le vendeur n'a pas choisi.
      ...(draft.categoriesTouched ? {} : { categories: picked.defaultCategories.slice(0, MAIN_CATEGORIES_MAX) }),
    });
  }

  function restart() {
    kvSet(draftKey, "");
    setDraft(EMPTY_DRAFT);
    setTried({});
    setServerErrors({});
    setShowRestored(false);
  }

  async function submit() {
    const blocking = [0, 1, 2, 3, 4].find((index) => stepIssue(index));
    if (blocking !== undefined) {
      setTried((current) => ({ ...current, [blocking]: true }));
      showToast(stepIssue(blocking) ?? "Il manque une information", "error");
      go(blocking);
      return;
    }
    setBusy(true);
    try {
      const created = await api<{ pending?: boolean }>("/api/seller/onboard", {
        method: "POST",
        body: JSON.stringify({
          shopName: draft.name.trim(),
          description: draft.description.trim() || undefined,
          logoUrl: draft.logo || undefined,
          coverUrl: draft.cover || undefined,
          currency: draft.currency,
          fxCdfPerUsd: Number.parseInt(draft.fx, 10) || DEFAULT_FX_CDF,
          fxConfirmed: true,
          businessTypeId: draft.typeId,
          businessInfo: info,
          mainCategories: draft.categories,
          contactPhone: draft.contactPhone || undefined,
          contactEmail: draft.contactEmail.trim() || undefined,
          ...shopLocationPayload(draft.location),
          ...shopSocialPayload(draft.socials),
          ...hoursPayload(draft.hours),
        }),
      });
      kvSet(draftKey, "");
      // Formulaire vidé : le brouillon gardé à la prochaine saisie est vide.
      setDraft(EMPTY_DRAFT);
      setShowRestored(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["my-shops"] }, { cancelRefetch: false }),
        queryClient.invalidateQueries({ queryKey: ["seller-shops-page"] }),
        queryClient.invalidateQueries({ queryKey: ["me"] }),
      ]);
      await queryClient.refetchQueries({ queryKey: ["my-shops", token ?? "guest"] });
      showToast(
        created.pending ? "Business envoyé : l’équipe Kwetu Shop vérifie tes documents" : "Business créé",
        "success",
      );
      onCreated();
    } catch (cause) {
      const body = cause instanceof ApiError ? cause.body : {};
      const fieldErrors = body.fieldErrors && typeof body.fieldErrors === "object" ? (body.fieldErrors as Record<string, string>) : null;
      if (fieldErrors) {
        setServerErrors(fieldErrors);
        setTried((current) => ({ ...current, 2: true }));
        go(2);
      } else if (body.code === "SHOP_CITY_REQUIRED") {
        setTried((current) => ({ ...current, 3: true }));
        go(3);
      } else if (cause instanceof Error && /nommée|nom de (boutique|business)/i.test(cause.message)) {
        go(1);
      }
      showToast(cause instanceof Error ? friendlyError(cause) : "Business impossible à créer", "error");
    } finally {
      setBusy(false);
    }
  }

  const reviewRow = (label: string, value: string, missing = false) => (
    <View key={label} style={styles.reviewRow}>
      <Text style={[styles.reviewLabel, { color: c.textMuted }]}>{label}</Text>
      <Text style={[styles.reviewValue, { color: missing ? "#FF453A" : c.text }]}>{value || "—"}</Text>
    </View>
  );
  const reviewCard = (index: number, rows: ReactNode) => {
    const issue = stepIssue(index);
    return (
      <Pressable
        key={index}
        onPress={() => go(index)}
        style={({ pressed }) => [styles.reviewCard, issue && styles.reviewCardBad, pressed && { opacity: 0.85 }]}
        accessibilityRole="button"
        accessibilityLabel={`Modifier : ${STEPS[index].label}`}
      >
        <View style={styles.reviewHead}>
          <Text style={[styles.reviewTitle, { color: c.text }]}>{STEPS[index].label}</Text>
          <Text style={[styles.reviewEdit, { color: c.primary }]}>Modifier</Text>
        </View>
        {rows}
        {issue ? <Text style={styles.error}>{issue}</Text> : null}
      </Pressable>
    );
  };

  let body: ReactNode = null;
  if (step === 0) {
    body = (
      <BusinessTypePicker
        types={types}
        loading={typesQ.isLoading}
        value={draft.typeId}
        recentIds={recentIds}
        onPick={pickType}
      />
    );
    if (typesQ.isError) {
      body = (
        <View style={styles.card}>
          <Text style={[styles.cardText, { color: c.text }]}>Les types d’établissement n’ont pas pu être chargés.</Text>
          <Pressable onPress={() => void typesQ.refetch()} style={styles.retry} accessibilityRole="button">
            <Text style={[styles.retryText, { color: c.primary }]}>Réessayer</Text>
          </Pressable>
        </View>
      );
    }
  } else if (step === 1) {
    const nameError = tried[1] && draft.name.trim().length < 2 ? "Donne un nom d’au moins 2 lettres" : nameTaken;
    body = (
      <View style={styles.card}>
        <View style={styles.cell}>
          <Text style={styles.label}>
            Nom commercial<Text style={styles.star}> *</Text>
          </Text>
          <TextInput
            value={draft.name}
            onChangeText={(name) => update({ name })}
            placeholder="Ex. Maison Amina"
            placeholderTextColor={c.textMuted}
            maxLength={80}
            style={[styles.input, nameError ? styles.inputError : null]}
            accessibilityLabel="Nom commercial"
          />
          {nameError ? (
            <Text style={styles.error}>{nameError}</Text>
          ) : nameCurrent && nameQ.data?.available ? (
            <View style={styles.okRow}>
              <Ionicons name="checkmark-circle" size={15} color="#30D158" />
              <Text style={styles.okText}>Nom disponible</Text>
            </View>
          ) : nameQ.isFetching ? (
            <Text style={styles.hint}>Vérification du nom…</Text>
          ) : null}
        </View>
        <View style={styles.cell}>
          <Text style={styles.label}>
            Description<Text style={styles.optional}> (facultatif)</Text>
          </Text>
          <TextInput
            value={draft.description}
            onChangeText={(description) => update({ description })}
            placeholder="Ce que tu vends, en une phrase"
            placeholderTextColor={c.textMuted}
            maxLength={500}
            style={[styles.input, styles.area]}
            multiline
          />
        </View>
        <View style={styles.cell}>
          <Text style={styles.label}>Monnaie des prix</Text>
          <View style={styles.row}>
            {APP_CURRENCIES.map((item) => {
              const on = draft.currency === item;
              return (
                <Pressable
                  key={item}
                  onPress={() => update({ currency: item })}
                  style={[styles.choice, on && styles.choiceOn]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                >
                  <Text style={[styles.choiceText, on && styles.choiceTextOn]}>{item}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View style={styles.cell}>
          <Text style={styles.label}>Taux du jour : 1 $US en CDF</Text>
          <TextInput
            value={draft.fx}
            onChangeText={(fx) => update({ fx: fx.replace(/\D/g, ""), fxConfirmedOn: null })}
            keyboardType="number-pad"
            maxLength={6}
            style={styles.input}
            accessibilityLabel="Taux du jour, CDF pour 1 dollar"
          />
          <Pressable
            onPress={() => update({ fxConfirmedOn: fxConfirmed ? null : today() })}
            style={styles.check}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: fxConfirmed }}
          >
            <Ionicons name={fxConfirmed ? "checkbox" : "square-outline"} size={22} color={fxConfirmed ? c.primary : c.textMuted} />
            <Text style={styles.checkText}>Je valide le taux du jour</Text>
          </Pressable>
          {tried[1] && !fxConfirmed ? <Text style={styles.error}>Coche la case pour valider le taux</Text> : null}
        </View>
      </View>
    );
  } else if (step === 2) {
    const toggleCategory = (id: string) => {
      const on = draft.categories.includes(id);
      if (!on && draft.categories.length >= MAIN_CATEGORIES_MAX) {
        showToast(`${MAIN_CATEGORIES_MAX} catégories au plus`, "error");
        return;
      }
      update({
        categoriesTouched: true,
        categories: on ? draft.categories.filter((item) => item !== id) : [...draft.categories, id],
      });
    };
    body = (
      <>
        {fields.length ? (
          <View style={styles.card}>
            <BusinessFieldsForm
              fields={fields}
              value={info}
              onChange={(nextInfo) => {
                setServerErrors({});
                // Les réponses d'un autre type restent gardées si l'on revient à lui.
                const kept = { ...draft.info };
                for (const field of fields) delete kept[field.key];
                update({ info: { ...kept, ...nextInfo } });
              }}
              errors={tried[2] ? infoErrors : serverErrors}
            />
          </View>
        ) : null}
        <View style={styles.card}>
          <Text style={styles.label}>
            Catégories d’articles<Text style={styles.optional}> (facultatif, {MAIN_CATEGORIES_MAX} au plus)</Text>
          </Text>
          <Text style={styles.hint}>Les clients te trouvent dans ces rayons de Kwetu Shop.</Text>
          {CATEGORY_GROUPS.map((group) => (
            <View key={group.title} style={styles.cell}>
              <Text style={[styles.groupTitle, { color: c.textMuted }]}>{group.title}</Text>
              <View style={styles.chips}>
                {group.items.map((id) => {
                  const on = draft.categories.includes(id);
                  return (
                    <Pressable
                      key={id}
                      onPress={() => toggleCategory(id)}
                      style={[styles.chip, on && styles.chipOn]}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                    >
                      <Text style={[styles.chipText, on && styles.chipTextOn]}>{categoryLabel(id)}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
        </View>
      </>
    );
  } else if (step === 3) {
    body = (
      <>
        <View style={styles.card}>
          <ShopLocationFields
            value={draft.location}
            onChange={(location) => update({ location })}
            showErrors={Boolean(tried[3])}
            withQuartier
          />
        </View>
        <View style={styles.card}>
          <Text style={styles.label}>
            Téléphone du Business<Text style={styles.optional}> (facultatif)</Text>
          </Text>
          <Text style={styles.hint}>Sinon, les clients voient le numéro de ton compte.</Text>
          <PhoneField value={draft.contactPhone} onChange={(contactPhone) => update({ contactPhone })} palette={c} accentColor={c.primary} />
          <Text style={styles.label}>
            E-mail professionnel<Text style={styles.optional}> (facultatif)</Text>
          </Text>
          <TextInput
            value={draft.contactEmail}
            onChangeText={(contactEmail) => update({ contactEmail })}
            placeholder="contact@monbusiness.com"
            placeholderTextColor={c.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={160}
            style={styles.input}
            accessibilityLabel="E-mail professionnel"
          />
        </View>
        <View style={styles.card}>
          <Pressable
            onPress={() => setSocialsOpen((open) => !open)}
            style={styles.toggleHead}
            accessibilityRole="button"
            accessibilityState={{ expanded: socialsOpen }}
          >
            <View style={styles.toggleBody}>
              <Text style={styles.label}>Réseaux sociaux</Text>
              <Text style={styles.hint}>Facultatif : TikTok, Instagram, Facebook, X</Text>
            </View>
            <Ionicons name={socialsOpen ? "chevron-up" : "chevron-down"} size={20} color={c.textMuted} />
          </Pressable>
          {socialsOpen
            ? (
                [
                  ["tiktok", "TikTok — @compte ou lien"],
                  ["instagram", "Instagram — @compte ou lien"],
                  ["facebook", "Facebook — page ou lien"],
                  ["x", "X — @compte ou lien"],
                ] as const
              ).map(([key, placeholder]) => (
                <TextInput
                  key={key}
                  value={draft.socials[key]}
                  onChangeText={(text) => update({ socials: { ...draft.socials, [key]: text } })}
                  placeholder={placeholder}
                  placeholderTextColor={c.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={styles.input}
                />
              ))
            : null}
        </View>
      </>
    );
  } else if (step === 4) {
    body = (
      <View style={styles.card}>
        <HoursFields value={draft.hours} onChange={(hours) => update({ hours })} showErrors={Boolean(tried[4])} />
        <Text style={styles.hint}>Pauses et horaires différents selon les jours : bientôt.</Text>
      </View>
    );
  } else if (step === 5) {
    body = (
      <>
        <View style={styles.card}>
          <Text style={styles.label}>Image de couverture</Text>
          <CoverPicker url={draft.cover} onChange={(cover) => update({ cover })} onBusy={setMediaBusy} disabled={busy} />
          <View style={styles.logoRow}>
            <LogoPicker url={draft.logo} onChange={(logo) => update({ logo })} onBusy={setMediaBusy} disabled={busy} />
            <View style={styles.toggleBody}>
              <Text style={styles.label}>Logo</Text>
              <Text style={styles.hint}>Carré, il s’affiche en rond.</Text>
            </View>
          </View>
        </View>
        <Text style={[styles.groupTitle, { color: c.textMuted }]}>Aperçu de ta vitrine</Text>
        <View style={styles.preview}>
          <View style={styles.previewCover}>
            {draft.cover ? (
              <Image source={{ uri: mediaUrl(draft.cover) ?? draft.cover }} style={StyleSheet.absoluteFill} contentFit="cover" />
            ) : null}
          </View>
          <View style={styles.previewBody}>
            <View style={styles.previewLogo}>
              {draft.logo ? (
                <Image source={{ uri: mediaUrl(draft.logo) ?? draft.logo }} style={StyleSheet.absoluteFill} contentFit="cover" />
              ) : (
                <Ionicons name={businessIcon(type?.icon, GLYPHS)} size={22} color={c.primary} />
              )}
            </View>
            <Text style={[styles.previewName, { color: c.text }]} numberOfLines={1}>
              {draft.name.trim() || "Nom de ton Business"}
            </Text>
            <Text style={[styles.previewType, { color: c.textMuted }]} numberOfLines={1}>
              {[type?.label, city?.name].filter(Boolean).join(" · ")}
            </Text>
          </View>
        </View>
      </>
    );
  } else {
    body = (
      <>
        {type?.requiresVerification ? (
          <View style={styles.notice}>
            <Ionicons name="shield-checkmark-outline" size={20} color="#0A84FF" />
            <Text style={[styles.noticeText, { color: c.text }]}>
              Un établissement « {type.label} » est vérifié par l’équipe Kwetu Shop avant d’ouvrir. Tu seras
              prévenu dès que tes documents sont validés ; d’ici là, il n’est ni visible ni ouvert aux achats.
            </Text>
          </View>
        ) : null}
        {reviewCard(0, reviewRow("Type", type?.label ?? "", !type))}
        {reviewCard(
          1,
          <>
            {reviewRow("Nom", draft.name.trim(), draft.name.trim().length < 2)}
            {draft.description.trim() ? reviewRow("Description", draft.description.trim()) : null}
            {reviewRow("Monnaie", `${draft.currency} · 1 $US = ${draft.fx || DEFAULT_FX_CDF} CDF`)}
          </>,
        )}
        {reviewCard(
          2,
          <>
            {fields.map((field) => reviewRow(field.label, infoText(field, info[field.key]), Boolean(infoErrors[field.key])))}
            {reviewRow("Catégories", draft.categories.map(categoryLabel).join(", "))}
          </>,
        )}
        {reviewCard(
          3,
          <>
            {reviewRow("Ville", [draft.location.commune.trim(), city?.name].filter(Boolean).join(", "), !draft.location.cityId)}
            {draft.contactPhone ? reviewRow("Téléphone", draft.contactPhone) : null}
            {draft.contactEmail.trim() ? reviewRow("E-mail", draft.contactEmail.trim()) : null}
          </>,
        )}
        {reviewCard(4, reviewRow("Horaires", hoursText(draft.hours)))}
        {reviewCard(
          5,
          <>
            {reviewRow("Logo", draft.logo ? "Ajouté" : "Aucun")}
            {reviewRow("Couverture", draft.cover ? "Ajoutée" : "Aucune")}
          </>,
        )}
      </>
    );
  }

  const issueNow = tried[step] ? stepIssue(step) : null;

  return (
    <View style={styles.flex}>
      <ScrollView
        ref={scroll}
        style={styles.flex}
        contentContainerStyle={styles.wrap}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topRow}>
          <IconBackButton color={c.text} onPress={back} />
          <Text style={[styles.stepCount, { color: c.textMuted }]}>
            Étape {step + 1} sur {STEPS.length}
          </Text>
        </View>
        <View style={styles.progress} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: STEPS.length, now: step + 1 }}>
          {STEPS.map((item, index) => (
            <Pressable
              key={item.label}
              onPress={() => (index < step ? go(index) : undefined)}
              disabled={index >= step}
              style={styles.progressItem}
              accessibilityRole="button"
              accessibilityLabel={`Étape ${index + 1} : ${item.label}`}
            >
              <View style={[styles.bar, { backgroundColor: index <= step ? c.primary : c.cardBorder }]} />
            </Pressable>
          ))}
        </View>
        <Text style={styles.title}>{STEPS[step].title}</Text>
        <Text style={styles.lead}>{STEPS[step].hint}</Text>

        {showRestored ? (
          <View style={styles.restored}>
            <Ionicons name="document-text-outline" size={18} color={c.primary} />
            <Text style={[styles.restoredText, { color: c.text }]}>Brouillon repris là où tu l’avais laissé.</Text>
            <Pressable onPress={restart} hitSlop={8} accessibilityRole="button">
              <Text style={[styles.restoredAction, { color: c.primary }]}>Recommencer</Text>
            </Pressable>
          </View>
        ) : null}

        {step > 0 && type ? (
          <View style={styles.typeChip}>
            <Ionicons name={businessIcon(type.icon, GLYPHS)} size={16} color={c.primary} />
            <Text style={[styles.typeChipText, { color: c.text }]} numberOfLines={1}>
              {type.label}
            </Text>
          </View>
        ) : null}

        {body}
        {issueNow && step !== 2 && step !== 4 ? <Text style={styles.error}>{issueNow}</Text> : null}
      </ScrollView>

      <View style={styles.footer}>
        {step > 0 ? (
          <Pressable
            onPress={back}
            disabled={busy}
            style={[styles.secondary, { borderColor: c.cardBorder }]}
            accessibilityRole="button"
          >
            <Text style={[styles.secondaryText, { color: c.text }]}>Retour</Text>
          </Pressable>
        ) : null}
        <Pressable
          style={[styles.primaryPress, (busy || mediaBusy) && { opacity: 0.7 }]}
          disabled={busy || mediaBusy}
          onPress={() => (step === LAST ? void submit() : next())}
          accessibilityRole="button"
        >
          <View style={[styles.cta, { backgroundColor: c.primary }]}>
            {busy ? <ActivityIndicator color={c.primaryForeground} /> : null}
            <Text style={styles.ctaText}>
              {step === LAST
                ? busy
                  ? "Création…"
                  : type?.requiresVerification
                    ? "Envoyer pour vérification"
                    : "Créer mon Business"
                : "Continuer"}
            </Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    flex: { flex: 1 },
    center: { flex: 1, alignItems: "center", justifyContent: "center" },
    wrap: { gap: 14, paddingBottom: 24 },
    topRow: { flexDirection: "row", alignItems: "center", gap: 12 },
    stepCount: { flex: 1, textAlign: "right", fontSize: 13, fontWeight: "700" },
    progress: { flexDirection: "row", gap: 4 },
    progressItem: { flex: 1, paddingVertical: 4 },
    bar: { height: 5, borderRadius: 3 },
    title: { color: c.text, fontSize: 24, fontWeight: "800", alignSelf: "stretch" },
    lead: { color: c.textMuted, lineHeight: 20, marginTop: -6, alignSelf: "stretch" },
    card: {
      gap: 14,
      padding: 16,
      borderRadius: 18,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.cardBorder,
    },
    cardText: { fontSize: 14, lineHeight: 20 },
    retry: { alignSelf: "flex-start", paddingVertical: 6 },
    retryText: { fontWeight: "800" },
    cell: { gap: 6 },
    label: { color: c.text, fontWeight: "700", fontSize: 13 },
    optional: { color: c.textMuted, fontWeight: "400" },
    star: { color: "#FF453A" },
    hint: { color: c.textMuted, fontSize: 12, lineHeight: 17 },
    error: { color: "#FF453A", fontSize: 12 },
    okRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    okText: { flex: 1, color: "#30D158", fontSize: 12, fontWeight: "700" },
    input: {
      minHeight: 48,
      backgroundColor: c.fieldBg,
      borderRadius: 12,
      color: c.text,
      fontSize: 15,
      paddingHorizontal: 12,
      paddingVertical: 12,
      borderWidth: 1,
      borderColor: c.fieldBorder,
    },
    inputError: { borderColor: "#FF453A" },
    area: { minHeight: 88, textAlignVertical: "top" },
    row: { flexDirection: "row", gap: 8 },
    choice: {
      flex: 1,
      minHeight: 46,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: c.fieldBg,
      borderWidth: 1,
      borderColor: c.fieldBorder,
    },
    choiceOn: { backgroundColor: c.primary, borderColor: c.primary },
    choiceText: { alignSelf: "stretch", textAlign: "center", color: c.text, fontWeight: "800" },
    choiceTextOn: { color: c.primaryForeground },
    check: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
    checkText: { flex: 1, color: c.text, fontWeight: "600" },
    groupTitle: { fontSize: 12, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.4 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: {
      minHeight: 38,
      borderRadius: 19,
      borderWidth: 1,
      borderColor: c.fieldBorder,
      backgroundColor: c.fieldBg,
      paddingHorizontal: 14,
      justifyContent: "center",
    },
    chipOn: { backgroundColor: c.primary, borderColor: c.primary },
    chipText: { color: c.text, fontSize: 13, fontWeight: "700", textAlign: "center" },
    chipTextOn: { color: c.primaryForeground },
    toggleHead: { flexDirection: "row", alignItems: "center", gap: 12 },
    toggleBody: { flex: 1, minWidth: 0, gap: 2 },
    logoRow: { flexDirection: "row", alignItems: "center", gap: 14 },
    preview: {
      borderRadius: 18,
      overflow: "hidden",
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.cardBorder,
    },
    previewCover: { aspectRatio: 16 / 9, backgroundColor: "rgba(255,90,31,0.16)" },
    previewBody: { padding: 14, paddingTop: 0, gap: 2 },
    previewLogo: {
      width: 60,
      height: 60,
      borderRadius: 30,
      marginTop: -30,
      marginBottom: 6,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: c.card,
      borderWidth: 3,
      borderColor: c.card,
    },
    previewName: { alignSelf: "stretch", fontSize: 18, fontWeight: "800" },
    previewType: { alignSelf: "stretch", fontSize: 13 },
    notice: {
      flexDirection: "row",
      gap: 10,
      padding: 14,
      borderRadius: 16,
      backgroundColor: "rgba(10,132,255,0.12)",
      borderWidth: 1,
      borderColor: "rgba(10,132,255,0.35)",
    },
    noticeText: { flex: 1, fontSize: 13, lineHeight: 19 },
    reviewCard: {
      gap: 8,
      padding: 14,
      borderRadius: 16,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.cardBorder,
    },
    reviewCardBad: { borderColor: "#FF453A" },
    reviewHead: { flexDirection: "row", alignItems: "center", gap: 10 },
    reviewTitle: { flex: 1, fontSize: 15, fontWeight: "800" },
    reviewEdit: { fontSize: 13, fontWeight: "800" },
    reviewRow: { flexDirection: "row", gap: 12 },
    reviewLabel: { width: 110, fontSize: 13 },
    reviewValue: { flex: 1, fontSize: 13, fontWeight: "700", textAlign: "right" },
    restored: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      padding: 12,
      borderRadius: 14,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.cardBorder,
    },
    restoredText: { flex: 1, fontSize: 13 },
    restoredAction: { fontSize: 13, fontWeight: "800" },
    typeChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      alignSelf: "flex-start",
      maxWidth: "100%",
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 14,
      backgroundColor: "rgba(255,90,31,0.12)",
    },
    typeChipText: { flexShrink: 1, fontSize: 13, fontWeight: "700" },
    footer: { flexDirection: "row", gap: 10, paddingTop: 10 },
    secondary: { minHeight: 50, borderRadius: 16, borderWidth: 1, paddingHorizontal: 18, justifyContent: "center" },
    secondaryText: { fontWeight: "800", textAlign: "center" },
    primaryPress: { flex: 1 },
    ctaPress: { width: "100%", paddingTop: 10 },
    cta: {
      minHeight: 50,
      flexDirection: "row",
      gap: 8,
      borderRadius: 16,
      paddingVertical: 14,
      alignItems: "center",
      justifyContent: "center",
    },
    ctaText: { color: c.primaryForeground, fontWeight: "800", textAlign: "center" },
    blocked: {
      alignItems: "center",
      gap: 8,
      backgroundColor: c.card,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: c.cardBorder,
      padding: 20,
      marginTop: 6,
    },
    blockedTitle: { alignSelf: "stretch", color: c.text, fontSize: 17, fontWeight: "800", textAlign: "center" },
    blockedText: { alignSelf: "stretch", color: c.textMuted, lineHeight: 20, textAlign: "center" },
  });
}
