import { useEffect, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Switch, Text, View } from "react-native";

import {
    fetchRemoteCisConsent,
    getLocalCisConsent,
    setCisConsent,
    type LocalCisConsent,
} from "@/src/cis/consent";
import { CIS_POLICY_VERSION } from "@/src/cis/types";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

export function CisConsentSettings() {
  const c = useColors();
  const token = useSession((state) => state.token);
  const [consent, setConsent] = useState<LocalCisConsent | null>(() =>
    getLocalCisConsent(),
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    void fetchRemoteCisConsent().then(() => {
      setConsent(getLocalCisConsent());
    });
  }, [token]);

  async function choose(status: "accepted" | "refused" | "withdrawn") {
    if (!token) {
      showToast("Connectez-vous pour gérer le CIS", "error");
      return;
    }
    setBusy(true);
    try {
      const next = await setCisConsent(status, {
        eraseData: status !== "accepted",
      });
      setConsent({
        status: next.status,
        policyVersion: next.policyVersion,
        decidedAt: next.decidedAt,
      });
      showToast(
        status === "accepted"
          ? "Personnalisation CIS activée"
          : "Personnalisation CIS désactivée",
        "success",
      );
    } catch {
      showToast("Impossible d’enregistrer le consentement", "error");
    } finally {
      setBusy(false);
    }
  }

  const status = consent?.status ?? null;
  const on = status === "accepted";

  return (
    <View style={styles.row}>
      <View style={[styles.iconWrap, { backgroundColor: `${c.primary}18` }]}>
        <Ionicons name="sparkles-outline" size={18} color={c.primary} />
      </View>
      <View style={styles.copy}>
        <Text style={[styles.title, { color: c.text }]}>
          Recommandations personnalisées
        </Text>
        <Text style={[styles.hint, { color: c.textMuted }]}>
          Utilise tes vues, likes et achats dans Kuetu Shop pour mieux te
          proposer. Jamais tes SMS ni tes autres apps.
        </Text>
        {status === null ? (
          <Text style={[styles.pending, { color: c.primary }]}>
            À choisir · active ou laisse désactivé
          </Text>
        ) : (
          <Text style={[styles.version, { color: c.textMuted }]}>
            {on ? "Activé" : "Désactivé"} · politique {CIS_POLICY_VERSION}
          </Text>
        )}
      </View>
      <Switch
        value={on}
        disabled={busy}
        onValueChange={(next) =>
          void choose(next ? "accepted" : status === "accepted" ? "withdrawn" : "refused")
        }
        trackColor={{ false: "rgba(127,127,140,0.35)", true: c.emerald }}
        thumbColor="#fff"
        accessibilityLabel="Recommandations personnalisées"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  copy: { flex: 1, gap: 3 },
  title: { fontSize: 15, fontWeight: "700" },
  hint: { fontSize: 12, lineHeight: 16 },
  pending: { fontSize: 11, fontWeight: "800" },
  version: { fontSize: 11 },
});
