import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
    ActivityIndicator,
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
import { QrCode } from "@/components/ui/QrCode";
import { SheetReduce } from "@/components/ui/SheetReduce";
import { ShipButton } from "@/components/ui/ShipButton";
import { ApiError, api } from "@/src/api";
import { escapeHtml, isCancel, shareHtmlAsPdf } from "@/src/export-doc";
import { friendlyError } from "@/src/errors";
import { useT, type MsgKey } from "@/src/i18n";
import { qrSvgMarkup } from "@/src/qr";
import { usePrefs } from "@/src/prefs";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type Label = {
  code: string;
  qrPayload: string;
  readyAt: string | null;
  scannedAt: string | null;
  scanMethod: string | null;
};

type LabelResponse = {
  label: Label | null;
  canPrepare: boolean;
  blocker: string | null;
  hasCourier: boolean;
  courierWithoutApp?: boolean;
  pickedUp?: boolean;
  returned?: boolean;
  /** Articles qui peuvent partager ce colis (absent : ancien serveur). */
  items?: { orderId: string; title: string; quantity: number; options: string | null; inParcel: boolean }[];
  history?: { createdAt: string; note: string }[];
};

const BLOCKER_TEXT: Record<string, MsgKey> = {
  ALREADY_PICKED_UP: "parcelLabelBlockedPicked",
  ORDER_CANCELLED: "parcelLabelBlockedCancelled",
  NOT_DELIVERY: "parcelLabelBlockedNotDelivery",
};

export type ParcelLabelOrder = { id: string; productTitle: string; shopName?: string | null };

/**
 * Étiquette ShipDelivery côté boutique : QR généré sur l'appareil (le jeton
 * ne part vers aucun service tiers) et référence de secours. Le livreur
 * assigné la scanne au retrait.
 */
