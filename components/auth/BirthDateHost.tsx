import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, usePathname, type Href } from "expo-router";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ShipButton } from "@/components/ui/ShipButton";
import { api, ApiError } from "@/src/api";
import {
  AGE_TOO_YOUNG_TEXT,
  birthDateHint,
  birthDateIso,
  formatBirthDateInput,
  saveBirthDate,
  type ProfileAge,
} from "@/src/birth-date";
import { guessCountryIso } from "@/src/device-country";
import { friendlyError } from "@/src/errors";
import { useOnline } from "@/src/offline/network";
import { useSession } from "@/src/session";
import { useColors } from "@/src/use-colors";

/** Écrans lisibles sans répondre : suppression du compte, textes légaux. */
const OPEN_PATHS = ["/profile/delete-account", "/legal"];

/**
 * Comptes sans date de naissance (anciens comptes, Google, Facebook, TikTok) :
 * question obligatoire, sans « Plus tard ». Hors ligne on ne bloque pas
 * l'app : la question revient à la connexion.
 */
export function BirthDateHost() {
  const token = useSession((state) => state.token);
  const authOpen = useSession((state) => state.authOpen);
  const online = useOnline();
  const pathname = usePathname();
  const profile = useQuery({
    queryKey: ["profile", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<ProfileAge>("/api/profile"),
  });

  const open =
    Boolean(token) &&
    !authOpen &&
    online &&
    profile.data?.needsBirthDate === true &&
    !OPEN_PATHS.some((path) => pathname.startsWith(path));

  if (!open) return null;
  return <BirthDateSheet />;
}

function BirthDateSheet() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const logout = useSession((state) => state.logout);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  const iso = birthDateIso(text);

  async function submit() {
    if (!iso) {
      setError("Entre ta date de naissance complète (JJ/MM/AAAA).");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await saveBirthDate(iso, guessCountryIso());
      await queryClient.invalidateQueries({ queryKey: ["profile"] });
    } catch (cause) {
      const code = cause instanceof ApiError ? cause.body.code : null;
      if (code === "BIRTHDATE_LOCKED") {
        // Déjà répondu sur un autre appareil.
        await queryClient.invalidateQueries({ queryKey: ["profile"] });
      } else if (code === "AGE_TOO_YOUNG") {
        setRefused(true);
      } else {
        setError(friendlyError(cause, "Enregistrement impossible. Réessaie."));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      // Obligatoire : le bouton retour Android ne la ferme pas.
      onRequestClose={() => undefined}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View
          style={[
            styles.card,
            {
              backgroundColor: c.sheet,
              marginBottom: Math.max(insets.bottom, 16),
            },
          ]}
          accessibilityViewIsModal
        >
          <View style={[styles.icon, { backgroundColor: `${c.primary}22` }]}>
            <Ionicons
              name={refused ? "hand-left-outline" : "calendar-outline"}
              size={22}
              color={c.primary}
            />
          </View>
          <Text style={[styles.title, { color: c.text }]}>
            Ta date de naissance
          </Text>
          <Text style={[styles.sub, { color: c.textMuted }]}>
            {refused
              ? AGE_TOO_YOUNG_TEXT
              : "Elle est obligatoire pour utiliser ton compte."}
          </Text>

          {refused ? (
            <ShipButton
              label="Supprimer mon compte"
              icon="trash-outline"
              variant="ink"
              onPress={() =>
                router.push("/profile/delete-account" as Href)
              }
            />
          ) : (
            <>
              <TextInput
                value={text}
                onChangeText={(value) => {
                  setText(formatBirthDateInput(value));
                  setError(null);
                }}
                placeholder="JJ/MM/AAAA"
                placeholderTextColor={c.textMuted}
                keyboardType="number-pad"
                autoComplete="birthdate-full"
                textContentType="birthdate"
                maxLength={10}
                autoFocus
                style={[
                  styles.input,
                  {
                    color: c.text,
                    backgroundColor: "rgba(127,127,140,0.12)",
                    borderColor: error ? "#FF453A88" : "rgba(127,127,140,0.22)",
                  },
                ]}
                accessibilityLabel="Date de naissance, jour mois année"
                onSubmitEditing={() => void submit()}
              />
              <Text
                style={[
                  styles.hint,
                  { color: error ? "#FF453A" : c.textMuted },
                ]}
              >
                {error ?? birthDateHint(text)}
              </Text>
              <ShipButton
                label="Enregistrer"
                icon="checkmark-circle"
                variant="green"
                busy={busy}
                disabled={busy || !iso}
                onPress={() => void submit()}
              />
            </>
          )}

          <Pressable
            onPress={() => void logout()}
            hitSlop={8}
            style={styles.link}
            accessibilityRole="button"
          >
            <Text style={[styles.linkText, { color: c.textMuted }]}>
              Se déconnecter
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 18,
    backgroundColor: "rgba(0,0,0,0.65)",
  },
  card: {
    borderRadius: 24,
    padding: 20,
    gap: 12,
    maxWidth: 440,
    width: "100%",
    alignSelf: "center",
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 20, fontWeight: "800" },
  sub: { fontSize: 14, lineHeight: 20 },
  input: {
    minHeight: 54,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 20,
    fontWeight: "700",
    letterSpacing: 2,
  },
  hint: { fontSize: 12, lineHeight: 17, marginTop: -4 },
  link: { alignSelf: "center", paddingVertical: 6 },
  linkText: { fontSize: 13, fontWeight: "700" },
});
