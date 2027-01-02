import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState, type ComponentProps } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { Modal } from "@/components/ui/Modal";
import { searchKey } from "@/src/cities";
import { colors, darkColors, type ThemeColors } from "@/src/theme";

export type PickerOption = { id: string; label: string; hint?: string };

/** Champ qui ouvre une liste avec recherche (sans tenir compte des accents). */
export function SearchPicker({
  title,
  icon,
  options,
  selectedId,
  label,
  placeholder,
  searchPlaceholder,
  empty,
  loading = false,
  onRetry,
  onPick,
  onSearch,
  disabled = false,
  invalid = false,
  palette,
}: {
  title: string;
  icon: ComponentProps<typeof Ionicons>["name"];
  options: PickerOption[];
  selectedId: string | null;
  /** Nom affiché dans le champ ; vide : `placeholder`. */
  label: string;
  placeholder: string;
  searchPlaceholder: string;
  empty: string;
  loading?: boolean;
  /** Chargement échoué : toucher pour réessayer. */
  onRetry?: () => void;
  onPick: (id: string) => void;
  onSearch?: (text: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  /** Écran qui suit le thème clair / sombre (sinon : style sombre). */
  palette?: ThemeColors;
}) {
  const fenetre = useFenetre();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const muted = palette?.textMuted ?? colors.muted;
  // La liste suit le même thème que le champ.
  const p = palette ?? darkColors;
  const box = { backgroundColor: p.fieldBg, borderColor: p.fieldBorder };

  const list = useMemo(() => {
    const q = searchKey(query);
    return q ? options.filter((o) => searchKey(`${o.label} ${o.hint ?? ""}`).includes(q)) : options;
  }, [options, query]);

  function show() {
    setQuery("");
    onSearch?.("");
    setOpen(true);
  }

  return (
    <>
      <Pressable
        onPress={show}
        disabled={disabled}
        style={[
          styles.field,
          palette && box,
          invalid && styles.invalid,
          disabled && { opacity: 0.5 },
        ]}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        accessibilityLabel={label ? `${title} : ${label}, changer` : placeholder}
      >
        <Ionicons name={icon} size={18} color={palette?.primary ?? colors.emerald} />
        <Text
          style={[styles.value, palette && { color: palette.text }, !label && { color: muted }]}
          numberOfLines={1}
        >
          {label || placeholder}
        </Text>
        <Ionicons name="chevron-down" size={16} color={muted} />
      </Pressable>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={[styles.backdrop, fenetre.fond]} onPress={() => setOpen(false)} accessibilityLabel="Fermer" />
        <View style={[styles.sheet, { backgroundColor: p.sheet, paddingBottom: insets.bottom + 12 }, fenetre.feuille]}>
          <View style={styles.head}>
            <Text style={[styles.title, { color: p.text }]}>{title}</Text>
            <Pressable onPress={() => setOpen(false)} hitSlop={10} accessibilityLabel="Fermer">
              <Ionicons name="close" size={22} color={p.text} />
            </Pressable>
          </View>
          <View style={[styles.search, box]}>
            <Ionicons name="search" size={18} color={p.textMuted} />
            <TextInput
              value={query}
              onChangeText={(text) => {
                setQuery(text);
                onSearch?.(text);
              }}
              placeholder={searchPlaceholder}
              placeholderTextColor={p.textMuted}
              style={[styles.searchInput, { color: p.text }]}
              autoCorrect={false}
            />
          </View>
          <FlatList
            data={list}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={20}
            renderItem={({ item }) => {
              const on = item.id === selectedId;
              return (
                <Pressable
                  onPress={() => {
                    setOpen(false);
                    if (!on) onPick(item.id);
                  }}
                  style={[styles.row, on && styles.rowOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.name, { color: p.text }]} numberOfLines={1}>
                      {item.label}
                    </Text>
                    {item.hint ? (
                      <Text style={[styles.meta, { color: p.textMuted }]} numberOfLines={1}>
                        {item.hint}
                      </Text>
                    ) : null}
                  </View>
                  {on ? <Ionicons name="checkmark" size={18} color={p.emerald} /> : null}
                </Pressable>
              );
            }}
            ListEmptyComponent={
              loading ? (
                <ActivityIndicator color={colors.emerald} style={{ padding: 20 }} />
              ) : onRetry ? (
                <Pressable onPress={onRetry}>
                  <Text style={[styles.empty, { color: p.textMuted }]}>Liste indisponible. Toucher pour réessayer.</Text>
                </Pressable>
              ) : (
                <Text style={[styles.empty, { color: p.textMuted }]}>{empty}</Text>
              )
            }
          />
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "transparent",
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  invalid: { borderColor: "#FF453A" },
  value: { flex: 1, minWidth: 0, color: "#fff", fontSize: 15, fontWeight: "600" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)" },
  // Hauteur fixe : la feuille ne saute pas pendant la recherche.
  sheet: {
    height: "75%",
    backgroundColor: "#141416",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 10,
  },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: "#fff", fontSize: 17, fontWeight: "900" },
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
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 8,
    borderRadius: 12,
  },
  rowOn: { backgroundColor: "rgba(127,127,140,0.14)" },
  name: { color: "#fff", fontWeight: "700", fontSize: 15 },
  meta: { color: colors.muted, fontSize: 12 },
  empty: { color: colors.muted, textAlign: "center", padding: 20 },
});
