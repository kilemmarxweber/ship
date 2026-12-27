/** Missions, collectes entre boutiques et colis à reprendre : au-dessus des courses. */
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { QrCode } from "@/components/ui/QrCode";
import { api } from "@/src/api";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

export type CourierMission = {
  id: string;
  reference: string;
  statusLabel: string;
  jobIds: string[];
  shops: string[];
  canAccept: boolean;
  canRefuse: boolean;
  canCede?: boolean;
  offered?: boolean;
};

export type CourierOffer = {
  id: string;
  shops: string[];
  destination: string | null;
  distanceKm: number | null;
  etaMinutes: number | null;
  gainCents: number;
  currency: string;
  expiresAt: string;
};

export type CourierCollect = {
  id: string;
  reference: string;
  statusLabel: string;
  gainCents: number;
  currency: string;
  qrPayload: string | null;
  stops: { shopId: string; name: string; lat: number; lng: number; deposit: boolean; parcels: number; ready: number; collected: number }[];
  canAccept: boolean;
  canRefuse: boolean;
};

type RunPlace = { client: boolean; name: string; address: string | null; lat: number; lng: number; phone: string | null };

/** Article rapporté ou livré à nouveau après un signalement : trajet payé par le client. */
export type CourierRun = {
  id: string;
  reference: string;
  kind: "ISSUE_BACK" | "ISSUE_AGAIN";
  product: string;
  statusLabel: string;
  picked: boolean;
  from: RunPlace;
  to: RunPlace;
  gainCents: number;
  currency: string;
  needsCode: boolean;
  canAccept: boolean;
  canRefuse: boolean;
};

export type CourierTransfer = {
  orderId: string;
  title: string;
  shop: string;
  from: string;
  phone: string | null;
  lat: number | null;
  lng: number | null;
};

