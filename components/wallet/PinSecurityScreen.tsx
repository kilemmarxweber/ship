/** Code PIN du portefeuille : état, gel et appareils. */
import { Ionicons } from "@expo/vector-icons";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Pager } from "@/components/ui/Pager";
import { ShipButton } from "@/components/ui/ShipButton";
import { PinFlow, type PinFlowKind } from "@/components/wallet/PinFlow";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import { goBack } from "@/src/nav/back";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { pinApi, pinDate, type PinStatus } from "@/src/wallet-pin";

export function PinSecurityScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const [flow, setFlow] = useState<PinFlowKind | null>(null);
  const [freezing, setFreezing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);

  const status = useQuery({
    queryKey: ["wallet-pin", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: pinApi.status,
  });
  const devices = useQuery({
    queryKey: ["wallet-pin-devices", token ?? "guest", page],
    enabled: Boolean(token) && status.data?.hasPin === true,
    queryFn: () => pinApi.devices(page),
    placeholderData: keepPreviousData,
  });

  const refresh = () => Promise.all([status.refetch(), devices.refetch()]);
  function done() {
    setFlow(null);
    void refresh();
  }

  async function act(run: () => Promise<unknown>, message: string) {
    setBusy(true);
    try {
      await run();
      showToast(message, "success");
      await refresh();
    } catch (cause) {
      showToast(friendlyError(cause, "Opération impossible pour le moment"), "error");
    } finally {
      setBusy(false);
      setFreezing(false);
    }
  }

  const data = status.data;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{
        paddingTop: insets.top + 8,
        paddingBottom: insets.bottom + 32,
        paddingHorizontal: 16,
        gap: 14,
      }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.topBar}>
        <Pressable accessibilityLabel="Retour" onPress={() => goBack()} style={styles.back}>
          <Ionicons name="chevron-back" size={22} color={c.text} />
        </Pressable>
        <Text style={[styles.heading, { color: c.text }]}>Code PIN</Text>
        <View style={styles.back} />
      </View>

      {!token ? (
        <ShipButton label="Se connecter" onPress={openAuth} />
      ) : status.isError ? (
        <View style={[styles.card, { backgroundColor: c.card }]}>
          <Text style={[styles.text, { color: c.textMuted }]}>
            {friendlyError(status.error, "Impossible de charger pour le moment")}
          </Text>
          <ShipButton label="Réessayer" variant="ghost" onPress={() => void status.refetch()} />
        </View>
      ) : !data ? (
        <ActivityIndicator color={c.text} />
      ) : flow ? (
        <PinFlow
          key={flow.type}
          flow={flow}
          status={data}
          onDone={done}
          onForgot={() => setFlow({ type: "reset" })}
          onClose={() => setFlow(null)}
        />
      ) : !data.hasPin ? (
        <View style={[styles.card, { backgroundColor: c.card }]}>
          <Ionicons name="keypad" size={34} color={c.text} />
          <Text style={[styles.title, { color: c.text }]}>Protège ton portefeuille</Text>
          <Text style={[styles.text, { color: c.textMuted }]}>
            Un code à 4 chiffres, différent de ton mot de passe, demandé avant chaque paiement, retrait ou transfert.
          </Text>
          <ShipButton label="Créer mon code PIN" style={styles.wide} onPress={() => setFlow({ type: "create" })} />
        </View>
      ) : (
        <>
          <Overview
            data={data}
            busy={busy}
            onCancelReset={() =>
              void askConfirm({
                title: "Annuler la demande ?",
                message: "Le nouveau code ne sera pas activé : ton code actuel reste valable.",
                confirmLabel: "Annuler la demande",
              }).then((sure) => {
                if (sure) void act(pinApi.cancelReset, "Demande annulée : ton code actuel reste valable");
              })
            }
          />
          <View style={[styles.card, styles.list, { backgroundColor: c.card }]}>
            {data.disabled ? null : (
              <Action icon="keypad" label="Changer mon code" onPress={() => setFlow({ type: "change" })} />
            )}
            <Action icon="help-circle" label="Code oublié" onPress={() => setFlow({ type: "reset" })} />
            {data.frozen ? (
              <Action icon="sunny" label="Dégeler le portefeuille" onPress={() => setFlow({ type: "unfreeze" })} />
            ) : (
              <Action icon="snow" label="Geler le portefeuille" danger onPress={() => setFreezing(true)} />
            )}
          </View>

          {devices.data?.devices.length ? (
            <View style={[styles.card, styles.list, { backgroundColor: c.card }]}>
              <Text style={[styles.section, { color: c.textMuted }]}>Appareils qui ont payé avec ton code</Text>
              {devices.data.devices.map((device) => (
                <View key={device.id} style={styles.row}>
                  <View style={styles.flex}>
                    <Text style={[styles.rowLabel, { color: c.text }]}>
                      {device.label ?? "Appareil"}
                      {device.current ? " · cet appareil" : ""}
                    </Text>
                    <Text style={[styles.meta, { color: c.textMuted }]}>
                      {device.revokedAt
                        ? "Retiré"
                        : device.lastAction && device.lastActionAt
                          ? `${device.lastAction} · ${pinDate(device.lastActionAt)}`
                          : `Vu le ${pinDate(device.lastSeenAt)}`}
                    </Text>
                  </View>
                  {device.current ? null : (
                    <Pressable
                      hitSlop={8}
                      onPress={() =>
                        setFlow({ type: "device", id: device.id, action: device.revokedAt ? "restore" : "revoke" })
                      }
                    >
                      <Text style={[styles.link, { color: device.revokedAt ? c.text : "#EF4444" }]}>
                        {device.revokedAt ? "Remettre" : "Retirer"}
                      </Text>
                    </Pressable>
                  )}
                </View>
              ))}
              <Pager
                page={devices.data.page ?? 1}
                pages={devices.data.pages ?? 1}
                busy={devices.isPlaceholderData}
                onPage={setPage}
              />
            </View>
          ) : null}
        </>
      )}

      <ConfirmDialog
        open={freezing}
        title="Geler le portefeuille ?"
        message="Plus aucun paiement, retrait ni transfert tant que tu ne le dégèles pas avec ton code PIN. Utile si tu as perdu ton téléphone."
        confirmLabel="Geler"
        cancelLabel="Retour"
        busy={busy}
        onCancel={() => setFreezing(false)}
        onConfirm={() => void act(pinApi.freeze, "Portefeuille gelé")}
      />
    </ScrollView>
  );
}

