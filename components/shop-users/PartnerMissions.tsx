/** Missions de la société : affecter, transférer ou séparer, comme sur le web. */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { ActionButton, Card, EmptyState } from "@/components/shop-users/ui";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type Mission = {
  id: string;
  reference: string;
  order: string | null;
  kind: "DELIVERY" | "COLLECT";
  statusLabel: string;
  city: string | null;
  courier: { id: string; name: string; phone: string } | null;
  /** Livreurs les plus proches du colis, à vol d'oiseau (absent : ancien serveur). */
  nearest?: { id: string; km: number }[];
  feeCents: number;
  currency: string;
  shops: { id: string; name: string }[];
  parcels: { id: string; title: string; pickedUp: boolean }[];
  history: { courier: string; end: string | null; reason?: string | null }[];
};
type Listing = { missions: Mission[]; couriers: { id: string; name: string; team: string; busy?: number }[] };

const END_LABEL: Record<string, string> = { REASSIGNED: "remplacé", REFUSED: "a refusé", TRANSFERRED: "transfert" };

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      style={[styles.chip, { backgroundColor: on ? c.primary : c.fieldBg, borderColor: on ? c.primary : c.fieldBorder }]}
    >
      <Text style={{ color: on ? c.primaryForeground : c.text, fontSize: 13, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}

export function PartnerMissions({ companyId }: { companyId: string }) {
  const c = useColors();
  const token = useSession((state) => state.token);
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["partner-missions", companyId],
    enabled: Boolean(token),
    queryFn: () => api<Listing>(`/api/missions?companyId=${encodeURIComponent(companyId)}`),
    refetchInterval: 15_000,
  });

  async function run(id: string, body: object, done: string) {
    try {
      await api(`/api/missions/${id}?companyId=${encodeURIComponent(companyId)}`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      showToast(done, "success");
    } catch (cause) {
      showToast(friendlyError(cause, "Action impossible"), "error");
    }
    await queryClient.invalidateQueries({ queryKey: ["partner-missions", companyId] });
  }

  if (!query.data) {
    return query.isError ? (
      <Text style={{ color: c.textMuted }}>Missions indisponibles.</Text>
    ) : (
      <ActivityIndicator color={c.primary} />
    );
  }
  if (!query.data.missions.length) return <EmptyState icon="bicycle" title="Aucune mission en cours" />;
  return (
    <>
      {query.data.missions.map((mission) => (
        <MissionItem key={mission.id} mission={mission} couriers={query.data.couriers} onRun={run} />
      ))}
    </>
  );
}

