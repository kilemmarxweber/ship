import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconBackButton } from "@/components/ui/IconBackButton";
import { api, mediaUrl } from "@/src/api";
import { askConfirm } from "@/src/confirm";
import { percentLabel } from "@/src/creator";
import { friendlyError } from "@/src/errors";
import { useSession } from "@/src/session";
import { HAIRLINE } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type Promoter = {
  id: string;
  status: "PENDING" | "ACCEPTED";
  /** Part convenue sur ses ventes (null : le taux de chaque article). */
  liveCommissionBps?: number | null;
  createdAt: string;
  decidedAt: string | null;
  user: { id: string; name: string; image: string | null };
};

type Data = {
  shop: {
    id: string;
    name: string;
    slug: string;
    /** Part sur les articles en promotion (null : pas encore fixée ; absente : serveur d’avant). */
    promoBps?: number | null;
  };
  promoters: Promoter[];
};

type Decision = "ACCEPTED" | "REFUSED" | "REVOKED";

/** Parts proposées au départ, en % : plus bas sur un prix déjà réduit. */
const SUGGESTED = 10;
const SUGGESTED_PROMO = 5;

const DONE: Record<Decision, string> = {
  ACCEPTED: "peut présenter ton Business en live",
  REFUSED: "demande refusée",
  REVOKED: "ne présente plus ton Business",
};

/**
 * ShopCreator : promoteurs qui demandent à présenter le Business en live.
 * Accepter avec sa part sur tous les articles, la modifier, refuser, ou retirer un
 * accord (ses lives en cours s'arrêtent). Un taux à part, le même pour tous, sur les
 * articles en promotion. Ces parts valent en live et par lien.
 * Droit « promo.manage » : le serveur refuse les autres. Même écran que le site.
 */
