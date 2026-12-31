/** Lien reçu par e-mail : annuler une demande de nouveau code PIN, sans se connecter. */
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ShipButton } from "@/components/ui/ShipButton";
import { ApiError } from "@/src/api";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import { goBack } from "@/src/nav/back";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { pinApi, pinDate } from "@/src/wallet-pin";

const isExpired = (cause: unknown) => cause instanceof ApiError && cause.status === 410;

export function PinResetCancelScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ token: string }>();
  const token = String(params.token ?? "");
  const openPasswordChange = useSession((state) => state.openPasswordChange);
  const [busy, setBusy] = useState(false);
  const queryKey = ["pin-reset-link", token];
  const link = useQuery({
    queryKey,
    queryFn: () => pinApi.resetLink(token),
    retry: (count, cause) => !isExpired(cause) && count < 1,
  });

  async function cancel() {
    const sure = await askConfirm({
      title: "Annuler la demande ?",
      message: "Le nouveau code ne sera pas activé : ton code actuel reste valable.",
      confirmLabel: "Annuler la demande",
    });
    if (!sure) return;
    setBusy(true);
    try {
      queryClient.setQueryData(queryKey, await pinApi.cancelByLink(token));
      void queryClient.invalidateQueries({ queryKey: ["wallet-pin"] });
    } catch (cause) {
      if (isExpired(cause)) await link.refetch();
      else showToast(friendlyError(cause, "Annulation impossible, réessaie."), "error");
    } finally {
      setBusy(false);
    }
  }

  const at = link.data?.pendingResetAt;
  const review = link.data?.reviewPending;
  const waiting = Boolean(at || review);
  const expired = isExpired(link.error);
  const failed = link.isError && !expired;
  const [icon, title, text] = failed
    ? (["alert-circle", "Chargement impossible", friendlyError(link.error, "Vérifie ta connexion, puis réessaie.")] as const)
    : expired
      ? ([
          "alert-circle",
          "Ce lien n’est plus valable",
          "La demande est déjà terminée, ou une demande plus récente l’a remplacée. Si tu n’as rien demandé, change ton mot de passe.",
        ] as const)
      : waiting
        ? ([
            "keypad",
            "Annuler le nouveau code PIN ?",
            `${review || !at ? "Un nouveau code PIN attend la validation de l’équipe Kuetu Shop." : `Un nouveau code PIN sera actif le ${pinDate(at)}.`} Si tu n’as rien demandé, annule : ton code actuel reste valable.`,
          ] as const)
        : ([
            "shield-checkmark",
            "Demande annulée",
            "Ton code PIN actuel reste valable. Si tu n’avais rien demandé, change aussi ton mot de passe.",
          ] as const);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={[styles.page, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}
    >
      {link.isPending ? (
        <ActivityIndicator size="large" color={c.text} />
      ) : (
        <View style={[styles.card, { backgroundColor: c.card }]}>
          <Ionicons name={icon} size={36} color={c.text} />
          <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>{title}</Text>
          <Text accessibilityLiveRegion="polite" style={[styles.text, { color: c.textMuted }]}>{text}</Text>
          {failed ? (
            <ShipButton label="Réessayer" style={styles.wide} onPress={() => void link.refetch()} />
          ) : waiting && !expired ? (
            <ShipButton label="Annuler la demande" busy={busy} style={styles.wide} onPress={() => void cancel()} />
          ) : (
            <ShipButton
              label="Changer mon mot de passe"
              style={styles.wide}
              onPress={() => openPasswordChange({ email: "", phone: "" })}
            />
          )}
          <ShipButton
            variant="ghost"
            label={waiting && !expired && !failed ? "C’est bien moi, garder" : "Retour à l’accueil"}
            disabled={busy}
            style={styles.wide}
            onPress={() => goBack()}
          />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 16 },
  card: { borderRadius: 18, padding: 20, gap: 14, alignItems: "center" },
  title: { fontSize: 19, lineHeight: 25, fontWeight: "800", textAlign: "center" },
  text: { fontSize: 14, lineHeight: 20, fontWeight: "600", textAlign: "center" },
  wide: { alignSelf: "stretch" },
});
