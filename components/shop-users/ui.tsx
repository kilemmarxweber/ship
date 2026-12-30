/**
 * Briques visuelles de la gestion des utilisateurs. Les textes s'enroulent
 * (flex: 1) au lieu d'être coupés : certaines polices Android mesurent plus
 * large que Roboto.
 */
import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps, ReactNode } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { Face } from "@/components/ui/Face";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

type IconName = ComponentProps<typeof Ionicons>["name"];

export const TONES = {
  green: { fg: "#00A84F", bg: "rgba(0,200,83,0.14)" },
  orange: { fg: "#FF6600", bg: "rgba(255,102,0,0.14)" },
  red: { fg: "#FF453A", bg: "rgba(255,69,58,0.14)" },
  blue: { fg: "#2F80ED", bg: "rgba(47,128,237,0.14)" },
  grey: { fg: "#8E8E99", bg: "rgba(127,127,140,0.16)" },
  violet: { fg: "#8E5CF7", bg: "rgba(142,92,247,0.14)" },
} as const;
export type Tone = keyof typeof TONES;

export function Badge({ label, tone, icon }: { label: string; tone: Tone; icon?: IconName }) {
  const t = TONES[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }]}>
      {icon ? <Ionicons name={icon} size={11} color={t.fg} /> : null}
      <Text style={[styles.badgeText, { color: t.fg }]}>{label}</Text>
    </View>
  );
}

export function Header({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.header}>
      <View style={styles.flex}>
        <Text style={[styles.title, { color: c.text }]}>{title}</Text>
        {subtitle ? <Text style={[styles.subtitle, { color: c.textMuted }]}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const c = useColors();
  const base = [styles.card, { backgroundColor: c.card, borderColor: HAIRLINE }, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [...base, pressed && { opacity: 0.75 }]}
    >
      {children}
    </Pressable>
  );
}

export function SectionTitle({ label, right }: { label: string; right?: ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.sectionRow}>
      <Text style={[styles.section, { color: c.textMuted }]}>{label}</Text>
      {right}
    </View>
  );
}

/** Ligne libellé / valeur ; la valeur passe à la ligne si elle est longue. */
export function InfoRow({
  icon,
  label,
  value,
  onPress,
}: {
  icon: IconName;
  label: string;
  value: string | null | undefined;
  onPress?: () => void;
}) {
  const c = useColors();
  const content = (
    <View style={styles.infoRow}>
      <Ionicons name={icon} size={17} color={c.textMuted} style={styles.infoIcon} />
      <View style={styles.flex}>
        <Text style={[styles.infoLabel, { color: c.textMuted }]}>{label}</Text>
        <Text style={[styles.infoValue, { color: onPress && value ? c.primary : c.text }]}>
          {value || "—"}
        </Text>
      </View>
    </View>
  );
  if (!onPress || !value) return content;
  return (
    <Pressable onPress={onPress} accessibilityRole="link">
      {content}
    </Pressable>
  );
}

export function ContactRows({ phone, email }: { phone: string | null; email: string | null }) {
  return (
    <>
      <InfoRow
        icon="call"
        label="Téléphone"
        value={phone}
        onPress={phone ? () => void Linking.openURL(`tel:${phone}`) : undefined}
      />
      <InfoRow
        icon="mail"
        label="E-mail"
        value={email}
        onPress={email ? () => void Linking.openURL(`mailto:${email}`) : undefined}
      />
    </>
  );
}

/** Grille de chiffres (2 colonnes), chaque case avec son libellé complet. */
export function StatGrid({ items }: { items: { label: string; value: string | number; tone?: Tone }[] }) {
  const c = useColors();
  return (
    <View style={styles.grid}>
      {items.map((item) => (
        <View key={item.label} style={[styles.stat, { backgroundColor: c.background, borderColor: HAIRLINE }]}>
          <Text style={[styles.statValue, { color: item.tone ? TONES[item.tone].fg : c.text }]}>
            {item.value}
          </Text>
          <Text style={[styles.statLabel, { color: c.textMuted }]}>{item.label}</Text>
        </View>
      ))}
    </View>
  );
}

export function Chips<T extends string>({
  options,
  value,
  onChange,
  wrap = false,
}: {
  options: readonly { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
  /** Passe à la ligne au lieu de défiler : tout est visible d'un coup. */
  wrap?: boolean;
}) {
  const c = useColors();
  const chips = options.map((option) => {
    const on = option.key === value;
    return (
      <Pressable
        key={option.key}
        onPress={() => onChange(option.key)}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        style={[
          styles.chip,
          on ? { backgroundColor: c.primary } : { backgroundColor: "rgba(127,127,140,0.14)" },
        ]}
      >
        <Text style={[styles.chipText, { color: on ? c.primaryForeground : c.textMuted }]}>
          {option.label}
        </Text>
      </Pressable>
    );
  });
  if (wrap) return <View style={[styles.chips, styles.wrap]}>{chips}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {chips}
    </ScrollView>
  );
}