const openMap = (lat: number, lng: number) =>
  void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`);

function Card({ children }: { children: ReactNode }) {
  const c = useColors();
  return <View style={[styles.card, { backgroundColor: c.card, borderColor: c.cardBorder }]}>{children}</View>;
}

function Button({ label, onPress, tone = "plain", disabled }: { label: string; onPress: () => void; tone?: "go" | "plain"; disabled?: boolean }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={[
        styles.button,
        tone === "go" ? styles.go : { borderColor: c.cardBorder, borderWidth: 1 },
        disabled && { opacity: 0.6 },
      ]}
    >
      <Text style={[styles.buttonText, { color: tone === "go" ? "#04281c" : c.text }]}>{label}</Text>
    </Pressable>
  );
}

/** Accepter ou refuser, pour toute la mission. */
function Decision({ id, canAccept, canRefuse, onDone }: { id: string; canAccept: boolean; canRefuse: boolean; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  async function send(action: "accept" | "refuse") {
    setBusy(true);
    try {
      await api(`/api/courier/missions/${id}`, { method: "POST", body: JSON.stringify({ action }) });
      showToast(action === "accept" ? "Mission acceptée" : "Mission refusée", "success");
      onDone();
    } catch (cause) {
      showToast(friendlyError(cause, "Action impossible"), "error");
    } finally {
      setBusy(false);
    }
  }
  async function refuse() {
    const sure = await askConfirm({ title: "Refuser la mission ?", confirmLabel: "Refuser" });
    if (sure) await send("refuse");
  }
  if (!canAccept && !canRefuse) return null;
  return (
    <View style={styles.row}>
      {canAccept ? <Button label="Accepter" tone="go" disabled={busy} onPress={() => void send("accept")} /> : null}
      {canRefuse ? (
        <Button label="Refuser" disabled={busy} onPress={() => void refuse()} />
      ) : null}
    </View>
  );
}

export function MissionCard({ mission, onDone }: { mission: CourierMission; onDone: () => void }) {
  const c = useColors();
  return (
    <Card>
      <Text style={[styles.title, { color: c.text }]}>Mission {mission.reference}</Text>
      <Text style={{ color: c.textMuted }}>
        {mission.statusLabel} · {mission.shops.join(" → ")} → client
      </Text>
      <Decision id={mission.id} canAccept={mission.canAccept} canRefuse={mission.canRefuse} onDone={onDone} />
      {mission.offered ? (
        <Text style={{ color: "#f59e0b", fontWeight: "700" }}>
          Proposée à un autre livreur : elle reste la vôtre tant qu’il n’a pas accepté.
        </Text>
      ) : null}
      {mission.canCede ? <CedeButton id={mission.id} onDone={onDone} /> : null}
    </Card>
  );
}

/** Colis pas retiré à temps : le livreur peut passer la main. */
function CedeButton({ id, onDone }: { id: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  async function cede() {
    const sure = await askConfirm({
      title: "Céder la course ?",
      message: "Elle est proposée à un autre livreur.",
      confirmLabel: "Céder",
    });
    if (!sure) return;
    setBusy(true);
    try {
      const data = await api<{ offered?: boolean }>(`/api/courier/missions/${id}`, {
        method: "POST",
        body: JSON.stringify({ action: "cede" }),
      });
      showToast(
        data.offered ? "Course proposée à un autre livreur" : "Aucun livreur disponible : la course reste la vôtre",
        data.offered ? "success" : "error",
      );
      onDone();
    } catch (cause) {
      showToast(friendlyError(cause, "Action impossible"), "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={styles.row}>
      <Button label="Céder la course" disabled={busy} onPress={() => void cede()} />
    </View>
  );
}

export function OfferCard({ offer, paidToCompany, onDone }: { offer: CourierOffer; paidToCompany: boolean; onDone: () => void }) {
  const c = useColors();
  const [busy, setBusy] = useState(false);
  async function answer(action: "accept" | "decline") {
    if (action === "decline") {
      const sure = await askConfirm({ title: "Laisser cette course ?", confirmLabel: "Laisser" });
      if (!sure) return;
    }
    setBusy(true);
    try {
      await api(`/api/courier/offers/${offer.id}`, { method: "POST", body: JSON.stringify({ action }) });
      showToast(action === "accept" ? "La course est à vous" : "Proposition refusée", "success");
    } catch (cause) {
      showToast(friendlyError(cause, "Action impossible"), "error");
    } finally {
      setBusy(false);
      onDone();
    }
  }
  return (
    <Card>
      <Text style={[styles.title, { color: c.text }]}>Course à reprendre</Text>
      <Text style={{ color: c.textMuted }}>
        {offer.shops.join(" → ")} → {offer.destination ?? "client"}
        {offer.distanceKm != null ? ` · ${offer.distanceKm} km` : ""}
        {offer.etaMinutes != null ? ` · ${offer.etaMinutes} min` : ""}
        {paidToCompany ? "" : ` · Gain ${formatMoney(offer.gainCents, offer.currency)}`}
      </Text>
      <View style={styles.row}>
        <Button label="Prendre la course" tone="go" disabled={busy} onPress={() => void answer("accept")} />
        <Button label="Laisser" disabled={busy} onPress={() => void answer("decline")} />
      </View>
    </Card>
  );
}

export function CollectCard({ collect, paidToCompany, onDone }: { collect: CourierCollect; paidToCompany: boolean; onDone: () => void }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const next = collect.stops.find((stop) => !stop.deposit && stop.collected < stop.parcels) ?? collect.stops.find((stop) => stop.deposit);
  return (
    <Card>
      <Text style={[styles.title, { color: c.text }]}>Collecte {collect.reference}</Text>
      <Text style={{ color: c.textMuted }}>
        {collect.statusLabel}
        {paidToCompany ? "" : ` · Gain ${formatMoney(collect.gainCents, collect.currency)}`}
      </Text>
      {collect.stops.map((stop) => (
        <Text
          key={stop.shopId}
          style={{ color: !stop.deposit && stop.collected === stop.parcels ? c.emerald : c.textMuted }}
        >
          {stop.deposit
            ? `Puis tout déposer chez ${stop.name}`
            : `${stop.name} · ${stop.collected}/${stop.parcels} colis pris${stop.ready < stop.parcels ? " · pas encore prêt" : ""}`}
        </Text>
      ))}
      <Decision id={collect.id} canAccept={collect.canAccept} canRefuse={collect.canRefuse} onDone={onDone} />
      <View style={styles.row}>
        <Button label="Scanner un colis" tone="go" onPress={() => router.push("/courier-scan")} />
        {next ? <Button label="Itinéraire" onPress={() => openMap(next.lat, next.lng)} /> : null}
      </View>
      {collect.qrPayload ? (
        <Button label={open ? "Masquer mon QR" : "Mon QR (pour la boutique)"} onPress={() => setOpen((on) => !on)} />
      ) : null}
      {open && collect.qrPayload ? (
        <View style={styles.qr}>
          <QrCode value={collect.qrPayload} size={220} accessibilityLabel="QR de collecte" />
        </View>
      ) : null}
    </Card>
  );
}

export function RunCard({ run, paidToCompany, onDone }: { run: CourierRun; paidToCompany: boolean; onDone: () => void }) {
  const c = useColors();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const next = run.picked ? run.to : run.from;
  const label = `Code ${next.client ? "du client" : "de la boutique"}`;
  async function submit() {
    if (!code.trim()) return showToast(`Demandez le code ${next.client ? "au client" : "à la boutique"}`, "error");
    setBusy(true);
    try {
      const { step } = await api<{ step?: string }>(`/api/courier/missions/${run.id}`, {
        method: "POST",
        body: JSON.stringify({ action: "code", code }),
      });
      showToast(step === "PICKED" ? "Article pris : en route" : "Article remis : course terminée", "success");
      setCode("");
      onDone();
    } catch (cause) {
      showToast(friendlyError(cause, "Code non reconnu"), "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <Text style={[styles.title, { color: c.text }]}>
        {run.kind === "ISSUE_BACK" ? "Article à rapporter" : "Article à livrer à nouveau"}
      </Text>
      <Text style={{ color: c.textMuted }}>
        {run.product} · {run.statusLabel}
        {paidToCompany ? "" : ` · Gain ${formatMoney(run.gainCents, run.currency)}`}
      </Text>
      {[run.from, run.to].map((stop, index) => (
        <Text key={index} style={{ color: index === 0 && run.picked ? c.emerald : c.textMuted }}>
          {index === 0 ? (run.picked ? "Pris chez " : "À prendre chez ") : "À remettre chez "}
          <Text style={{ color: c.text, fontWeight: "700" }}>{stop.client ? `${stop.name} (client)` : stop.name}</Text>
          {stop.address ? `, ${stop.address}` : ""}
        </Text>
      ))}
      <Decision id={run.id} canAccept={run.canAccept} canRefuse={run.canRefuse} onDone={onDone} />
      {run.needsCode ? (
        <View style={styles.row}>
          <TextInput
            value={code}
            onChangeText={(text) => setCode(text.toUpperCase())}
            onSubmitEditing={() => void submit()}
            placeholder={label}
            placeholderTextColor={c.textMuted}
            accessibilityLabel={label}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={9}
            style={[styles.code, { color: c.text, backgroundColor: c.background, borderColor: c.cardBorder }]}
          />
          <Button label={run.picked ? "Remis" : "J’ai l’article"} tone="go" disabled={busy} onPress={() => void submit()} />
        </View>
      ) : (
        <Text style={{ color: c.text, fontWeight: "700" }}>
          Remettez l’article à {run.to.name}, qui confirme la réception dans sa messagerie, devant vous.
        </Text>
      )}
      <View style={styles.row}>
        <Button label="Itinéraire" onPress={() => openMap(next.lat, next.lng)} />
        {next.phone ? <Button label="Appeler" onPress={() => void Linking.openURL(`tel:${next.phone}`)} /> : null}
      </View>
    </Card>
  );
}

export function TransferCard({ transfer }: { transfer: CourierTransfer }) {
  const c = useColors();
  return (
    <Card>
      <View style={styles.row}>
        <MaterialCommunityIcons name="swap-horizontal" size={20} color={c.primary} />
        <Text style={[styles.title, { color: c.text, flex: 1 }]}>Colis à reprendre</Text>
      </View>
      <Text style={{ color: c.textMuted }}>
        {transfer.title} ({transfer.shop}) est chez {transfer.from}. Retrouvez-le et scannez l’étiquette : le colis passe
        alors sous votre responsabilité.
      </Text>
      <View style={styles.row}>
        <Button label="Scanner" tone="go" onPress={() => router.push("/courier-scan")} />
        {transfer.phone ? <Button label="Appeler" onPress={() => void Linking.openURL(`tel:${transfer.phone}`)} /> : null}
        {transfer.lat != null && transfer.lng != null ? (
          <Button label="Itinéraire" onPress={() => openMap(transfer.lat!, transfer.lng!)} />
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
  title: { fontSize: 15, fontWeight: "800" },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  button: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 10 },
  go: { backgroundColor: "#34D399" },
  buttonText: { fontSize: 14, fontWeight: "800", textAlign: "center" },
  code: { flex: 1, minWidth: 0, minHeight: 44, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 16, fontWeight: "700", letterSpacing: 1 },
  qr: { alignSelf: "center", backgroundColor: "#FFFFFF", padding: 10, borderRadius: 10 },
});
