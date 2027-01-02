import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRef, type Ref } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFenetre } from "@/components/layout/Colonne";
import { ExportActions } from "@/components/ui/ExportActions";
import { Modal } from "@/components/ui/Modal";
import { mediaUrl } from "@/src/api";
import type { ViewInstance } from "@/src/export-doc";
import { formatMoney } from "@/src/format";
import type { OrderDetail } from "@/src/orders";
import {
    receiptAmounts,
    receiptFromOrder,
    receiptHtml,
    receiptRows,
    receiptTitle,
    type ReceiptData,
} from "@/src/receipt";
import { BRAND } from "@/src/theme";

/**
 * Confirmation de réception (étape qui libère le paiement), puis reçu
 * exportable en image ou en PDF.
 */
export function ReceiptSheet({
  visible,
  order,
  confirmed,
  busy,
  onConfirm,
  onClose,
}: {
  visible: boolean;
  order: OrderDetail;
  confirmed: boolean;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const fenetre = useFenetre();
  const insets = useSafeAreaInsets();
  const receiptRef = useRef<ViewInstance>(null);
  const data = receiptFromOrder(order);
  const image = mediaUrl(data.productImage);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <LinearGradient
        colors={[BRAND.green, BRAND.greenDeep]}
        style={[styles.root, { paddingTop: insets.top }, fenetre.marge(0)]}
      >
        <View style={styles.top}>
          <View style={{ width: 44 }} />
          <Text style={styles.brand}>Kuetu Shop</Text>
          <Pressable
            onPress={onClose}
            style={styles.close}
            accessibilityRole="button"
            accessibilityLabel="Fermer"
            hitSlop={8}
          >
            <Ionicons name="close" size={26} color="#fff" />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingBottom: insets.bottom + 24,
            gap: 18,
          }}
        >
          <Animated.View entering={ZoomIn.springify()} style={styles.checkWrap}>
            <View style={styles.checkRing}>
              <View style={styles.check}>
                <MaterialCommunityIcons name="check-bold" size={52} color={BRAND.green} />
              </View>
            </View>
          </Animated.View>

          <View style={styles.chip}>
            <MaterialCommunityIcons name="shield-check" size={16} color="#fff" />
            <Text style={styles.chipText}>
              {confirmed ? `Paiement versé à ${data.shopName}` : "Paiement sécurisé par Kuetu Shop"}
            </Text>
          </View>

          {confirmed ? (
            <Animated.View entering={FadeInDown.duration(380)} style={{ gap: 16 }}>
              <Text style={styles.bigTitle}>Colis reçu !</Text>
              <ReceiptView ref={receiptRef} data={data} image={image} />
              <ExportActions
                viewRef={receiptRef}
                fileName={`recu-kuetu-shop-${data.ref}`}
                buildHtml={() => receiptHtml(data, image)}
              />
              <Pressable style={styles.whiteBtn} onPress={onClose} accessibilityRole="button">
                <Text style={styles.whiteBtnText}>Terminer</Text>
              </Pressable>
            </Animated.View>
          ) : (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Confirmer la réception</Text>
              <Text style={styles.cardSub}>
                Commande #{data.ref} · {data.shopName}
              </Text>
              <View style={styles.product}>
                {image ? (
                  <Image source={{ uri: image }} style={styles.thumb} contentFit="cover" />
                ) : (
                  <View style={[styles.thumb, styles.thumbEmpty]}>
                    <MaterialCommunityIcons name="package-variant" size={26} color={BRAND.greenDeep} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.productTitle} numberOfLines={2}>
                    {data.productTitle}
                  </Text>
                  <Text style={styles.productPrice}>{formatMoney(data.totalCents)}</Text>
                </View>
              </View>
              <View style={styles.note}>
                <MaterialCommunityIcons name="information-outline" size={18} color={BRAND.greenDeep} />
                <Text style={styles.noteText}>
                  Vérifie ton colis avant de confirmer. Le vendeur reçoit l’argent seulement
                  après ta confirmation.
                </Text>
              </View>
              <Pressable
                style={[styles.confirm, busy && { opacity: 0.6 }]}
                disabled={busy}
                onPress={onConfirm}
                accessibilityRole="button"
              >
                <Text style={styles.confirmText}>{busy ? "…" : "Confirmer"}</Text>
              </Pressable>
              <Pressable onPress={onClose} style={styles.later} accessibilityRole="button">
                <Text style={styles.laterText}>Pas encore reçu</Text>
              </Pressable>
            </View>
          )}

          <Steps confirmed={confirmed} />
        </ScrollView>
      </LinearGradient>
    </Modal>
  );
}

function Steps({ confirmed }: { confirmed: boolean }) {
  const steps = [
    { label: "Payé", done: true },
    { label: "Livré", done: true },
    { label: "Confirmé", done: confirmed },
  ];
  return (
    <View style={styles.steps}>
      {steps.map((step, index) => (
        <View key={step.label} style={styles.stepItem}>
          {index > 0 ? (
            <View style={[styles.stepLine, step.done && styles.stepLineOn]} />
          ) : null}
          <View style={[styles.stepDot, step.done ? styles.stepDotOn : styles.stepDotCurrent]}>
            {step.done ? (
              <MaterialCommunityIcons name="check" size={14} color={BRAND.greenDeep} />
            ) : null}
          </View>
          <Text style={styles.stepText}>{step.label}</Text>
        </View>
      ))}
    </View>
  );
}

