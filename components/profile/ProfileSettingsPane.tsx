import { IconBackButton } from "@/components/ui/IconBackButton";
import { Modal } from "@/components/ui/Modal";
import { safeBack } from "@/src/nav";
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router, type Href } from "expo-router";
import {
    useEffect,
    useState,
    type ComponentProps,
    type ReactNode,
} from "react";
import {
    ActivityIndicator,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ContactProofField } from "@/components/auth/ContactProofField";
import { EmailClaimSheet } from "@/components/auth/EmailClaimSheet";
import { AppearanceSettings } from "@/components/profile/AppearanceSettings";
import { CisConsentSettings } from "@/components/profile/CisConsentSettings";
import { EventTicketSettings } from "@/components/profile/EventTicketSettings";
import { FlashPubSettings } from "@/components/profile/FlashPubSettings";
import { ShopHoursSettings } from "@/components/profile/ShopHoursSettings";
import { MediaStrip } from "@/components/publish/MediaStrip";
import { PhoneField } from "@/components/ui/PhoneField";
import { api, mediaUrl } from "@/src/api";
import {
  ageFromIso,
  birthDateIso,
  birthDateLabel,
  formatBirthDateInput,
} from "@/src/birth-date";
import { useContactProof } from "@/src/contact-proof";
import { formatMoney } from "@/src/format";
import { badgeKey, badgeLabel, type GrowthBadge } from "@/src/growth";
import { useT } from "@/src/i18n";
import { useMe } from "@/src/me";
import { useGuardedClose } from "@/src/nav/back";
import { usePrefs } from "@/src/prefs";
import { useRequireSession } from "@/src/require-session";
import { useSession } from "@/src/session";
import { usePartnerRole } from "@/src/shop-users";
import { useTabBarMetrics } from "@/src/tab-bar-metrics";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { setDataSaver, useDataSaver } from "@/src/video-prefs";
import {
    parseWalletCurrency,
    walletCents,
    type WalletBalances,
} from "@/src/wallet";
import { friendlyError } from "@/src/errors";
import { usePartnerAccount, type WorkAccount } from "@/src/work-account";
import { myShopsTitle } from "@/src/shop-words";
import { myShopKinds } from "@/src/shop-kind";
import { useTeamPresence } from "@/components/seller/TeamInvitations";

type IconName = ComponentProps<typeof Ionicons>["name"];

/** Sous-pages ouvertes dans le même écran (flèche retour = liste). */
type SubPage =
  | "account"
  | "edit"
  | "privacy"
  | "content"
  | "display"
  | "security"
  | "publications"
  | "seller"
  | "shopHours"
  | "create"
  | "admin";

const SUB_TITLES: Record<SubPage, string> = {
  account: "Compte",
  edit: "Modifier le profil",
  privacy: "Confidentialité",
  content: "Préférences de contenu",
  display: "Affichage et langue",
  security: "Sécurité et autorisations",
  publications: "Paramètres des publications",
  seller: "Outils vendeur",
  shopHours: "Horaires du Business",
  create: "Créer et animer",
  admin: "Administration",
};

/** Retour : page d'où l'on vient (sinon la liste des réglages). */
const SUB_PARENT: Partial<Record<SubPage, SubPage>> = {
  edit: "account",
  shopHours: "seller",
};

/** Section : petit titre gris + carte blanche de lignes. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.group}>
      <Text style={[styles.groupTitle, { color: c.textMuted }]}>{title}</Text>
      <View style={[styles.groupCard, { backgroundColor: c.card }]}>
        {children}
      </View>
    </View>
  );
}

/** Ligne : icône pleine, libellé, valeur optionnelle, chevron. */
function Row({
  icon,
  label,
  value,
  onPress,
  destructive,
}: {
  icon: IconName;
  label: string;
  value?: string;
  onPress: () => void;
  destructive?: boolean;
}) {
  const c = useColors();
  const tint = destructive ? "#FF453A" : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      android_ripple={{ color: "rgba(127,127,140,0.18)" }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        pressed ? { backgroundColor: "rgba(127,127,140,0.10)" } : null,
      ]}
    >
      <Ionicons
        name={icon}
        size={20}
        color={destructive ? tint : c.textMuted}
        style={styles.rowIcon}
      />
      <Text style={[styles.rowLabel, { color: tint }]} numberOfLines={1}>
        {label}
      </Text>
      {value ? (
        <Text
          style={[styles.rowValue, { color: c.textMuted }]}
          numberOfLines={1}
        >
          {value}
        </Text>
      ) : null}
      {destructive ? null : (
        <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
      )}
    </Pressable>
  );
}

type ProfileUser = {
  name: string;
  /** « 1999-04-12 ». */
  birthDate?: string | null;
  /** Vérifiée sur la pièce d'identité (vendeur approuvé) : support seulement. */
  birthDateVerified?: boolean;
  /** Âge requis pour vendre dans le pays du compte (18 ans au moins). */
  sellerMinAge?: number;
  email: string;
  phone: string | null;
  /** Compte créé par e-mail : numéro provisoire, à remplacer par le vrai. */
  temporaryPhone?: string | null;
  image: string | null;
  locale?: string | null;
  theme?: string | null;
};

