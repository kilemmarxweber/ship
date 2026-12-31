import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { BusinessFieldsForm } from "@/components/business/BusinessFieldsForm";
import { api, ApiError, mediaUrl } from "@/src/api";
import { businessInfoErrors, infoForType, type BusinessInfo, type ShopBusiness } from "@/src/business";
import { friendlyError } from "@/src/errors";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { thisShop } from "@/src/shop-words";

export type WaitingShop = ShopBusiness & { id: string; slug: string; name: string; logoUrl?: string | null };

/**
 * Business qui attend la vérification de l'équipe, ou refusé : fermé, il n'est
 * pas dans la liste des boutiques. Le vendeur voit où il en est et corrige
 * son dossier ; un dossier refusé, corrigé, repart en vérification.
 */
export function PendingBusinessCard({ shop, onChanged }: { shop: WaitingShop; onChanged: () => void | Promise<void> }) {
  const c = useColors();
  const rejected = shop.businessStatus === "REJECTED";
  const fields = shop.businessType?.fields ?? [];
  const [open, setOpen] = useState(rejected);
  const [info, setInfo] = useState<BusinessInfo>(() => infoForType(fields, shop.businessInfo ?? {}));
  const [tried, setTried] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const errors = { ...businessInfoErrors(fields, info), ...serverErrors };
  const logo = mediaUrl(shop.logoUrl);

  async function send() {
    setTried(true);
    if (Object.keys(errors).length) {
      showToast("Complète les champs obligatoires", "error");
      return;
    }
    setSaving(true);
    try {
      const result = await api<{ resubmitted?: boolean }>(`/api/shops/${encodeURIComponent(shop.slug)}`, {
        method: "PATCH",
        body: JSON.stringify({ businessInfo: info }),
      });
      showToast(result.resubmitted ? "Dossier renvoyé pour vérification" : "Dossier mis à jour", "success");
      setOpen(false);
      await onChanged();
    } catch (cause) {
      const body = cause instanceof ApiError ? cause.body : {};
      if (body.fieldErrors && typeof body.fieldErrors === "object") setServerErrors(body.fieldErrors as Record<string, string>);
      showToast(friendlyError(cause, "Dossier impossible à envoyer"), "error");
    } finally {
      setSaving(false);
    }
  }

  const tone = rejected ? "#FF453A" : "#0A84FF";
  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: tone }]}>
      <View style={styles.row}>
        {logo ? (
          <Image source={{ uri: logo }} style={styles.logo} contentFit="cover" />
        ) : (
          <View style={[styles.logo, styles.initial, { backgroundColor: c.primary }]}>
            <Text style={[styles.initialText, { color: c.primaryForeground }]}>{shop.name.slice(0, 1).toUpperCase()}</Text>
          </View>
        )}
        <View style={styles.texts}>
          <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
            {shop.name}
          </Text>
          <View style={styles.status}>
            <Ionicons name={rejected ? "alert-circle" : "time-outline"} size={14} color={tone} />
            <Text style={[styles.statusText, { color: tone }]} numberOfLines={1}>
              {rejected ? "Vérification refusée" : "En attente de vérification"}
            </Text>
          </View>
        </View>
      </View>

      <Text style={[styles.text, { color: c.textMuted }]}>
        {rejected
          ? "Corrige ton dossier puis renvoie-le : l’équipe Kwetu Shop le revérifie."
          : `L’équipe Kwetu Shop vérifie les documents de ${thisShop(shop.businessType)}. Tu seras prévenu dès que tout est validé ; d’ici là, rien n’est visible ni ouvert aux achats.`}
      </Text>
      {rejected && shop.verificationNote ? (
        <View style={styles.note}>
          <Text style={[styles.noteLabel, { color: c.text }]}>Motif</Text>
          <Text style={[styles.noteText, { color: c.text }]}>{shop.verificationNote}</Text>
        </View>
      ) : null}

      {fields.length ? (
        <Pressable
          onPress={() => setOpen((value) => !value)}
          style={styles.toggle}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
        >
          <Text style={[styles.toggleText, { color: c.primary }]}>
            {open ? "Masquer le dossier" : rejected ? "Corriger le dossier" : "Voir ou compléter le dossier"}
          </Text>
          <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={c.primary} />
        </Pressable>
      ) : null}

      {open && fields.length ? (
        <>
          <BusinessFieldsForm
            fields={fields}
            value={info}
            onChange={(next) => {
              setServerErrors({});
              setInfo(next);
            }}
            errors={tried ? errors : serverErrors}
            disabled={saving}
          />
          <Pressable
            onPress={() => void send()}
            disabled={saving}
            style={[styles.send, { backgroundColor: c.primary }, saving && { opacity: 0.7 }]}
            accessibilityRole="button"
          >
            {saving ? <ActivityIndicator color={c.primaryForeground} /> : null}
            <Text style={[styles.sendText, { color: c.primaryForeground }]}>
              {rejected ? "Renvoyer pour vérification" : "Enregistrer le dossier"}
            </Text>
          </Pressable>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  logo: { width: 42, height: 42, borderRadius: 12 },
  initial: { alignItems: "center", justifyContent: "center" },
  initialText: { fontWeight: "800" },
  texts: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 15, fontWeight: "800" },
  status: { flexDirection: "row", alignItems: "center", gap: 4 },
  statusText: { flex: 1, fontSize: 12, fontWeight: "700" },
  text: { fontSize: 13, lineHeight: 19 },
  note: { gap: 2, padding: 10, borderRadius: 12, backgroundColor: "rgba(255,69,58,0.12)" },
  noteLabel: { fontSize: 12, fontWeight: "800" },
  noteText: { fontSize: 13, lineHeight: 19 },
  toggle: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36 },
  toggleText: { flex: 1, fontSize: 13, fontWeight: "800" },
  send: { flexDirection: "row", gap: 8, minHeight: 48, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  sendText: { fontWeight: "800", textAlign: "center" },
});