/** Ligne de liste : photo, nom, sous-titre, badges, chevron. */
export function PersonRow({
  name,
  image,
  subtitle,
  meta,
  badges,
  onPress,
  square,
}: {
  name: string;
  image: string | null;
  subtitle?: string | null;
  meta?: string | null;
  badges?: ReactNode;
  onPress?: () => void;
  square?: boolean;
}) {
  const c = useColors();
  return (
    <Card onPress={onPress} style={styles.personCard}>
      <View style={square ? styles.squareFace : undefined}>
        <Face uri={image} name={name} size={44} fallbackColor={square ? "#2F80ED" : undefined} />
      </View>
      <View style={[styles.flex, styles.personBody]}>
        <Text style={[styles.personName, { color: c.text }]}>{name}</Text>
        {subtitle ? <Text style={[styles.personSub, { color: c.textMuted }]}>{subtitle}</Text> : null}
        {badges ? <View style={styles.badges}>{badges}</View> : null}
        {meta ? <Text style={[styles.personMeta, { color: c.textMuted }]}>{meta}</Text> : null}
      </View>
      {onPress ? <Ionicons name="chevron-forward" size={18} color={c.textMuted} /> : null}
    </Card>
  );
}

export function Loading() {
  const c = useColors();
  return (
    <View style={styles.state}>
      <ActivityIndicator color={c.primary} />
    </View>
  );
}

export function EmptyState({ icon, title, body }: { icon: IconName; title: string; body?: string }) {
  const c = useColors();
  return (
    <View style={styles.state}>
      <Ionicons name={icon} size={34} color={c.textMuted} />
      <Text style={[styles.stateTitle, { color: c.text }]}>{title}</Text>
      {body ? <Text style={[styles.stateBody, { color: c.textMuted }]}>{body}</Text> : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  const c = useColors();
  return (
    <View style={styles.state}>
      <Ionicons name="cloud-offline" size={34} color={TONES.red.fg} />
      <Text style={[styles.stateTitle, { color: c.text }]}>Chargement impossible</Text>
      <Text style={[styles.stateBody, { color: c.textMuted }]}>{message}</Text>
      <Pressable
        onPress={onRetry}
        accessibilityRole="button"
        style={[styles.retry, { borderColor: HAIRLINE, backgroundColor: c.card }]}
      >
        <Ionicons name="refresh" size={16} color={c.primary} />
        <Text style={[styles.retryText, { color: c.primary }]}>Réessayer</Text>
      </Pressable>
    </View>
  );
}

/** Bouton d'action pleine largeur (icône dans la ligne de texte). */
export function ActionButton({
  label,
  icon,
  tone = "orange",
  onPress,
  disabled,
}: {
  label: string;
  icon: IconName;
  tone?: Tone;
  onPress: () => void;
  disabled?: boolean;
}) {
  const t = TONES[tone];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={({ pressed }) => [
        styles.action,
        { backgroundColor: t.bg, opacity: disabled ? 0.5 : pressed ? 0.75 : 1 },
      ]}
    >
      <Ionicons name={icon} size={18} color={t.fg} />
      <Text style={[styles.actionText, { color: t.fg }]}>{label}</Text>
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  title: { fontSize: 24, fontWeight: "800", letterSpacing: -0.4 },
  subtitle: { fontSize: 14, lineHeight: 20, marginTop: 4, fontWeight: "500" },
  card: { borderRadius: 18, borderWidth: 1, padding: 14, gap: 10 },
  section: { fontSize: 12, fontWeight: "800", letterSpacing: 0.6, textTransform: "uppercase", flex: 1 },
  sectionRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    alignSelf: "flex-start",
  },
  badgeText: { fontSize: 11, fontWeight: "800" },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  infoRow: { flexDirection: "row", gap: 10, paddingVertical: 4 },
  infoIcon: { marginTop: 2 },
  infoLabel: { fontSize: 11, fontWeight: "700" },
  infoValue: { fontSize: 14, fontWeight: "600", lineHeight: 19, marginTop: 1 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  stat: {
    flexGrow: 1,
    flexBasis: "45%",
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 2,
  },
  statValue: { fontSize: 20, fontWeight: "800" },
  statLabel: { fontSize: 12, fontWeight: "600", lineHeight: 16 },
  chips: { gap: 6, paddingRight: 8 },
  wrap: { flexDirection: "row", flexWrap: "wrap", paddingRight: 0 },
  chip: { borderRadius: 999, paddingHorizontal: 12, minHeight: 34, justifyContent: "center" },
  chipText: { fontSize: 12, fontWeight: "700" },
  personCard: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  personBody: { gap: 4 },
  personName: { fontSize: 15, fontWeight: "800" },
  personSub: { fontSize: 12, lineHeight: 16, fontWeight: "500" },
  personMeta: { fontSize: 11, lineHeight: 15, fontWeight: "600" },
  squareFace: { borderRadius: 12, overflow: "hidden" },
  state: { alignItems: "center", justifyContent: "center", paddingVertical: 36, paddingHorizontal: 24, gap: 8 },
  stateTitle: { fontSize: 16, fontWeight: "800", textAlign: "center" },
  stateBody: { fontSize: 13, lineHeight: 19, textAlign: "center" },
  retry: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 16,
    minHeight: 42,
    marginTop: 6,
  },
  retryText: { fontSize: 14, fontWeight: "800" },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 14,
    paddingHorizontal: 14,
    minHeight: 48,
  },
  actionText: { flex: 1, fontSize: 14, fontWeight: "800", lineHeight: 19 },
});
