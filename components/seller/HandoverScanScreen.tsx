import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { CameraView, useCameraPermissions } from "expo-camera";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  BackHandler,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HandoverSteps, useHandover } from "@/components/seller/HandoverSteps";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { ShipButton } from "@/components/ui/ShipButton";
import { api } from "@/src/api";
import type { HandoverOrder } from "@/src/handover";
import { safeBack } from "@/src/nav";
import { useRequireSession } from "@/src/require-session";
import { useColors } from "@/src/use-colors";

const ORDERS = "/shops/orders" as Href;
/** Après une remise, le même QR est souvent encore devant la caméra. */
const SAME_QR_MS = 5000;

/**
 * Commandes boutique → scanner le QR « Code de remise » du client.
 * QR valide : remise enregistrée, effet de réussite, puis action suivante.
 */
export function HandoverScanScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { token, allowed } = useRequireSession();
  const params = useLocalSearchParams<{ shop?: string }>();
  /** Boutiques affichées : un id, plusieurs séparés par des virgules, ou `all`. */
  const scope = typeof params.shop === "string" ? params.shop : "";
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [manual, setManual] = useState("");
  const seen = useRef({ raw: "", until: 0 });

  // Même clé que « Commandes boutique » : la liste est déjà en mémoire.
  const ordersQ = useQuery({
    queryKey: ["seller-orders", token ?? "guest", scope],
    enabled: Boolean(token && scope),
    queryFn: () =>
      api<{ orders?: HandoverOrder[] }>(
        `/api/orders?shopId=${encodeURIComponent(scope)}&status=all`,
      ),
  });
  const handover = useHandover(ordersQ.data?.orders ?? []);
  const { phase, reset } = handover;
  const scanning = phase.kind === "idle";

  // Android : Retour revient d'abord au scanner, sans quitter l'écran.
  useEffect(() => {
    if (scanning) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (phase.kind !== "checking") reset();
      return true;
    });
    return () => sub.remove();
  }, [scanning, phase.kind, reset]);

  function onScan(raw: string) {
    if (raw === seen.current.raw && Date.now() < seen.current.until) return;
    seen.current.raw = raw;
    handover.submit(raw, "camera");
  }

  function again() {
    seen.current.until = Date.now() + SAME_QR_MS;
    setManual("");
    reset();
  }

  if (!allowed) {
    return <View style={[styles.root, { backgroundColor: c.background }]} />;
  }

  if (!scanning) {
    return (
      <HandoverSteps
        handover={handover}
        againLabel="Scanner la commande suivante"
        onAgain={phase.kind === "error" ? reset : again}
        onSeeOrder={(id) => router.replace(`/orders/${id}` as Href)}
        onClose={() => safeBack(ORDERS)}
      />
    );
  }

  const blocked = permission?.canAskAgain === false;

  return (
    <KeyboardAvoidingView
      style={[
        styles.root,
        { backgroundColor: c.background, paddingTop: insets.top },
      ]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.header}>
        <IconBackButton color={c.text} fallback={ORDERS} />
        <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
          Scanner le QR du client
        </Text>
      </View>
      <ScrollView
        contentContainerStyle={{
          padding: 16,
          paddingBottom: insets.bottom + 32,
          gap: 14,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[styles.hint, { color: c.textMuted }]}>
          Le client ouvre sa commande et montre son « Code de remise ». Place-le
          dans le cadre.
        </Text>

        <View
          style={[
            styles.camera,
            { backgroundColor: c.card, borderColor: c.cardBorder },
          ]}
        >
          {permission?.granted ? (
            <>
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                enableTorch={torch}
                barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                onBarcodeScanned={({ data }) => {
                  if (data) onScan(data);
                }}
              />
              <View pointerEvents="none" style={styles.frame} />
              {Platform.OS !== "web" ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    torch ? "Éteindre la lampe" : "Allumer la lampe"
                  }
                  onPress={() => setTorch((on) => !on)}
                  style={styles.torch}
                >
                  <Ionicons
                    name={torch ? "flash" : "flash-outline"}
                    size={20}
                    color="#FFFFFF"
                  />
                </Pressable>
              ) : null}
            </>
          ) : permission ? (
            <View style={styles.permission}>
              <MaterialCommunityIcons
                name="camera-outline"
                size={36}
                color={c.textMuted}
              />
              <Text style={[styles.permissionText, { color: c.text }]}>
                {blocked
                  ? "La caméra est bloquée pour ShipShop. Active-la dans les réglages du téléphone."
                  : "Autorise la caméra pour scanner le QR du client."}
              </Text>
              <ShipButton
                label={blocked ? "Ouvrir les réglages" : "Autoriser la caméra"}
                variant="green"
                style={styles.wide}
                onPress={() =>
                  void (blocked ? Linking.openSettings() : requestPermission())
                }
              />
            </View>
          ) : null}
        </View>

        <Text style={[styles.hint, { color: c.textMuted }]}>
          Le QR ne passe pas ? Saisis le code écrit dessous.
        </Text>
        <TextInput
          value={manual}
          onChangeText={setManual}
          placeholder="CS-AB12CD"
          placeholderTextColor={c.textMuted}
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="go"
          onSubmitEditing={() => handover.submit(manual, "typed")}
          accessibilityLabel="Code de remise"
          style={[
            styles.input,
            {
              color: c.text,
              borderColor: c.cardBorder,
              backgroundColor: c.card,
            },
          ]}
        />
        <ShipButton
          label="Valider le code"
          variant="green"
          disabled={!manual.trim() || ordersQ.isLoading}
          onPress={() => handover.submit(manual, "typed")}
        />
        <Text style={[styles.note, { color: c.textMuted }]}>
          Après confirmation, le client ne peut plus demander de remboursement.
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
  title: { flex: 1, fontSize: 20, fontWeight: "800" },
  hint: { fontSize: 14, lineHeight: 20 },
  camera: {
    height: 340,
    borderRadius: 22,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
  },
  frame: {
    position: "absolute",
    top: "15%",
    left: "16%",
    right: "16%",
    bottom: "15%",
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.92)",
    borderRadius: 20,
  },
  torch: {
    position: "absolute",
    right: 12,
    bottom: 12,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  permission: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    padding: 24,
  },
  permissionText: { textAlign: "center", fontSize: 15, lineHeight: 21 },
  wide: { alignSelf: "stretch" },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    minHeight: 50,
    fontSize: 17,
    fontWeight: "700",
    letterSpacing: 1.5,
  },
  note: { fontSize: 12, lineHeight: 17 },
});
