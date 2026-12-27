import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BodyLine } from "@/components/legal/LegalArticle";
import { Modal } from "@/components/ui/Modal";
import { ShipButton } from "@/components/ui/ShipButton";
import { birthDateHint } from "@/src/birth-date";
import { countries, type CountryDial } from "@/src/countries";
import { useT } from "@/src/i18n";
import { formatLegalDate, useLegalDoc } from "@/src/legal";
import { keepsLeadingZero } from "@/src/phone";
import { usePrefs } from "@/src/prefs";
import { useColors } from "@/src/use-colors";

/** Minimum imposé par le serveur à la création d'un mot de passe. */
export const MIN_PASSWORD = 8;

/** Bordure des champs, lisible en thème clair comme sombre. */
export const BOX_BORDER = "rgba(127,127,140,0.30)";
export const PLACEHOLDER = "rgba(110,110,122,0.92)";
const WEAK = "#EF4444";
/** Navigateur : pas de contour bleu par-dessus la bordure verte de focus. */
export const NO_OUTLINE =
  Platform.OS === "web"
    ? ({ outlineStyle: "none", outlineWidth: 0 } as object)
    : null;

type FieldId = "name" | "phone" | "email" | "birth" | "password";

/** « RD Congo » → « rdcongo » : la recherche ignore accents et espaces. */
function searchKey(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

/** Ce qui manque pour un mot de passe solide (conseil sous la jauge). */
function passwordMissing(password: string) {
  return {
    letterCase: !(/[a-z]/.test(password) && /[A-Z]/.test(password)),
    digit: !/\d/.test(password),
    symbol: !/[^A-Za-z0-9]/.test(password) && password.length < 12,
  };
}

/**
 * Force du mot de passe, 0 (vide) à 4 (solide) : longueur, majuscules et
 * minuscules, chiffres, symboles (ou 12 caractères). Trop court = 1.
 */
export function passwordScore(password: string): 0 | 1 | 2 | 3 | 4 {
  if (!password) return 0;
  if (password.length < MIN_PASSWORD) return 1;
  let score = 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password) || password.length >= 12) score += 1;
  return Math.min(4, score) as 1 | 2 | 3 | 4;
}

type Props = {
  country: CountryDial;
  onCountry: (next: CountryDial) => void;
  phone: string;
  onPhone: (value: string) => void;
  email: string;
  onEmail: (value: string) => void;
  name: string;
  onName: (value: string) => void;
  birth: string;
  onBirth: (value: string) => void;
  password: string;
  onPassword: (value: string) => void;
  accepted: boolean;
  onAccepted: (value: boolean) => void;
  pending: boolean;
  onSubmit: () => void;
  onSignIn: () => void;
  /**
   * Refus d'âge récent sur cet appareil : l'inscription est fermée 24 h,
   * annoncé tout de suite (avant, le refus n'arrivait qu'à l'envoi).
   */
  ageBlocked?: boolean;
  /** Build de dev : lever le verrou pour retester. */
  onUnblock?: () => void;
};

/**
 * Création de compte : champs titrés (nom, téléphone, e-mail, naissance, mot
 * de passe), jauge de force en 4 segments, CGU à lire dans un tiroir avant de
 * cocher, puis « S'inscrire ». Couleurs du thème (clair / sombre).
 */
