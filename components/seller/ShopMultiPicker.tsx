import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { shopLabel, type ShopPickerShop } from "@/components/profile/ShopPicker";
import { SearchField } from "@/components/ui/SearchField";
import { ShipButton } from "@/components/ui/ShipButton";
import { useColors } from "@/src/use-colors";

/** Au-delà, une recherche aide à trouver la boutique. */
const SEARCH_FROM = 7;

/**
 * Choix d'une, de plusieurs ou de toutes les boutiques. `value` vide = toutes.
 * Les cases cochées ne s'appliquent qu'avec le bouton : un seul chargement,
 * même si on en coche plusieurs.
 */
export function ShopMultiPicker({
  shops,
  value,
  onChange,
  allLabel,
  showOwner,
}: {
  shops: ShopPickerShop[];
  value: string[];
  onChange: (ids: string[]) => void;
  allLabel: string;
  /** Vue Kwetu Shop : plusieurs vendeurs, on précise à qui est la boutique. */
  showOwner: boolean;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const [q, setQ] = useState("");

  const nameOf = (shop: ShopPickerShop) => (showOwner ? shopLabel(shop) : shop.name);
  const chosen = shops.filter((shop) => value.includes(shop.id));
  const label =
    chosen.length === 0
      ? `${allLabel} (${shops.length})`
      : chosen.length === 1
        ? nameOf(chosen[0])
        : `${chosen.length} boutiques : ${chosen.map((shop) => shop.name).join(", ")}`;

  const needle = q.trim().toLowerCase();
  const filtered = needle
    ? shops.filter((shop) =>
        `${shop.name} ${shop.slug ?? ""} ${shop.owner?.name ?? ""}`
          .toLowerCase()
          .includes(needle),
      )
    : shops;

  function toggleOpen() {
    setDraft(value);
    setQ("");
    setOpen((current) => !current);
  }

  function apply(ids: string[]) {
    onChange(ids.length === shops.length ? [] : ids);
    setOpen(false);
  }

  function toggle(id: string) {
    setDraft((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  const line = "rgba(127,127,140,0.22)";

  return (
    <View
      style={[
        styles.box,
        { backgroundColor: c.card, borderColor: open ? c.primary : line },
      ]}
    >
      <Pressable
        onPress={toggleOpen}
        style={styles.trigger}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Boutiques affichées : ${label}`}
      >
        <Ionicons name="storefront-outline" size={18} color={c.primary} />
        <Text style={[styles.triggerText, { color: c.text }]} numberOfLines={1}>
          {label}
        </Text>
        <Ionicons
          name={open ? "chevron-up" : "chevron-down"}
          size={18}
          color={c.textMuted}
        />
      </Pressable>

      {open ? (
        <>
          {shops.length >= SEARCH_FROM ? (
            <SearchField
              value={q}
              onChangeText={setQ}
              placeholder="Rechercher une boutique"
              style={styles.search}
            />
          ) : null}
          <ScrollView
            style={styles.list}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
          >
            {needle ? null : (
              <Option
                label={allLabel}
                on={draft.length === 0}
                onPress={() => setDraft([])}
              />
            )}
            {filtered.map((shop) => (
              <Option
                key={shop.id}
                label={nameOf(shop)}
                on={draft.includes(shop.id)}
                onPress={() => toggle(shop.id)}
              />
            ))}
            {filtered.length === 0 ? (
              <Text style={[styles.empty, { color: c.textMuted }]}>
                Aucune boutique à ce nom
              </Text>
            ) : null}
          </ScrollView>
          <View style={styles.footer}>
            <ShipButton
              label={
                draft.length === 0
                  ? "Afficher toutes les boutiques"
                  : draft.length === 1
                    ? "Afficher cette boutique"
                    : `Afficher ces ${draft.length} boutiques`
              }
              onPress={() => apply(draft)}
            />
          </View>
        </>
      ) : null}
    </View>
  );
}

function Option({
  label,
  on,
  onPress,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      style={[styles.option, on && { backgroundColor: `${c.primary}18` }]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
    >
      <Ionicons
        name={on ? "checkbox" : "square-outline"}
        size={22}
        color={on ? c.primary : c.textMuted}
      />
      <Text style={[styles.optionText, { color: c.text }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 14, borderWidth: 1, overflow: "hidden" },
  trigger: {
    minHeight: 48,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  triggerText: { flex: 1, fontWeight: "700", fontSize: 14 },
  search: { marginHorizontal: 10, marginBottom: 8 },
  list: { maxHeight: 264 },
  option: {
    minHeight: 46,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  optionText: { flex: 1, fontSize: 14, fontWeight: "600" },
  empty: { padding: 14, fontSize: 13 },
  footer: { padding: 10 },
});