export function ParcelLabelSheet({
  order,
  onClose,
}: {
  order: ParcelLabelOrder | null;
  onClose: () => void;
}) {
  const fenetre = useFenetre();
  const insets = useSafeAreaInsets();
  const c = useColors();
  const t = useT();
  const locale = usePrefs((state) => state.locale);
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [scan, setScan] = useState("");
  const orderId = order?.id ?? null;

  const query = useQuery({
    queryKey: ["parcel-label", orderId],
    enabled: Boolean(orderId),
    queryFn: () => api<LabelResponse>(`/api/orders/${orderId}/parcel-label`),
    // Suit le scan du livreur pendant que la fiche est ouverte.
    refetchInterval: 8000,
  });

  const time = (iso: string) =>
    new Date(iso).toLocaleString(locale, {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "short",
    });

  async function markReady() {
    if (!orderId) return;
    setBusy(true);
    try {
      const data = await api<{ label: Label; hasCourier: boolean }>(
        `/api/orders/${orderId}/parcel-label`,
        { method: "POST", body: JSON.stringify({ ready: true }) },
      );
      queryClient.setQueryData<LabelResponse>(["parcel-label", orderId], (old) => ({
        canPrepare: true,
        blocker: null,
        ...old,
        hasCourier: data.hasCourier,
        label: data.label,
      }));
    } catch (cause) {
      const code = cause instanceof ApiError ? String(cause.body.code ?? "") : "";
      showToast(t(BLOCKER_TEXT[code] ?? "parcelLabelFailed"), "error");
      void query.refetch();
    } finally {
      setBusy(false);
    }
  }

  /** Livreur sans l'application : la référence lue sur le colis fait foi. */
  async function handoff(direction: "out" | "back") {
    if (!orderId || !scan.trim()) return;
    setBusy(true);
    try {
      await api(`/api/orders/${orderId}/parcel-label`, {
        method: "POST",
        body: JSON.stringify({ handoff: direction, scan: scan.trim() }),
      });
      setScan("");
      void queryClient.invalidateQueries({ queryKey: ["seller-orders"] });
    } catch (cause) {
      showToast(cause instanceof Error ? friendlyError(cause) : t("parcelLabelFailed"), "error");
    } finally {
      void query.refetch();
      setBusy(false);
    }
  }

  /** Ajoute ou retire un article du colis. */
  async function toggle(target: string) {
    if (!orderId || busy) return;
    const current = (query.data?.items ?? []).filter((item) => item.inParcel).map((item) => item.orderId);
    const group = current.includes(target) ? current.filter((id) => id !== target) : [...current, target];
    setBusy(true);
    try {
      await api(`/api/orders/${orderId}/parcel-label`, { method: "POST", body: JSON.stringify({ group }) });
    } catch (cause) {
      showToast(cause instanceof Error ? friendlyError(cause) : t("parcelLabelFailed"), "error");
    } finally {
      await query.refetch();
      setBusy(false);
    }
  }

  async function print(label: Label) {
    if (!order) return;
    setPrinting(true);
    try {
      const html = `<!doctype html><html><head><meta charset="utf-8"><style>
        @page { size: A4; margin: 18mm; }
        body { font-family: -apple-system, Roboto, Arial, sans-serif; color: #000; }
        .label { width: 90mm; border: 0.6mm dashed #000; border-radius: 4mm; padding: 6mm; text-align: center; }
        .brand { font-weight: 800; font-size: 14pt; letter-spacing: 0.5pt; }
        .code { font-family: "Courier New", monospace; font-weight: 800; font-size: 20pt; letter-spacing: 2pt; margin-top: 3mm; }
        .muted { font-size: 9pt; color: #333; margin-top: 2mm; }
      </style></head><body><div class="label">
        <div class="brand">Kuetu Shop · ShopDelivery</div>
        <div style="margin-top:4mm">${qrSvgMarkup(label.qrPayload, { size: "60mm", margin: 2 })}</div>
        <div class="code">${escapeHtml(label.code)}</div>
        <div class="muted">${escapeHtml(order.productTitle)}</div>
        ${order.shopName ? `<div class="muted">${escapeHtml(order.shopName)}</div>` : ""}
      </div></body></html>`;
      await shareHtmlAsPdf(html, `etiquette-${label.code}`, t("parcelLabelPrint"));
    } catch (cause) {
      if (!isCancel(cause)) showToast(t("parcelLabelFailed"), "error");
    } finally {
      setPrinting(false);
    }
  }

  const data = query.data;
  const label = data?.label ?? null;

  return (
    <Modal visible={Boolean(order)} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.wrap}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sheet, { backgroundColor: c.sheet, paddingBottom: insets.bottom + 16 }, fenetre.feuille]}>
          <SheetReduce onPress={onClose} />
          <ScrollView contentContainerStyle={{ gap: 12 }}>
            <Text style={[styles.title, { color: c.text }]}>{t("parcelLabelTitle")}</Text>
            {order ? (
              <Text style={{ color: c.textMuted }} numberOfLines={2}>
                {order.productTitle}
              </Text>
            ) : null}

            {query.isLoading ? <ActivityIndicator color={c.text} /> : null}
            {query.isError ? (
              <Text style={{ color: c.live }}>{t("parcelLabelFailed")}</Text>
            ) : null}

            {data && !label && !data.canPrepare ? (
              <Text style={{ color: c.textMuted }}>
                {t(BLOCKER_TEXT[data.blocker ?? ""] ?? "parcelLabelFailed")}
              </Text>
            ) : null}

            {data && !label && data.canPrepare ? (
              <>
                <Text style={{ color: c.text, lineHeight: 20 }}>{t("parcelLabelPrepareText")}</Text>
                <ShipButton
                  label={t("parcelLabelMarkReady")}
                  variant="green"
                  icon="cube-outline"
                  busy={busy}
                  onPress={() => void markReady()}
                />
              </>
            ) : null}

            {data?.items && data.items.length > 1 && !data.pickedUp ? (
              <View style={{ gap: 6 }}>
                <Text style={{ color: c.text, fontWeight: "800" }}>Articles emballés dans ce colis</Text>
                {data.items.map((item) => (
                  <Pressable
                    key={item.orderId}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: item.inParcel, disabled: item.orderId === orderId }}
                    disabled={busy || item.orderId === orderId}
                    onPress={() => void toggle(item.orderId)}
                  >
                    <Text style={{ color: item.inParcel ? c.text : c.textMuted }}>
                      {item.inParcel ? "☑" : "☐"} {item.quantity} × {item.title}
                      {item.options ? ` (${item.options})` : ""}
                    </Text>
                  </Pressable>
                ))}
                <Text style={{ color: c.textMuted, fontSize: 12 }}>
                  Un seul scan retire tout le colis. Après un changement, marquez-le de nouveau prêt.
                </Text>
              </View>
            ) : null}

            {label ? (
              <>
                <View style={styles.qrBox}>
                  <QrCode
                    value={label.qrPayload}
                    size={220}
                    accessibilityLabel={t("parcelLabelTitle")}
                  />
                  <Text style={styles.code} selectable>
                    {label.code}
                  </Text>
                  <Text style={styles.codeHint}>{t("parcelLabelCodeHint")}</Text>
                </View>
                {label.scannedAt ? (
                  <Text style={[styles.state, { color: c.emerald }]}>
                    {t("parcelLabelPickedAt").replace("{time}", time(label.scannedAt))}
                  </Text>
                ) : label.readyAt ? (
                  <Text style={[styles.state, { color: c.emerald }]}>
                    {t("parcelLabelReadyAt").replace("{time}", time(label.readyAt))}
                  </Text>
                ) : (
                  <ShipButton
                    label={t("parcelLabelMarkReady")}
                    variant="green"
                    icon="cube-outline"
                    busy={busy}
                    onPress={() => void markReady()}
                  />
                )}
                {!label.scannedAt && !data?.hasCourier ? (
                  <Text style={{ color: c.textMuted, fontSize: 13 }}>{t("parcelLabelNoCourier")}</Text>
                ) : null}
                {!label.scannedAt ? (
                  <Text style={{ color: c.textMuted, fontSize: 12 }}>{t("parcelLabelPrivate")}</Text>
                ) : null}
                {data?.courierWithoutApp && label.readyAt && !data.returned ? (
                  <>
                    <Text style={{ color: c.text, lineHeight: 20 }}>
                      {t(data.pickedUp ? "parcelHandoffBackText" : "parcelHandoffOutText")}
                    </Text>
                    <TextInput
                      value={scan}
                      onChangeText={setScan}
                      placeholder="SS-XXXX-XXXX"
                      placeholderTextColor={c.textMuted}
                      autoCapitalize="characters"
                      autoCorrect={false}
                      accessibilityLabel={t("parcelLabelCodeHint")}
                      style={[styles.input, { color: c.text, borderColor: c.fieldBorder, backgroundColor: c.fieldBg }]}
                    />
                    <ShipButton
                      label={t(data.pickedUp ? "parcelHandoffBack" : "parcelHandoffOut")}
                      variant="green"
                      icon="cube-outline"
                      busy={busy}
                      disabled={!scan.trim()}
                      onPress={() => void handoff(data.pickedUp ? "back" : "out")}
                    />
                  </>
                ) : null}
                {data?.history?.length ? (
                  <View style={{ gap: 4 }}>
                    <Text style={{ color: c.text, fontWeight: "800" }}>Historique du colis</Text>
                    {data.history.map((event, index) => (
                      <Text key={index} style={{ color: c.textMuted, fontSize: 12 }}>
                        {time(event.createdAt)} · {event.note}
                      </Text>
                    ))}
                  </View>
                ) : null}
                <ShipButton
                  label={t("parcelLabelPrint")}
                  variant="ghost"
                  icon="print-outline"
                  busy={printing}
                  onPress={() => void print(label)}
                />
              </>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.35)" },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    maxHeight: "92%",
  },
  title: { fontSize: 20, fontWeight: "800" },
  qrBox: {
    alignSelf: "center",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 16,
    gap: 6,
  },
  code: {
    color: "#000",
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: 2,
    fontVariant: ["tabular-nums"],
  },
  codeHint: { color: "#555", fontSize: 12 },
  state: { fontWeight: "700", textAlign: "center" },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
});
