/**
 * Identifiants d'un compte livreur créé par l'organisation. Le serveur ne les
 * renvoie qu'une fois : on les montre ici pour qu'ils soient transmis au
 * livreur (partage WhatsApp, SMS…). Rien n'est gardé dans l'app.
 */
import { Ionicons } from "@expo/vector-icons";
import { Platform, Share, StyleSheet, Text, View } from "react-native";

import { FormSheet } from "@/components/shop-users/PartnerForms";
import type { CourierCredentials } from "@/src/shop-users";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

export type ShownCredentials = CourierCredentials & {
  name: string;
  /** created : nouveau compte ; reset : nouveau mot de passe provisoire */
  kind: "created" | "reset";
};

export function credentialsMessage(shown: ShownCredentials) {
  return [
    `Bonjour ${shown.name},`,
    shown.kind === "created"
      ? "votre compte livreur ShipShop est prêt."
      : "voici votre nouveau mot de passe provisoire ShipShop.",
    "",
    `Numéro : ${shown.login}`,
    `Mot de passe provisoire : ${shown.temporaryPassword}`,
    "",
    "Connectez-vous dans l’application ShipShop avec ce numéro. Vous devrez choisir votre propre mot de passe à la première connexion.",
  ].join("\n");
}

export function CredentialsSheet({
  shown,
  onClose,
}: {
  shown: ShownCredentials | null;
  onClose: () => void;
}) {
  const c = useColors();
  if (!shown) return null;

  async function share() {
    if (!shown) return;
    try {
      await Share.share({ message: credentialsMessage(shown) });
    } catch {
      showToast("Partage impossible : recopiez le mot de passe affiché", "error");
    }
  }

  return (
    <FormSheet
      open
      title={shown.kind === "created" ? "Compte du livreur créé" : "Nouveau mot de passe provisoire"}
      message={`Transmettez ces identifiants à ${shown.name}. Ce mot de passe ne sera plus affiché ; il devra le changer à sa première connexion.`}
      submitLabel="Partager"
      cancelLabel="Fermer"
      onClose={onClose}
      onSubmit={() => void share()}
    >
      <View style={[local.box, { borderColor: HAIRLINE, backgroundColor: c.background }]}>
        <Text style={[local.label, { color: c.textMuted }]}>Numéro de connexion</Text>
        <Text selectable style={[local.value, { color: c.text }]}>
          {shown.login}
        </Text>
        <View style={[local.sep, { backgroundColor: HAIRLINE }]} />
        <Text style={[local.label, { color: c.textMuted }]}>Mot de passe provisoire</Text>
        <Text
          selectable
          accessibilityLabel={`Mot de passe provisoire : ${shown.temporaryPassword.split("").join(" ")}`}
          style={[local.password, { color: c.text }]}
        >
          {shown.temporaryPassword}
        </Text>
      </View>
      <View style={local.note}>
        <Ionicons name="shield-checkmark" size={16} color={c.textMuted} />
        <Text style={[local.noteText, { color: c.textMuted }]}>
          Appui long sur le mot de passe pour le copier. Ne le partagez qu’avec le livreur.
        </Text>
      </View>
    </FormSheet>
  );
}

const local = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 4 },
  label: { fontSize: 12, fontWeight: "700" },
  value: { fontSize: 17, fontWeight: "700" },
  sep: { height: StyleSheet.hairlineWidth, marginVertical: 8 },
  password: {
    fontSize: 26,
    fontWeight: "800",
    letterSpacing: 2,
    fontFamily: Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" }),
  },
  note: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  noteText: { flex: 1, fontSize: 12, lineHeight: 17, fontWeight: "500" },
});
