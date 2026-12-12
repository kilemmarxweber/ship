import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ToastHost } from "@/components/Toast";
import { SocialLinkSheet } from "@/components/auth/SocialLinkSheet";
import { ApiError, authRequest } from "@/src/api";
import { authErrorCode, authErrorText, isAccountTaken } from "@/src/auth-errors";
import {
  AGE_TOO_YOUNG_TEXT,
  birthDateHint,
  birthDateIso,
  blockSignUpAfterAgeRefusal,
  formatBirthDateInput,
  signUpBlockedByAge,
} from "@/src/birth-date";
import { countries, type CountryDial } from "@/src/countries";
import { useDeviceCountry } from "@/src/device-country";
import { translate, useT } from "@/src/i18n";
import { keepsLeadingZero, parsePhoneInput } from "@/src/phone";
import { usePrefs, type UserLocale } from "@/src/prefs";
import { useSession } from "@/src/session";
import {
  signInWithSocial,
  type SocialLinkTicket,
  type SocialProvider,
} from "@/src/social-auth";
import { colors } from "@/src/theme";
import { showToast, useToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { friendlyError } from "@/src/errors";

/** Minimum imposé par le serveur à la création d'un mot de passe. */
const MIN_PASSWORD = 8;

/** Choix de langue en haut de l'écran, avant même de se connecter. */
const LANGUAGES: { value: UserLocale; label: string; code: string }[] = [
  { value: "fr", label: "Français", code: "FR" },
  { value: "en", label: "English", code: "EN" },
  { value: "pt", label: "Português", code: "PT" },
];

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
  const insets = useSafeAreaInsets();
  const c = useColors();
  const t = useT();
  const locale = usePrefs((state) => state.locale);
  const chooseGuestLocale = usePrefs((state) => state.chooseGuestLocale);
  const [langOpen, setLangOpen] = useState(false);
  const [mode, setMode] = useState<"in" | "up">("in");
  const [step, setStep] = useState<"auth" | "forgot" | "code">("auth");
  const [code, setCode] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [via, setVia] = useState<"phone" | "email">("phone");
  // Indicatif : pays choisi, sinon le pays de la position vérifiée.
  const { country: hereCountry } = useDeviceCountry();
  const [pickedCountry, setCountry] = useState<CountryDial | null>(null);
  const country = pickedCountry ?? hereCountry;
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [birth, setBirth] = useState("");
  const [password, setPassword] = useState("");
  const [hidePass, setHidePass] = useState(true);
  const [pending, setPending] = useState(false);
  const [keyboard, setKeyboard] = useState(0);
  const [linkHint, setLinkHint] = useState<SocialProvider | null>(null);
  const [linkTicket, setLinkTicket] = useState<SocialLinkTicket | null>(null);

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
      setStep("code");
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

  async function submit() {
    if (!identifierOk()) return;
    // À la connexion on ne juge pas la longueur : le serveur vérifie.
    if (mode === "in" ? !password : password.length < MIN_PASSWORD) {
      showToast(
        mode === "in"
          ? t("authPasswordRequired")
          : t("authPasswordShort").replace("{n}", String(MIN_PASSWORD)),
        "error",
      );
      return;
    }
    if (mode === "up" && name.trim().length < 2) {
      showToast(t("authNameRequired"), "error");
      return;
    }
    const dateOfBirth = birthDateIso(birth);
    if (mode === "up" && signUpBlockedByAge()) {
      showToast(AGE_TOO_YOUNG_TEXT, "error");
      return;
    }
    if (mode === "up" && !dateOfBirth) {
      showToast(t("authBirthRequired"), "error");
      return;
    }
    setPending(true);
    try {
      const path =
        mode === "in" ? "/api/auth/sign-in/email" : "/api/auth/sign-up/email";
      const body =
        mode === "in"
          ? // Le serveur lit l'identifiant, e-mail ou numéro, dans `email`.
            { email: identifier(), password }
          : {
              email: via === "email" ? identifier() : "",
              phone: via === "phone" ? identifier() : "",
              // Sans numéro : indicatif du numéro WhatsApp provisoire.
              country: country.iso,
              name: name.trim(),
              dateOfBirth,
              password,
            };
      const result = await authRequest(path, body);
      if (!result.token) {
        throw new Error(t("authNoToken"));
      }
      await setToken(result.token);
      if (mode === "up" && via === "email") {
        showToast(t("authCreatedEmail"), "success");
      }
      if (linkHint) {
        showToast(t("authLinkedHint"), "success");
        setLinkHint(null);
      }
    } catch (cause) {
      if (mode === "up" && authErrorCode(cause) === "AGE_TOO_YOUNG") {
        blockSignUpAfterAgeRefusal();
      }
      // Déjà inscrit : on passe à la connexion, l'identifiant reste rempli.
      if (mode === "up" && isAccountTaken(cause)) setMode("in");
      showToast(
        authErrorText(
          cause,
          mode === "in" ? t("authSignInFailed") : t("authSignUpFailed"),
        ),
        "error",
      );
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
      onRequestClose={closeAuth}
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
            <View style={styles.brand}>
              <View style={[styles.brandIcon, { backgroundColor: c.emerald }]}>
                <Ionicons name="bag-handle" size={18} color="#04281c" />
              </View>
              <Text
                style={[styles.title, { color: c.text }]}
                numberOfLines={1}
              >
                {step === "forgot"
                  ? t("authTitleForgot")
                  : step === "code"
                    ? t("authTitleCode")
                    : mode === "in"
                      ? t("authTitleIn")
                      : t("authTitleUp")}
              </Text>
            </View>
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
                onPress={closeAuth}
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
          <FormBody scroll={!picking} lift={lift}>
            <Text style={[styles.hint, { color: c.textMuted }]}>
              {step === "forgot"
                ? t("authHintForgot")
                : step === "code"
                  ? t("authHintCode")
                  : via === "phone"
                    ? t("authHintPhone")
                    : mode === "up"
                      ? t("authHintEmailUp").replace("{dial}", country.dial)
                      : t("authHintEmailIn")}
            </Text>

            {step === "auth" ? (
              <View style={styles.socialStack}>
                {(
                  [
                    { id: "google" as const, label: t("authGoogle"), icon: "logo-google" as const },
                    { id: "facebook" as const, label: t("authFacebook"), icon: "logo-facebook" as const },
                    { id: "tiktok" as const, label: t("authTiktok"), icon: "logo-tiktok" as const },
                  ] as const
                ).map((item) => (
                  <Pressable
                    key={item.id}
                    style={[styles.socialBtn, { borderColor: c.cardBorder }]}
                    onPress={() => void social(item.id)}
                    disabled={pending}
                    accessibilityRole="button"
                    accessibilityLabel={item.label}
                  >
                    <Ionicons
                      name={item.icon}
                      size={18}
                      color={c.text}
                      style={styles.socialIcon}
                    />
                    {/* Pleine largeur + une ligne : sur Android 11 et moins le
                        gras est dessiné plus large que mesuré, le dernier mot
                        passait à la ligne et disparaissait. */}
                    <Text
                      style={[styles.socialText, { color: c.text }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                ))}
                <Text style={[styles.linkHint, { color: c.textMuted }]}>
                  {t("authSocialHint")}
                </Text>
                {linkHint ? (
                  <Text style={[styles.linkHint, { color: "#F59E0B" }]}>
                    {t("authLinkLater").replace("{provider}", linkHint)}
                  </Text>
                ) : null}
                <Text style={[styles.orLine, { color: c.textMuted }]}>
                  {t("authOr")}
                </Text>
              </View>
            ) : null}

            <View style={styles.tabs}>
              <Pressable
                style={[styles.tab, via === "phone" && styles.tabOn]}
                onPress={() => setVia("phone")}
              >
                <Ionicons
                  name="call-outline"
                  size={16}
                  color={via === "phone" ? "#fff" : colors.muted}
                />
                <Text
                  style={[styles.tabText, via === "phone" && styles.tabTextOn]}
                >
                  {t("authPhone")}
                </Text>
              </Pressable>
              <Pressable
                style={[styles.tab, via === "email" && styles.tabOn]}
                onPress={() => setVia("email")}
              >
                <Ionicons
                  name="mail-outline"
                  size={16}
                  color={via === "email" ? "#fff" : colors.muted}
                />
                <Text
                  style={[styles.tabText, via === "email" && styles.tabTextOn]}
                >
                  {t("authEmail")}
                </Text>
              </Pressable>
            </View>

            {picking ? (
              <View style={styles.picker}>
                <View style={styles.field}>
                  <Ionicons name="search" size={18} color="#8d8d98" />
                  <TextInput
                    value={query}
                    onChangeText={setQuery}
                    placeholder={t("authCountrySearch")}
                    placeholderTextColor="rgba(255,255,255,0.35)"
                    style={styles.fieldInput}
                    autoFocus
                  />
                </View>
                <FlatList
                  data={filtered}
                  keyExtractor={(item) => item.iso + item.dial}
                  keyboardShouldPersistTaps="handled"
                  style={{ maxHeight: 220 }}
                  renderItem={({ item }) => (
                    <Pressable
                      style={styles.countryRow}
                      onPress={() => pickCountry(item)}
                    >
                      <Text style={styles.flag}>{item.flag}</Text>
                      <Text style={styles.countryName}>{item.name}</Text>
                      <Text style={styles.dial}>+{item.dial}</Text>
                    </Pressable>
                  )}
                />
                <Pressable onPress={() => setPicking(false)}>
                  <Text style={styles.switch}>{t("authCloseList")}</Text>
                </Pressable>
              </View>
            ) : (
              <>
                {via === "phone" ? (
                  <View style={styles.phoneRow}>
                    <Pressable
                      style={styles.dialBtn}
                      onPress={() => setPicking(true)}
                    >
                      <Text style={styles.flag}>{country.flag}</Text>
                      <Text style={styles.dial}>+{country.dial}</Text>
                      <Ionicons
                        name="chevron-down"
                        size={14}
                        color={colors.muted}
                      />
                    </Pressable>
                    <View style={[styles.field, { flex: 1 }]}>
                      <Ionicons
                        name="phone-portrait-outline"
                        size={18}
                        color="#8d8d98"
                      />
                      <TextInput
                        value={phone}
                        onChangeText={onPhoneChange}
                        keyboardType="phone-pad"
                        // Marge pour un numéro collé avec + et indicatif.
                        maxLength={country.max + 8}
                        autoComplete="tel"
                        placeholder={t("authDigits").replace(
                          "{n}",
                          String(country.min),
                        )}
                        placeholderTextColor="rgba(255,255,255,0.35)"
                        style={styles.fieldInput}
                      />
                    </View>
                  </View>
                ) : (
                  <View style={styles.field}>
                    <Ionicons name="mail-outline" size={18} color="#8d8d98" />
                    <TextInput
                      value={email}
                      onChangeText={setEmail}
                      autoCapitalize="none"
                      autoCorrect={false}
                      keyboardType="email-address"
                      placeholder={t("authEmailPlaceholder")}
                      placeholderTextColor="rgba(255,255,255,0.35)"
                      style={styles.fieldInput}
                    />
                  </View>
                )}
                {via === "phone" ? (
                  <Text style={styles.counter}>
                    {phone.length}/{country.max} · {country.name} ·{" "}
                    {keepsLeadingZero(country)
                      ? t("authWithZero")
                      : t("authWithoutZero")}
                  </Text>
                ) : null}

                {step === "auth" && mode === "up" ? (
                  <View style={styles.field}>
                    <Ionicons name="person-outline" size={18} color="#8d8d98" />
                    <TextInput
                      value={name}
                      onChangeText={setName}
                      placeholder={t("authFullName")}
                      placeholderTextColor="rgba(255,255,255,0.35)"
                      style={styles.fieldInput}
                    />
                  </View>
                ) : null}
                {step === "auth" && mode === "up" ? (
                  <>
                    <View style={styles.field}>
                      <Ionicons
                        name="calendar-outline"
                        size={18}
                        color="#8d8d98"
                      />
                      <TextInput
                        value={birth}
                        onChangeText={(value) =>
                          setBirth(formatBirthDateInput(value))
                        }
                        keyboardType="number-pad"
                        autoComplete="birthdate-full"
                        textContentType="birthdate"
                        maxLength={10}
                        placeholder={t("authBirthPlaceholder")}
                        placeholderTextColor="rgba(255,255,255,0.35)"
                        style={styles.fieldInput}
                        accessibilityLabel={t("authBirthA11y")}
                      />
                    </View>
                    <Text style={styles.counter}>{birthDateHint(birth)}</Text>
                  </>
                ) : null}

                {step === "code" ? (
                  <View style={styles.field}>
                    <Ionicons name="key-outline" size={18} color="#8d8d98" />
                    <TextInput
                      value={code}
                      onChangeText={(value) =>
                        setCode(value.replace(/\D/g, "").slice(0, 6))
                      }
                      keyboardType="number-pad"
                      placeholder={t("authCode6")}
                      placeholderTextColor="rgba(255,255,255,0.35)"
                      style={styles.fieldInput}
                      maxLength={6}
                    />
                  </View>
                ) : null}

                {step === "forgot" ? null : (
                  <View style={styles.field}>
                    <Ionicons
                      name="lock-closed-outline"
                      size={18}
                      color="#8d8d98"
                    />
                    <TextInput
                      value={password}
                      onChangeText={setPassword}
                      secureTextEntry={hidePass}
                      placeholder={
                        step === "code"
                          ? t("authTitleCode")
                          : mode === "up"
                            ? t("authPasswordMin").replace(
                                "{n}",
                                String(MIN_PASSWORD),
                              )
                            : t("authPassword")
                      }
                      placeholderTextColor="rgba(255,255,255,0.35)"
                      style={styles.fieldInput}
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
                  <View style={styles.field}>
                    <Ionicons
                      name="lock-closed-outline"
                      size={18}
                      color="#8d8d98"
                    />
                    <TextInput
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                      secureTextEntry={hidePass}
                      placeholder={t("authConfirmPassword")}
                      placeholderTextColor="rgba(255,255,255,0.35)"
                      style={styles.fieldInput}
                    />
                  </View>
                ) : null}

                <Pressable
                  style={styles.primary}
                  onPress={() =>
                    void (step === "forgot"
                      ? requestReset()
                      : step === "code"
                        ? confirmReset()
                        : submit())
                  }
                  disabled={pending}
                >
                  {pending ? (
                    <ActivityIndicator color="#04281c" />
                  ) : (
                    <>
                      <Ionicons
                        name={
                          step === "auth" && mode === "up"
                            ? "person-add-outline"
                            : step === "auth"
                              ? "log-in-outline"
                              : "key-outline"
                        }
                        size={20}
                        color="#04281c"
                      />
                      <Text style={styles.primaryText}>
                        {step === "forgot"
                          ? t("authSendCode")
                          : step === "code"
                            ? t("authSave")
                            : mode === "in"
                              ? t("authTitleIn")
                              : t("authCreate")}
                      </Text>
                    </>
                  )}
                </Pressable>
                {step === "auth" && mode === "in" ? (
                  <Pressable
                    onPress={() => {
                      setStep("forgot");
                      hideToast();
                    }}
                    style={styles.linkHit}
                  >
                    <Text style={[styles.switch, { color: c.text }]}>
                      {t("authTitleForgot")}
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => {
                    if (step !== "auth") {
                      setStep("auth");
                      setCode("");
                      setPassword("");
                      setConfirmPassword("");
                      hideToast();
                      return;
                    }
                    setMode(mode === "in" ? "up" : "in");
                    hideToast();
                  }}
                  style={styles.linkHit}
                >
                  <Text style={styles.switch}>
                    {step !== "auth"
                      ? t("authBackToSignIn")
                      : mode === "in"
                        ? t("authTitleUp")
                        : t("authHaveAccount")}
                  </Text>
                </Pressable>
              </>
            )}
          </FormBody>
        </View>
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

const styles = StyleSheet.create({
  frame: { flex: 1 },
  bodyScroll: { flex: 0, flexGrow: 1, paddingVertical: 8 },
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
    backgroundColor: "rgba(255,255,255,0.12)",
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
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  hint: { color: colors.muted, fontSize: 13 },
  socialStack: { gap: 8, marginBottom: 4 },
  socialBtn: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255,255,255,0.06)",
    // Place réservée à l'icône (à gauche) et symétrique à droite.
    paddingHorizontal: 44,
  },
  socialIcon: { position: "absolute", left: 16 },
  socialText: {
    flex: 1,
    textAlign: "center",
    fontSize: 15,
    fontWeight: "700",
    includeFontPadding: false,
  },
  linkHint: { fontSize: 12, lineHeight: 16, textAlign: "center" },
  orLine: {
    textAlign: "center",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 2,
  },
  tabs: {
    flexDirection: "row",
    backgroundColor: "rgba(255,255,255,0.08)",
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  tab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 8,
    borderRadius: 10,
  },
  tabOn: { backgroundColor: colors.emerald },
  tabText: { fontWeight: "700", color: colors.muted, fontSize: 13 },
  tabTextOn: { color: "#fff" },
  phoneRow: { flexDirection: "row", gap: 8 },
  dialBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 12,
    paddingHorizontal: 10,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  flag: { fontSize: 18 },
  dial: { fontWeight: "700", color: "#fff" },
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 50,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  fieldInput: { flex: 1, fontSize: 16, color: "#fff", paddingVertical: 10 },
  counter: { color: colors.muted, fontSize: 12, marginTop: -4 },
  picker: { gap: 8 },
  countryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255,255,255,0.08)",
  },
  countryName: { flex: 1, color: "#fff", fontWeight: "600" },
  primary: {
    backgroundColor: colors.emerald,
    borderRadius: 14,
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  primaryText: { color: "#04281c", fontWeight: "800", fontSize: 16 },
  linkHit: { minHeight: 44, justifyContent: "center" },
  switch: {
    textAlign: "center",
    color: colors.emerald,
    fontWeight: "700",
    padding: 8,
  },
});