export function SignUpForm({
  country,
  onCountry,
  phone,
  onPhone,
  email,
  onEmail,
  name,
  onName,
  birth,
  onBirth,
  password,
  onPassword,
  accepted,
  onAccepted,
  pending,
  onSubmit,
  onSignIn,
  ageBlocked = false,
  onUnblock,
}: Props) {
  const c = useColors();
  const t = useT();
  const [focus, setFocus] = useState<FieldId | null>(null);
  const [hidePass, setHidePass] = useState(true);
  const [cguOpen, setCguOpen] = useState(false);
  const [countryOpen, setCountryOpen] = useState(false);
  // Après un « S'inscrire » sans CGU cochées, la ligne CGU est surlignée.
  const [tried, setTried] = useState(false);
  // Petits écrans (≤ 720 px de haut) : champs et espaces resserrés pour que
  // tout le formulaire tienne sans défiler.
  const compact = useWindowDimensions().height < 720;

  const score = passwordScore(password);
  const strength =
    score === 0
      ? null
      : password.length < MIN_PASSWORD
        ? {
            color: WEAK,
            label: t("pwTooShort").replace("{n}", String(MIN_PASSWORD)),
          }
        : score === 1
          ? { color: WEAK, label: t("pwWeak") }
          : score === 2
            ? { color: c.primary, label: t("pwFair") }
            : score === 3
              ? { color: c.emerald, label: t("pwGood") }
              : { color: c.emerald, label: t("pwStrong") };
  const missing = passwordMissing(password);
  const tip =
    password.length >= MIN_PASSWORD && score < 4
      ? [
          missing.letterCase ? t("pwTipCase") : null,
          missing.digit ? t("pwTipDigit") : null,
          missing.symbol ? t("pwTipSymbol") : null,
        ]
          .filter(Boolean)
          .join(", ")
      : "";

  const contactHint =
    !phone && email.trim()
      ? t("authHintEmailUp").replace("{dial}", country.dial)
      : t("signUpContactHint");

  if (ageBlocked) {
    return (
      <View style={styles.wrap}>
        <View style={styles.heading}>
          <Text style={[styles.title, { color: c.text }]}>
            {t("signUpTitle")}
          </Text>
        </View>
        <View
          style={[
            styles.blockedCard,
            { backgroundColor: c.card, borderColor: BOX_BORDER },
          ]}
        >
          <Ionicons name="hand-left-outline" size={26} color={c.primary} />
          <Text style={[styles.blockedText, { color: c.text }]}>
            {t("signUpAgeBlocked")}
          </Text>
        </View>
        <Pressable
          onPress={onSignIn}
          style={styles.signInHit}
          accessibilityRole="button"
        >
          <Text style={[styles.signInText, { color: c.emerald }]}>
            {t("signUpAgeBlockedHint")}
          </Text>
        </Pressable>
        {onUnblock ? (
          <Pressable
            onPress={onUnblock}
            style={styles.signInHit}
            accessibilityRole="button"
          >
            <Text style={[styles.signInText, { color: c.textMuted }]}>
              Débloquer l’inscription (dev)
            </Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  const input = (id: FieldId) => ({
    onFocus: () => setFocus(id),
    onBlur: () => setFocus((current) => (current === id ? null : current)),
    placeholderTextColor: PLACEHOLDER,
    style: [
      styles.input,
      compact && styles.inputCompact,
      { color: c.text },
      NO_OUTLINE,
    ],
  });

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      <View style={styles.heading}>
        <Text
          style={[styles.title, compact && styles.titleCompact, { color: c.text }]}
        >
          {t("signUpTitle")}
        </Text>
        {compact ? null : (
          <Text style={[styles.subtitle, { color: c.textMuted }]}>
            {t("signUpSubtitle")}
          </Text>
        )}
      </View>

      <Field label={t("signUpName")} focused={focus === "name"} compact={compact}>
        <TextInput
          value={name}
          onChangeText={onName}
          placeholder={t("signUpNamePlaceholder")}
          autoComplete="name"
          textContentType="name"
          autoCapitalize="words"
          returnKeyType="next"
          {...input("name")}
        />
      </Field>

      <Field
        label={t("authPhone")}
        focused={focus === "phone"}
        compact={compact}
        aside={
          phone
            ? `${phone.length}/${country.max} · ${
                keepsLeadingZero(country) ? t("authWithZero") : t("authWithoutZero")
              }`
            : null
        }
      >
        <Pressable
          onPress={() => setCountryOpen(true)}
          style={styles.dialBtn}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={`${t("signUpCountryTitle")} : ${country.name} +${country.dial}`}
        >
          <Text style={[styles.flag, { color: c.text }]}>{country.flag}</Text>
          <Text style={[styles.dial, { color: c.text }]}>+{country.dial}</Text>
          <Ionicons name="chevron-down" size={14} color={c.textMuted} />
        </Pressable>
        <View style={[styles.divider, { backgroundColor: BOX_BORDER }]} />
        <TextInput
          value={phone}
          onChangeText={onPhone}
          keyboardType="phone-pad"
          // Marge pour un numéro collé avec + et indicatif.
          maxLength={country.max + 8}
          autoComplete="tel"
          textContentType="telephoneNumber"
          placeholder={t("authDigits").replace("{n}", String(country.min))}
          {...input("phone")}
        />
      </Field>

      <Field label={t("authEmail")} focused={focus === "email"} compact={compact}>
        <TextInput
          value={email}
          onChangeText={onEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          placeholder={t("authEmailPlaceholder").replace(/\s+/g, " ")}
          {...input("email")}
        />
      </Field>
      <Text style={[styles.help, { color: c.textMuted }]}>{contactHint}</Text>

      <Field label={t("signUpBirth")} focused={focus === "birth"} compact={compact}>
        <TextInput
          value={birth}
          onChangeText={onBirth}
          keyboardType="number-pad"
          autoComplete="birthdate-full"
          textContentType="birthdate"
          maxLength={10}
          placeholder={t("signUpBirthPlaceholder")}
          accessibilityLabel={t("authBirthA11y")}
          {...input("birth")}
        />
      </Field>
      {birth ? (
        <Text style={[styles.help, { color: c.textMuted }]}>
          {birthDateHint(birth)}
        </Text>
      ) : null}

      <Field
        label={t("authPassword")}
        focused={focus === "password"}
        compact={compact}
        aside={
          strength ? (
            <Text style={{ color: strength.color, fontWeight: "800" }}>
              {strength.label}
              {tip ? (
                <Text style={{ color: c.textMuted, fontWeight: "600" }}>
                  {" · "}
                  {t("pwTip").replace("{what}", tip)}
                </Text>
              ) : null}
            </Text>
          ) : null
        }
      >
        <TextInput
          value={password}
          onChangeText={onPassword}
          secureTextEntry={hidePass}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="new-password"
          textContentType="newPassword"
          placeholder={t("signUpPasswordPlaceholder").replace(
            "{n}",
            String(MIN_PASSWORD),
          )}
          {...input("password")}
        />
        <Pressable
          onPress={() => setHidePass((value) => !value)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t("authPassword")}
        >
          <Ionicons
            name={hidePass ? "eye-off-outline" : "eye-outline"}
            size={20}
            color={c.textMuted}
          />
        </Pressable>
      </Field>
      {/* Jauge « split » : 4 segments qui se remplissent à la saisie. */}
      <View
        style={styles.meter}
        accessibilityRole="progressbar"
        accessibilityLabel={strength?.label ?? t("authPassword")}
        accessibilityValue={{ min: 0, max: 4, now: score }}
      >
        {[1, 2, 3, 4].map((step) => (
          <Segment
            key={step}
            on={score >= step}
            color={strength?.color ?? c.emerald}
          />
        ))}
      </View>

      <View
        style={[
          styles.cguRow,
          {
            borderColor: tried && !accepted ? c.primary : "transparent",
            backgroundColor:
              tried && !accepted ? `${c.primary}14` : "transparent",
          },
        ]}
      >
        <Pressable
          onPress={() => onAccepted(!accepted)}
          style={styles.cguCheckHit}
          hitSlop={6}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: accepted }}
          accessibilityLabel={`${t("cguAcceptPrefix")} ${t("cguShort")}`}
        >
          <View
            style={[
              styles.check,
              accepted
                ? { backgroundColor: c.emerald, borderColor: c.emerald }
                : { borderColor: BOX_BORDER, backgroundColor: c.card },
            ]}
          >
            {accepted ? (
              <Ionicons name="checkmark" size={16} color="#fff" />
            ) : null}
          </View>
          <Text style={[styles.cguText, { color: c.text }]}>
            {t("cguAcceptPrefix")}{" "}
            <Text
              style={[styles.cguLink, { color: c.emerald }]}
              onPress={() => setCguOpen(true)}
              suppressHighlighting
            >
              {t("cguShort")}
            </Text>
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setCguOpen(true)}
          style={[styles.readBtn, { borderColor: BOX_BORDER }]}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={`${t("cguRead")} : ${t("cguDrawerTitle")}`}
        >
          <Ionicons name="document-text-outline" size={14} color={c.text} />
          <Text style={[styles.readText, { color: c.text }]}>
            {t("cguRead")}
          </Text>
        </Pressable>
      </View>

      <ShipButton
        label={t("signUpSubmit")}
        busy={pending}
        onPress={() => {
          setTried(true);
          onSubmit();
        }}
        style={styles.submit}
      />

      <Pressable
        onPress={onSignIn}
        style={[styles.signInHit, compact && styles.signInCompact]}
        accessibilityRole="button"
      >
        <Text style={[styles.signInText, { color: c.textMuted }]}>
          {t("signUpHaveAccount")}{" "}
          <Text style={{ color: c.emerald, fontWeight: "800" }}>
            {t("authTitleIn")}
          </Text>
        </Text>
      </Pressable>

      <CguDrawer
        open={cguOpen}
        accepted={accepted}
        onClose={() => setCguOpen(false)}
        onAccept={() => {
          onAccepted(true);
          setCguOpen(false);
        }}
      />
      <CountryDrawer
        open={countryOpen}
        current={country}
        onClose={() => setCountryOpen(false)}
        onPick={(next) => {
          onCountry(next);
          setCountryOpen(false);
        }}
      />
    </View>
  );
}

function Field({
  label,
  focused,
  compact,
  aside,
  children,
}: {
  label: string;
  focused: boolean;
  compact: boolean;
  /** Petite info à droite du titre (compteur, force…) : pas de ligne en plus. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  const c = useColors();
  return (
    <View style={[styles.field, compact && styles.fieldCompact]}>
      <View style={styles.labelRow}>
        <Text style={[styles.label, { color: c.textMuted }]}>{label}</Text>
        {aside ? (
          <Text
            style={[styles.aside, { color: c.textMuted }]}
            numberOfLines={1}
          >
            {aside}
          </Text>
        ) : null}
      </View>
      <View
        style={[
          styles.box,
          compact && styles.boxCompact,
          {
            backgroundColor: c.card,
            borderColor: focused ? c.emerald : BOX_BORDER,
          },
        ]}
      >
        {children}
      </View>
    </View>
  );
}

/** Un segment de la jauge : se remplit (gauche → droite) quand il s'allume. */
function Segment({ on, color }: { on: boolean; color: string }) {
  const fill = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    fill.set(withTiming(on ? 1 : 0, { duration: 220 }));
  }, [on, fill]);
  const animated = useAnimatedStyle(() => ({
    width: `${fill.get() * 100}%`,
  }));
  return (
    <View style={[styles.segment, { backgroundColor: BOX_BORDER }]}>
      <Animated.View
        style={[styles.segmentFill, { backgroundColor: color }, animated]}
      />
    </View>
  );
}

export type DocTab = "cgu" | "confidentialite";

/**
 * Tiroir de lecture : CGU (et politique de confidentialité) en entier, à lire
 * avant de cocher. « J'ai lu et j'accepte » coche la case et referme.
 */
export function CguDrawer({
  open,
  accepted = false,
  initialTab = "cgu",
  onClose,
  onAccept,
}: {
  open: boolean;
  accepted?: boolean;
  initialTab?: DocTab;
  onClose: () => void;
  /** Absent : lecture seule (connexion Google, Facebook, TikTok). */
  onAccept?: () => void;
}) {
  const c = useColors();
  const t = useT();
  const insets = useSafeAreaInsets();
  const locale = usePrefs((state) => state.locale);
  const [tab, setTab] = useState<DocTab>(initialTab);
  // Chaque ouverture repart sur l'onglet demandé.
  const [openedFor, setOpenedFor] = useState(open);
  if (open !== openedFor) {
    setOpenedFor(open);
    if (open) setTab(initialTab);
  }
  const doc = useLegalDoc(tab);
  const date = locale === "fr" ? formatLegalDate(doc.updatedAt) : doc.updatedAt;

  return (
    <Modal
      visible={open}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.drawerFrame}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityLabel={t("authClose")}
        />
        <View
          style={[
            styles.drawer,
            {
              backgroundColor: c.sheet,
              paddingBottom: Math.max(insets.bottom, 14) + 6,
            },
          ]}
        >
          <View style={[styles.grab, { backgroundColor: BOX_BORDER }]} />
          <View style={styles.drawerHead}>
            <View
              style={[styles.drawerIcon, { backgroundColor: `${c.emerald}22` }]}
            >
              <Ionicons name="document-text" size={18} color={c.emerald} />
            </View>
            <Text
              style={[styles.drawerTitle, { color: c.text }]}
              numberOfLines={1}
            >
              {t("cguDrawerTitle")}
            </Text>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              style={[styles.drawerClose, { backgroundColor: `${c.text}12` }]}
              accessibilityRole="button"
              accessibilityLabel={t("authClose")}
            >
              <Ionicons name="close" size={18} color={c.text} />
            </Pressable>
          </View>

          <View style={[styles.tabs, { backgroundColor: `${c.text}0D` }]}>
            {(
              [
                { id: "cgu", label: t("cguTabTerms") },
                { id: "confidentialite", label: t("cguTabPrivacy") },
              ] as const
            ).map((item) => {
              const on = tab === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => setTab(item.id)}
                  style={[styles.tab, on && { backgroundColor: c.card }]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                >
                  <Text
                    style={[
                      styles.tabText,
                      { color: on ? c.text : c.textMuted },
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <ScrollView
            key={tab}
            style={styles.drawerScroll}
            contentContainerStyle={styles.drawerBody}
            showsVerticalScrollIndicator
          >
            <Text style={[styles.docTitle, { color: c.text }]}>
              {doc.title}
            </Text>
            <Text style={[styles.docMeta, { color: c.textMuted }]}>
              {t("cguVersion")
                .replace("{v}", doc.version)
                .replace("{date}", date)}
            </Text>
            {locale !== "fr" && t("cguFrenchOnly") ? (
              <Text style={[styles.docMeta, { color: c.textMuted }]}>
                {t("cguFrenchOnly")}
              </Text>
            ) : null}
            {doc.intro ? (
              <Text style={[styles.docIntro, { color: c.textMuted }]}>
                {doc.intro}
              </Text>
            ) : null}
            {doc.sections.map((section) => (
              <View
                key={section.title}
                style={[styles.docCard, { backgroundColor: `${c.text}08` }]}
              >
                <Text style={[styles.docSection, { color: c.text }]}>
                  {section.title}
                </Text>
                {section.body.map((line, index) => (
                  <BodyLine key={`${index}-${line.slice(0, 24)}`} line={line} />
                ))}
              </View>
            ))}
          </ScrollView>

          {!onAccept ? null : accepted ? (
            <View style={styles.acceptedRow}>
              <Ionicons name="checkmark-circle" size={18} color={c.emerald} />
              <Text style={[styles.acceptedText, { color: c.emerald }]}>
                {t("cguAccepted")}
              </Text>
            </View>
          ) : (
            <ShipButton
              label={t("cguAcceptAction")}
              icon="checkmark"
              onPress={onAccept}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

/** Tiroir de choix de l'indicatif (recherche par pays, code ou indicatif). */
function CountryDrawer({
  open,
  current,
  onClose,
  onPick,
}: {
  open: boolean;
  current: CountryDial;
  onClose: () => void;
  onPick: (next: CountryDial) => void;
}) {
  const c = useColors();
  const t = useT();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const needle = searchKey(query);
    if (!needle) return countries;
    return countries.filter(
      (item) =>
        searchKey(item.name).includes(needle) ||
        item.dial.startsWith(needle) ||
        item.iso.toLowerCase() === needle,
    );
  }, [query]);

  return (
    <Modal
      visible={open}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.drawerFrame}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityLabel={t("authClose")}
        />
        <View
          style={[
            styles.drawer,
            styles.countryDrawer,
            {
              backgroundColor: c.sheet,
              paddingBottom: Math.max(insets.bottom, 14),
            },
          ]}
        >
          <View style={[styles.grab, { backgroundColor: BOX_BORDER }]} />
          <View style={styles.drawerHead}>
            <Text
              style={[styles.drawerTitle, { color: c.text }]}
              numberOfLines={1}
            >
              {t("signUpCountryTitle")}
            </Text>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              style={[styles.drawerClose, { backgroundColor: `${c.text}12` }]}
              accessibilityRole="button"
              accessibilityLabel={t("authClose")}
            >
              <Ionicons name="close" size={18} color={c.text} />
            </Pressable>
          </View>
          <View
            style={[
              styles.box,
              { backgroundColor: c.card, borderColor: BOX_BORDER },
            ]}
          >
            <Ionicons name="search" size={18} color={c.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t("authCountrySearch")}
              placeholderTextColor={PLACEHOLDER}
              autoCorrect={false}
              style={[styles.input, { color: c.text }, NO_OUTLINE]}
            />
          </View>
          <FlatList
            data={filtered}
            keyExtractor={(item) => item.iso + item.dial}
            keyboardShouldPersistTaps="handled"
            style={styles.drawerScroll}
            initialNumToRender={20}
            renderItem={({ item }) => {
              const on = item.iso === current.iso && item.dial === current.dial;
              return (
                <Pressable
                  onPress={() => {
                    setQuery("");
                    onPick(item);
                  }}
                  style={[styles.countryRow, { borderBottomColor: BOX_BORDER }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[styles.flag, { color: c.text }]}>
                    {item.flag}
                  </Text>
                  <Text
                    style={[styles.countryName, { color: c.text }]}
                    numberOfLines={1}
                  >
                    {item.name}
                  </Text>
                  <Text style={[styles.countryDial, { color: c.textMuted }]}>
                    +{item.dial}
                  </Text>
                  {on ? (
                    <Ionicons name="checkmark" size={18} color={c.emerald} />
                  ) : null}
                </Pressable>
              );
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  wrapCompact: { gap: 5 },
  heading: { gap: 2, marginBottom: 2 },
  title: { fontSize: 24, fontWeight: "800", letterSpacing: -0.3 },
  titleCompact: { fontSize: 21 },
  subtitle: { fontSize: 13, fontWeight: "500" },
  field: { gap: 4 },
  fieldCompact: { gap: 3 },
  labelRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 8,
  },
  label: { fontSize: 11.5, fontWeight: "700", letterSpacing: 0.2 },
  aside: { flexShrink: 1, fontSize: 11, fontWeight: "600" },
  box: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
  boxCompact: { minHeight: 42 },
  input: { flex: 1, fontSize: 15, paddingVertical: 9 },
  inputCompact: { paddingVertical: 7 },
  dialBtn: { flexDirection: "row", alignItems: "center", gap: 4 },
  divider: { width: 1, alignSelf: "stretch", marginVertical: 12 },
  flag: { fontSize: 18 },
  dial: { fontSize: 15, fontWeight: "700" },
  help: { fontSize: 11.5, lineHeight: 15, marginTop: -2 },
  meter: { flexDirection: "row", gap: 6 },
  segment: { flex: 1, height: 4, borderRadius: 2, overflow: "hidden" },
  segmentFill: { height: "100%", borderRadius: 2 },
  cguRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 2,
    paddingHorizontal: 6,
    marginHorizontal: -6,
  },
  cguCheckHit: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 36,
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  cguText: { flex: 1, fontSize: 13.5, fontWeight: "600" },
  cguLink: { fontWeight: "800", textDecorationLine: "underline" },
  readBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    height: 30,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
  readText: { fontSize: 13, fontWeight: "700" },
  submit: { marginTop: 2 },
  blockedCard: {
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: 16,
    padding: 20,
  },
  blockedText: {
    fontSize: 15,
    fontWeight: "700",
    lineHeight: 21,
    textAlign: "center",
  },
  signInHit: { minHeight: 40, justifyContent: "center" },
  signInCompact: { minHeight: 34 },
  signInText: { textAlign: "center", fontSize: 13.5, fontWeight: "600" },
  drawerFrame: { flex: 1, justifyContent: "flex-end" },
  backdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  drawer: {
    height: "88%",
    maxWidth: 560,
    width: "100%",
    alignSelf: "center",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 12,
  },
  countryDrawer: { height: "75%" },
  grab: {
    alignSelf: "center",
    width: 42,
    height: 5,
    borderRadius: 3,
  },
  drawerHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  drawerIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  drawerTitle: { flex: 1, fontSize: 18, fontWeight: "800" },
  drawerClose: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  tabs: { flexDirection: "row", borderRadius: 12, padding: 4, gap: 4 },
  tab: {
    flex: 1,
    minHeight: 34,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  tabText: { fontSize: 13, fontWeight: "800" },
  drawerScroll: { flex: 1 },
  drawerBody: { gap: 12, paddingBottom: 12 },
  docTitle: { fontSize: 20, fontWeight: "800" },
  docMeta: { fontSize: 12, fontWeight: "600", marginTop: -6 },
  docIntro: { lineHeight: 20 },
  docCard: { gap: 8, borderRadius: 16, padding: 14 },
  docSection: { fontSize: 15, fontWeight: "800" },
  acceptedRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 48,
  },
  acceptedText: { fontSize: 15, fontWeight: "800" },
  countryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  countryName: { flex: 1, fontSize: 15, fontWeight: "600" },
  countryDial: { fontSize: 14, fontWeight: "700" },
});
