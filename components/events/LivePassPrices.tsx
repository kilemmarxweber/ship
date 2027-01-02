import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type Prices = { passes: { dayCents: number; monthCents: number; replayCents?: number }; organizerBps?: number };

/** Prix des forfaits des directs, en dollars. 0 : le forfait n'est pas proposé. */
export function LivePassPrices() {
  const c = useColors();
  const [day, setDay] = useState("");
  const [month, setMonth] = useState("");
  const [share, setShare] = useState("");
  const [replay, setReplay] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);

  function fill({ passes, organizerBps = 6000 }: Prices) {
    setDay(String(passes.dayCents / 100));
    setMonth(String(passes.monthCents / 100));
    setShare(String(organizerBps / 100));
    setReplay(String((passes.replayCents ?? 0) / 100));
    setReady(true);
  }

  useEffect(() => {
    void api<Prices>("/api/admin/live-passes")
      .then(fill)
      .catch(() => {});
  }, []);

  async function save() {
    const cents = (value: string) => Math.round(Number(value.replace(",", ".")) * 100);
    const body = {
      dayCents: cents(day),
      monthCents: cents(month),
      replayCents: cents(replay),
      organizerBps: cents(share),
    };
    if (!Object.values(body).every((value) => Number.isInteger(value) && value >= 0) || body.organizerBps > 10_000) {
      showToast("Prix ou part invalide");
      return;
    }
    setBusy(true);
    try {
      const data = await api<Prices>("/api/admin/live-passes", { method: "PATCH", body: JSON.stringify(body) });
      fill(data);
      showToast("Forfaits enregistrés", "success");
    } catch (error) {
      showToast(error instanceof Error ? friendlyError(error) : "Enregistrement impossible");
    } finally {
      setBusy(false);
    }
  }

  if (!ready) return null;
  const field = (label: string, value: string, onChange: (next: string) => void) => (
    <View style={{ flex: 1, minWidth: 90, gap: 4 }}>
      <Text style={{ color: c.textMuted, fontSize: 12 }}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType="decimal-pad"
        accessibilityLabel={label}
        style={[styles.input, { color: c.text, borderColor: c.cardBorder }]}
      />
    </View>
  );
  return (
    <View style={[styles.box, { borderColor: c.cardBorder }]}>
      <Text style={{ color: c.text, fontWeight: "800" }}>Forfaits des directs ($ US)</Text>
      <Text style={{ color: c.textMuted, fontSize: 12 }}>
        Après 5 minutes gratuites : billet de l’événement ou forfait. 0 = forfait non proposé. La part des artistes
        est versée à la fin du forfait, le reste revient à Kuetu Shop. Organisateur sans compte : Kuetu Shop garde
        aussi sa part, à lui reverser. « Revoir » : prix d’un événement passé sans billet ni forfait, même partage.
      </Text>
      <View style={styles.row}>
        {field("Jour", day, setDay)}
        {field("Mois", month, setMonth)}
        {field("Revoir", replay, setReplay)}
        {field("Artistes %", share, setShare)}
        <Pressable
          disabled={busy}
          onPress={() => void save()}
          accessibilityRole="button"
          style={[styles.save, { backgroundColor: c.emerald, opacity: busy ? 0.6 : 1 }]}
        >
          <Text style={{ color: "#04140E", fontWeight: "800" }}>Enregistrer</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8, padding: 12, borderRadius: 14, borderWidth: 1 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", gap: 8 },
  input: { minHeight: 44, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontWeight: "700" },
  save: { minHeight: 44, justifyContent: "center", paddingHorizontal: 14, borderRadius: 12 },
});
