import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useRef, useState } from "react";
import {
    ActivityIndicator,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconBackButton } from "@/components/ui/IconBackButton";
import { ShipButton } from "@/components/ui/ShipButton";
import { ApiError, api, mediaUrl } from "@/src/api";
import { flushCourierPoints } from "@/src/courier-tracking";
import { useT, type MsgKey } from "@/src/i18n";
import { captureKycPhoto } from "@/src/kyc-upload";
import { safeBack } from "@/src/nav";
import { useSession } from "@/src/session";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type Parcel = {
  orderId: string;
  reference: string;
  parcelCode: string;
  shopName: string;
  product: { title: string; image: string | null };
  quantity: number;
  items?: { title: string; quantity: number }[];
  destination: string | null;
  buyerFirstName: string | null;
};

type ScanResponse = { ok: true; step: "verify" | "confirmed"; parcel: Parcel };

type Phase =
  | { kind: "scan" }
  | { kind: "checking" }
  | { kind: "confirm"; scan: string; parcel: Parcel }
  | { kind: "done"; already: boolean; parcel: Parcel | null }
  | { kind: "error"; message: string };

/** Codes renvoyés par /api/courier/pickup-scan → texte dans la langue de l'app. */
const ERROR_TEXT: Record<string, MsgKey> = {
  PARCEL_INVALID: "parcelScanErrInvalid",
  WRONG_QR: "parcelScanErrWrongQr",
  PARCEL_UNKNOWN: "parcelScanErrUnknown",
  NOT_YOUR_PARCEL: "parcelScanErrNotYours",
  ORDER_CANCELLED: "parcelScanErrCancelled",
  ALREADY_PICKED_UP: "parcelScanErrAlready",
  NOT_READY: "parcelScanErrNotReady",
  WRONG_STAGE: "parcelScanErrStage",
  RATE_LIMITED: "parcelScanErrRate",
};

/**
 * Scanner ShipDelivery : le livreur lit l'étiquette du colis à la boutique.
 * Le serveur vérifie tout (jeton, livreur assigné, annulation, colis prêt,
 * double retrait) ; cet écran n'affiche que sa réponse.
 */
