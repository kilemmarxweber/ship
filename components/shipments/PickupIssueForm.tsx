import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { LabeledInput, Notice, Radio } from "@/components/shipments/parts";
import { ShipButton } from "@/components/ui/ShipButton";
import { ISSUE_TYPES, ISSUE_WISHES, type IssueType, type IssueWish } from "@/src/shipments";
import { useColors } from "@/src/use-colors";

const MIN_NOTE = 10;

function Choices<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Record<T, string>;
  value: T | null;
  onChange: (next: T) => void;
}) {
  const c = useColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ gap: 4 }}>
      <Text style={{ color: c.textMuted, fontSize: 12, fontWeight: "700" }}>{label}</Text>
      {(Object.keys(options) as T[]).map((key) => (
        <Pressable
          key={key}
          onPress={() => onChange(key)}
          accessibilityRole="radio"
          aria-checked={value === key}
          style={styles.choice}
        >
          <Radio selected={value === key} />
          <Text style={[styles.text, { color: c.text }]}>{options[key]}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Problème au point de retrait, avant que le client confirme la réception. */
export function PickupIssueForm({
  busy,
  onSend,
  onCancel,
}: {
  busy: boolean;
  onSend: (body: { action: "report_issue"; type: IssueType; wish: IssueWish; note: string }) => void;
  onCancel: () => void;
}) {
  const [type, setType] = useState<IssueType | null>(null);
  const [wish, setWish] = useState<IssueWish | null>(null);
  const [note, setNote] = useState("");

  return (
    <View style={{ gap: 10 }}>
      <Notice tone="warning">
        Le colis reste au point de retrait et la boutique n’est pas payée. Article non conforme : la boutique l’échange
        ou rembourse son prix, sans le transport.
      </Notice>
      <Choices label="Que se passe-t-il ?" options={ISSUE_TYPES} value={type} onChange={setType} />
      <Choices label="Que souhaitez-vous ?" options={ISSUE_WISHES} value={wish} onChange={setWish} />
      <LabeledInput
        label="Décrivez le problème"
        hint={`${MIN_NOTE} lettres au moins. La boutique et le partenaire le verront.`}
        value={note}
        onChangeText={setNote}
        maxLength={300}
        multiline
      />
      <ShipButton
        label="Envoyer le signalement"
        busy={busy}
        disabled={!type || !wish || note.trim().length < MIN_NOTE}
        onPress={() => type && wish && onSend({ action: "report_issue", type, wish, note })}
      />
      <ShipButton label="Retour" variant="ghost" disabled={busy} onPress={onCancel} />
    </View>
  );
}

const styles = StyleSheet.create({
  choice: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 40 },
  text: { flex: 1, fontSize: 14, lineHeight: 19, fontWeight: "600" },
});
