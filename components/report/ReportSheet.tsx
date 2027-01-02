import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { Modal } from "@/components/ui/Modal";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { useGuardedClose } from "@/src/nav/back";
import {
  REPORT_REASONS,
  REPORT_TITLES,
  useReport,
  type ReportReason,
  type ReportRequest,
} from "@/src/report";
import { useSession } from "@/src/session";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

const DANGER = "#FF453A";

/**
 * Feuille « Signaler » (produit, boutique, compte, story, live, message…).
 * Ouverte avec `openReport()` ; envoie vers /api/content-reports.
 */
export function ReportSheet() {
  const current = useReport((s) => s.current);
  const close = useReport((s) => s.close);
  const token = useSession((s) => s.token);
  if (!current || !token) return null;
  // Clé = contenu signalé : motif et précisions repartent de zéro.
  return (
    <ReportBody
      key={`${current.type}:${current.id}`}
      current={current}
      close={close}
    />
  );
}

function ReportBody({
  current,
  close,
}: {
  current: ReportRequest;
  close: () => void;
}) {
  const fenetre = useFenetre();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);

  const leave = useGuardedClose(close, { dirty: Boolean(details.trim()), busy });

  async function send() {
    if (!reason || busy) return;
    setBusy(true);
    try {
      await api("/api/content-reports", {
        method: "POST",
        body: JSON.stringify({
          targetType: current.type,
          targetId: current.id,
          reason,
          details: details.trim() || undefined,
        }),
      });
      close();
      showToast(
        "Merci, ton signalement a été envoyé à l’équipe Kuetu Shop.",
        "success",
      );
    } catch (error) {
      showToast(friendlyError(error, "Signalement impossible"), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      onRequestClose={leave}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.wrap}
      >
        <Pressable
          style={styles.dim}
          onPress={leave}
          accessibilityRole="button"
          accessibilityLabel="Fermer"
        />
        <View
          style={[
            styles.sheet,
            { backgroundColor: c.sheet, paddingBottom: insets.bottom + 14 },
            fenetre.feuille,
          ]}
        >
          <View style={styles.grab} />
          <View style={styles.head}>
            <View style={styles.headIcon}>
              <Ionicons name="flag" size={18} color={DANGER} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
                {REPORT_TITLES[current.type]}
              </Text>
              {current.label ? (
                <Text
                  style={[styles.subtitle, { color: c.textMuted }]}
                  numberOfLines={1}
                >
                  {current.label}
                </Text>
              ) : null}
            </View>
            <Pressable
              onPress={close}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Fermer"
            >
              <Ionicons name="close" size={24} color={c.textMuted} />
            </Pressable>
          </View>

          <ScrollView
            style={{ flexGrow: 0 }}
            contentContainerStyle={{ gap: 8, paddingBottom: 4 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Text style={[styles.hint, { color: c.textMuted }]}>
              Ton signalement est confidentiel : la personne signalée ne voit
              pas qui l’a envoyé. En cas de danger immédiat, contacte aussi les
              autorités.
            </Text>
            <Text style={[styles.section, { color: c.text }]}>
              Que se passe-t-il ?
            </Text>
            {REPORT_REASONS.map((item) => {
              const on = reason === item.code;
              return (
                <Pressable
                  key={item.code}
                  onPress={() => setReason(item.code)}
                  style={[
                    styles.reason,
                    {
                      borderColor: on ? DANGER : HAIRLINE,
                      backgroundColor: on
                        ? "rgba(255,69,58,0.10)"
                        : "transparent",
                    },
                  ]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                >
                  <View
                    style={[
                      styles.radio,
                      { borderColor: on ? DANGER : c.textMuted },
                    ]}
                  >
                    {on ? <View style={styles.radioDot} /> : null}
                  </View>
                  <Text style={[styles.reasonText, { color: c.text }]}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
            <TextInput
              value={details}
              onChangeText={(v) => setDetails(v.slice(0, 1000))}
              placeholder="Précisions (facultatif) : ce qui s’est passé, n° de commande…"
              placeholderTextColor={c.textMuted}
              multiline
              style={[
                styles.input,
                {
                  color: c.text,
                  borderColor: HAIRLINE,
                  backgroundColor: c.background,
                },
              ]}
            />
          </ScrollView>

          <Pressable
            onPress={() => void send()}
            disabled={!reason || busy}
            style={[styles.send, { opacity: !reason || busy ? 0.5 : 1 }]}
            accessibilityRole="button"
          >
            {busy ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.sendText}>Envoyer le signalement</Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: "flex-end" },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: {
    maxHeight: "88%",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 10,
  },
  grab: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: HAIRLINE,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  headIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,69,58,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 17, fontWeight: "800" },
  subtitle: { fontSize: 13, marginTop: 1 },
  hint: { fontSize: 12.5, lineHeight: 18 },
  section: { fontSize: 14, fontWeight: "800", marginTop: 4 },
  reason: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: DANGER },
  // Texte étiré (flex: 1) : jamais ajusté à son contenu (gras coupé sur OnePlus/OPPO).
  reasonText: { flex: 1, fontSize: 14, fontWeight: "600" },
  input: {
    minHeight: 76,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    textAlignVertical: "top",
  },
  send: {
    height: 50,
    borderRadius: 14,
    backgroundColor: DANGER,
    alignItems: "center",
    justifyContent: "center",
  },
  sendText: {
    alignSelf: "stretch",
    textAlign: "center",
    color: "#fff",
    fontSize: 15,
    fontWeight: "800",
  },
});
