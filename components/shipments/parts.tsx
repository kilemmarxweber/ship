import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { Linking, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";

import { formatMoney } from "@/src/format";
import { formatWeight } from "@/src/product-measures";
import {
  ACTOR_LABEL,
  delayText,
  MODE_LABEL,
  type ShipmentPartner,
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
  AT_PARTNER: 4,
  TO_DELIVER: 4,
  DELIVERING: 4,
  RECEIVED: 5,
  CANCELLED: 0,
};

export function ShipmentSteps({ status }: { status: ShipmentStatus }) {
  const c = useColors();
  if (status === "CANCELLED") return null;
  const done = DONE[status];
  // Livraison à domicile demandée : la dernière étape est la livraison.
  const steps = status === "TO_DELIVER" || status === "DELIVERING" ? [...STEPS.slice(0, 4), "Livraison"] : STEPS;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Étapes de l’envoi : ${done} sur ${steps.length} terminées, en cours : ${steps[done] ?? "terminé"}`}
      style={styles.steps}
    >
      {steps.map((step, index) => (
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
  const already = quote.totalCents - quote.dueCents;
  const detailed = quote.customsCents > 0 || quote.feesCents > 0;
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
      {detailed ? (
        <>
          <Row label="Douane et formalités">{formatMoney(quote.customsCents, quote.currency)}</Row>
          {quote.feesCents > 0 ? (
            <Row label={quote.feesLabel ?? "Autres frais"}>{formatMoney(quote.feesCents, quote.currency)}</Row>
          ) : null}
          <Row label="Total">{formatMoney(quote.totalCents, quote.currency)}</Row>
        </>
      ) : null}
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
              {event.by ? ` · ${ACTOR_LABEL[event.by]}` : ""}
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

/** Bouton rond pour appeler quelqu'un. */
export function CallButton({ phone, name }: { phone: string; name: string }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => void Linking.openURL(`tel:${phone}`)}
      accessibilityRole="button"
      accessibilityLabel={`Appeler ${name}`}
      hitSlop={4}
      style={[styles.call, { borderColor: HAIRLINE }]}
    >
      <Ionicons name="call" size={18} color={c.primary} />
    </Pressable>
  );
}

/** Point de retrait du partenaire, avec son téléphone. */
export function PartnerPlace({ partner, children }: { partner: ShipmentPartner; children?: ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.place}>
      <Ionicons name="location" size={18} color={c.primary} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={[styles.eventTitle, { color: c.text }]}>{partner.name}</Text>
        <Text selectable style={[styles.body, { color: c.textMuted }]}>
          {partner.address}
        </Text>
        {children}
      </View>
      {partner.phone ? <CallButton phone={partner.phone} name={partner.name} /> : null}
    </View>
  );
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
  place: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    borderRadius: 12,
    backgroundColor: "rgba(127,127,140,0.1)",
    padding: 12,
  },
  call: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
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