export function ShopPromotersScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const token = useSession((state) => state.token);
  const queryClient = useQueryClient();
  const { shopId } = useLocalSearchParams<{ shopId?: string }>();
  const queryKey = ["shop-promoters", shopId ?? "", token ?? ""];
  const query = useQuery({
    queryKey,
    enabled: Boolean(token && shopId),
    staleTime: 0,
    queryFn: () =>
      api<Data>(`/api/shops/${encodeURIComponent(shopId ?? "")}/promoters`),
  });
  const data = query.data;
  const [busy, setBusy] = useState<string | null>(null);
  /** Part choisie pour chaque promoteur, en %, avant l'envoi. */
  const [rates, setRates] = useState<Record<string, number>>({});
  const [editing, setEditing] = useState<string | null>(null);
  /** Taux des promotions en cours de réglage ; undefined : pas touché. */
  const [promoDraft, setPromoDraft] = useState<number | undefined>(undefined);
  // Un serveur d'avant ne garde pas de part : ne pas la proposer.
  const rated = data?.shop.promoBps !== undefined;
  const savedPromo = data?.shop.promoBps == null ? null : data.shop.promoBps / 100;
  const promoPercent = promoDraft ?? savedPromo ?? SUGGESTED_PROMO;
  const promoChanged = promoPercent !== savedPromo;
  const promoBps = Math.round(promoPercent * 100);
  const resetRate = (id: string) => setRates((now) => Object.fromEntries(Object.entries(now).filter(([key]) => key !== id)));
  const rateOf = (row: Promoter) => rates[row.id] ?? (row.liveCommissionBps ?? SUGGESTED * 100) / 100;

  async function savePromo() {
    if (!data || busy) return;
    setBusy("promo");
    try {
      await api(`/api/shops/${data.shop.slug}/promoters`, { method: "PATCH", body: JSON.stringify({ promoBps }) });
      showToast(`Promotions : ${percentLabel(promoBps)} pour tous`, "success");
      await queryClient.invalidateQueries({ queryKey });
      setPromoDraft(undefined);
    } catch (cause) {
      showToast(friendlyError(cause, "Taux non enregistré"), "error");
    } finally {
      setBusy(null);
    }
  }

  async function decide(row: Promoter, decision: Decision) {
    if (!data || busy) return;
    if (decision === "REVOKED") {
      const sure = await askConfirm({
        title: `Retirer l’accord de ${row.user.name} ?`,
        message:
          "Ses lives en cours pour ton Business s’arrêtent. Ses liens restent valables, au taux de chaque article.",
        confirmLabel: "Retirer",
        destructive: true,
      });
      if (!sure) return;
    }
    const commissionBps = rated && decision === "ACCEPTED" ? Math.round(rateOf(row) * 100) : undefined;
    const accepting = rated && row.status === "PENDING" && decision === "ACCEPTED";
    setBusy(row.id);
    try {
      await api(`/api/shops/${data.shop.slug}/promoters/${row.id}`, {
        method: "PATCH",
        // Accepter fixe les deux parts affichées.
        body: JSON.stringify({ decision, commissionBps, promoBps: accepting && promoChanged ? promoBps : undefined }),
      });
      showToast(
        `${row.user.name} : ${commissionBps == null ? DONE[decision] : `${percentLabel(commissionBps)} par vente`}`,
        "success",
      );
      setEditing(null);
      await queryClient.invalidateQueries({ queryKey });
      if (accepting) setPromoDraft(undefined);
    } catch (cause) {
      showToast(friendlyError(cause, "Réponse non enregistrée"), "error");
      await queryClient.invalidateQueries({ queryKey });
    } finally {
      setBusy(null);
    }
  }

  const pending = data?.promoters.filter((row) => row.status === "PENDING") ?? [];
  const accepted = data?.promoters.filter((row) => row.status === "ACCEPTED") ?? [];

  /** « − 10 % + », de 1 en 1. */
  function stepper(value: number, min: number, label: string, onChange: (value: number) => void) {
    const round = (icon: "remove" | "add", by: number, name: string) => {
      const next = Math.min(50, Math.max(min, value + by));
      const off = busy !== null || next === value;
      return (
        <Pressable
          onPress={() => onChange(next)}
          disabled={off}
          accessibilityRole="button"
          accessibilityLabel={`${name} : ${label}`}
          style={[styles.step, { opacity: off ? 0.4 : 1 }]}
        >
          <Ionicons name={icon} size={18} color={c.text} />
        </Pressable>
      );
    };
    return (
      <View style={[styles.stepper, { borderColor: c.cardBorder }]}>
        {round("remove", -1, "Baisser")}
        <Text style={[styles.percent, { color: c.text }]} accessibilityLiveRegion="polite">
          {percentLabel(value * 100)}
        </Text>
        {round("add", 1, "Augmenter")}
      </View>
    );
  }

  function small(label: string, onPress: () => void, tone: "main" | "plain" | "danger", name = label) {
    return (
      <Pressable
        onPress={onPress}
        disabled={busy !== null}
        accessibilityRole="button"
        accessibilityLabel={name}
        style={[
          styles.small,
          tone === "main" ? { backgroundColor: c.primary, borderColor: c.primary } : { borderColor: c.cardBorder },
        ]}
      >
        <Text
          style={[
            styles.smallText,
            { color: tone === "main" ? c.primaryForeground : tone === "danger" ? "#FF453A" : c.text },
          ]}
        >
          {label}
        </Text>
      </Pressable>
    );
  }

  function promoCard() {
    return (
      <View style={[styles.card, styles.promo, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
        <View>
          <Text style={[styles.name, { color: c.text }]}>Articles en promotion</Text>
          <Text style={[styles.sub, { color: c.textMuted }]}>
            Un taux à part sur tes articles à prix réduit, pour ne pas trop perdre. Le même pour tous, en live et par lien.
          </Text>
        </View>
        <View style={styles.buttons}>
          {stepper(promoPercent, 0, "part sur les promotions", setPromoDraft)}
          {promoPercent === 0 ? (
            <Text style={[styles.sub, { color: c.textMuted }]}>Aucune part sur les promotions.</Text>
          ) : null}
        </View>
        {savedPromo == null ? (
          <Text style={[styles.sub, { color: c.textMuted }]}>Pas encore fixé : la part habituelle s’applique.</Text>
        ) : null}
        {promoChanged ? (
          <View style={styles.buttons}>
            {small(`Enregistrer ${percentLabel(promoBps)}`, () => void savePromo(), "main")}
            {promoDraft !== undefined ? small("Annuler", () => setPromoDraft(undefined), "plain") : null}
            {busy === "promo" ? <ActivityIndicator size="small" color={c.primary} /> : null}
          </View>
        ) : null}
      </View>
    );
  }

  function rowView(row: Promoter, index: number) {
    const photo = row.user.image ? mediaUrl(row.user.image) : null;
    const waiting = row.status === "PENDING";
    const changing = editing === row.id;
    const percent = percentLabel(rateOf(row) * 100);
    return (
      <View
        key={row.id}
        style={[styles.row, index > 0 && [styles.split, { borderTopColor: HAIRLINE }]]}
      >
        {photo ? (
          <Image source={{ uri: photo }} style={styles.avatar} contentFit="cover" />
        ) : (
          <View style={[styles.avatar, styles.center, { backgroundColor: c.fieldBg }]}>
            <Ionicons name="person-outline" size={18} color={c.textMuted} />
          </View>
        )}
        <View style={styles.texts}>
          <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
            {row.user.name}
          </Text>
          <Text style={[styles.sub, { color: c.textMuted }]}>
            {waiting
              ? "Demande à présenter tes produits en live"
              : row.liveCommissionBps != null
                ? `Présente tes produits en live · ${percentLabel(row.liveCommissionBps)} par vente`
                : rated
                  ? "Présente tes produits en live · taux de chaque article"
                  : "Présente tes produits en live"}
          </Text>
          {rated && (waiting || changing) ? (
            <View style={styles.buttons}>
              <Text style={[styles.sub, { color: c.text }]}>Sa part sur tous tes articles</Text>
              {stepper(rateOf(row), 1, `part de ${row.user.name}`, (value) => setRates((now) => ({ ...now, [row.id]: value })))}
            </View>
          ) : null}
          {rated && waiting ? (
            <Text style={[styles.sub, { color: c.textMuted }]}>
              Articles en promotion : {percentLabel(promoBps)}, réglé plus haut.
            </Text>
          ) : null}
          <View style={styles.buttons}>
            {waiting ? (
              <>
                {small(
                  rated ? `Accepter à ${percent}` : "Accepter",
                  () => void decide(row, "ACCEPTED"),
                  "main",
                  rated ? `Accepter ${row.user.name} à ${percent}` : `Accepter ${row.user.name}`,
                )}
                {small("Refuser", () => void decide(row, "REFUSED"), "plain", `Refuser ${row.user.name}`)}
              </>
            ) : changing ? (
              <>
                {small(`Enregistrer ${percent}`, () => void decide(row, "ACCEPTED"), "main")}
                {small(
                  "Annuler",
                  () => {
                    setEditing(null);
                    resetRate(row.id);
                  },
                  "plain",
                )}
              </>
            ) : (
              <>
                {rated
                  ? small(
                      row.liveCommissionBps == null ? "Fixer sa part" : "Modifier sa part",
                      () => setEditing(row.id),
                      "plain",
                      `Part de ${row.user.name}`,
                    )
                  : null}
                {small("Retirer l’accord", () => void decide(row, "REVOKED"), "danger", `Retirer l’accord de ${row.user.name}`)}
              </>
            )}
            {busy === row.id ? <ActivityIndicator size="small" color={c.primary} /> : null}
          </View>
        </View>
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{
        paddingTop: insets.top + 12,
        paddingBottom: insets.bottom + 32,
        paddingHorizontal: 16,
        gap: 12,
      }}
    >
      <IconBackButton color={c.text} />
      <View>
        <Text style={[styles.title, { color: c.text }]}>Promoteurs en live</Text>
        <Text style={[styles.lead, { color: c.textMuted }]}>
          {data ? `${data.shop.name} · ` : ""}
          Tu fixes la part de chaque promoteur en l’acceptant, pour tous tes articles.
          Il la touche sur les ventes venues de ses lives et de ses liens, à la remise
          du colis. Un article à 0 % reste sans commission.
        </Text>
      </View>

      {query.isLoading ? (
        <ActivityIndicator color={c.primary} />
      ) : query.isError || !data ? (
        <Text style={[styles.empty, { color: c.textMuted }]}>
          {query.error ? friendlyError(query.error, "Promoteurs indisponibles") : "Business introuvable"}
        </Text>
      ) : (
        <>
          {rated ? promoCard() : null}
          <Text style={[styles.section, { color: c.text }]}>
            Demandes{pending.length ? ` (${pending.length})` : ""}
          </Text>
          {pending.length ? (
            <View style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
              {pending.map(rowView)}
            </View>
          ) : (
            <Text style={[styles.sub, { color: c.textMuted }]}>Aucune demande en attente.</Text>
          )}
          <Text style={[styles.section, { color: c.text }]}>Acceptés</Text>
          {accepted.length ? (
            <View style={[styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }]}>
              {accepted.map(rowView)}
            </View>
          ) : (
            <Text style={[styles.sub, { color: c.textMuted }]}>
              Personne pour l’instant. Un lien partagé sans accord rapporte le taux de chaque article.
            </Text>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 24, fontWeight: "800" },
  lead: { fontSize: 13, lineHeight: 18, marginTop: 2 },
  empty: { textAlign: "center", paddingVertical: 24 },
  section: { fontSize: 16, fontWeight: "800", marginTop: 4 },
  card: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  split: { borderTopWidth: 1 },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  center: { alignItems: "center", justifyContent: "center" },
  texts: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 14, fontWeight: "700" },
  sub: { fontSize: 12, lineHeight: 17 },
  buttons: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    marginTop: 6,
  },
  small: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 36,
    justifyContent: "center",
  },
  smallText: { fontSize: 13, fontWeight: "700" },
  promo: { padding: 14, gap: 10 },
  stepper: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 10 },
  step: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  percent: { minWidth: 56, textAlign: "center", fontSize: 15, fontWeight: "800" },
});
