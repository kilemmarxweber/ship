import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { Modal } from "@/components/ui/Modal";
import { countries, digitsOnly, type CountryDial } from "@/src/countries";
import { useDeviceCountry } from "@/src/device-country";
import {
  composePhone,
  isValidNational,
  parsePhoneInput,
  splitPhone,
} from "@/src/phone";
import { colors, darkColors, type ThemeColors } from "@/src/theme";

function normalize(text: string) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/**
 * Numéro de téléphone international : indicatif pays (tous les pays, recherche)
 * + numéro national limité au nombre de chiffres du pays.
 * Par défaut : le pays où se trouve l'utilisateur.
 *
 * `value` / `onChange` en E.164 (« +243812345678 », ou « » si vide).
 */
export function PhoneField({
  value,
  onChange,
  placeholder,
  accentColor = colors.emerald,
  palette,
}: {
  value: string;
  onChange: (e164: string) => void;
  placeholder?: string;
  accentColor?: string;
  /** Écran qui suit le thème clair / sombre (sinon : style sombre). */
  palette?: ThemeColors;
}) {
  const fenetre = useFenetre();
  const insets = useSafeAreaInsets();
  // La liste des pays suit le même thème que le champ.
  const p = palette ?? darkColors;
  const box = { backgroundColor: p.fieldBg, borderColor: p.fieldBorder };
  const { country: here, locating: locatingHere } = useDeviceCountry();
  const [pickedIso, setPickedIso] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const hint = pickedIso ?? here.iso;
  // Numéro vide et pays pas encore choisi : on attend la position vérifiée.
  const locating = locatingHere && !pickedIso && !digitsOnly(value);
  const { country, national } = useMemo(() => {
    if (!digitsOnly(value)) {
      return {
        country: countries.find((c) => c.iso === hint) ?? here,
        national: "",
      };
    }
    return splitPhone(value, hint);
  }, [value, hint, here]);

  const list = useMemo(() => {
    const q = normalize(query.trim().replace(/^\+/, ""));
    const rows = q
      ? countries.filter(
          (c) =>
            normalize(c.name).includes(q) ||
            c.dial.startsWith(q) ||
            c.iso.toLowerCase() === q,
        )
      : countries;
    // Pays actuel puis pays détecté en tête de liste.
    const top = [country, here].filter(
      (c, i, arr) => rows.includes(c) && arr.indexOf(c) === i,
    );
    return [...top, ...rows.filter((c) => !top.includes(c))];
  }, [query, country, here]);

  function setNational(text: string) {
    // « 0812… », « +243 812… » collé : même lecture qu'à l'inscription
    // (le 0 reste pour la Côte d'Ivoire et le Congo-Brazzaville).
    const next = parsePhoneInput(text, country);
    if (next.country.iso !== country.iso) setPickedIso(next.country.iso);
    onChange(
      next.national ? composePhone(next.country.dial, next.national) : "",
    );
  }

  function pick(next: CountryDial) {
    setPickedIso(next.iso);
    setOpen(false);
    setQuery("");
    onChange(
      national ? composePhone(next.dial, national.slice(0, next.max)) : "",
    );
  }

  const count = national.length;
  const ok = isValidNational(country, national);
  const lengthLabel =
    country.min === country.max
      ? `${country.max} chiffres`
      : `${country.min} à ${country.max} chiffres`;

  return (
    <View style={{ gap: 4 }}>
      <View style={styles.row}>
        <Pressable
          onPress={() => setOpen(true)}
          style={[styles.dialBtn, palette && [styles.boxed, box]]}
          accessibilityRole="button"
          accessibilityLabel={`Indicatif ${country.name} +${country.dial}, changer de pays`}
        >
          {locating ? (
            <>
              <ActivityIndicator size="small" color={accentColor} />
              <Text
                style={[styles.locating, palette && { color: palette.textMuted }]}
              >
                Position…
              </Text>
            </>
          ) : (
            <>
              <Flag country={country} />
              <Text style={[styles.dial, palette && { color: palette.text }]}>
                +{country.dial}
              </Text>
              <Ionicons
                name="chevron-down"
                size={14}
                color={palette ? palette.textMuted : colors.muted}
              />
            </>
          )}
        </Pressable>
        <TextInput
          value={national}
          onChangeText={setNational}
          editable={!locating}
          keyboardType="phone-pad"
          autoComplete="tel"
          // Marge pour un numéro collé avec + et indicatif.
          maxLength={country.max + 8}
          placeholder={placeholder ?? lengthLabel}
          placeholderTextColor={
            palette ? palette.textMuted : "rgba(255,255,255,0.35)"
          }
          style={[
            styles.input,
            palette && [box, { color: palette.text }],
            count > 0 && { borderColor: ok ? `${accentColor}88` : "#FF453A88" },
          ]}
          accessibilityLabel={placeholder ?? "Numéro de téléphone"}
        />
      </View>
      <Text
        style={[
          styles.counter,
          palette && { color: palette.textMuted },
          count > 0 && ok && { color: accentColor },
        ]}
      >
        {locating
          ? "Vérification de ta position pour l’indicatif…"
          : `${count}/${country.max} · ${country.name}${count > 0 && !ok ? ` · ${lengthLabel}` : ""}`}
      </Text>

      <Modal
        visible={open}
        transparent
        animationType="slide"
        onRequestClose={() => setOpen(false)}
      >
        <Pressable style={[styles.backdrop, fenetre.fond]} onPress={() => setOpen(false)} />
        <View style={[styles.sheet, { backgroundColor: p.sheet, paddingBottom: insets.bottom + 12 }, fenetre.feuille]}>
          <View style={[styles.grabber, { backgroundColor: p.fieldBorder }]} />
          <View style={styles.sheetHead}>
            <Text style={[styles.sheetTitle, { color: p.text }]}>Indicatif du pays</Text>
            <Pressable
              onPress={() => setOpen(false)}
              hitSlop={10}
              accessibilityLabel="Fermer"
            >
              <Ionicons name="close" size={22} color={p.text} />
            </Pressable>
          </View>
          <View style={[styles.search, styles.boxed, box]}>
            <Ionicons name="search" size={18} color={p.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Pays ou indicatif (ex. 243)"
              placeholderTextColor={p.textMuted}
              style={[styles.searchInput, { color: p.text }]}
              autoCorrect={false}
            />
          </View>
          <FlatList
            data={list}
            keyExtractor={(item) => item.iso}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={20}
            style={{ flexGrow: 0 }}
            renderItem={({ item }) => {
              const on = item.iso === country.iso;
              return (
                <Pressable
                  onPress={() => pick(item)}
                  style={[styles.countryRow, on && styles.countryOn]}
                >
                  <Flag country={item} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.countryName, { color: p.text }]} numberOfLines={1}>
                      {item.name}
                    </Text>
                    {item.iso === here.iso ? (
                      <Text style={[styles.here, { color: p.emerald }]}>Ta position</Text>
                    ) : null}
                  </View>
                  <Text style={[styles.countryDial, { color: p.textMuted }]}>+{item.dial}</Text>
                  {on ? (
                    <Ionicons name="checkmark" size={18} color={accentColor} />
                  ) : null}
                </Pressable>
              );
            }}
            ListEmptyComponent={
              <Text style={[styles.empty, { color: p.textMuted }]}>Aucun pays trouvé</Text>
            }
          />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 8 },
  boxed: { borderWidth: 1 },
  dialBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 50,
    borderRadius: 14,
    paddingHorizontal: 12,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  flag: { fontSize: 20 },
  flagImg: { width: 24, height: 17, borderRadius: 3 },
  dial: { color: "#fff", fontWeight: "800", fontSize: 15 },
  locating: { color: colors.muted, fontWeight: "700", fontSize: 12 },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 50,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "transparent",
    paddingHorizontal: 14,
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: 0.5,
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  counter: { color: colors.muted, fontSize: 11, fontWeight: "600" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: {
    maxHeight: "75%",
    backgroundColor: "#141416",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 10,
  },
  grabber: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.2)",
  },
  sheetHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sheetTitle: { color: "#fff", fontSize: 17, fontWeight: "900" },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 46,
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  searchInput: { flex: 1, minWidth: 0, color: "#fff", fontSize: 15 },
  countryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 8,
    borderRadius: 12,
  },
  countryOn: { backgroundColor: "rgba(127,127,140,0.14)" },
  countryName: { color: "#fff", fontWeight: "700", fontSize: 15 },
  here: { color: colors.emerald, fontSize: 11, fontWeight: "700" },
  countryDial: { color: colors.muted, fontWeight: "800" },
  empty: { color: colors.muted, textAlign: "center", padding: 20 },
});

/**
 * Drapeau : emoji sur mobile ; image sur le web (Windows n'affiche pas les
 * emojis drapeaux, seulement les lettres du pays).
 */
function Flag({ country }: { country: CountryDial }) {
  if (Platform.OS !== "web") {
    return <Text style={styles.flag}>{country.flag}</Text>;
  }
  return (
    <Image
      source={{ uri: `https://flagcdn.com/w40/${country.iso.toLowerCase()}.png` }}
      style={styles.flagImg}
      contentFit="cover"
      cachePolicy="memory-disk"
      accessibilityLabel={country.name}
    />
  );
}
