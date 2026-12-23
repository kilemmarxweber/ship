import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
import { friendlyError } from "@/src/errors";
import { takeSignInPassword } from "@/src/first-login";
import { useOnline } from "@/src/offline/network";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

type FirstLogin = { required: boolean; minLength?: number };

/** Champs du profil qui passent avant (date de naissance, CGU). */
type ProfileGates = { needsBirthDate?: boolean; needsTerms?: boolean };

/**
 * Compte créé par une organisation (livreur) ou mot de passe réinitialisé :
 * le mot de passe provisoire doit être remplacé avant d'utiliser l'app.
 * Passe après la date de naissance et les CGU ; hors ligne on ne bloque pas.
 */
export function PasswordChangeHost() {
  const token = useSession((state) => state.token);
  const authOpen = useSession((state) => state.authOpen);
  const online = useOnline();
  const status = useQuery({
    queryKey: ["first-login", token ?? "guest"],
    enabled: Boolean(token) && online,
    staleTime: 5 * 60_000,
    queryFn: () => api<FirstLogin>("/api/auth/password-reset/first-login"),
  });
  const profile = useQuery({
    queryKey: ["profile", token ?? "guest"],
    enabled: Boolean(token) && status.data?.required === true,
    queryFn: () => api<ProfileGates>("/api/profile"),
  });

  const open =
    Boolean(token) &&
    !authOpen &&
    online &&
    status.data?.required === true &&
    profile.isSuccess &&
    profile.data?.needsBirthDate !== true &&
    profile.data?.needsTerms !== true;

  if (!open) return null;
  return <PasswordChangeSheet minLength={status.data?.minLength ?? 8} />;
}

function PasswordChangeSheet({ minLength }: { minLength: number }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const token = useSession((state) => state.token);
  const logout = useSession((state) => state.logout);
  const [current, setCurrent] = useState(() => takeSignInPassword());
  // Repris de la connexion : on ne le redemande pas.
  const [knowsCurrent] = useState(() => current.length > 0);
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const problem =
    next.length > 0 && next.length < minLength
      ? `Au moins ${minLength} caractères.`
      : confirm.length > 0 && confirm !== next
        ? "Les deux mots de passe ne sont pas identiques."
        : next.length > 0 && next === current
          ? "Choisissez un mot de passe différent du provisoire."
          : null;
  const ready = current.length > 0 && next.length >= minLength && confirm === next && next !== current;

  async function save() {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      await api<{ ok: boolean }>("/api/auth/password-reset/first-login", {
        method: "POST",
        body: JSON.stringify({ oldPassword: current, newPassword: next, confirmPassword: confirm }),
      });
      queryClient.setQueryData<FirstLogin>(["first-login", token ?? "guest"], { required: false });
      showToast("Mot de passe enregistré", "success");
    } catch (cause) {
      const code = cause instanceof ApiError ? cause.body.code : null;
      setError(
        code === "OLD_PASSWORD_INVALID"
          ? "Le mot de passe provisoire est incorrect."
          : friendlyError(cause, "Enregistrement impossible, réessayez."),
      );
      if (code === "OLD_PASSWORD_INVALID") setCurrent("");
    } finally {
      setBusy(false);
    }
  }

  const field = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    autoComplete: "current-password" | "new-password",
  ) => (
    <View style={styles.field}>
      <Text style={[styles.label, { color: c.textMuted }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        secureTextEntry={!show}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete={autoComplete}
        textContentType={autoComplete === "new-password" ? "newPassword" : "password"}
        style={[styles.input, { color: c.text, borderColor: HAIRLINE, backgroundColor: c.background }]}
      />
    </View>
  );

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      // Obligatoire : le bouton retour Android ne la ferme pas.
      onRequestClose={() => undefined}
      statusBarTranslucent
    >
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.backdrop}>
        <View
          style={[styles.card, { backgroundColor: c.sheet, marginBottom: Math.max(insets.bottom, 16) }]}
          accessibilityViewIsModal
        >
          <View style={[styles.icon, { backgroundColor: `${c.primary}22` }]}>
            <Ionicons name="key" size={22} color={c.primary} />
          </View>
          <Text style={[styles.title, { color: c.text }]}>Choisissez votre mot de passe</Text>
          <Text style={[styles.sub, { color: c.textMuted }]}>
            Votre compte a été ouvert avec un mot de passe provisoire. Remplacez-le par un mot de passe que vous seul
            connaissez.
          </Text>
          {knowsCurrent ? null : field("Mot de passe provisoire", current, setCurrent, "current-password")}
          {field("Nouveau mot de passe", next, setNext, "new-password")}
          {field("Confirmer le nouveau mot de passe", confirm, setConfirm, "new-password")}
          <Pressable onPress={() => setShow((value) => !value)} hitSlop={8} style={styles.toggle}>
            <Ionicons name={show ? "eye-off" : "eye"} size={16} color={c.textMuted} />
            <Text style={[styles.toggleText, { color: c.textMuted }]}>
              {show ? "Masquer" : "Afficher"} les mots de passe
            </Text>
          </Pressable>
          {problem || error ? (
            <Text style={[styles.error, { color: "#FF453A" }]}>{error ?? problem}</Text>
          ) : null}
          <ShipButton
            label="Enregistrer"
            icon="checkmark-circle"
            busy={busy}
            disabled={busy || !ready}
            onPress={() => void save()}
          />
          <Pressable onPress={() => void logout()} hitSlop={8} style={styles.link} accessibilityRole="button">
            <Text style={[styles.linkText, { color: c.textMuted }]}>Se déconnecter</Text>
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
  card: { borderRadius: 24, padding: 20, gap: 12, maxWidth: 440, width: "100%", alignSelf: "center" },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 20, fontWeight: "800" },
  sub: { fontSize: 14, lineHeight: 20 },
  field: { gap: 6 },
  label: { fontSize: 12, fontWeight: "700" },
  input: { minHeight: 46, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 15 },
  toggle: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" },
  toggleText: { fontSize: 13, fontWeight: "600" },
  error: { fontSize: 13, lineHeight: 18, fontWeight: "600" },
  link: { alignSelf: "center", paddingVertical: 6 },
  linkText: { fontSize: 14, fontWeight: "600" },
});
