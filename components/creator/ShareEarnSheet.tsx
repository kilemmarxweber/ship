import { useQuery } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { Grip, MButton, useMaquette } from "@/components/maquette/kit";
import { Modal } from "@/components/ui/Modal";
import { QrCode } from "@/components/ui/QrCode";
import { api, apiOrigin } from "@/src/api";
import { percentLabel, type ShareableProduct } from "@/src/creator";
import { creatorCode, setCreatorCode } from "@/src/creator-link";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";

/**
 * « Gagne X par vente » : le lien personnel d'un article et les moyens de
 * l'envoyer. L'appelant vérifie d'abord que la personne est connectée.
 */
export function ShareEarnSheet({ product, onClose }: { product: ShareableProduct | null; onClose: () => void }) {
  return (
    <Modal visible={product !== null} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      {product ? <Body key={product.id} product={product} onClose={onClose} /> : null}
    </Modal>
  );
}

function Body({ product, onClose }: { product: ShareableProduct; onClose: () => void }) {
  const fenetre = useFenetre();
  const m = useMaquette();
  const insets = useSafeAreaInsets();
  const [qr, setQr] = useState(false);
  const [copied, setCopied] = useState(false);
  const token = useSession((state) => state.token);
  // Sans code, la vente ne serait à personne : le lien attend le profil.
  const code = useQuery({
    queryKey: ["creator-code", token],
    retry: false,
    queryFn: async () => {
      if (!creatorCode()) {
        const data = await api<{ user?: { creatorCode?: string | null } }>("/api/profile");
        if (useSession.getState().token === token) setCreatorCode(data.user?.creatorCode);
      }
      const mine = creatorCode();
      if (!mine) throw new Error("Ton lien personnel n’est pas encore prêt. Réessaie plus tard.");
      return mine;
    },
  });
  const link = code.data ? `${apiOrigin()}/product/${product.id}?via=${encodeURIComponent(code.data)}` : "";
  const price = formatMoney(product.priceCents, product.currency);
  const gain = formatMoney(product.gainCents, product.currency);
  const message = `${product.title} · ${price}\n${link}`;

  /** Ouvre l'application choisie ; la feuille du téléphone sinon. */
  async function send(url: string) {
    try {
      await Linking.openURL(url);
    } catch {
      await Share.share({ message }).catch(() => undefined);
    }
    void api(`/api/products/${product.id}/share`, { method: "POST" }).catch(() => undefined);
  }

  async function copy() {
    // Web : presse-papiers ; téléphone : la feuille de partage propose « Copier ».
    if (Platform.OS !== "web") return void Share.share({ message }).catch(() => undefined);
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      showToast("Copie impossible : sélectionne le lien.", "error");
    }
  }

  const outline = (label: string, onPress: () => void) => (
    <Pressable onPress={onPress} style={[styles.outline, { borderColor: m.border }]} accessibilityRole="button">
      <Text style={[styles.outlineText, { color: m.text }]}>{label}</Text>
    </Pressable>
  );
  const step = (n: number, text: string, last?: boolean) => (
    <View style={styles.step}>
      <View style={[styles.num, { backgroundColor: last ? m.green : m.tile }]}>
        <Text style={[styles.numText, { color: last ? m.onAccent : m.text }]}>{n}</Text>
      </View>
      <Text style={[styles.stepText, { color: m.text }]}>{text}</Text>
    </View>
  );
  // Le code du lien ressort, comme sur la maquette.
  const cut = link.indexOf("via=");

  return (
    <View style={styles.wrap}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Fermer" />
      <View style={[styles.sheet, { backgroundColor: m.surface, borderColor: m.line }, fenetre.feuille]}>
        <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 20 }]}>
          <Grip m={m} />
          <View style={styles.block}>
            <Text style={[styles.title, m.title, { color: m.text }]}>
              Gagne <Text style={{ color: m.orange }}>{gain}</Text> par vente
            </Text>
            <Text style={[styles.lead, { color: m.muted }]}>
              {product.title} · {price} · {percentLabel(product.bps)} offerts par {product.shopName}
            </Text>
          </View>

          {code.isLoading ? <ActivityIndicator color={m.orange} /> : null}
          {code.isError ? (
            <Text style={[styles.lead, { color: m.muted }]}>{friendlyError(code.error, "Lien indisponible")}</Text>
          ) : null}
          {link ? (
            <>
              <View style={[styles.card, { backgroundColor: m.surface2 }]}>
                <Text style={[styles.small, { color: m.muted }]}>Ton lien personnel</Text>
                <View style={styles.linkRow}>
                  <Text style={[styles.link, { color: m.text }]} selectable>
                    {cut < 0 ? link : link.slice(0, cut + 4)}
                    {cut < 0 ? null : <Text style={[styles.code, { color: m.orangeSoft }]}>{link.slice(cut + 4)}</Text>}
                  </Text>
                  <Pressable onPress={() => void copy()} style={[styles.copy, { borderColor: m.border }]} accessibilityRole="button">
                    <Text style={[styles.outlineText, { color: m.text }]}>
                      {Platform.OS !== "web" ? "Partager" : copied ? "Copié" : "Copier"}
                    </Text>
                  </Pressable>
                </View>
              </View>

              <View style={styles.block}>
                <Pressable
                  onPress={() => void send(`https://wa.me/?text=${encodeURIComponent(message)}`)}
                  style={[styles.primary, { backgroundColor: m.orange }]}
                  accessibilityRole="button"
                >
                  <Text style={[styles.primaryText, { color: m.onAccent }]}>Envoyer sur WhatsApp</Text>
                </Pressable>
                <View style={styles.row}>
                  {outline("Facebook", () => void send(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`))}
                  {outline("SMS", () => void send(`sms:${Platform.OS === "ios" ? "&" : "?"}body=${encodeURIComponent(message)}`))}
                  {outline(qr ? "Cacher le QR" : "Code QR", () => setQr((value) => !value))}
                </View>
              </View>
              {qr ? (
                <View style={styles.qr}>
                  <QrCode value={link} size={200} />
                </View>
              ) : null}
            </>
          ) : null}

          <View style={styles.steps}>
            <Text style={[styles.heading, { color: m.text }]}>Comment tu touches ta part</Text>
            {step(1, `Ton contact ouvre le lien et paie le prix normal, ${price}.`)}
            {step(2, "Il commande dans les 7 jours : la vente est à toi.")}
            {step(3, `Il reçoit sa commande : tes ${gain} sont confirmés.`, true)}
          </View>
          <Text style={[styles.note, { color: m.muted }]}>Tes propres achats ne donnent pas de commission.</Text>
          <MButton
            m={m}
            kind="greenOutline"
            label="Montrer ce produit en live"
            height={48}
            onPress={() => {
              onClose();
              router.push((product.shopId ? `/earn-live?shopId=${product.shopId}` : "/earn-live") as Href);
            }}
          />
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: "flex-end" },
  backdrop: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: { maxHeight: "92%", borderTopLeftRadius: 22, borderTopRightRadius: 22, borderTopWidth: 1 },
  body: { paddingHorizontal: 20, paddingTop: 10, gap: 18 },
  block: { gap: 8 },
  title: { alignSelf: "stretch", fontSize: 26, lineHeight: 31 },
  lead: { alignSelf: "stretch", fontSize: 14, lineHeight: 20 },
  small: { fontSize: 13 },
  card: { borderRadius: 16, padding: 14, gap: 10 },
  linkRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  link: { flex: 1, minWidth: 0, fontSize: 14, fontWeight: "500", lineHeight: 19 },
  code: { fontWeight: "700" },
  copy: { minHeight: 44, minWidth: 84, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  primary: { minHeight: 52, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  primaryText: { alignSelf: "stretch", textAlign: "center", fontSize: 17, fontWeight: "700" },
  row: { flexDirection: "row", gap: 8 },
  outline: { flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  outlineText: { alignSelf: "stretch", textAlign: "center", fontSize: 14, fontWeight: "600" },
  qr: { alignSelf: "center", padding: 10, borderRadius: 14, backgroundColor: "#fff" },
  steps: { gap: 14 },
  heading: { fontSize: 15, fontWeight: "700" },
  step: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  num: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  numText: { fontSize: 13, fontWeight: "700", textAlign: "center" },
  stepText: { flex: 1, fontSize: 14, lineHeight: 20, paddingTop: 3 },
  note: { alignSelf: "stretch", textAlign: "center", fontSize: 12 },
});
