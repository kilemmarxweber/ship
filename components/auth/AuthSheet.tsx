import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import {
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

import { ToastHost } from "@/components/Toast";
import {
  BOX_BORDER,
  CguDrawer,
  MIN_PASSWORD,
  NO_OUTLINE,
  PLACEHOLDER,
  SignUpForm,
  type DocTab,
} from "@/components/auth/SignUpForm";
import { SocialLinkSheet } from "@/components/auth/SocialLinkSheet";
import { Modal } from "@/components/ui/Modal";
import { ApiError, authRequest } from "@/src/api";
import { CodeCountdown } from "@/components/ui/CodeCountdown";
import { clearCode, noteCodeSent, useCodeCountdown } from "@/src/code-expiry";
import { authErrorCode, authErrorText, isAccountTaken } from "@/src/auth-errors";
import {
  birthDateIso,
  blockSignUpAfterAgeRefusal,
  clearSignUpAgeBlock,
  formatBirthDateInput,
  signUpBlockedByAge,
} from "@/src/birth-date";
import { countries, type CountryDial } from "@/src/countries";
import { useDeviceCountry } from "@/src/device-country";
import { translate, useT, type MsgKey } from "@/src/i18n";
import { useLegalDoc } from "@/src/legal";
import { useBackLevel, useGuardedClose } from "@/src/nav/back";
import { parsePhoneInput } from "@/src/phone";
import { usePrefs, type UserLocale } from "@/src/prefs";
import { useSession } from "@/src/session";
import {
  signInWithSocial,
  type SocialLinkTicket,
  type SocialProvider,
} from "@/src/social-auth";
import { colors, HAIRLINE } from "@/src/theme";
import { showToast, useToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { friendlyError } from "@/src/errors";
import { rememberSignInPassword } from "@/src/first-login";

/** Choix de langue en haut de l'écran, avant même de se connecter. */
const LANGUAGES: { value: UserLocale; label: string; code: string }[] = [
  { value: "fr", label: "Français", code: "FR" },
  { value: "en", label: "English", code: "EN" },
  { value: "pt", label: "Português", code: "PT" },
];

const LOGO = require("@/assets/images/kwetu-shop-logo.png");

/** Boutons réseaux aux couleurs de chaque marque (même rendu clair/sombre). */
const SOCIALS: {
  id: SocialProvider;
  label: MsgKey;
  icon: ComponentProps<typeof Ionicons>["name"];
  bg: string;
  border: string;
  ink: string;
}[] = [
  {
    id: "google",
    label: "authGoogle",
    icon: "logo-google",
    bg: "#FFFFFF",
    border: "#DADCE0",
    ink: "#1F1F1F",
  },
  {
    id: "facebook",
    label: "authFacebook",
    icon: "logo-facebook",
    bg: "#1877F2",
    border: "#1877F2",
    ink: "#FFFFFF",
  },
  {
    id: "tiktok",
    label: "authTiktok",
    icon: "logo-tiktok",
    bg: "#000000",
    border: "rgba(255,255,255,0.22)",
    ink: "#FFFFFF",
  },
];

/** « G » Google en couleurs, comme sur le bouton officiel. */
function GoogleMark({ size = 19 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <Path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <Path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <Path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </Svg>
  );
}

export function AuthSheet() {
  const open = useSession((state) => state.authOpen);
  const closeAuth = useSession((state) => state.closeAuth);
  const hideToast = useToast((state) => state.hide);

  useEffect(() => {
    if (open) return;
    hideToast();
    Keyboard.dismiss();
  }, [open, hideToast]);

  if (!open) return null;
  return <AuthSheetContent closeAuth={closeAuth} hideToast={hideToast} />;
}

function AuthSheetContent({
  closeAuth,
  hideToast,
}: {
  closeAuth: () => void;
  hideToast: () => void;
}) {
  const setToken = useSession((state) => state.setToken);
  const showWelcome = useSession((state) => state.showWelcome);
  const insets = useSafeAreaInsets();
  const c = useColors();
  const t = useT();
  const locale = usePrefs((state) => state.locale);
  // Champs de connexion aux couleurs du thème (clair ou sombre), comme ceux
  // de l'inscription.
  const box = { backgroundColor: c.card, borderColor: BOX_BORDER };
  const input = [styles.fieldInput, { color: c.text }, NO_OUTLINE];
  // Version des CGU affichée (et acceptée) : conservée par le serveur.
  const cgu = useLegalDoc("cgu");
  // Texte ouvert depuis la mention sous Google, Facebook, TikTok.
  const [legalTab, setLegalTab] = useState<DocTab | null>(null);
  const chooseGuestLocale = usePrefs((state) => state.chooseGuestLocale);
  const [langOpen, setLangOpen] = useState(false);
  const [mode, setMode] = useState<"in" | "up">("in");
  // Ouverte depuis le compte : changer le mot de passe, coordonnées déjà remplies.
  const passwordFor = useSession((state) => state.passwordFor);
  const logout = useSession((state) => state.logout);
  const [step, setStep] = useState<"auth" | "forgot" | "code">(passwordFor ? "forgot" : "auth");
  /** Attente avant « Renvoyer le code » : le serveur limite les demandes. */
  const [resendIn, setResendIn] = useState(0);
  const [code, setCode] = useState("");
  const otp = useCodeCountdown("password-reset");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [via, setVia] = useState<"phone" | "email">(passwordFor?.email ? "email" : "phone");
  // Indicatif : pays choisi, sinon le pays de la position vérifiée.
  const { country: hereCountry } = useDeviceCountry();
  const [ownPhone] = useState(() =>
    passwordFor?.phone ? parsePhoneInput(passwordFor.phone, hereCountry) : null,
  );
  const [pickedCountry, setCountry] = useState<CountryDial | null>(ownPhone?.country ?? null);
  const country = pickedCountry ?? hereCountry;
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState("");
  const [phone, setPhone] = useState(ownPhone?.national ?? "");
  const [email, setEmail] = useState(passwordFor?.email ?? "");
  const [name, setName] = useState("");
  const [birth, setBirth] = useState("");
  const [password, setPassword] = useState("");
  const [hidePass, setHidePass] = useState(true);
  const [pending, setPending] = useState(false);
  const [keyboard, setKeyboard] = useState(0);
  const [linkHint, setLinkHint] = useState<SocialProvider | null>(null);
  const [linkTicket, setLinkTicket] = useState<SocialLinkTicket | null>(null);
  // Création de compte : CGU cochées (après lecture possible dans le tiroir).
  const [acceptedCgu, setAcceptedCgu] = useState(false);
  // Refus d'âge récent sur l'appareil (24 h) : annoncé dès l'ouverture.
  const [ageBlocked, setAgeBlocked] = useState(signUpBlockedByAge);
  const signingUp = step === "auth" && mode === "up";
  /** Fermer : une inscription commencée est confirmée. */
  const leave = useGuardedClose(closeAuth, {
    dirty: signingUp && Boolean(name.trim() || email.trim() || password || birth),
  });
  function toSignIn() {
    setStep("auth");
    setCode("");
    setPassword("");
    setConfirmPassword("");
    hideToast();
  }
  useBackLevel(step !== "auth" && !passwordFor, toSignIn);
  // Connexion d'un seul bloc : on resserre sur les écrans bas et, clavier
  // ouvert, on ne garde que le formulaire.
  const { height: winHeight } = useWindowDimensions();
  const tight = winHeight < 760;
  const tiny = winHeight < 680;
  const typing = keyboard > 0;

  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      (event) => setKeyboard(event.endCoordinates.height),
    );
    const hide = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setKeyboard(0),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((left) => left - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return countries;
    return countries.filter(
      (item) =>
        item.name.toLowerCase().includes(needle) ||
        item.dial.includes(needle) ||
        item.iso.toLowerCase().includes(needle),
    );
  }, [query]);

  function onPhoneChange(value: string) {
    const next = parsePhoneInput(value, country);
    if (next.country.iso !== country.iso) setCountry(next.country);
    setPhone(next.national);
  }

  function identifier() {
    if (via === "email") return email.trim().toLowerCase();
    return `+${country.dial}${phone}`;
  }

  function identifierOk() {
    if (via === "phone") {
      if (phone.length < country.min) {
        showToast(
          t("authPhoneTooShort")
            .replace("{country}", country.name)
            .replace("{n}", String(country.min)),
          "error",
        );
        return false;
      }
      return true;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      showToast(t("authEmailInvalid"), "error");
      return false;
    }
    return true;
  }

  async function requestReset() {
    if (!identifierOk()) return;
    setPending(true);
    try {
      const result = await authRequest("/api/auth/password-reset/request", {
        identifier: identifier(),
      });
      const minutes = Number(result.data.expiresInMinutes);
      showToast(
        Number.isFinite(minutes) && minutes > 0
          ? t("authResetSentIn").replace("{minutes}", String(minutes))
          : t("authResetSent"),
        "success",
      );
      noteCodeSent("password-reset", result.data);
      setCode("");
      setStep("code");
      setResendIn(45);
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : t("authSendFailed"),
        "error",
      );
    } finally {
      setPending(false);
    }
  }

  async function confirmReset() {
    if (!identifierOk()) return;
    if (!/^\d{6}$/.test(code)) {
      showToast(t("authCodeRequired"), "error");
      return;
    }
    if (password.length < MIN_PASSWORD) {
      showToast(
        t("authPasswordShort").replace("{n}", String(MIN_PASSWORD)),
        "error",
      );
      return;
    }
    if (password !== confirmPassword) {
      showToast(t("authPasswordMismatch"), "error");
      return;
    }
    setPending(true);
    try {
      await authRequest("/api/auth/password-reset/confirm", {
        identifier: identifier(),
        code,
        password,
        confirmPassword,
      });
      setPassword("");
      setConfirmPassword("");
      setCode("");
      setStep("auth");
      setMode("in");
      clearCode("password-reset");
      // Le serveur a fermé toutes les sessions : celle du compte ouvert aussi.
      if (passwordFor) await logout();
      showToast(t("authResetDone"), "success");
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : t("authResetFailed"),
        "error",
      );
    } finally {
      setPending(false);
    }
  }

  function pickCountry(next: CountryDial) {
    setCountry(next);
    setPhone((current) => parsePhoneInput(current, next).national);
    setPicking(false);
    setQuery("");
  }

  /** Connexion (e-mail ou numéro + mot de passe). */
  async function submit() {
    if (!identifierOk()) return;
    // À la connexion on ne juge pas la longueur : le serveur vérifie.
    if (!password) {
      showToast(t("authPasswordRequired"), "error");
      return;
    }
    setPending(true);
    try {
      // Le serveur lit l'identifiant, e-mail ou numéro, dans `email`.
      const result = await authRequest("/api/auth/sign-in/email", {
        email: identifier(),
        password,
      });
      if (!result.token) {
        throw new Error(t("authNoToken"));
      }
      // Compte avec mot de passe provisoire : l'écran de changement le reprend.
      rememberSignInPassword(password);
      await setToken(result.token);
      if (linkHint) {
        showToast(t("authLinkedHint"), "success");
        setLinkHint(null);
      }
    } catch (cause) {
      showToast(authErrorText(cause, t("authSignInFailed")), "error");
    } finally {
      setPending(false);
    }
  }

  /**
   * Création de compte : numéro, e-mail ou les deux (un seul suffit), dans
   * l'ordre du formulaire, puis les CGU.
   */
  async function signUp() {
    const mail = email.trim().toLowerCase();
    if (name.trim().length < 2) {
      showToast(t("authNameRequired"), "error");
      return;
    }
    if (!phone && !mail) {
      showToast(t("signUpContactRequired"), "error");
      return;
    }
    if (phone && phone.length < country.min) {
      showToast(
        t("authPhoneTooShort")
          .replace("{country}", country.name)
          .replace("{n}", String(country.min)),
        "error",
      );
      return;
    }
    if (mail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
      showToast(t("authEmailInvalid"), "error");
      return;
    }
    if (ageBlocked || signUpBlockedByAge()) {
      setAgeBlocked(true);
      showToast(t("signUpAgeBlocked"), "error");
      return;
    }
    const dateOfBirth = birthDateIso(birth);
    if (!dateOfBirth) {
      showToast(t("authBirthRequired"), "error");
      return;
    }
    if (password.length < MIN_PASSWORD) {
      showToast(
        t("authPasswordShort").replace("{n}", String(MIN_PASSWORD)),
        "error",
      );
      return;
    }
    if (!acceptedCgu) {
      showToast(t("cguRequired"), "error");
      return;
    }
    setPending(true);
    try {
      const result = await authRequest("/api/auth/sign-up/email", {
        email: mail,
        phone: phone ? `+${country.dial}${phone}` : "",
        // Sans numéro : indicatif du numéro WhatsApp provisoire.
        country: country.iso,
        name: name.trim(),
        dateOfBirth,
        acceptedTermsVersion: cgu.version,
        password,
      });
      if (!result.token) {
        throw new Error(t("authNoToken"));
      }
      // Page « Compte créé ! » (effet, puis le nom et « Découvrir ShipFeed »)
      // au lieu d'un toast ; posée avant le jeton : pas d'écran intermédiaire.
      showWelcome({ name: name.trim(), noPhone: !phone });
      hideToast();
      await setToken(result.token);
    } catch (cause) {
      const code = authErrorCode(cause);
      if (code === "AGE_TOO_YOUNG") {
        blockSignUpAfterAgeRefusal();
        setAgeBlocked(true);
      }
      // Déjà inscrit : on passe à la connexion, l'identifiant reste rempli
      // (le numéro s'il est pris, sinon l'e-mail).
      if (isAccountTaken(cause)) {
        setVia(code === "PHONE_TAKEN" || !mail ? "phone" : "email");
        setMode("in");
      }
      showToast(authErrorText(cause, t("authSignUpFailed")), "error");
    } finally {
      setPending(false);
    }
  }

  async function social(provider: SocialProvider) {
    setPending(true);
    hideToast();
    try {
      const { token } = await signInWithSocial(provider);
      await setToken(token);
      setLinkHint(null);
    } catch (cause) {
      if (
        cause instanceof ApiError &&
        (cause.body.code === "ACCOUNT_NOT_LINKED" ||
          /account_not_linked/i.test(cause.message))
      ) {
        // E-mail déjà inscrit : le serveur propose de relier ce réseau au
        // compte existant (preuve par code ou mot de passe).
        const ticket = cause.body.link;
        if (
          typeof ticket === "string" &&
          (cause.body.provider === "google" || cause.body.provider === "facebook")
        ) {
          setLinkTicket({ ticket, provider: cause.body.provider });
          return;
        }
        setLinkHint(provider);
        showToast(t("authSocialTaken"), "error");
        return;
      }
      showToast(
        cause instanceof Error ? friendlyError(cause) : t("authSocialFailed"),
        "error",
      );
    } finally {
      setPending(false);
    }
  }

  async function pickLocale(next: UserLocale) {
    setLangOpen(false);
    if (next === locale) return;
    await chooseGuestLocale(next);
    showToast(
      translate(
        next === "en"
          ? "languageUpdatedEn"
          : next === "pt"
            ? "languageUpdatedPt"
            : "languageUpdatedFr",
        next,
      ),
      "success",
    );
  }

  const lift = Platform.OS === "android" ? keyboard : 0;

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={leave}
    >
      <KeyboardAvoidingView
        style={[styles.frame, { backgroundColor: c.background }]}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ToastHost />
        {linkTicket ? (
          <SocialLinkSheet
            link={linkTicket}
            onClose={() => setLinkTicket(null)}
          />
        ) : null}
        <View
          style={[
            styles.page,
            {
              paddingTop: insets.top + 8,
              paddingBottom: Math.max(16, insets.bottom) + 12,
            },
          ]}
        >
          <View style={styles.head}>
            {signingUp ? (
              <View style={styles.brand}>
                <View style={[styles.brandIcon, { backgroundColor: c.emerald }]}>
                  <Ionicons name="bag-handle" size={18} color="#04281c" />
                </View>
                <Text
                  style={[styles.title, { color: c.text }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {/* Inscription : le grand titre est dans le formulaire. */}
                  <Text style={{ color: c.primary }}>Kwetu </Text>
                  <Text style={{ color: c.emerald }}>Shop</Text>
                </Text>
              </View>
            ) : (
              // Connexion : logo, nom et accroche (le titre est dessous).
              <View style={[styles.brand, styles.brandLogin]}>
                <Image
                  source={LOGO}
                  style={[styles.logo, tight && styles.logoTight]}
                  contentFit="contain"
                  accessibilityIgnoresInvertColors
                />
                <View style={styles.brandText}>
                  <Text style={styles.wordmark} numberOfLines={1}>
                    <Text style={{ color: c.primary }}>Kwetu </Text>
                    <Text style={{ color: c.emerald }}>Shop</Text>
                  </Text>
                </View>
              </View>
            )}
            <View style={styles.headActions}>
              <Pressable
                onPress={() => setLangOpen((value) => !value)}
                hitSlop={6}
                style={styles.langBtn}
                accessibilityRole="button"
                accessibilityLabel={`${t("language")} : ${
                  LANGUAGES.find((item) => item.value === locale)?.label ?? ""
                }`}
                accessibilityState={{ expanded: langOpen }}
              >
                <Ionicons name="language-outline" size={16} color={c.text} />
                <Text style={[styles.langCode, { color: c.text }]}>
                  {locale.toUpperCase()}
                </Text>
                <Ionicons
                  name={langOpen ? "chevron-up" : "chevron-down"}
                  size={12}
                  color={c.textMuted}
                />
              </Pressable>
              <Pressable
                onPress={leave}
                hitSlop={12}
                style={styles.close}
                accessibilityRole="button"
                accessibilityLabel={t("authClose")}
              >
                <Ionicons name="close" size={20} color={c.text} />
              </Pressable>
            </View>
          </View>
          {langOpen ? (
            <>
              {/* Toucher ailleurs ferme le menu (au-dessus du formulaire). */}
              <Pressable
                style={[StyleSheet.absoluteFill, { zIndex: 9 }]}
                onPress={() => setLangOpen(false)}
                accessibilityLabel={t("authClose")}
              />
              <View
                style={[
                  styles.langMenu,
                  {
                    top: insets.top + 50,
                    backgroundColor: c.sheet,
                    borderColor: c.cardBorder,
                  },
                ]}
              >
                {LANGUAGES.map((item) => {
                  const on = item.value === locale;
                  return (
                    <Pressable
                      key={item.value}
                      style={styles.langRow}
                      onPress={() => void pickLocale(item.value)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.langLabel, { color: c.text }]}>
                          {item.label}
                        </Text>
                        <Text style={[styles.langSub, { color: c.textMuted }]}>
                          {item.code}
                        </Text>
                      </View>
                      {on ? (
                        <Ionicons name="checkmark" size={18} color={c.emerald} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}
          {signingUp ? (
            <FormBody scroll lift={lift}>
              <SignUpForm
                country={country}
                onCountry={pickCountry}
                phone={phone}
                onPhone={onPhoneChange}
                email={email}
                onEmail={setEmail}
                name={name}
                onName={setName}
                birth={birth}
                onBirth={(value) => setBirth(formatBirthDateInput(value))}
                password={password}
                onPassword={setPassword}
                accepted={acceptedCgu}
                onAccepted={setAcceptedCgu}
                pending={pending}
                onSubmit={() => void signUp()}
                ageBlocked={ageBlocked}
                onUnblock={
                  __DEV__
                    ? () => {
                        clearSignUpAgeBlock();
                        setAgeBlocked(false);
                        hideToast();
                      }
                    : undefined
                }
                onSignIn={() => {
                  // Connexion avec ce qui est déjà saisi (numéro d'abord).
                  setVia(phone || !email.trim() ? "phone" : "email");
                  setMode("in");
                  hideToast();
                }}
              />
            </FormBody>
          ) : picking ? (
            // Choix de l'indicatif : la liste prend toute la hauteur libre.
            <View style={[styles.body, styles.bodyPick, { marginBottom: lift }]}>
              <View style={[styles.field, box]}>
                <Ionicons name="search" size={18} color="#8d8d98" />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder={t("authCountrySearch")}
                  placeholderTextColor={PLACEHOLDER}
                  style={input}
                  autoFocus
                />
              </View>
              <FlatList
                data={filtered}
                keyExtractor={(item) => item.iso + item.dial}
                keyboardShouldPersistTaps="handled"
                style={styles.pickList}
                renderItem={({ item }) => (
                  <Pressable
                    style={styles.countryRow}
                    onPress={() => pickCountry(item)}
                  >
                    <Text style={[styles.flag, { color: c.text }]}>
                      {item.flag}
                    </Text>
                    <Text style={[styles.countryName, { color: c.text }]}>
                      {item.name}
                    </Text>
                    <Text style={[styles.dial, { color: c.text }]}>
                      +{item.dial}
                    </Text>
                  </Pressable>
                )}
              />
              <Pressable onPress={() => setPicking(false)} style={styles.linkHit}>
                <Text style={[styles.switch, { color: c.emerald }]}>
                  {t("authCloseList")}
                </Text>
              </Pressable>
            </View>
          ) : (
            <LoginBody lift={lift} gap={tiny ? 6 : tight ? 8 : 10}>
              {step !== "auth" ? (
                // Mot de passe oublié / nouveau mot de passe : titre et aide.
                <View style={styles.heading}>
                  <Text
                    style={[
                      styles.loginTitle,
                      tight && styles.loginTitleTight,
                      { color: c.text },
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                    accessibilityRole="header"
                  >
                    {step === "code" || passwordFor ? t("authTitleCode") : t("authTitleForgot")}
                  </Text>
                  <Text style={[styles.loginSubtitle, { color: c.textMuted }]}>
                    {step === "code"
                      ? t("authHintCode")
                      : passwordFor
                        ? t("authHintChange")
                        : t("authHintForgot")}
                  </Text>
                </View>
              ) : typing || tiny ? null : (
                // Connexion : pas de grand titre, une phrase d'accueil.
                <Text style={[styles.loginSubtitle, { color: c.textMuted }]}>
                  {t("loginSubtitle")}
                </Text>
              )}

              {/* Google, Facebook, TikTok : à la connexion, clavier fermé. */}
              {step === "auth" && !typing ? (
                <>
                  <View style={[styles.socialStack, tight && styles.socialStackTight]}>
                    {SOCIALS.map((item) => {
                      const label = t(item.label);
                      return (
                        <Pressable
                          key={item.id}
                          style={({ pressed }) => [
                            styles.socialBtn,
                            tight && styles.socialBtnTight,
                            { backgroundColor: item.bg, borderColor: item.border },
                            (pressed || pending) && styles.dim,
                          ]}
                          onPress={() => void social(item.id)}
                          disabled={pending}
                          accessibilityRole="button"
                          accessibilityLabel={label}
                        >
                          <View style={styles.socialIcon}>
                            {item.id === "google" ? (
                              <GoogleMark />
                            ) : (
                              <Ionicons name={item.icon} size={20} color={item.ink} />
                            )}
                          </View>
                          {/* Pleine largeur + une ligne : sur Android 11 et moins
                              le gras est dessiné plus large que mesuré, le
                              dernier mot passait à la ligne et disparaissait. */}
                          <Text
                            style={[styles.socialText, { color: item.ink }]}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.8}
                          >
                            {label}
                          </Text>
                          <Ionicons
                            name="chevron-forward"
                            size={18}
                            color={item.ink}
                            style={styles.socialChevron}
                          />
                        </Pressable>
                      );
                    })}
                  </View>
                  {/* Continuer avec un réseau vaut acceptation : le serveur
                      conserve la version des CGU à la création du compte. */}
                  <View
                    style={[
                      styles.notice,
                      { backgroundColor: c.card, borderColor: BOX_BORDER },
                    ]}
                  >
                    <Ionicons
                      name="shield-checkmark-outline"
                      size={16}
                      color={c.emerald}
                    />
                    <Text style={[styles.noticeText, { color: c.textMuted }]}>
                      {t("loginTermsNotice")
                        .split(/(\{terms\}|\{privacy\})/)
                        .map((part, index) =>
                          part === "{terms}" || part === "{privacy}" ? (
                            <Text
                              key={index}
                              onPress={() =>
                                setLegalTab(
                                  part === "{terms}" ? "cgu" : "confidentialite",
                                )
                              }
                              accessibilityRole="link"
                              style={[styles.noticeLink, { color: c.emerald }]}
                            >
                              {part === "{terms}"
                                ? t("cguShort")
                                : t("cguPrivacyLink")}
                            </Text>
                          ) : (
                            part
                          ),
                        )}
                    </Text>
                  </View>
                  {linkHint ? (
                    <Text style={[styles.linkHint, { color: "#F59E0B" }]}>
                      {t("authLinkLater").replace("{provider}", linkHint)}
                    </Text>
                  ) : null}
                  <View style={styles.divider}>
                    <View
                      style={[styles.dividerLine, { backgroundColor: BOX_BORDER }]}
                    />
                    <Text
                      style={[
                        styles.dividerText,
                        { color: c.textMuted, backgroundColor: c.background },
                      ]}
                    >
                      {t("authOr")}
                    </Text>
                  </View>
                </>
              ) : null}

              <View style={styles.tabs}>
                {(["phone", "email"] as const).map((kind) => {
                  const on = via === kind;
                  const ink = on ? "#fff" : c.textMuted;
                  return (
                    <Pressable
                      key={kind}
                      style={[
                        styles.tab,
                        tight && styles.tabTight,
                        on && { backgroundColor: c.emerald },
                      ]}
                      onPress={() => setVia(kind)}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: on }}
                    >
                      {/* Icône dans le texte, texte étiré : rien n'est coupé. */}
                      <Text
                        style={[styles.tabText, { color: ink }]}
                        numberOfLines={1}
                      >
                        <Ionicons
                          name={kind === "phone" ? "call-outline" : "mail-outline"}
                          size={15}
                          color={ink}
                        />
                        {"  "}
                        {kind === "phone" ? t("authPhone") : t("authEmail")}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {via === "phone" ? (
                <View style={[styles.field, tight && styles.fieldTight, box]}>
                  <Pressable
                    style={styles.dialHit}
                    onPress={() => setPicking(true)}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={`${t("signUpCountryTitle")} : ${country.name} +${country.dial}`}
                  >
                    <Text
                      style={[styles.dialText, { color: c.text }]}
                      numberOfLines={1}
                    >
                      {country.flag}
                      {` +${country.dial} `}
                      <Ionicons name="chevron-down" size={13} color={c.textMuted} />
                    </Text>
                  </Pressable>
                  <View
                    style={[styles.fieldDivider, { backgroundColor: BOX_BORDER }]}
                  />
                  <TextInput
                    value={phone}
                    onChangeText={onPhoneChange}
                    keyboardType="phone-pad"
                    // Marge pour un numéro collé avec + et indicatif.
                    maxLength={country.max + 8}
                    autoComplete="tel"
                    textContentType="telephoneNumber"
                    placeholder={t("loginPhonePlaceholder")}
                    placeholderTextColor={PLACEHOLDER}
                    accessibilityLabel={t("authPhone")}
                    style={input}
                  />
                  {phone ? (
                    <Text
                      style={[
                        styles.fieldCount,
                        {
                          color:
                            phone.length >= country.min ? c.emerald : c.textMuted,
                        },
                      ]}
                    >
                      {phone.length}/{country.max}
                    </Text>
                  ) : null}
                </View>
              ) : (
                <View style={[styles.field, tight && styles.fieldTight, box]}>
                  <Ionicons name="mail-outline" size={18} color="#8d8d98" />
                  <TextInput
                    value={email}
                    onChangeText={setEmail}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="email"
                    keyboardType="email-address"
                    placeholder={t("authEmailPlaceholder")}
                    placeholderTextColor={PLACEHOLDER}
                    style={input}
                  />
                </View>
              )}

              {step === "code" ? (
                <View style={[styles.field, tight && styles.fieldTight, box]}>
                  <Ionicons name="key-outline" size={18} color="#8d8d98" />
                  <TextInput
                    value={code}
                    onChangeText={(value) =>
                      setCode(value.replace(/\D/g, "").slice(0, 6))
                    }
                    keyboardType="number-pad"
                    placeholder={t("authCode6")}
                    placeholderTextColor={PLACEHOLDER}
                    style={input}
                    maxLength={6}
                  />
                </View>
              ) : null}
              {step === "code" ? (
                <CodeCountdown codeKey="password-reset" valid={t("authCodeValidFor")} expired={t("authCodeExpired")} />
              ) : null}

              {step === "forgot" ? null : (
                <View style={[styles.field, tight && styles.fieldTight, box]}>
                  <Ionicons name="lock-closed-outline" size={18} color="#8d8d98" />
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={hidePass}
                    autoComplete={step === "code" ? "new-password" : "current-password"}
                    placeholder={
                      step === "code" ? t("authTitleCode") : t("authPassword")
                    }
                    placeholderTextColor={PLACEHOLDER}
                    style={input}
                  />
                  <Pressable
                    onPress={() => setHidePass((value) => !value)}
                    hitSlop={8}
                  >
                    <Ionicons
                      name={hidePass ? "eye-off-outline" : "eye-outline"}
                      size={20}
                      color="#8d8d98"
                    />
                  </Pressable>
                </View>
              )}

              {step === "code" ? (
                <View style={[styles.field, tight && styles.fieldTight, box]}>
                  <Ionicons name="lock-closed-outline" size={18} color="#8d8d98" />
                  <TextInput
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    secureTextEntry={hidePass}
                    autoComplete="new-password"
                    placeholder={t("authConfirmPassword")}
                    placeholderTextColor={PLACEHOLDER}
                    style={input}
                  />
                </View>
              ) : null}

              {step === "code" ? (
                <Pressable
                  onPress={() => void requestReset()}
                  disabled={pending || resendIn > 0}
                  style={styles.forgotHit}
                  accessibilityRole="button"
                >
                  <Text style={[styles.forgotText, { color: resendIn > 0 ? c.textMuted : c.emerald }]}>
                    {resendIn > 0
                      ? t("authResendIn").replace("{n}", String(resendIn))
                      : t("authResend")}
                  </Text>
                </Pressable>
              ) : null}

              {step === "auth" ? (
                <Pressable
                  onPress={() => {
                    setStep("forgot");
                    hideToast();
                  }}
                  style={styles.forgotHit}
                  accessibilityRole="button"
                >
                  <Text style={[styles.forgotText, { color: c.emerald }]}>
                    {t("loginForgot")}
                  </Text>
                </Pressable>
              ) : null}

              <Pressable
                style={({ pressed }) => [
                  styles.primary,
                  tight && styles.primaryTight,
                  (pressed || pending || (step === "code" && otp.expired)) && styles.dim,
                ]}
                onPress={() =>
                  void (step === "forgot"
                    ? requestReset()
                    : step === "code"
                      ? confirmReset()
                      : submit())
                }
                disabled={pending || (step === "code" && otp.expired)}
                accessibilityRole="button"
              >
                {pending ? (
                  <ActivityIndicator color="#04281c" style={styles.spinner} />
                ) : (
                  <Text style={styles.primaryText} numberOfLines={1}>
                    <Ionicons
                      name={step === "auth" ? "log-in-outline" : "key-outline"}
                      size={19}
                      color="#04281c"
                    />
                    {"  "}
                    {step === "forgot"
                      ? t("authSendCode")
                      : step === "code"
                        ? t("authSave")
                        : t("authTitleIn")}
                  </Text>
                )}
              </Pressable>

              <Pressable
                onPress={() => {
                  if (passwordFor) {
                    closeAuth();
                    return;
                  }
                  if (step !== "auth") {
                    toSignIn();
                    return;
                  }
                  setMode("up");
                  hideToast();
                }}
                style={styles.footerHit}
                accessibilityRole="button"
              >
                <Text style={[styles.footerText, { color: c.textMuted }]}>
                  {step !== "auth" ? (
                    <Text style={[styles.footerLink, { color: c.emerald }]}>
                      <Ionicons name="arrow-back" size={14} color={c.emerald} />
                      {"  "}
                      {passwordFor ? t("authBackToAccount") : t("authBackToSignIn")}
                    </Text>
                  ) : (
                    <>
                      {t("loginNoAccount")}{" "}
                      <Text style={[styles.footerLink, { color: c.emerald }]}>
                        {t("authTitleUp")}{"  "}
                        <Ionicons name="arrow-forward" size={14} color={c.emerald} />
                      </Text>
                    </>
                  )}
                </Text>
              </Pressable>
            </LoginBody>
          )}
        </View>
        <CguDrawer
          open={legalTab !== null}
          initialTab={legalTab ?? "cgu"}
          onClose={() => setLegalTab(null)}
        />
      </KeyboardAvoidingView>
    </Modal>
  );
}

/**
 * Formulaire défilant : avec la date de naissance, l'inscription dépasse la
 * hauteur des petits écrans. Pendant le choix du pays, la liste défile seule.
 */
function FormBody({
  scroll,
  lift,
  children,
}: {
  scroll: boolean;
  lift: number;
  children: ReactNode;
}) {
  if (!scroll) {
    return <View style={[styles.body, { marginBottom: lift }]}>{children}</View>;
  }
  return (
    <ScrollView
      style={{ flex: 1, marginBottom: lift }}
      contentContainerStyle={[styles.body, styles.bodyScroll]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  );
}

/**
 * Connexion : un seul bloc centré qui tient dans l'écran. Le défilement ne
 * s'active que si le contenu dépasse vraiment (très petit écran, grande
 * police système), pour ne jamais couper un bouton.
 */
function LoginBody({
  lift,
  gap,
  children,
}: {
  lift: number;
  gap: number;
  children: ReactNode;
}) {
  const [frame, setFrame] = useState(0);
  const [content, setContent] = useState(0);
  return (
    <ScrollView
      style={{ flex: 1, marginBottom: lift }}
      contentContainerStyle={[styles.body, styles.bodyScroll, { gap }]}
      onLayout={(event) => setFrame(event.nativeEvent.layout.height)}
      onContentSizeChange={(_, height) => setContent(height)}
      scrollEnabled={frame > 0 && content > frame + 1}
      bounces={false}
      overScrollMode="never"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1 },
  bodyScroll: { flex: 0, flexGrow: 1, paddingVertical: 4 },
  page: {
    flex: 1,
    paddingHorizontal: 22,
  },
  body: {
    flex: 1,
    justifyContent: "center",
    gap: 10,
    maxWidth: 440,
    width: "100%",
    alignSelf: "center",
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 8,
  },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flexShrink: 1,
  },
  headActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  langBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 34,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: "rgba(127,127,140,0.16)",
  },
  langCode: { fontSize: 13, fontWeight: "800" },
  langMenu: {
    position: "absolute",
    right: 22,
    zIndex: 10,
    elevation: 8,
    minWidth: 190,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 4,
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  langRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  langLabel: { fontSize: 15, fontWeight: "700" },
  langSub: { fontSize: 11, fontWeight: "600" },
  brandIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.emerald,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 20, fontWeight: "800", color: "#fff" },
  close: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: "rgba(127,127,140,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  brandLogin: { flex: 1 },
  logo: { width: 42, height: 42 },
  logoTight: { width: 36, height: 36 },
  brandText: { flex: 1, gap: 1 },
  wordmark: { fontSize: 20, fontWeight: "800", letterSpacing: -0.3 },
  bodyPick: { justifyContent: "flex-start", paddingTop: 8, gap: 8 },
  pickList: { flex: 1 },
  heading: { gap: 4, marginBottom: 2 },
  loginTitle: { fontSize: 28, fontWeight: "800", letterSpacing: -0.5 },
  loginTitleTight: { fontSize: 24 },
  loginSubtitle: { fontSize: 13, lineHeight: 18, fontWeight: "500" },
  socialStack: { gap: 8 },
  socialStackTight: { gap: 7 },
  socialBtn: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    // Place réservée à l'icône (à gauche) et au chevron (à droite).
    paddingHorizontal: 48,
  },
  socialBtnTight: { minHeight: 44 },
  socialIcon: { position: "absolute", left: 16, width: 22, alignItems: "center" },
  socialText: {
    flex: 1,
    textAlign: "center",
    fontSize: 15,
    fontWeight: "700",
    includeFontPadding: false,
  },
  socialChevron: { position: "absolute", right: 14, opacity: 0.75 },
  dim: { opacity: 0.7 },
  notice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  noticeText: { flex: 1, fontSize: 12, lineHeight: 16 },
  noticeLink: { fontWeight: "700" },
  linkHint: { fontSize: 12, lineHeight: 16, textAlign: "center" },
  divider: { height: 18, justifyContent: "center" },
  dividerLine: { position: "absolute", left: 0, right: 0, height: 1 },
  dividerText: {
    alignSelf: "center",
    minWidth: 56,
    paddingHorizontal: 10,
    textAlign: "center",
    fontSize: 12,
    fontWeight: "600",
  },
  tabs: {
    flexDirection: "row",
    backgroundColor: "rgba(127,127,140,0.14)",
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  tab: {
    flex: 1,
    justifyContent: "center",
    paddingVertical: 9,
    borderRadius: 10,
  },
  tabTight: { paddingVertical: 7 },
  tabText: { fontWeight: "700", fontSize: 13, textAlign: "center" },
  flag: { fontSize: 18 },
  dial: { fontWeight: "700", color: "#fff" },
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 50,
    borderWidth: 1,
  },
  fieldTight: { minHeight: 46 },
  fieldInput: { flex: 1, fontSize: 16, color: "#fff", paddingVertical: 10 },
  // Largeur de réserve : le gras n'est jamais coupé (Android).
  dialHit: { minWidth: 84, alignSelf: "stretch", justifyContent: "center" },
  dialText: { fontSize: 15, fontWeight: "700" },
  fieldDivider: { width: 1, alignSelf: "stretch", marginVertical: 12 },
  fieldCount: { minWidth: 34, textAlign: "right", fontSize: 12, fontWeight: "600" },
  countryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: HAIRLINE,
  },
  countryName: { flex: 1, color: "#fff", fontWeight: "600" },
  forgotHit: {
    alignSelf: "center",
    width: "70%",
    minHeight: 30,
    justifyContent: "center",
    marginTop: -2,
  },
  forgotText: { textAlign: "center", fontSize: 13, fontWeight: "700" },
  primary: {
    backgroundColor: colors.emerald,
    borderRadius: 14,
    minHeight: 50,
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  primaryTight: { minHeight: 46 },
  primaryText: {
    color: "#04281c",
    fontWeight: "800",
    fontSize: 16,
    textAlign: "center",
  },
  spinner: { alignSelf: "center" },
  footerHit: { minHeight: 40, justifyContent: "center" },
  footerText: { textAlign: "center", fontSize: 14, fontWeight: "600" },
  footerLink: { fontWeight: "800" },
  linkHit: { minHeight: 44, justifyContent: "center" },
  switch: {
    textAlign: "center",
    color: colors.emerald,
    fontWeight: "700",
    padding: 8,
  },
});