function Overview({ data, busy, onCancelReset }: { data: PinStatus; busy: boolean; onCancelReset: () => void }) {
  const c = useColors();
  const [title, color] = data.frozen
    ? ["Portefeuille gelé", "#EF4444"]
    : data.disabled
      ? ["Code désactivé après trop d'essais", "#EF4444"]
      : data.lockedUntil
        ? [`Bloqué jusqu'au ${pinDate(data.lockedUntil)}`, "#EF4444"]
        : ["Code PIN actif", c.text];
  return (
    <View style={[styles.card, { backgroundColor: c.card }]}>
      <Ionicons name={color === c.text ? "shield-checkmark" : "alert-circle"} size={34} color={color} />
      <Text style={[styles.title, { color }]}>{title}</Text>
      {data.disabled && !data.pendingResetAt && !data.reviewPending ? (
        <Text style={[styles.text, { color: c.textMuted }]}>Choisis « Code oublié » pour en créer un nouveau.</Text>
      ) : null}
      {data.pendingResetAt || data.reviewPending ? (
        <>
          <Text style={[styles.text, { color: c.textMuted }]}>
            {data.reviewPending
              ? "Ton nouveau code attend la validation de l'équipe Kwetu Shop : tes coordonnées ont changé il y a moins de 48 heures."
              : `Un nouveau code sera actif le ${pinDate(data.pendingResetAt!)}.`}{" "}
            Si tu n’as rien demandé, annule et change ton mot de passe.
          </Text>
          <ShipButton label="Annuler la demande" variant="ghost" busy={busy} style={styles.wide} onPress={onCancelReset} />
        </>
      ) : null}
      {data.withdrawHoldUntil ? (
        <Text style={[styles.text, { color: c.textMuted }]}>
          {data.withdrawBlocked
            ? "Retraits et transferts suspendus : le support vérifie le changement de ton numéro ou de ton e-mail."
            : `Retraits et transferts suspendus jusqu'au ${pinDate(data.withdrawHoldUntil)} : ton numéro ou ton e-mail a changé.`}
        </Text>
      ) : null}
    </View>
  );
}

function Action({
  icon,
  label,
  danger,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  danger?: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  const tint = danger ? "#EF4444" : c.text;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.row}>
      <Ionicons name={icon} size={20} color={tint} />
      <Text style={[styles.rowLabel, styles.flex, { color: tint }]}>{label}</Text>
      <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  back: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  heading: { fontSize: 18, fontWeight: "800" },
  card: { borderRadius: 18, padding: 18, gap: 10, alignItems: "center" },
  list: { alignItems: "stretch", paddingVertical: 8, gap: 0 },
  title: { fontSize: 18, lineHeight: 24, fontWeight: "800", textAlign: "center" },
  text: { fontSize: 14, lineHeight: 20, fontWeight: "600", textAlign: "center" },
  wide: { alignSelf: "stretch" },
  section: { fontSize: 12, fontWeight: "700", paddingVertical: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52 },
  flex: { flex: 1 },
  rowLabel: { fontSize: 15, fontWeight: "700" },
  meta: { fontSize: 12, fontWeight: "600" },
  link: { fontSize: 14, fontWeight: "800" },
});
