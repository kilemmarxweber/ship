import { CameraView, useCameraPermissions } from "expo-camera";
import { useRef, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";

import { LabeledInput, Notice } from "@/components/shipments/parts";
import { ShipButton } from "@/components/ui/ShipButton";
import { useBackLevel } from "@/src/nav/back";
import type { ShipmentView } from "@/src/shipments";
import { useColors } from "@/src/use-colors";
import { useShipmentAction } from "@/src/use-shipment-action";

/** Partenaire au point de retrait : le code du client, avant de lui donner le colis. */
export function PickupCheck({ shipment }: { shipment: ShipmentView }) {
  const c = useColors();
  const { run, busy, failure, clear } = useShipmentAction(shipment.id);
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [code, setCode] = useState("");
  /** La caméra relit le même QR en continu : un seul envoi par ouverture. */
  const sent = useRef(false);
  useBackLevel(scanning, () => setScanning(false));

  const text = { color: c.text, fontSize: 13, lineHeight: 19 };
  const muted = { color: c.textMuted, fontSize: 12, lineHeight: 17 };

  async function check(proof: { code: string } | { qrPayload: string }) {
    if (await run({ action: "check_code", ...proof }, "Code vérifié : vous pouvez remettre le colis")) setCode("");
  }
  function open() {
    clear();
    sent.current = false;
    setScanning(true);
    if (!permission?.granted && permission?.canAskAgain !== false) void requestPermission();
  }
  function scanned(data: string) {
    if (sent.current || !data) return;
    sent.current = true;
    setScanning(false);
    void check({ qrPayload: data });
  }

  if (shipment.codeChecked) {
    return (
      <Notice tone="success">
        Code vérifié. Remettez le colis : le client confirme ensuite la réception sur son téléphone.
      </Notice>
    );
  }

  const blocked = permission?.canAskAgain === false;

  return (
    <View style={styles.block}>
      <Text accessibilityRole="header" style={[text, styles.bold]}>
        Remise au client
      </Text>
      {shipment.issue ? (
        <Notice tone="warning">
          {`Le client signale un problème. ${shipment.issue.note}\nGardez le colis. Vérifiez de nouveau son code seulement s’il accepte de l’emporter.${
            shipment.role === "PARTNER"
              ? "\nColis perdu ou abîmé chez vous ? Déclarez-le dans votre espace partenaire, « Colis perdus ou abîmés » : vous payez l’article, pas le transport, et refaites la course sans frais."
              : ""
          }`}
        </Notice>
      ) : (
        <Text style={text}>
          Avant de donner le colis, vérifiez le code que le client affiche dans sa commande. L’étiquette collée sur le
          colis (SS-…) ne suffit pas.
        </Text>
      )}

      {scanning ? (
        <>
          <View style={[styles.camera, { backgroundColor: c.card, borderColor: c.cardBorder }]}>
            {permission?.granted ? (
              <>
                <CameraView
                  style={StyleSheet.absoluteFill}
                  facing="back"
                  barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                  onBarcodeScanned={({ data }) => scanned(data)}
                />
                <View pointerEvents="none" style={styles.frame} />
              </>
            ) : (
              <View style={styles.permission}>
                <Text style={[text, styles.center]}>
                  {blocked
                    ? "La caméra est bloquée pour Kuetu Shop. Activez-la dans les réglages, ou saisissez le code."
                    : "Autorisez la caméra pour scanner le code du client."}
                </Text>
                <ShipButton
                  label={blocked ? "Ouvrir les réglages" : "Autoriser la caméra"}
                  variant="green"
                  onPress={() => void (blocked ? Linking.openSettings() : requestPermission())}
                />
              </View>
            )}
          </View>
          <ShipButton label="Fermer la caméra" variant="ghost" onPress={() => setScanning(false)} />
        </>
      ) : (
        <ShipButton label="Scanner le code du client" icon="qr-code" variant="green" busy={busy} onPress={open} />
      )}

      <LabeledInput
        label="Ou saisissez le code écrit sous son QR"
        placeholder="CS-AB12CD"
        value={code}
        onChangeText={(value) => {
          clear();
          setCode(value);
        }}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={60}
        returnKeyType="go"
        onSubmitEditing={() => code.trim() && void check({ code })}
      />
      <ShipButton
        label="Vérifier le code"
        variant="ghost"
        disabled={!code.trim() || busy}
        onPress={() => void check({ code })}
      />
      {failure ? <Notice tone="error">{failure.message}</Notice> : null}
      <Text style={muted}>Un seul code vaut pour tout le colis.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 10 },
  bold: { fontWeight: "800" },
  center: { textAlign: "center" },
  camera: { height: 280, borderRadius: 18, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth },
  frame: {
    position: "absolute",
    top: "14%",
    left: "18%",
    right: "18%",
    bottom: "14%",
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.92)",
    borderRadius: 18,
  },
  permission: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 20 },
});