function isPhoneBackedEmail(email: string) {
  // « 243…@phone.shipshop.cd » : adresse technique d'un compte par téléphone.
  return (
    /@phone\.shipshop(\.cd)?$/i.test(email) || /@users\.phone$/i.test(email)
  );
}

/** Onglets de « Mes produits » : ce que les clients voient ou non. */
const PUBLICATION_TABS: [string, string, string, IconName][] = [
  ["ACTIVE", "Publiés", "Visibles", "eye"],
  ["DRAFT", "Brouillons", "Pas encore visibles", "create"],
  ["HIDDEN", "Archivés", "Masqués", "eye-off"],
  ["SOLD", "Épuisés", "Plus de stock", "cube"],
];

const ADMIN_LINKS: [Href, string, IconName][] = [
  ["/shops/admin/security" as Href, "Security Center", "key"],
  ["/shops/messaging" as Href, "Messagerie & SMS", "chatbubbles"],
  ["/shops/admin/products" as Href, "Modération produits", "shield"],
  ["/shops/admin/users" as Href, "Tous les utilisateurs", "people"],
  ["/shops/admin/vendors" as Href, "Vendeurs & clients", "people-circle"],
  ["/shops/admin/business" as Href, "Types de Business", "briefcase"],
  ["/shops/admin/attributes" as Href, "Attributs des articles", "list"],
  ["/shops/admin/transactions" as Href, "Suivi des transactions", "swap-horizontal"],
  ["/shops/admin/ledger" as Href, "Paiements", "cash"],
  ["/shops/admin/revenue" as Href, "Bénéfices plateforme", "trending-up"],
  ["/shops/admin/fee-settings" as Href, "Frais & pourcentages", "options"],
  ["/shops/admin/transport" as Href, "Transport entre villes", "airplane"],
  ["/shops/admin/shipments" as Href, "Expéditions", "stats-chart"],
  ["/shops/admin/attention" as Href, "KPI attention", "pulse"],
  ["/shops/admin/campaigns" as Href, "Stories partenaires", "images"],
  ["/shops/admin/challenges" as Href, "Challenges", "flag"],
  ["/shops/admin/expansion" as Href, "Expansion", "map"],
  ["/shops/admin/content" as Href, "Contenu CMS", "document-text"],
  ["/shops/kyc" as Href, "Revue KYC", "shield-checkmark"],
  ["/shops/admin/moderation" as Href, "Modération contenu", "eye-off"],
];

