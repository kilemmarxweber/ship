import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { api } from "@/src/api";
import type { CityChoice } from "@/src/cities";
import { friendlyError } from "@/src/errors";
import { useSession } from "@/src/session";
import { usePrefs } from "@/src/prefs";
import { palettes, type ThemeColors } from "@/src/theme";
import { useColors } from "@/src/use-colors";
import { showToast } from "@/src/toast";

export type DeliveryAddress = {
  city: CityChoice;
  commune: string;
  quartier: string;
  avenue: string;
  parcelle: string;
  lat: number | null;
  lng: number | null;
};

export type SavedAddress = {
  id: string;
  label: string | null;
  cityId: string;
  commune: string | null;
  quartier: string | null;
  avenue: string | null;
  parcelle: string | null;
  lat: number | null;
  lng: number | null;
  contactPhone: string | null;
  isDefault: boolean;
  city: { name: string };
};

export function useSavedAddresses(enabled: boolean) {
  const token = useSession((state) => state.token);
  return useQuery({
    queryKey: ["addresses", token ?? "guest"],
    enabled: enabled && Boolean(token),
    queryFn: async () => (await api<{ addresses: SavedAddress[] }>("/api/addresses")).addresses,
  });
}

export function toDeliveryAddress(a: SavedAddress): DeliveryAddress {
  return {
    city: { id: a.cityId, name: a.city.name },
    commune: a.commune ?? "",
    quartier: a.quartier ?? "",
    avenue: a.avenue ?? "",
    parcelle: a.parcelle ?? "",
    lat: a.lat,
    lng: a.lng,
  };
}

const line = (a: DeliveryAddress) =>
  [a.avenue, a.parcelle, a.quartier, a.commune, a.city.name]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(", ");

/** Adresses du compte : choisir, enregistrer, mettre par défaut, supprimer. */
export function SavedAddresses({
  current,
  contactPhone,
  onPick,
}: {
  current: DeliveryAddress;
  contactPhone: string;
  onPick: (address: SavedAddress) => void;
}) {
  const styles = useStyles();
  const c = useColors();
  const queryClient = useQueryClient();
  const { data: addresses = [], isSuccess } = useSavedAddresses(true);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const key = line(current).toLowerCase();
  const active = addresses.find((a) => line(toDeliveryAddress(a)).toLowerCase() === key);
  const canSave =
    isSuccess && !active && Boolean(current.city.id) && (Boolean(current.commune.trim()) || current.lat != null);

  async function run(path: string, init: { method: string; body?: string }, done: string) {
    setBusy(true);
    try {
      await api(path, init);
      await queryClient.invalidateQueries({ queryKey: ["addresses"] });
      showToast(done, "success");
      return true;
    } catch (cause) {
      showToast(cause instanceof Error ? friendlyError(cause) : "Adresse non enregistrée", "error");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    const ok = await run(
      "/api/addresses",
      {
        method: "POST",
        body: JSON.stringify({
          label: label.trim() || null,
          cityId: current.city.id,
          commune: current.commune,
          quartier: current.quartier,
          avenue: current.avenue,
          parcelle: current.parcelle,
          lat: current.lat,
          lng: current.lng,
          contactPhone: /^\+[0-9]{8,20}$/.test(contactPhone) ? contactPhone : null,
        }),
      },
      "Adresse enregistrée",
    );
    if (ok) setLabel("");
  }

  function makeDefault(a: SavedAddress) {
    const { id, city: _city, ...body } = a;
    void run(
      `/api/addresses/${id}`,
      { method: "PUT", body: JSON.stringify({ ...body, isDefault: true }) },
      "Adresse par défaut modifiée",
    );
  }

  function remove(a: SavedAddress) {
    const go = () => void run(`/api/addresses/${a.id}`, { method: "DELETE" }, "Adresse supprimée");
    if (Platform.OS === "web") {
      if (window.confirm("Supprimer cette adresse ?")) go();
      return;
    }
    Alert.alert("Supprimer cette adresse ?", line(toDeliveryAddress(a)), [
      { text: "Annuler", style: "cancel" },
      { text: "Supprimer", style: "destructive", onPress: go },
    ]);
  }

  if (addresses.length === 0 && !canSave) return null;

  return (
    <View style={{ gap: 8 }}>
      {addresses.map((a) => {
        const on = active?.id === a.id;
        return (
          <View key={a.id} style={[styles.row, on && styles.rowOn]}>
            <Pressable
              onPress={() => onPick(a)}
              style={styles.main}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Text style={styles.label} numberOfLines={1}>
                {a.label || a.city.name}
              </Text>
              <Text style={styles.meta} numberOfLines={1}>
                {line(toDeliveryAddress(a))}
              </Text>
            </Pressable>
            <Pressable
              disabled={busy || a.isDefault}
              onPress={() => makeDefault(a)}
              style={styles.icon}
              accessibilityLabel={a.isDefault ? "Adresse par défaut" : "Définir par défaut"}
            >
              <Ionicons
                name={a.isDefault ? "star" : "star-outline"}
                size={18}
                color={a.isDefault ? c.emerald : c.muted}
              />
            </Pressable>
            <Pressable
              disabled={busy}
              onPress={() => remove(a)}
              style={styles.icon}
              accessibilityLabel="Supprimer l’adresse"
            >
              <Ionicons name="trash-outline" size={18} color={c.muted} />
            </Pressable>
          </View>
        );
      })}
      {canSave ? (
        <View style={styles.save}>
          <TextInput
            value={label}
            onChangeText={setLabel}
            maxLength={40}
            placeholder="Nom : Maison, Bureau…"
            placeholderTextColor={c.textMuted}
            style={styles.input}
            accessibilityLabel="Nom de l’adresse"
          />
          <Pressable disabled={busy} onPress={() => void save()} style={[styles.saveBtn, busy && { opacity: 0.6 }]}>
            <Text style={styles.saveText}>Enregistrer</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = (c: ThemeColors, dark: boolean) =>
  StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: dark ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.12)",
    paddingRight: 4,
  },
  rowOn: { borderColor: c.emerald, backgroundColor: dark ? "rgba(255,255,255,0.06)" : c.card },
  main: { flex: 1, minWidth: 0, minHeight: 48, justifyContent: "center", paddingHorizontal: 12, paddingVertical: 6 },
  label: { color: c.text, fontWeight: "800", fontSize: 13 },
  meta: { color: c.muted, fontSize: 12 },
  icon: { width: 40, height: 44, alignItems: "center", justifyContent: "center" },
  save: { flexDirection: "row", gap: 8 },
  input: {
    flex: 1,
    minWidth: 0,
    height: 44,
    borderRadius: 12,
    paddingHorizontal: 12,
    color: c.text,
    backgroundColor: dark ? "rgba(255,255,255,0.08)" : c.card,
  },
  saveBtn: {
    height: 44,
    borderRadius: 12,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: c.emerald,
  },
  saveText: { color: c.emerald, fontWeight: "800", fontSize: 13 },
});

const STYLES = {
  light: makeStyles(palettes.light, false),
  dark: makeStyles(palettes.dark, true),
};

function useStyles() {
  return STYLES[usePrefs((state) => state.theme)];
}