export function ParcelScanScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const t = useT();
  const queryClient = useQueryClient();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const [permission, requestPermission] = useCameraPermissions();
  const [phase, setPhase] = useState<Phase>({ kind: "scan" });
  const [manual, setManual] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [sending, setSending] = useState(false);
  // La caméra renvoie le même code plusieurs fois par seconde.
  const lock = useRef(false);

  function errorText(cause: unknown) {
    const code = cause instanceof ApiError ? String(cause.body.code ?? "") : "";
    return t(ERROR_TEXT[code] ?? "parcelScanErrGeneric");
  }

  async function check(raw: string) {
    const scan = raw.trim();
    if (!scan || lock.current) return;
    lock.current = true;
    setPhase({ kind: "checking" });
    try {
      const data = await api<ScanResponse>("/api/courier/pickup-scan", {
        method: "POST",
        body: JSON.stringify({ scan, confirm: false }),
      });
      setPhoto(null);
      setPhase({ kind: "confirm", scan, parcel: data.parcel });
    } catch (cause) {
      if (alreadyMine(cause)) {
        setPhase({ kind: "done", already: true, parcel: null });
      } else {
        setPhase({ kind: "error", message: errorText(cause) });
      }
    } finally {
      lock.current = false;
    }
  }

  async function confirm(scan: string, parcel: Parcel) {
    setSending(true);
    try {
      // Dernière position GPS envoyée avant : elle date le retrait sur place.
      await flushCourierPoints().catch(() => undefined);
      await api<ScanResponse>("/api/courier/pickup-scan", {
        method: "POST",
        body: JSON.stringify({ scan, confirm: true, proofUrl: photo }),
      });
      setPhase({ kind: "done", already: false, parcel });
    } catch (cause) {
      if (alreadyMine(cause)) {
        // Confirmation déjà passée (réseau coupé au retour) : pas de doublon.
        setPhase({ kind: "done", already: true, parcel });
      } else {
        showToast(errorText(cause), "error");
      }
    } finally {
      setSending(false);
      void queryClient.invalidateQueries({ queryKey: ["courier-me"] });
    }
  }

  async function takePhoto() {
    setPhotoBusy(true);
    try {
      const url = await captureKycPhoto("back");
      if (url) setPhoto(url);
    } catch {
      showToast(t("parcelScanCameraNeeded"), "error");
    } finally {
      setPhotoBusy(false);
    }
  }

  function again() {
    setManual("");
    setPhoto(null);
    setPhase({ kind: "scan" });
  }

  const header = (
    <View style={styles.header}>
      <IconBackButton color={c.text} />
      <Text style={[styles.title, { color: c.text }]}>{t("parcelScanTitle")}</Text>
    </View>
  );

  if (!token) {
    return (
      <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
        {header}
        <View style={styles.center}>
          <ShipButton label={t("authTitleIn")} onPress={openAuth} />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
      {header}
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 32, gap: 14 }}
        keyboardShouldPersistTaps="handled"
      >
        {phase.kind === "scan" || phase.kind === "checking" ? (
          <>
            <Text style={[styles.hint, { color: c.textMuted }]}>{t("parcelScanHint")}</Text>
            <View style={[styles.cameraBox, { backgroundColor: c.card, borderColor: c.cardBorder }]}>
              {permission?.granted ? (
                <CameraView
                  style={StyleSheet.absoluteFill}
                  facing="back"
                  barcodeScannerSettings={{ barcodeTypes: ["qr", "code128"] }}
                  onBarcodeScanned={
                    phase.kind === "scan" ? ({ data }) => void check(data ?? "") : undefined
                  }
                />
              ) : (
                <View style={styles.center}>
                  <MaterialCommunityIcons name="camera-outline" size={34} color={c.textMuted} />
                  <Text style={[styles.permText, { color: c.text }]}>
                    {t("parcelScanCameraNeeded")}
                  </Text>
                  <ShipButton
                    label={t("parcelScanCameraAllow")}
                    variant="ghost"
                    onPress={() => void requestPermission()}
                  />
                </View>
              )}
              {phase.kind === "checking" ? (
                <View style={styles.overlay}>
                  <ActivityIndicator color="#fff" size="large" />
                </View>
              ) : permission?.granted ? (
                <View pointerEvents="none" style={styles.frame} />
              ) : null}
            </View>

            <Text style={[styles.label, { color: c.textMuted }]}>{t("parcelScanManualLabel")}</Text>
            <View style={styles.manualRow}>
              <TextInput
                value={manual}
                onChangeText={(value) => setManual(value.toUpperCase())}
                placeholder="SS-XXXX-XXXX"
                placeholderTextColor={c.textMuted}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={14}
                returnKeyType="go"
                onSubmitEditing={() => void check(manual)}
                style={[
                  styles.input,
                  { color: c.text, borderColor: c.cardBorder, backgroundColor: c.card },
                  Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null,
                ]}
                accessibilityLabel={t("parcelScanManualLabel")}
              />
              <ShipButton
                label={t("parcelScanCheck")}
                variant="green"
                disabled={manual.trim().length < 8}
                busy={phase.kind === "checking"}
                onPress={() => void check(manual)}
              />
            </View>
          </>
        ) : null}

        {phase.kind === "error" ? (
          <View style={[styles.card, { backgroundColor: c.card, borderColor: c.cardBorder }]}>
            <Ionicons name="close-circle" size={44} color={c.live} style={styles.bigIcon} />
            <Text style={[styles.cardTitle, { color: c.text }]}>{phase.message}</Text>
            <ShipButton label={t("parcelScanAgain")} onPress={again} />
            <ShipButton label={t("parcelScanBack")} variant="ghost" onPress={() => safeBack()} />
          </View>
        ) : null}

        {phase.kind === "confirm" ? (
          <View style={[styles.card, { backgroundColor: c.card, borderColor: c.cardBorder }]}>
            <View style={styles.okRow}>
              <Ionicons name="checkmark-circle" size={26} color={c.emerald} />
              <Text style={[styles.cardTitle, { color: c.text }]}>{t("parcelScanConfirmTitle")}</Text>
            </View>
            <View style={styles.product}>
              {phase.parcel.product.image ? (
                <Image
                  source={{ uri: mediaUrl(phase.parcel.product.image) ?? undefined }}
                  style={styles.thumb}
                  contentFit="cover"
                />
              ) : null}
              <View style={{ flex: 1 }}>
                <Text style={[styles.productTitle, { color: c.text }]} numberOfLines={2}>
                  {phase.parcel.product.title}
                </Text>
                <Text style={{ color: c.textMuted }}>
                  {t("parcelScanQuantity")} : {phase.parcel.quantity}
                  {(phase.parcel.items?.length ?? 0) > 1
                    ? phase.parcel.items!.map((item) => `\n• ${item.quantity} × ${item.title}`).join("")
                    : ""}
                </Text>
              </View>
            </View>
            <Info label={t("parcelScanReference")} value={`#${phase.parcel.reference} · ${phase.parcel.parcelCode}`} />
            <Info label={t("parcelScanShop")} value={phase.parcel.shopName} />
            {phase.parcel.destination ? (
              <Info label={t("parcelScanDestination")} value={phase.parcel.destination} />
            ) : null}
            {phase.parcel.buyerFirstName ? (
              <Info label={t("parcelScanClient")} value={phase.parcel.buyerFirstName} />
            ) : null}

            <Pressable
              onPress={() => void takePhoto()}
              disabled={photoBusy || sending}
              style={[styles.photo, { borderColor: c.cardBorder }]}
              accessibilityRole="button"
            >
              {photo ? (
                <Image source={{ uri: mediaUrl(photo) ?? undefined }} style={styles.photoThumb} contentFit="cover" />
              ) : (
                <MaterialCommunityIcons name="camera-plus-outline" size={22} color={c.text} />
              )}
              <Text style={{ color: c.text, flex: 1 }}>
                {photo ? t("parcelScanPhotoAdded") : t("parcelScanPhoto")}
              </Text>
              {photoBusy ? <ActivityIndicator color={c.text} /> : null}
            </Pressable>

            <ShipButton
              label={t("parcelScanConfirm")}
              variant="green"
              icon="cube-outline"
              busy={sending}
              disabled={photoBusy}
              onPress={() => void confirm(phase.scan, phase.parcel)}
            />
            <ShipButton label={t("parcelScanAgain")} variant="ghost" disabled={sending} onPress={again} />
          </View>
        ) : null}

        {phase.kind === "done" ? (
          <View style={[styles.card, { backgroundColor: c.card, borderColor: c.cardBorder }]}>
            <Ionicons name="checkmark-circle" size={52} color={c.emerald} style={styles.bigIcon} />
            <Text style={[styles.cardTitle, { color: c.text }]}>{t("parcelScanDoneTitle")}</Text>
            {phase.parcel ? (
              <Text style={{ color: c.text, textAlign: "center" }}>{phase.parcel.product.title}</Text>
            ) : null}
            <Text style={{ color: c.textMuted, textAlign: "center" }}>
              {phase.already ? t("parcelScanDoneAlready") : t("parcelScanDoneText")}
            </Text>
            <ShipButton
              label={t("parcelScanBack")}
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/courier"))}
            />
            <ShipButton label={t("parcelScanAgain")} variant="ghost" onPress={again} />
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

/** Retrait déjà enregistré pour ce livreur : succès, pas d'erreur. */
function alreadyMine(cause: unknown) {
  return (
    cause instanceof ApiError &&
    cause.body.code === "ALREADY_PICKED_UP" &&
    cause.body.byYou === true
  );
}

function Info({ label, value }: { label: string; value: string }) {
  const c = useColors();
  return (
    <View style={styles.info}>
      <Text style={[styles.infoLabel, { color: c.textMuted }]}>{label}</Text>
      <Text style={[styles.infoValue, { color: c.text }]} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 6, paddingVertical: 4 },
  title: { fontSize: 20, fontWeight: "800" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 20 },
  hint: { fontSize: 14, lineHeight: 20 },
  cameraBox: {
    height: 320,
    borderRadius: 20,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
  },
  frame: {
    position: "absolute",
    top: "18%",
    left: "18%",
    right: "18%",
    bottom: "18%",
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.9)",
    borderRadius: 18,
  },
  bigIcon: { alignSelf: "center" },
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  permText: { textAlign: "center", fontSize: 14 },
  label: { fontSize: 13 },
  manualRow: { flexDirection: "row", gap: 10, alignItems: "center" },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 17,
    fontWeight: "700",
    letterSpacing: 1.5,
  },
  card: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
    gap: 12,
    alignItems: "stretch",
  },
  okRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardTitle: { fontSize: 18, fontWeight: "800", textAlign: "center", flexShrink: 1 },
  product: { flexDirection: "row", gap: 12, alignItems: "center" },
  thumb: { width: 64, height: 64, borderRadius: 12 },
  productTitle: { fontSize: 16, fontWeight: "700" },
  info: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  infoLabel: { fontSize: 14 },
  infoValue: { fontSize: 14, fontWeight: "600", flexShrink: 1, textAlign: "right" },
  photo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderStyle: "dashed",
    borderRadius: 14,
    padding: 12,
  },
  photoThumb: { width: 40, height: 40, borderRadius: 8 },
});