function ReceiptView({
  data,
  image,
  ref,
}: {
  data: ReceiptData;
  image: string | null;
  ref?: Ref<ViewInstance>;
}) {
  const amounts = receiptAmounts(data);
  return (
    <View ref={ref} collapsable={false} style={styles.receipt}>
      <View style={styles.receiptHead}>
        <View style={styles.receiptCheck}>
          <MaterialCommunityIcons name="check-bold" size={20} color={BRAND.green} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.receiptBrand}>KUETU SHOP</Text>
          <Text style={styles.receiptTitle}>{receiptTitle(data)}</Text>
          <Text style={styles.receiptRef}>Commande #{data.ref}</Text>
        </View>
      </View>
      <View style={styles.receiptBody}>
        <View style={styles.product}>
          {image ? <Image source={{ uri: image }} style={styles.thumb} contentFit="cover" /> : null}
          <View style={{ flex: 1 }}>
            <Text style={styles.productTitle} numberOfLines={2}>
              {data.productTitle}
            </Text>
            <Text style={styles.cardSub}>{data.shopName}</Text>
          </View>
        </View>
        <View style={styles.dash} />
        {receiptRows(data).map((row) => (
          <View key={row.label} style={styles.line}>
            <Text style={styles.lineLabel}>{row.label}</Text>
            <Text style={styles.lineValue} numberOfLines={2}>
              {row.value}
            </Text>
          </View>
        ))}
        <View style={styles.dash} />
        {amounts.lines.map((row) => (
          <View key={row.label} style={styles.line}>
            <Text style={styles.lineLabel}>{row.label}</Text>
            <Text style={styles.lineValue}>{row.value}</Text>
          </View>
        ))}
        <View style={[styles.line, { marginTop: 4 }]}>
          <Text style={styles.totalLabel}>Total payé</Text>
          <Text style={styles.totalValue}>{amounts.total}</Text>
        </View>
        <View style={styles.stamp}>
          <Text style={styles.stampText}>✓ Colis reçu et confirmé · Paiement versé</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
    minHeight: 52,
  },
  brand: { color: "#fff", fontSize: 18, fontWeight: "900", letterSpacing: 0.5 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  checkWrap: { alignItems: "center", marginTop: 6 },
  checkRing: {
    width: 118,
    height: 118,
    borderRadius: 59,
    backgroundColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  check: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  chip: {
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(0,0,0,0.18)",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  chipText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  bigTitle: { color: "#fff", fontSize: 28, fontWeight: "900", textAlign: "center" },
  card: { backgroundColor: "#fff", borderRadius: 24, padding: 18, gap: 12 },
  cardTitle: { color: "#0B2A1E", fontSize: 22, fontWeight: "900", textAlign: "center" },
  cardSub: { color: "#5B6B63", fontSize: 13, textAlign: "center" },
  product: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#F5FAF7",
    borderRadius: 16,
    padding: 10,
  },
  thumb: { width: 56, height: 56, borderRadius: 12 },
  thumbEmpty: { backgroundColor: "#E3F5EB", alignItems: "center", justifyContent: "center" },
  productTitle: { color: "#0B2A1E", fontWeight: "800", fontSize: 15 },
  productPrice: { color: BRAND.greenDeep, fontWeight: "900", fontSize: 16, marginTop: 2 },
  note: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  noteText: { flex: 1, color: "#33443C", fontSize: 13, lineHeight: 19 },
  confirm: {
    backgroundColor: BRAND.green,
    borderRadius: 16,
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmText: { color: "#fff", fontWeight: "900", fontSize: 17 },
  later: { alignItems: "center", minHeight: 40, justifyContent: "center" },
  laterText: { color: "#5B6B63", fontWeight: "700" },
  whiteBtn: {
    backgroundColor: "#fff",
    borderRadius: 16,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
  },
  whiteBtnText: { color: BRAND.greenDeep, fontWeight: "900", fontSize: 16 },
  steps: { flexDirection: "row", justifyContent: "space-between", marginTop: 4 },
  stepItem: { flex: 1, alignItems: "center", gap: 6 },
  stepLine: {
    position: "absolute",
    top: 12,
    right: "50%",
    width: "100%",
    height: 3,
    backgroundColor: "rgba(255,255,255,0.3)",
  },
  stepLineOn: { backgroundColor: "#fff" },
  stepDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  stepDotOn: { backgroundColor: "#fff" },
  stepDotCurrent: { borderWidth: 3, borderColor: "#fff", backgroundColor: BRAND.greenDeep },
  stepText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  receipt: { backgroundColor: "#fff", borderRadius: 22, overflow: "hidden" },
  receiptHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: BRAND.greenDeep,
    padding: 16,
  },
  receiptCheck: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  receiptBrand: { color: "rgba(255,255,255,0.85)", fontSize: 11, fontWeight: "800", letterSpacing: 2 },
  receiptTitle: { color: "#fff", fontSize: 19, fontWeight: "900" },
  receiptRef: { color: "rgba(255,255,255,0.85)", fontSize: 12, marginTop: 1 },
  receiptBody: { padding: 16, gap: 6 },
  dash: {
    borderTopWidth: 1,
    borderStyle: "dashed",
    borderColor: "#CFE3D8",
    marginVertical: 6,
  },
  line: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  lineLabel: { color: "#5B6B63", fontSize: 13 },
  lineValue: { color: "#0B2A1E", fontSize: 13, fontWeight: "700", flexShrink: 1, textAlign: "right" },
  totalLabel: { color: "#0B2A1E", fontSize: 15, fontWeight: "900" },
  totalValue: { color: BRAND.greenDeep, fontSize: 20, fontWeight: "900" },
  stamp: {
    marginTop: 10,
    borderWidth: 2,
    borderColor: BRAND.green,
    borderRadius: 12,
    paddingVertical: 8,
    alignItems: "center",
  },
  stampText: { color: BRAND.greenDeep, fontWeight: "800", fontSize: 12 },
});
