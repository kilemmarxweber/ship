import { Ionicons } from "@expo/vector-icons";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BusinessTypePicker } from "@/components/business/BusinessTypePicker";
import { useFenetre } from "@/components/layout/Colonne";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { Modal } from "@/components/ui/Modal";
import { PagedMore } from "@/components/ui/PagedMore";
import { SearchField } from "@/components/ui/SearchField";
import { api } from "@/src/api";
import type { BusinessType } from "@/src/business";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import { useSession } from "@/src/session";
import { categoryLabel } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

/** « Sans type » dans la liste d'origine (même valeur que le serveur). */
const NO_TYPE = "none";
/** Limite du serveur pour des Business cochés un par un. */
const MAX_PICKED = 200;

type Row = {
  id: string;
  name: string;
  ownerName: string | null;
  city: string | null;
  productCount: number;
  categories: string[];
};
type Page = { shops: Row[]; total: number; nextCursor: string | null };

/**
 * Admin : donner un type aux Business créés avant les types (ou le changer),
 * pour que l'interrupteur du type agisse aussi sur eux.
 */
export function AssignTypeSheet({
  types,
  onClose,
}: {
  types: (BusinessType & { shopCount: number })[];
  onClose: () => void;
}) {
  const fenetre = useFenetre();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const token = useSession((state) => state.token);
  const [from, setFrom] = useState(NO_TYPE);
  const [input, setInput] = useState("");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [all, setAll] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setQ(input.trim()), 300);
    return () => clearTimeout(timer);
  }, [input]);

  const query = useInfiniteQuery({
    queryKey: ["admin-business-shops", token ?? "guest", from, q],
    enabled: Boolean(token),
    initialPageParam: "",
    queryFn: ({ pageParam }) => {
      const search = new URLSearchParams({ from, q });
      if (pageParam) search.set("cursor", pageParam);
      return api<Page>(`/api/admin/business-type-shops?${search.toString()}`);
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const rows = query.data?.pages.flatMap((page) => page.shops) ?? [];
  const total = query.data?.pages[0]?.total ?? 0;
  const count = all ? total : picked.length;

  const clear = () => {
    setAll(false);
    setPicked([]);
  };

  function check(id: string) {
    // Décocher après « Tout sélectionner » : on repart des Business affichés.
    const current = all ? rows.map((row) => row.id).slice(0, MAX_PICKED) : picked;
    setAll(false);
    if (current.includes(id)) return setPicked(current.filter((item) => item !== id));
    if (current.length >= MAX_PICKED) {
      showToast(`${MAX_PICKED} au maximum : utilisez « Tout sélectionner »`, "error");
      return;
    }
    setPicked([...current, id]);
  }

  async function apply(type: BusinessType | null) {
    if (!count) return;
    const sure = await askConfirm(
      type
        ? {
            title: `Attribuer « ${type.label} » à ${count} Business ?`,
            message:
              type.isActive === false
                ? "Ce type est désactivé : ces Business et leurs articles seront masqués pour les acheteurs."
                : "L’interrupteur de ce type agira désormais sur eux.",
            confirmLabel: "Attribuer",
            destructive: type.isActive === false,
          }
        : {
            title: `Retirer le type de ${count} Business ?`,
            message: "Ils redeviennent sans type et restent visibles : aucun interrupteur ne les masque.",
            confirmLabel: "Retirer le type",
          },
    );
    if (!sure) return;
    setBusy(true);
    try {
      const result = await api<{ updated: number }>("/api/admin/business-type-shops", {
        method: "POST",
        body: JSON.stringify({ typeId: type?.id ?? null, from, ...(all ? { q, expected: total } : { shopIds: picked }) }),
      });
      showToast(`${result.updated} Business mis à jour`, "success");
      setChoosing(false);
      clear();
    } catch (cause) {
      showToast(friendlyError(cause, "Attribution impossible"), "error");
    } finally {
      setBusy(false);
      // Aussi après un refus : la liste affichée n'est peut-être plus la bonne.
      await Promise.all(
        ["admin-business-shops", "admin-business-types", "business-types", "feed"].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      );
    }
  }

  const sources = [
    { id: NO_TYPE, label: "Sans type" },
    ...types.filter((type) => type.shopCount > 0 && !type.requiresVerification).map((type) => ({ id: type.id, label: type.label })),
  ];
  // Un type vérifié demande un dossier : il ne s'attribue pas d'ici.
  const targets = types
    .filter((type) => type.id !== from && !type.requiresVerification)
    .map((type) => (type.isActive === false ? { ...type, description: "Désactivé : ses Business sont masqués" } : type));

  const box = (on: boolean) => (
    <Ionicons name={on ? "checkbox" : "square-outline"} size={22} color={on ? c.primary : c.textMuted} />
  );

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={[styles.flex, { backgroundColor: c.background }]}>
        <ScrollView
          contentContainerStyle={[{ paddingTop: insets.top + 12, paddingBottom: 24, paddingHorizontal: 16, gap: 10 }, fenetre.marge(16)]}
          keyboardShouldPersistTaps="handled"
        >
          <IconBackButton color={c.text} onPress={onClose} />
          <Text style={[styles.title, { color: c.text }]}>Attribuer un type</Text>
          <Text style={[styles.small, { color: c.textMuted }]}>
            Choisissez des Business, puis leur type. Les vitrines d’occasion et les Business à dossier (pharmacie…) ne sont
            pas listés.
          </Text>
          <View style={styles.chips}>
            {sources.map((source) => {
              const on = from === source.id;
              return (
                <Pressable
                  key={source.id}
                  onPress={() => {
                    setFrom(source.id);
                    clear();
                  }}
                  style={[styles.chip, { backgroundColor: on ? c.primary : c.fieldBg, borderColor: on ? c.primary : c.fieldBorder }]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                >
                  <Text style={[styles.chipText, { color: on ? c.primaryForeground : c.text }]}>{source.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <SearchField
            value={input}
            onChangeText={(text) => {
              setInput(text.slice(0, 80));
              clear();
            }}
            placeholder="Nom, propriétaire ou catégorie…"
          />

          {query.isLoading ? <ActivityIndicator color={c.primary} /> : null}
          {query.isError ? (
            <Text style={[styles.empty, { color: c.textMuted }]}>{friendlyError(query.error, "Liste indisponible")}</Text>
          ) : null}
          {query.data && !total ? <Text style={[styles.empty, { color: c.textMuted }]}>Aucun Business.</Text> : null}

          {total ? (
            <Pressable
              onPress={() => {
                setAll(!all);
                setPicked([]);
              }}
              style={styles.allRow}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: all }}
            >
              {box(all)}
              <Text style={[styles.label, styles.grow, { color: c.text }]}>Tout sélectionner ({total})</Text>
            </Pressable>
          ) : null}
          {rows.map((row) => {
            const on = all || picked.includes(row.id);
            return (
              <Pressable
                key={row.id}
                onPress={() => check(row.id)}
                style={[styles.row, { backgroundColor: c.card, borderColor: on ? c.primary : c.cardBorder }]}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={row.name}
              >
                {box(on)}
                <View style={styles.rowText}>
                  <Text style={[styles.label, { color: c.text }]}>{row.name}</Text>
                  <Text style={[styles.small, { color: c.textMuted }]}>
                    {[row.ownerName, row.city, `${row.productCount} article(s)`].filter(Boolean).join(" · ")}
                  </Text>
                  {row.categories.length ? (
                    <Text style={[styles.small, { color: c.textMuted }]}>Vend : {row.categories.map(categoryLabel).join(", ")}</Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
          <PagedMore
            hasMore={Boolean(query.hasNextPage)}
            remaining={total - rows.length}
            onMore={() => {
              if (!query.isFetchingNextPage) void query.fetchNextPage();
            }}
          />
        </ScrollView>

        {count ? (
          <View style={[styles.bar, { borderColor: c.cardBorder, backgroundColor: c.card, paddingBottom: insets.bottom + 12 }]}>
            <Pressable
              onPress={() => setChoosing(true)}
              disabled={busy}
              style={[styles.primary, { backgroundColor: c.primary }, busy && styles.off]}
              accessibilityRole="button"
            >
              <Text style={[styles.primaryText, { color: c.primaryForeground }]}>Choisir le type ({count})</Text>
            </Pressable>
            {from !== NO_TYPE ? (
              <Pressable onPress={() => void apply(null)} disabled={busy} style={styles.secondary} accessibilityRole="button">
                <Text style={[styles.primaryText, { color: c.text }]}>Retirer le type</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>

      <Modal visible={choosing} animationType="slide" onRequestClose={() => setChoosing(false)}>
        <View style={[styles.flex, { backgroundColor: c.background }]}>
          <ScrollView
            contentContainerStyle={[{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32, paddingHorizontal: 16, gap: 12 }, fenetre.marge(16)]}
            keyboardShouldPersistTaps="handled"
          >
            <IconBackButton color={c.text} onPress={() => setChoosing(false)} />
            <Text style={[styles.title, { color: c.text }]}>Quel type ?</Text>
            <Text style={[styles.small, { color: c.textMuted }]}>Pour {count} Business.</Text>
            {busy ? <ActivityIndicator color={c.primary} /> : null}
            <BusinessTypePicker
              types={targets}
              value={null}
              emptyText="Aucun type ne correspond."
              onPick={(type) => {
                if (!busy) void apply(type);
              }}
            />
          </ScrollView>
        </View>
      </Modal>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  title: { fontSize: 26, fontWeight: "800" },
  small: { fontSize: 12, lineHeight: 17 },
  label: { fontSize: 14, fontWeight: "800" },
  grow: { flex: 1 },
  empty: { textAlign: "center", paddingVertical: 24 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 36, borderRadius: 18, borderWidth: 1, paddingHorizontal: 12, justifyContent: "center" },
  chipText: { fontSize: 13, fontWeight: "700", textAlign: "center" },
  allRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, minHeight: 40 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 14, borderWidth: 1, padding: 12 },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  bar: { borderTopWidth: 1, paddingHorizontal: 16, paddingTop: 12, gap: 6 },
  primary: { minHeight: 50, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  primaryText: { alignSelf: "stretch", textAlign: "center", fontWeight: "800" },
  secondary: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  off: { opacity: 0.55 },
});
