import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";

import { formatMoney } from "@/src/format";
import { formatWeight } from "@/src/product-measures";
import {
  delayText,
  MODE_LABEL,
  type ShipmentQuoteView,
  type ShipmentStatus,
  type ShipmentView,
} from "@/src/shipments";
import { BRAND, HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

const STEPS = ["Pesée", "Accord", "Départ", "Arrivée", "Reçu"];
/** Nombre d'étapes terminées. */
const DONE: Record<ShipmentStatus, number> = {
  TO_WEIGH: 0,
  QUOTED: 1,
  DECLINED: 1,
  READY: 2,
  IN_TRANSIT: 3,
  ARRIVED: 4,
  RECEIVED: 5,
  CANCELLED: 0,
};

export function ShipmentSteps({ status }: { status: ShipmentStatus }) {
  const c = useColors();
  if (status === "CANCELLED") return null;
  const done = DONE[status];
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Étapes de l’envoi : ${done} sur ${STEPS.length} terminées`}
      style={styles.steps}
    >
      {STEPS.map((step, index) => (
        <View key={step} style={styles.step}>
          <View
            style={[
              styles.bar,
              { backgroundColor: index < done ? c.emerald : index === done ? c.primary : "rgba(127,127,140,0.3)" },
            ]}
          />
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
            style={[styles.stepText, { color: index === done ? c.text : c.textMuted }, index === done && styles.bold]}
          >
            {step}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, { color: c.textMuted }]}>{label}</Text>
      <Text style={[styles.rowValue, { color: c.text }]}>{children}</Text>
    </View>
  );
}

/** Le prix, et comment il a été calculé. */
export function QuoteDetails({ quote }: { quote: ShipmentQuoteView }) {
  const c = useColors();
  const delay = delayText(quote.minDays, quote.maxDays);
  const already = quote.amountCents - quote.dueCents;
  return (
    <View style={{ gap: 6 }}>
      <Row label="Transport">{[MODE_LABEL[quote.mode], quote.providerName].filter(Boolean).join(" · ")}</Row>
      <Row label="Poids confirmé">
        {formatWeight(quote.weightGrams)}
        {quote.parcels.length > 1 ? ` · ${quote.parcels.length} colis` : ""}
      </Row>
      {quote.billableGrams > quote.weightGrams ? (
        <Row label="Poids facturé (volume)">{formatWeight(quote.billableGrams)}</Row>
      ) : null}
      <Row label="Tarif">
        {quote.pricePerKgCents == null
          ? "Sur devis du transporteur"
          : `${formatMoney(quote.pricePerKgCents, quote.currency)} / kg`}
      </Row>
      {delay ? <Row label="Délai">{delay}</Row> : null}
      <Row label="Prix du transport">{formatMoney(quote.amountCents, quote.currency)}</Row>
      {already > 0 ? (
        <>
          <Row label="Déjà payé">{formatMoney(already, quote.currency)}</Row>
          <Row label="Complément">{formatMoney(quote.dueCents, quote.currency)}</Row>
        </>
      ) : null}
      {quote.note ? <Text style={[styles.small, { color: c.textMuted }]}>« {quote.note} »</Text> : null}
    </View>
  );
}

const stamp = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function ShipmentHistory({ events }: { events: ShipmentView["events"] }) {
  const c = useColors();
  return (
    <View style={{ gap: 8 }}>
      <Text accessibilityRole="header" style={[styles.heading, { color: c.text }]}>
        Historique
      </Text>
      <View style={styles.history}>
        {events.map((event) => (
          <View key={event.id} style={{ gap: 1 }}>
            <Text style={[styles.eventTitle, { color: c.text }]}>{event.label}</Text>
            {event.note ? <Text style={[styles.small, { color: c.textMuted }]}>{event.note}</Text> : null}
            {event.reference ? (
              <Text style={[styles.small, { color: c.textMuted }]}>Référence : {event.reference}</Text>
            ) : null}
            <Text style={[styles.tiny, { color: c.textMuted }]}>
              {stamp(event.createdAt)}
              {event.by ? ` · ${event.by === "BUYER" ? "client" : "boutique"}` : ""}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const TONES = { warning: "#F59E0B", error: "#FF453A", success: "#00C853" } as const;

/** Message encadré : à lire avant d'agir. */
export function Notice({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  const c = useColors();
  return (
    <View
      accessibilityRole={tone === "error" ? "alert" : undefined}
      accessibilityLiveRegion="polite"
      style={[styles.notice, { borderColor: `${TONES[tone]}66`, backgroundColor: `${TONES[tone]}1A` }]}
    >
      <Text style={[styles.body, { color: c.text }]}>{children}</Text>
    </View>
  );
}

/** Transport rendu, ou encore à rendre par la boutique. */
export function RefundNotice({ shipment }: { shipment: ShipmentView }) {
  const { refundDueCents, refundedCents, role } = shipment;
  const currency = shipment.currency ?? "USD";
  if (refundDueCents > 0) {
    const amount = formatMoney(refundDueCents, currency);
    return (
      <Notice tone="warning">
        {role === "BUYER"
          ? `Remboursement du transport en attente : la boutique doit d’abord rendre ${amount}. Vous serez remboursé automatiquement.`
          : `Transport à rembourser au client : ${amount}. Il sera rendu dès que le portefeuille de la boutique couvre cette somme.`}
      </Notice>
    );
  }
  if (refundedCents > 0) {
    return (
      <Notice tone="success">
        {`Transport remboursé : ${formatMoney(refundedCents, currency)}${role === "BUYER" ? " sur votre portefeuille." : " au client."}`}
      </Notice>
    );
  }
  return null;
}

export function Panel({ children }: { children: ReactNode }) {
  const c = useColors();
  return <View style={[styles.panel, { backgroundColor: c.card, borderColor: HAIRLINE }]}>{children}</View>;
}

/** Champ avec son libellé au-dessus. */
export function LabeledInput({ label, hint, style, ...input }: { label: string; hint?: string } & TextInputProps) {
  const c = useColors();
  return (
    <View style={{ gap: 6, minWidth: 0 }}>
      <Text style={[styles.inputLabel, { color: c.textMuted }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.textMuted}
        style={[styles.input, { color: c.text }, input.multiline && styles.area, style]}
        {...input}
      />
      {hint ? <Text style={[styles.tiny, { color: c.textMuted }]}>{hint}</Text> : null}
    </View>
  );
}

/** Lisible sur fond clair comme sombre : le panier reste sombre dans les deux thèmes. */
export function Radio({ selected }: { selected: boolean }) {
  return (
    <Ionicons
      name={selected ? "radio-button-on" : "radio-button-off"}
      size={20}
      color={selected ? BRAND.orange : "#8E8E99"}
    />
  );
}

const styles = StyleSheet.create({
  bold: { fontWeight: "800" },
  steps: { flexDirection: "row", gap: 6 },
  step: { flex: 1, minWidth: 0, gap: 4 },
  bar: { height: 6, borderRadius: 3 },
  stepText: { fontSize: 11, textAlign: "center" },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  rowLabel: { fontSize: 13, lineHeight: 19 },
  rowValue: { flexShrink: 1, fontSize: 13, lineHeight: 19, fontWeight: "700", textAlign: "right" },
  heading: { fontSize: 13, fontWeight: "800" },
  history: { gap: 10, borderLeftWidth: 1, borderLeftColor: HAIRLINE, paddingLeft: 12 },
  eventTitle: { fontSize: 13, fontWeight: "700" },
  body: { fontSize: 13, lineHeight: 19 },
  small: { fontSize: 12, lineHeight: 17 },
  tiny: { fontSize: 11, lineHeight: 16 },
  notice: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10 },
  panel: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 12 },
  inputLabel: { fontSize: 12, fontWeight: "700" },
  input: {
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 15,
    backgroundColor: "rgba(127,127,140,0.12)",
  },
  area: { minHeight: 84, paddingTop: 12, textAlignVertical: "top" },
});