function MissionItem({
  mission,
  couriers,
  onRun,
}: {
  mission: Mission;
  couriers: Listing["couriers"];
  onRun: (id: string, body: object, done: string) => Promise<void>;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [courierId, setCourierId] = useState("");
  /** Vide : toute la mission. */
  const [shopId, setShopId] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const muted = { color: c.textMuted, fontSize: 12, lineHeight: 17 };
  const moving = mission.parcels.some((parcel) => parcel.pickedUp);
  const km = new Map((mission.nearest ?? []).map((row) => [row.id, row.km]));
  const far = (id: string) => km.get(id) ?? Number.MAX_SAFE_INTEGER;
  const choices = couriers
    .filter((courier) => courier.id !== mission.courier?.id)
    .sort((left, right) => far(left.id) - far(right.id));
  const splittable = mission.kind === "DELIVERY" && mission.shops.length > 1;
  const verb = shopId ? "Séparer" : mission.courier ? (moving ? "Transférer" : "Changer") : "Affecter";

  async function confirm() {
    setBusy(true);
    await onRun(
      mission.id,
      shopId ? { action: "split", shopId, courierId, reason } : { action: "assign", courierId, reason },
      shopId
        ? "Boutique confiée à un autre livreur"
        : moving
          ? "Transfert demandé : le nouveau livreur scanne le colis"
          : "Mission confiée",
    );
    setBusy(false);
    setOpen(false);
    setCourierId("");
    setShopId("");
    setReason("");
  }

  return (
    <Card style={{ gap: 6 }}>
      <View style={styles.head}>
        <Text style={[styles.title, { color: c.text }]}>
          {mission.kind === "COLLECT" ? "Collecte" : "Mission"} {mission.reference}
        </Text>
        <Text style={{ color: c.primary, fontSize: 11, fontWeight: "800" }}>{mission.statusLabel}</Text>
      </View>
      <Text style={muted}>
        {[mission.order, mission.city, formatMoney(mission.feeCents, mission.currency)].filter(Boolean).join(" · ")}
      </Text>
      <Text style={{ color: c.text, fontSize: 13 }}>
        {mission.shops.map((shop) => shop.name).join(" → ")} ·{" "}
        {mission.courier ? `${mission.courier.name} (${mission.courier.phone})` : "sans livreur"}
      </Text>
      {mission.parcels.map((parcel) => (
        <Text key={parcel.id} style={muted}>
          • {parcel.title}
          {parcel.pickedUp ? " · chez le livreur" : ""}
        </Text>
      ))}
      {mission.history.length > 1 ? (
        <Text style={muted}>
          Historique :{" "}
          {mission.history
            .map(
              (turn) =>
                `${turn.courier}${turn.reason ? ` — ${turn.reason}` : ""}${turn.end ? ` (${END_LABEL[turn.end] ?? turn.end})` : ""}`,
            )
            .join(" → ")}
        </Text>
      ) : null}
      {open ? (
        <View style={{ gap: 8 }}>
          {splittable ? <Text style={[muted, { fontWeight: "800" }]}>Que confier ?</Text> : null}
          {splittable ? (
            <View style={styles.wrap} accessibilityRole="radiogroup">
              <Chip label="Toute la mission" on={!shopId} onPress={() => setShopId("")} />
              {mission.shops.map((shop) => (
                <Chip key={shop.id} label={`Seulement ${shop.name}`} on={shopId === shop.id} onPress={() => setShopId(shop.id)} />
              ))}
            </View>
          ) : null}
          <Text style={[muted, { fontWeight: "800" }]}>À quel livreur ?</Text>
          <View style={styles.wrap} accessibilityRole="radiogroup">
            {choices.map((courier) => (
              <Chip
                key={courier.id}
                label={[
                  courier.name,
                  km.has(courier.id) ? `à ${String(km.get(courier.id)).replace(".", ",")} km` : null,
                  courier.busy == null
                    ? null
                    : courier.busy
                      ? `${courier.busy} course${courier.busy > 1 ? "s" : ""} en cours`
                      : "libre",
                ]
                  .filter(Boolean)
                  .join(" · ")}
                on={courierId === courier.id}
                onPress={() => setCourierId(courier.id)}
              />
            ))}
          </View>
          <TextInput
            value={reason}
            onChangeText={setReason}
            placeholder="Motif (obligatoire)"
            placeholderTextColor={c.textMuted}
            maxLength={300}
            accessibilityLabel="Motif du changement"
            style={{ color: c.text, borderColor: c.cardBorder, borderWidth: 1, borderRadius: 12, minHeight: 44, paddingHorizontal: 12 }}
          />
          <ActionButton icon="checkmark" label={verb} disabled={busy || !courierId || reason.trim().length < 3} onPress={() => void confirm()} />
        </View>
      ) : null}
      <Pressable onPress={() => setOpen((on) => !on)} accessibilityRole="button" style={styles.toggle}>
        <Text style={{ color: c.primary, fontWeight: "800", fontSize: 13 }}>
          {open ? "Fermer" : mission.courier ? "Changer de livreur" : "Choisir un livreur"}
        </Text>
      </Pressable>
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  title: { flex: 1, fontSize: 14, fontWeight: "800" },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 40, justifyContent: "center", borderRadius: 999, borderWidth: 1, paddingHorizontal: 12 },
  toggle: { minHeight: 40, justifyContent: "center" },
});
