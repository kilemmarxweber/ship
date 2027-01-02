import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { Modal } from "@/components/ui/Modal";
import { api } from "@/src/api";
import type { Country } from "@/src/cities";
import { friendlyError } from "@/src/errors";
import { colors, darkColors, lightColors, type ThemeColors } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type Place = {
  name: string;
  province: { id: string; name: string } | null;
  lat: number;
  lng: number;
};

function Sheet({
  label,
  title,
  hint,
  onOpen,
  children,
}: {
  label: string;
  title: string;
  hint: string;
  onOpen?: () => void;
  children: (close: () => void) => ReactNode;
}) {
  const fenetre = useFenetre();
  const styles = useStyles();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <Pressable
        onPress={() => {
          onOpen?.();
          setOpen(true);
        }}
        style={styles.link}
        accessibilityRole="button"
      >
        <Ionicons name="add" size={16} color={c.primary} />
        <Text style={[styles.linkText, { color: c.primary }]}>{label}</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <Pressable style={[styles.backdrop, fenetre.fond]} onPress={close} accessibilityLabel="Fermer" />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }, fenetre.feuille]}>
            <View style={styles.head}>
              <Text style={styles.title}>{title}</Text>
              <Pressable onPress={close} hitSlop={10} accessibilityLabel="Fermer">
                <Ionicons name="close" size={22} color={c.text} />
              </Pressable>
            </View>
            <Text style={styles.hint}>{hint}</Text>
            {children(close)}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

function useAdd() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  async function run<T>(action: () => Promise<T>, fallback: string): Promise<T | null> {
    setBusy(true);
    try {
      return await action();
    } catch (cause) {
      showToast(cause instanceof Error ? friendlyError(cause) : fallback, "error");
      return null;
    } finally {
      setBusy(false);
    }
  }
  const create = <T,>(body: object) =>
    run(async () => {
      const done = await api<T>("/api/admin/geo", { method: "POST", body: JSON.stringify(body) });
      await queryClient.invalidateQueries({ queryKey: ["geo-cities"] });
      return done;
    }, "Ajout impossible");
  return { busy, run, create };
}