/** Paramètres et confidentialité — ouvert depuis l’icône ⚙ du profil. */
export function ProfileSettingsPane({ onBack, tab }: { onBack?: () => void; tab?: boolean }) {
  const insets = useSafeAreaInsets();
  const { barBody } = useTabBarMetrics();
  const t = useT();
  const c = useColors();
  const queryClient = useQueryClient();
  const { token, allowed } = useRequireSession();
  const openAuth = useSession((state) => state.openAuth);
  const logout = useSession((state) => state.logout);
  const openPasswordChange = useSession((state) => state.openPasswordChange);
  const applyRemote = usePrefs((state) => state.applyRemote);
  const locale = usePrefs((state) => state.locale);
  const me = useMe();
  const [page, setPage] = useState<SubPage | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [birth, setBirth] = useState("");
  const [avatar, setAvatar] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const proof = useContactProof();
  const resetProof = proof.reset;

  // Le mot de passe ne reste pas en mémoire hors du formulaire.
  useEffect(() => {
    if (page !== "edit") resetProof();
  }, [page, resetProof]);

  const profile = useQuery({
    queryKey: ["profile", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () =>
      api<{
        user?: ProfileUser;
        needsEmail?: boolean;
        claimProvider?: string | null;
        /** Nouvelles coordonnées qui attendent la validation d'un admin. */
        contactReview?: { email?: string; phone?: string | null } | null;
        work?: WorkAccount;
      }>("/api/profile"),
  });
  const [claimOpen, setClaimOpen] = useState(false);
  /** Compte TikTok : l'e-mail passe par la vérification par code. */
  const needsEmail = profile.data?.needsEmail === true;
  const contactReview = profile.data?.contactReview;
  const wallet = useQuery({
    queryKey: ["wallet", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () =>
      api<{ wallet?: WalletBalances; displayCurrency?: string }>("/api/wallet"),
  });
  const kyc = useQuery({
    queryKey: ["kyc", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () =>
      api<{
        kyc?: { status?: string; rejectReason?: string | null } | null;
        isOwner?: boolean;
        isPlatformOwner?: boolean;
      }>("/api/kyc").catch(() => ({ kyc: null, isOwner: false, isPlatformOwner: false })),
  });
  const growth = useQuery({
    queryKey: ["growth-me", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () =>
      api<{ badges?: GrowthBadge[] }>("/api/growth/me").catch(() => ({
        badges: [] as GrowthBadge[],
      })),
  });

  const user = profile.data?.user;
  const displayName = user?.name || "Utilisateur";
  const rawEmail = user?.email ?? "";
  const displayEmail = isPhoneBackedEmail(rawEmail) ? "" : rawEmail;
  const temporaryPhone = user?.temporaryPhone ?? null;
  const displayPhone =
    user?.phone ?? (temporaryPhone ? `${temporaryPhone} · provisoire` : "");
  const displayImage = user?.image ?? null;
  const currency = parseWalletCurrency(
    wallet.data?.displayCurrency ?? wallet.data?.wallet?.currency,
  );
  const balance = walletCents(wallet.data?.wallet, currency);
  const kycStatus = kyc.data?.kyc?.status ?? "NONE";
  const isPro = kycStatus === "APPROVED";
  const isOwner = Boolean(kyc.data?.isOwner);
  /** Propriétaire seul (pas admin) : rapport de la demande. */
  const isPlatformOwner = Boolean(kyc.data?.isPlatformOwner);
  const partnerRole = usePartnerRole();
  const dataSaver = useDataSaver();
  const badges = Array.isArray(growth.data?.badges) ? growth.data.badges : [];
  const hasShop = (me.data?.shopIds.length ?? 0) > 0;
  const isSeller = hasShop || isPro || isOwner;
  /** Équipier d'une boutique (ou invité) : entrée « Équipes de boutiques ». */
  const team = useTeamPresence();
  /** Livreur ou partenaire de livraison sans boutique : rien pour vendre. */
  const work = profile.data?.work ?? null;
  const workOnly = Boolean(work?.role) && !hasShop;
  /** Partenaire : livraisons et « Découvrir » seulement, aucun achat. */
  const partner = usePartnerAccount();
  // Date de naissance : ajout ou modification ; vendeur = âge du pays (18+).
  const sellerMin = user?.sellerMinAge ?? 18;
  const birthLocked = Boolean(user?.birthDateVerified && user.birthDate);
  const birthDraft = birthDateIso(birth);
  const birthAge = birthDraft ? ageFromIso(birthDraft) : null;
  const birthTooYoung = isSeller && birthAge !== null && birthAge < sellerMin;
  const birthWarn = birthTooYoung || (birth.length === 10 && !birthDraft);
  const birthHelp =
    birthAge !== null
      ? birthTooYoung
        ? `${birthAge} ans : il faut au moins ${sellerMin} ans pour vendre.`
        : `${birthAge} ans${isSeller ? ` · vendeur : ${sellerMin} ans minimum` : ""}.`
      : birth.length === 10
        ? "Cette date n’existe pas."
        : isSeller
          ? `Vendeur : ${sellerMin} ans minimum. Les autres ne la voient pas.`
          : "Sert aux règles d’âge. Les autres ne la voient pas.";
  const kycLabel =
    kycStatus === "APPROVED"
      ? "Vérifié"
      : kycStatus === "PENDING"
        ? "En revue"
        : kycStatus === "REJECTED"
          ? "Refusé"
          : "À faire";

  useEffect(() => {
    if (!user) return;
    void applyRemote({ locale: user.locale, theme: user.theme });
  }, [applyRemote, user]);

  /** Saisie du profil à l'ouverture de « Modifier », pour savoir si elle a changé. */
  const [opened, setOpened] = useState("");
  const typed = JSON.stringify([name, email, phone, birth, avatar]);
  /** Retour : la page au-dessus, après confirmation si la saisie a changé. */
  const closePage = useGuardedClose(() => setPage(page ? (SUB_PARENT[page] ?? null) : null), {
    dirty: page === "edit" && typed !== opened,
    busy: page === "edit" && saving,
  });

  const go = (href: Href) => () => router.push(href);
  const needAuth = (fn: () => void) => () => (token ? fn() : openAuth());

  function startEdit() {
    const start = {
      name: user?.name ?? "",
      email: isPhoneBackedEmail(user?.email ?? "") ? "" : (user?.email ?? ""),
      phone: user?.phone ?? "",
      birth: user?.birthDate ? birthDateLabel(user.birthDate) : "",
      avatar: user?.image ? [user.image] : [],
    };
    setName(start.name);
    setEmail(start.email);
    setPhone(start.phone);
    setBirth(start.birth);
    setAvatar(start.avatar);
    setOpened(JSON.stringify([start.name, start.email, start.phone, start.birth, start.avatar]));
    setPage("edit");
  }

  async function save() {
    if (name.trim().length < 2) {
      showToast("Nom trop court", "error");
      return;
    }
    const birthChanged =
      !birthLocked && (birthDraft ?? "") !== (user?.birthDate ?? "");
    if (birthChanged) {
      if (!birth.trim()) {
        showToast("Indique ta date de naissance (JJ/MM/AAAA)", "error");
        return;
      }
      if (!birthDraft) {
        showToast("Date de naissance invalide (JJ/MM/AAAA)", "error");
        return;
      }
      if (birthTooYoung) {
        showToast(`Il faut au moins ${sellerMin} ans pour vendre`, "error");
        return;
      }
    }
    setSaving(true);
    let birthSaved = false;
    try {
      // D'abord la date : le serveur applique les règles d'âge (vendeur,
      // âge minimum, 2 changements par an) ; refusée, rien d'autre ne part.
      if (birthChanged && birthDraft) {
        await api("/api/account/birth-date", {
          method: "POST",
          body: JSON.stringify({ dateOfBirth: birthDraft }),
        });
        birthSaved = true;
      }
      const data = await api<{
        user?: ProfileUser;
        needsEmail?: boolean;
        claimProvider?: string | null;
        /** Présent si le changement de coordonnées doit être validé par un admin. */
        review?: string;
      }>("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({
          name: name.trim(),
          ...(email.trim() ? { email: email.trim().toLowerCase() } : {}),
          phone: phone.trim() || null,
          ...(avatar[0] ? { image: avatar[0] } : {}),
          ...proof.body,
        }),
      });
      if (!data.user) throw new Error("Échec enregistrement");
      const saved = data.user;
      // Seulement ce qui vient d'être enregistré : pas de rechargement du profil.
      queryClient.setQueryData<{ user?: ProfileUser | null } & Record<string, unknown>>(
        ["profile", token ?? "guest"],
        (old) =>
          old
            ? {
                ...old,
                needsEmail: data.needsEmail,
                claimProvider: data.claimProvider,
                ...(saved.birthDate ? { needsBirthDate: false } : {}),
                user: { ...(old.user ?? {}), ...saved },
              }
            : old,
      );
      if (data.review) void profile.refetch();
      setPage("account");
      showToast(data.review ?? "Profil mis à jour", "success");
    } catch (cause) {
      // Numéro ou e-mail modifié : le champ de preuve s'affiche et l'explique.
      if (!proof.refused(cause)) {
        showToast(
          cause instanceof Error ? friendlyError(cause) : "Échec enregistrement",
          "error",
        );
      }
      if (birthSaved) {
        await queryClient.invalidateQueries({
          queryKey: ["profile", token ?? "guest"],
        });
      }
    } finally {
      setSaving(false);
    }
  }

  function confirmLogout() {
    setLogoutOpen(false);
    void logout().then(() => {
      if (onBack) onBack();
      else safeBack();
    });
  }

  const avatarView = displayImage ? (
    <Image
      source={{ uri: mediaUrl(displayImage) ?? displayImage }}
      style={styles.avatar}
      contentFit="cover"
    />
  ) : (
    <LinearGradient colors={[c.buyStart, c.buyEnd]} style={styles.avatar}>
      <Text style={styles.letter}>{displayName.slice(0, 1).toUpperCase()}</Text>
    </LinearGradient>
  );

  function renderSubPage(current: SubPage) {
    switch (current) {
      case "edit":
        return (
          <View style={[styles.edit, { backgroundColor: c.card }]}>
            <MediaStrip
              urls={avatar}
              onChange={(next) => setAvatar(next.slice(0, 1))}
              max={1}
              kind="images"
              variant="avatar"
              busy={mediaBusy}
              setBusy={setMediaBusy}
            />
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Nom"
              placeholderTextColor={c.textMuted}
              style={[styles.input, { color: c.text }]}
            />
            {needsEmail ? (
              <Pressable
                onPress={() => setClaimOpen(true)}
                style={[styles.input, styles.claimRow]}
                accessibilityRole="button"
              >
                <Ionicons name="mail-outline" size={18} color={c.primary} />
                <Text style={[styles.claimText, { color: c.text }]}>
                  Ajouter et vérifier mon e-mail
                </Text>
                <Ionicons
                  name="chevron-forward"
                  size={16}
                  color={c.textMuted}
                />
              </Pressable>
            ) : (
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="E-mail (optionnel)"
                placeholderTextColor={c.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                style={[styles.input, { color: c.text }]}
              />
            )}
            <EmailClaimSheet
              open={claimOpen}
              provider={profile.data?.claimProvider}
              onClose={() => setClaimOpen(false)}
            />
            <PhoneField
              value={phone}
              onChange={setPhone}
              palette={c}
              placeholder={
                temporaryPhone ? "Ton vrai numéro WhatsApp" : undefined
              }
            />
            {temporaryPhone ? (
              <Text style={[styles.lead, { color: c.textMuted }]}>
                Numéro provisoire : {temporaryPhone}. Il ne permet ni de te
                connecter ni de te joindre. Entre le tien avec l’indicatif.
              </Text>
            ) : null}
            {contactReview ? (
              <Text style={[styles.lead, { color: c.textMuted }]}>
                En attente de validation par Kuetu Shop :{" "}
                {[contactReview.email, contactReview.phone === null ? "numéro retiré" : contactReview.phone]
                  .filter(Boolean)
                  .join(", ")}
                .
              </Text>
            ) : null}
            {birthLocked && user?.birthDate ? (
              <View style={[styles.input, styles.claimRow]}>
                <Ionicons name="shield-checkmark" size={18} color={c.emerald} />
                <Text style={[styles.lead, styles.flex1, { color: c.text }]}>
                  Date de naissance : {birthDateLabel(user.birthDate)}, vérifiée
                  avec ta pièce d’identité. Pour la corriger, contacte le
                  support.
                </Text>
              </View>
            ) : (
              <View style={styles.birthField}>
                <Text style={[styles.fieldLabel, { color: c.textMuted }]}>
                  Date de naissance
                </Text>
                <TextInput
                  value={birth}
                  onChangeText={(value) => setBirth(formatBirthDateInput(value))}
                  placeholder="JJ/MM/AAAA"
                  placeholderTextColor={c.textMuted}
                  keyboardType="number-pad"
                  maxLength={10}
                  autoComplete="birthdate-full"
                  textContentType="birthdate"
                  accessibilityLabel="Date de naissance (JJ/MM/AAAA)"
                  style={[
                    styles.input,
                    { color: c.text },
                    birthWarn && styles.inputWarn,
                  ]}
                />
                <Text
                  style={[
                    styles.lead,
                    { color: birthWarn ? "#EF4444" : c.textMuted },
                  ]}
                >
                  {birthHelp}
                </Text>
                {user?.birthDate ? (
                  <Text style={[styles.birthNote, { color: c.textMuted }]}>
                    Modifiable 2 fois par an. Une fois ton identité vendeur
                    vérifiée, seul le support peut la corriger.
                  </Text>
                ) : null}
              </View>
            )}
            <ContactProofField
              proof={proof}
              reason="changer ton numéro ou ton e-mail"
              onSubmit={() => void save()}
            />
            <View style={styles.editRow}>
              <Pressable
                style={[styles.ghost, { borderColor: HAIRLINE }]}
                onPress={closePage}
              >
                <Text style={[styles.ghostText, { color: c.text }]}>
                  Annuler
                </Text>
              </Pressable>
              <Pressable
                style={[styles.primary, { flex: 1 }, saving && { opacity: 0.6 }]}
                disabled={saving || mediaBusy}
                onPress={() => void save()}
              >
                <Text style={styles.primaryText}>
                  {saving ? "…" : "Enregistrer"}
                </Text>
              </Pressable>
            </View>
          </View>
        );
      case "account":
        return (
          <>
            <View style={[styles.account, { backgroundColor: c.card }]}>
              {avatarView}
              <View style={styles.accountCopy}>
                <View style={styles.nameRow}>
                  <Text
                    style={[styles.title, { color: c.text }]}
                    numberOfLines={1}
                  >
                    {displayName}
                  </Text>
                  {isPro ? (
                    <Ionicons
                      name="checkmark-circle"
                      size={16}
                      color={c.emerald}
                      accessibilityLabel="Compte vérifié"
                    />
                  ) : null}
                </View>
                {displayEmail ? (
                  <Text
                    style={[styles.lead, { color: c.textMuted }]}
                    numberOfLines={1}
                  >
                    {displayEmail}
                  </Text>
                ) : null}
                <Text
                  style={[styles.lead, { color: c.textMuted }]}
                  numberOfLines={1}
                >
                  {displayPhone || "Aucun téléphone"}
                </Text>
              </View>
            </View>
            {badges.length > 0 ? (
              <View style={styles.badgeRow}>
                {badges.slice(0, 6).map((badge, index) => (
                  <View
                    key={badgeKey(badge, index)}
                    style={[
                      styles.badge,
                      {
                        backgroundColor: badge?.active
                          ? badge.kind === "INFLUENCER"
                            ? "rgba(251,191,36,0.12)"
                            : "rgba(0,214,143,0.12)"
                          : "rgba(127,127,140,0.14)",
                      },
                    ]}
                  >
                    <Ionicons
                      name={badge?.kind === "INFLUENCER" ? "star" : "flame"}
                      size={12}
                      color={
                        badge?.kind === "INFLUENCER" ? "#FBBF24" : c.emerald
                      }
                    />
                    <Text style={[styles.badgeText, { color: c.text }]}>
                      {badgeLabel(badge)}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
            <Section title="Informations">
              <Row icon="create" label="Modifier le profil" onPress={startEdit} />
              <Row
                icon="lock-closed"
                label="Changer mon mot de passe"
                onPress={() =>
                  openPasswordChange({ email: needsEmail ? "" : displayEmail, phone: user?.phone ?? "" })
                }
              />
              {workOnly ? null : (
                <Row
                  icon="shield-checkmark"
                  label="Vérification d’identité"
                  value={kycLabel}
                  onPress={go("/kyc" as Href)}
                />
              )}
              {partner ? null : (
                <Row
                  icon="wallet"
                  label="Portefeuille"
                  value={formatMoney(balance, currency)}
                  onPress={go("/wallet" as Href)}
                />
              )}
            </Section>
            <View style={[styles.groupCard, { backgroundColor: c.card }]}>
              <Row
                destructive
                icon="trash"
                label="Supprimer mon compte"
                onPress={go("/profile/delete-account" as Href)}
              />
            </View>
          </>
        );
      case "privacy":
        return (
          <>
            <Section title="Tes données">
              <CisConsentSettings />
            </Section>
            <Section title="Documents">
              <Row
                icon="shield"
                label={t("privacy")}
                onPress={go("/legal/confidentialite" as Href)}
              />
              <Row
                icon="document-text"
                label={t("terms")}
                onPress={go("/legal/cgu" as Href)}
              />
              <Row
                icon="checkmark-circle"
                label={t("usagePolicy")}
                onPress={go("/legal/utilisation" as Href)}
              />
              <Row
                icon="information-circle"
                label={t("legalNotice")}
                onPress={go("/legal/mentions-legales" as Href)}
              />
            </Section>
            <View style={[styles.groupCard, { backgroundColor: c.card }]}>
              <Row
                destructive
                icon="trash"
                label="Supprimer mon compte"
                onPress={needAuth(go("/profile/delete-account" as Href))}
              />
            </View>
          </>
        );
      case "content":
        return (
          <Section title="Recommandations">
            <CisConsentSettings />
          </Section>
        );
      case "display":
        return <AppearanceSettings />;
      case "security":
        return (
          <Section title="Connexion">
            {partner ? null : (
              <Row
                icon="link"
                label="Comptes connectés"
                value="Google, TikTok, Facebook"
                onPress={go("/profile/shipconnect" as Href)}
              />
            )}
            {workOnly ? null : (
              <Row
                icon="shield-checkmark"
                label="Vérification d’identité"
                value={kycLabel}
                onPress={go("/kyc" as Href)}
              />
            )}
          </Section>
        );
      case "publications":
        return (
          <>
            <Section title="Publier">
              {isSeller ? (
                <Row
                  icon="bag-add"
                  label="Publier un article"
                  onPress={go("/publish?mode=sell" as Href)}
                />
              ) : (
                <Row
                  icon="business"
                  label="Ouvrir mon Business"
                  onPress={go("/shops/new" as Href)}
                />
              )}
              <Row
                icon="search"
                label="Je cherche"
                value="Demande d’achat"
                onPress={go("/publish?mode=wanted" as Href)}
              />
            </Section>
            {isSeller ? (
              <>
                <Section title="Visibilité de mes articles">
                  {PUBLICATION_TABS.map(([tab, label, hint, icon]) => (
                    <Row
                      key={tab}
                      icon={icon}
                      label={label}
                      value={hint}
                      onPress={go(`/seller/products?tab=${tab}` as Href)}
                    />
                  ))}
                </Section>
                <Section title="Depuis mes réseaux">
                  <Row
                    icon="cloud-download"
                    label="Importer des articles"
                    onPress={go("/profile/shipconnect" as Href)}
                  />
                  <Row
                    icon="time"
                    label="Historique des imports"
                    onPress={go("/profile/shipconnect-history" as Href)}
                  />
                </Section>
              </>
            ) : null}
            <Section title="Règles">
              <Row
                icon="checkmark-circle"
                label={t("usagePolicy")}
                onPress={go("/legal/utilisation" as Href)}
              />
              {isSeller ? (
                <Row
                  icon="document-text"
                  label="Conditions vendeur"
                  onPress={go("/legal/vendeur" as Href)}
                />
              ) : null}
            </Section>
          </>
        );
      case "seller":
        return (
          <>
            <Section title={myShopsTitle(myShopKinds(token))}>
              <Row
                icon="pricetag"
                label={t("myProducts")}
                onPress={go("/seller/products" as Href)}
              />
              <Row
                icon="receipt"
                label={t("shopOrders")}
                onPress={go("/shops/orders" as Href)}
              />
              <Row
                icon="cube"
                label="Expéditions"
                onPress={go("/shops/shipments" as Href)}
              />
              <Row
                icon="people"
                label={t("contacts")}
                onPress={go("/shops/contacts" as Href)}
              />
              <Row
                icon="people-circle"
                label="Gestion des utilisateurs"
                onPress={go("/shops/users" as Href)}
              />
              <Row
                icon="bar-chart"
                label={t("reports")}
                onPress={go("/seller/reports" as Href)}
              />
              <Row
                icon="rocket"
                label="ShopBoost"
                onPress={go("/seller/boost" as Href)}
              />
              <Row
                icon="storefront"
                label={isOwner ? t("shopsAll") : locale === "fr" ? myShopsTitle(myShopKinds(token)) : t("shops")}
                onPress={go("/shops" as Href)}
              />
              <Row
                icon="time"
                label="Horaires du Business"
                onPress={() => setPage("shopHours")}
              />
            </Section>
            <Section title="Nouveau">
              <Row
                icon="add-circle"
                label={t("publish")}
                onPress={go("/publish?mode=sell" as Href)}
              />
              {work && !work.canOpenShop ? null : (
                <Row
                  icon="business"
                  label={t("onboard")}
                  onPress={go("/shops/new" as Href)}
                />
              )}
            </Section>
          </>
        );
      case "shopHours":
        return <ShopHoursSettings />;
      case "create":
        return (
          <Section title={t("sellerCreate")}>
            <Row
              icon="trophy"
              label={t("community")}
              onPress={go("/community" as Href)}
            />
            <Row
              icon="color-wand"
              label={t("creator")}
              onPress={go("/creator" as Href)}
            />
            <Row icon="radio" label={t("lives")} onPress={go("/live" as Href)} />
          </Section>
        );
      case "admin":
        return (
          <>
            <Section title={t("sellerAdmin")}>
              {isPlatformOwner ? (
                <Row
                  icon="analytics"
                  label="Rapport de la demande"
                  onPress={go("/shops/admin/demand" as Href)}
                />
              ) : null}
              {ADMIN_LINKS.map(([href, label, icon]) => (
                <Row key={label} icon={icon} label={label} onPress={go(href)} />
              ))}
            </Section>
            <FlashPubSettings />
            <EventTicketSettings />
          </>
        );
    }
  }

  const header = (
    <View style={styles.header}>
      <IconBackButton
        color={c.text}
        onPress={
          // Sans page ouverte : l'écran d'avant.
          page ? closePage : onBack
        }
      />
      <Text style={[styles.bigTitle, { color: c.text }]}>
        {page ? SUB_TITLES[page] : "Paramètres et confidentialité"}
      </Text>
    </View>
  );

  return (
    <>
      {/* `key` : chaque page s'ouvre en haut, sans garder le défilement de la liste. */}
      <ScrollView
        key={page ?? "list"}
        style={[styles.wrap, { backgroundColor: c.background }]}
        contentContainerStyle={{
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom + (tab ? barBody : 0) + 32,
          paddingHorizontal: 16,
          gap: 18,
        }}
        keyboardShouldPersistTaps="handled"
      >
        {header}

        {!allowed || (token && profile.isLoading) ? (
          <View style={styles.center}>
            <ActivityIndicator color={c.primary} />
          </View>
        ) : page ? (
          renderSubPage(page)
        ) : (
          <>
            {partner ? null : (
              <Section title="Interactions">
                <Row
                  icon="heart"
                  label="J’aime"
                  onPress={needAuth(go("/profile/liked" as Href))}
                />
                <Row
                  icon="bookmark"
                  label="Favoris"
                  onPress={needAuth(go("/profile/favorites" as Href))}
                />
                <Row
                  icon="qr-code"
                  label={t("myTickets")}
                  onPress={go("/tickets" as Href)}
                />
                {workOnly ? null : (
                  <Row
                    icon="trophy"
                    label={t("missions")}
                    onPress={go("/community" as Href)}
                  />
                )}
              </Section>
            )}

            <Section title="Compte">
              <Row
                icon="person"
                label="Compte"
                onPress={needAuth(() => setPage("account"))}
              />
              <Row
                icon="lock-closed"
                label="Confidentialité"
                onPress={() => setPage("privacy")}
              />
              {workOnly ? null : (
                <Row
                  icon="cloud-upload"
                  label="Paramètres des publications"
                  onPress={needAuth(() => setPage("publications"))}
                />
              )}
              {partner ? null : (
                <Row
                  icon="shield"
                  label="Sécurité et autorisations"
                  onPress={needAuth(() => setPage("security"))}
                />
              )}
            </Section>

            <Section title={partner ? "Société" : "Achats et argent"}>
              <Row
                icon="wallet"
                label={partner ? "Portefeuille de la société" : "Portefeuille"}
                value={token && !partner ? formatMoney(balance, currency) : undefined}
                onPress={needAuth(go("/wallet" as Href))}
              />
              {partner ? null : (
                <Row
                  icon="keypad"
                  label="Code PIN du portefeuille"
                  onPress={needAuth(go("/profile/wallet-pin" as Href))}
                />
              )}
              {partner || workOnly ? null : (
                <Row icon="cash" label="Gagne sans stock" onPress={go("/earn" as Href)} />
              )}
              {partner ? null : (
                <Row
                  icon="receipt"
                  label={workOnly ? "Mes achats" : t("orders")}
                  onPress={go("/orders" as Href)}
                />
              )}
              {/* Livreur : l'espace est déjà son profil. Autres comptes : rien à y voir. */}
              {work && (!work.courier || work.role === "courier") ? null : (
                <Row
                  icon="bicycle"
                  label={t("courier")}
                  onPress={go("/courier" as Href)}
                />
              )}
              {work?.role !== "partner" &&
              (partnerRole.data === "partner" || partnerRole.data === "platform") ? (
                <Row
                  icon="briefcase"
                  label={
                    partnerRole.data === "platform"
                      ? "Partenaires de livraison"
                      : "Espace partenaire"
                  }
                  onPress={go("/partner" as Href)}
                />
              ) : null}
              {partnerRole.data === "partner" || partnerRole.data === "platform" ? (
                <Row
                  icon="key"
                  label="Accès et utilisateurs"
                  onPress={go("/partner/access" as Href)}
                />
              ) : null}
            </Section>

            <Section title={partner ? "Application" : "Contenu et affichage"}>
              <Row
                icon="notifications"
                label="Notifications"
                onPress={needAuth(go("/profile/notifications" as Href))}
              />
              {partner ? null : (
                <Row
                  icon="sparkles"
                  label="Préférences de contenu"
                  onPress={() => setPage("content")}
                />
              )}
              <Row
                icon="contrast"
                label="Affichage et langue"
                onPress={() => setPage("display")}
              />
              <Row
                icon="cellular"
                label="Économiseur de données"
                value={dataSaver ? "Oui" : "Non"}
                onPress={() => {
                  setDataSaver(!dataSaver);
                  showToast(
                    dataSaver
                      ? "Économiseur désactivé : meilleure qualité en Wi-Fi."
                      : "Économiseur activé : vidéos en 480p, même en Wi-Fi.",
                  );
                }}
              />
            </Section>

            {workOnly ? null : (
              <Section title="Vendeur">
                {isSeller ? (
                  <>
                    <Row
                      icon="storefront"
                      label="Outils vendeur"
                      onPress={() => setPage("seller")}
                    />
                    <Row
                      icon="color-wand"
                      label="Créer et animer"
                      onPress={() => setPage("create")}
                    />
                  </>
                ) : (
                  <Row
                    icon="business"
                    label="Ouvrir mon Business"
                    onPress={needAuth(go("/shops/new" as Href))}
                  />
                )}
                {team.teamShops || team.invitations ? (
                  <Row
                    icon="people"
                    label="Équipes de boutiques"
                    value={
                      team.invitations
                        ? `${team.invitations} invitation${team.invitations > 1 ? "s" : ""}`
                        : `${team.teamShops} boutique${team.teamShops > 1 ? "s" : ""}`
                    }
                    onPress={go((team.invitations && !team.teamShops ? "/shops/invitations" : "/shops") as Href)}
                  />
                ) : null}
                {isOwner ? (
                  <Row
                    icon="settings"
                    label="Administration"
                    onPress={() => setPage("admin")}
                  />
                ) : null}
              </Section>
            )}

            <Section title="Aide et informations">
              <Row
                icon="help-circle"
                label={t("helpGuide")}
                onPress={go("/legal/aide" as Href)}
              />
              <Row
                icon="book"
                label={t("lexicon")}
                onPress={go("/legal/lexique" as Href)}
              />
              {partner ? null : (
                <Row
                  icon="gift"
                  label={t("shiprewards")}
                  onPress={go("/legal/shiprewards" as Href)}
                />
              )}
              <Row
                icon="document-text"
                label={t("policies")}
                onPress={go("/legal" as Href)}
              />
            </Section>

            {token ? (
              <View style={[styles.groupCard, { backgroundColor: c.card }]}>
                <Row
                  destructive
                  icon="log-out"
                  label="Se déconnecter"
                  onPress={() => setLogoutOpen(true)}
                />
              </View>
            ) : (
              <View style={[styles.groupCard, { backgroundColor: c.card }]}>
                <Row icon="log-in" label="Se connecter" onPress={openAuth} />
              </View>
            )}
            <Text style={[styles.footer, { color: c.textMuted }]}>
              Kuetu Shop
            </Text>
          </>
        )}
      </ScrollView>
      <Modal
        visible={logoutOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setLogoutOpen(false)}
      >
        <View style={styles.logoutOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setLogoutOpen(false)}
            accessibilityLabel="Fermer"
          />
          <View
            style={[
              styles.logoutCard,
              { backgroundColor: c.sheet, borderColor: HAIRLINE },
            ]}
          >
            <View
              style={[
                styles.logoutIconWrap,
                { backgroundColor: `${c.primary}22` },
              ]}
            >
              <Ionicons name="log-out-outline" size={24} color={c.primary} />
            </View>
            <Text style={[styles.logoutTitle, { color: c.text }]}>
              Se déconnecter ?
            </Text>
            <Text style={[styles.logoutBody, { color: c.textMuted }]}>
              Tu quittes ton compte sur cet appareil. Tes achats et ton
              portefeuille restent liés à ce compte.
            </Text>
            <View style={styles.logoutActions}>
              <Pressable
                onPress={() => setLogoutOpen(false)}
                style={[
                  styles.logoutCancel,
                  { borderColor: HAIRLINE, backgroundColor: c.card },
                ]}
              >
                <Text style={[styles.logoutCancelText, { color: c.text }]}>
                  Annuler
                </Text>
              </Pressable>
              <Pressable
                onPress={confirmLogout}
                style={[styles.logoutConfirm, { backgroundColor: c.primary }]}
              >
                <Text
                  style={[
                    styles.logoutConfirmText,
                    { color: c.primaryForeground },
                  ]}
                >
                  Se déconnecter
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  header: { gap: 14, paddingBottom: 4 },
  bigTitle: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "800",
    paddingHorizontal: 12,
  },
  group: { gap: 8 },
  groupTitle: { fontSize: 14, fontWeight: "600", marginLeft: 12 },
  groupCard: { borderRadius: 14, overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 58,
    paddingHorizontal: 16,
  },
  rowIcon: { width: 22, textAlign: "center" },
  rowLabel: { flex: 1, fontSize: 16, fontWeight: "700" },
  rowValue: { fontSize: 13, fontWeight: "600", maxWidth: 150 },
  footer: { textAlign: "center", fontSize: 11, marginTop: 4 },
  account: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 14,
  },
  accountCopy: { flex: 1, gap: 2, minWidth: 0 },
  logoutOverlay: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    backgroundColor: "rgba(10,10,15,0.55)",
  },
  logoutCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    gap: 12,
  },
  logoutIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  logoutTitle: { fontSize: 20, fontWeight: "800" },
  logoutBody: { fontSize: 14, lineHeight: 20 },
  logoutActions: { gap: 8, marginTop: 4 },
  logoutCancel: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  logoutCancelText: { fontWeight: "700", fontSize: 16 },
  logoutConfirm: {
    minHeight: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  logoutConfirmText: { fontWeight: "800", fontSize: 16 },
  center: { gap: 10, paddingTop: 24 },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#222",
  },
  letter: { color: "#fff", fontSize: 22, fontWeight: "800" },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { fontSize: 18, fontWeight: "800", flexShrink: 1 },
  lead: { fontSize: 13, lineHeight: 18 },
  edit: { gap: 10, borderRadius: 14, padding: 14 },
  input: {
    backgroundColor: "rgba(127,127,140,0.12)",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  claimRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  flex1: { flex: 1 },
  birthField: { gap: 6 },
  fieldLabel: { fontSize: 12, fontWeight: "700", letterSpacing: 0.2 },
  inputWarn: { borderWidth: 1, borderColor: "#EF4444" },
  birthNote: { fontSize: 12, lineHeight: 16 },
  claimText: { flex: 1, fontSize: 14, fontWeight: "700" },
  editRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  ghost: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 12,
    alignItems: "center",
  },
  ghostText: { fontWeight: "800" },
  primary: {
    backgroundColor: "#FF7A00",
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: "center",
  },
  primaryText: { color: "#fff", fontWeight: "800" },
  badgeRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: "800",
    includeFontPadding: false,
    paddingRight: 8,
    flexShrink: 0,
  },
});