/** Équipe Kuetu Shop : ouvre une ville. Position et province viennent de la recherche. */
export function AddCity({
  country,
  search,
  onAdded,
}: {
  country: Country;
  /** Nom déjà tapé dans la liste. */
  search: string;
  onAdded: (cityId: string) => void;
}) {
  const c = useColors();
  const styles = useStyles();
  const { busy, run, create } = useAdd();
  const [name, setName] = useState("");
  const [places, setPlaces] = useState<Place[] | null>(null);

  async function find(text: string) {
    if (text.trim().length < 2) return;
    const found = await run(
      () =>
        api<{ places: Place[] }>(
          `/api/admin/geo/search?country=${country.iso2}&q=${encodeURIComponent(text.trim())}`,
        ),
      "Recherche indisponible",
    );
    setPlaces(found?.places ?? null);
  }

  return (
    <Sheet
      label="Ajouter une ville"
      title={`Ajouter une ville · ${country.name}`}
      hint="La ville sera proposée à tous. La livraison y reste fermée tant qu’aucune zone n’est ouverte."
      onOpen={() => {
        setName(search);
        setPlaces(null);
        void find(search);
      }}
    >
      {(close) => (
        <>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TextInput
              value={name}
              onChangeText={setName}
              onSubmitEditing={() => void find(name)}
              returnKeyType="search"
              autoCorrect={false}
              placeholder="Nom de la ville"
              placeholderTextColor={c.textMuted}
              style={[styles.input, { flex: 1 }]}
              accessibilityLabel="Nom de la ville"
            />
            <Pressable
              disabled={busy || name.trim().length < 2}
              onPress={() => void find(name)}
              style={[styles.button, name.trim().length < 2 && { opacity: 0.5 }]}
              accessibilityRole="button"
            >
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Chercher</Text>}
            </Pressable>
          </View>
          {places?.length === 0 ? (
            <Text style={styles.hint}>
              Aucune ville de ce nom trouvée ({country.name}). Vérifie l’orthographe.
            </Text>
          ) : null}
          <ScrollView style={{ maxHeight: 280 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
            {(places ?? []).map((place) => (
              <Pressable
                key={`${place.lat},${place.lng}`}
                disabled={busy}
                onPress={async () => {
                  const done = await create<{ city: { id: string } }>({
                    kind: "city",
                    countryIso: country.iso2,
                    ...place,
                  });
                  if (!done) return;
                  showToast(`${place.name} ajoutée`, "success");
                  close();
                  onAdded(done.city.id);
                }}
                style={styles.row}
                accessibilityRole="button"
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.rowName} numberOfLines={1}>
                    {place.name}
                  </Text>
                  <Text style={styles.hint} numberOfLines={1}>
                    {[place.province?.name, `${place.lat.toFixed(3)}, ${place.lng.toFixed(3)}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </View>
                <Ionicons name="add-circle" size={22} color={colors.emerald} />
              </Pressable>
            ))}
          </ScrollView>
        </>
      )}
    </Sheet>
  );
}

const COUNTRY_FIELDS = [
  ["name", "Nom du pays"],
  ["iso2", "Code à 2 lettres (ex. GA)"],
  ["iso3", "Code à 3 lettres (ex. GAB)"],
  ["currency", "Devise (ex. XAF)"],
  ["dialCode", "Indicatif (ex. +241)"],
] as const;

/** Équipe Kuetu Shop : ajoute un pays absent de la liste. */
export function AddCountry({ onAdded }: { onAdded: (iso2: string) => void }) {
  const c = useColors();
  const styles = useStyles();
  const { busy, create } = useAdd();
  const [form, setForm] = useState<Record<string, string>>({});
  const ready = COUNTRY_FIELDS.every(([key]) => form[key]?.trim());
  return (
    <Sheet
      label="Ajouter un pays"
      title="Ajouter un pays"
      hint="Tous les pays reconnus sont déjà dans la liste : vérifie d’abord son nom."
    >
      {(close) => (
        <>
          {COUNTRY_FIELDS.map(([key, label]) => (
            <TextInput
              key={key}
              value={form[key] ?? ""}
              onChangeText={(text) => setForm((prev) => ({ ...prev, [key]: text }))}
              placeholder={label}
              placeholderTextColor={c.textMuted}
              autoCapitalize={key === "name" ? "words" : "characters"}
              autoCorrect={false}
              style={styles.input}
              accessibilityLabel={label}
            />
          ))}
          <Pressable
            disabled={busy || !ready}
            onPress={async () => {
              const done = await create<{ country: { iso2: string } }>({ kind: "country", ...form });
              if (!done) return;
              showToast("Pays ajouté", "success");
              setForm({});
              close();
              onAdded(done.country.iso2);
            }}
            style={[styles.button, (busy || !ready) && { opacity: 0.5 }]}
            accessibilityRole="button"
          >
            <Text style={styles.buttonText}>{busy ? "Ajout…" : "Ajouter le pays"}</Text>
          </Pressable>
        </>
      )}
    </Sheet>
  );
}

function useStyles() {
  return useColors() === lightColors ? SHEETS.light : SHEETS.dark;
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
  link: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 36, alignSelf: "flex-start" },
  linkText: { fontWeight: "800", fontSize: 13 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: {
    backgroundColor: c.sheet,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 10,
  },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  title: { color: c.text, fontSize: 17, fontWeight: "900", flex: 1 },
  hint: { color: c.textMuted, fontSize: 12, lineHeight: 17 },
  input: {
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 12,
    color: c.text,
    fontSize: 15,
    borderWidth: 1,
    borderColor: c.fieldBorder,
    backgroundColor: c.fieldBg,
  },
  button: {
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.buyStart,
  },
  buttonText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 54,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: c.fieldBg,
    borderWidth: 1,
    borderColor: c.cardBorder,
  },
  rowName: { color: c.text, fontWeight: "700", fontSize: 15 },
});

const SHEETS = {
  light: makeStyles(lightColors),
  dark: makeStyles(darkColors),
};
