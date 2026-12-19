import { Ionicons } from "@expo/vector-icons";
import { type ComponentProps, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

export const DANGER = "#E5484D";
const AMBER = "#f5a524";

/** Compte d'un vendeur ou d'un client, tel que le renvoie `/api/admin/vendors`. */
export type Account = {
  id: string;
  memberId?: string | null;
  role?: string;
  name: string;
  email: string;
  phone: string | null;
  ageRange?: string | null;
  sellerStatus?: string;
  image?: string | null;
  walletBalanceCents: number;
  /** Cadeaux hors live sans le badge Influenceur. Ne décide pas du live. */
  liveAccessGranted?: boolean;
  deletionRequestedAt?: string | null;
  kyc: { id: string; status: string; rejectReason?: string | null } | null;
};

export type Vendor = {
  id: string;
  name: string;
  slug: string;
  logoUrl?: string | null;
  isActive: boolean;
  productsCount: number;
  ordersCount: number;
  productsByStatus: Record<string, number>;
  owner: Account | null;
};

export type Client = Account & {
  ordersCount: number;
  disabledAt: string | null;
  disabledReason: string | null;
};

export type Ask = {
  title: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
  run: () => Promise<unknown>;
};

/** Ce que l'écran prête aux lignes : envoi unique, confirmation, droits. */
export type AdminActions = {
  busy: boolean;
  /** Rôles et cadeaux : owner seulement, un admin serait refusé. */
  canManageRoles: boolean;
  send: (work: () => Promise<unknown>, done: string) => Promise<boolean>;
  ask: (ask: Ask) => void;
};

/** Owner et admins : leur profil ne se modifie pas d'ici (règle du serveur). */
export function isTeam(account: Account) {
  return account.role === "owner" || account.role === "admin";
}

/**
 * Même règle que le serveur : réinitialiser donne accès au compte, donc jamais
 * celui d'un owner, et celui d'un admin seulement par l'owner.
 */
export function canResetPassword(isOwner: boolean, targetRole: string | undefined) {
  if (targetRole === "owner") return false;
  return targetRole !== "admin" || isOwner;
}

export function kycText(status: string | undefined) {
  if (status === "APPROVED") return "Vérifié";
  if (status === "PENDING") return "En attente de vérification";
  if (status === "REJECTED") return "Refusé";
  return "Pas encore envoyé";
}

export function plural(count: number, word: string) {
  return `${count} ${word}${count > 1 ? "s" : ""}`;
}

export function Pill({ label, tone }: { label: string; tone: "danger" | "warning" | "neutral" }) {
  const c = useColors();
  return (
    <View
      style={[
        styles.pill,
        {
          backgroundColor:
            tone === "danger" ? `${DANGER}26` : tone === "warning" ? `${AMBER}33` : "rgba(127,127,140,0.18)",
        },
      ]}
    >
      <Text style={[styles.pillText, { color: c.text }]}>{label}</Text>
    </View>
  );
}

/** Ligne d'un compte ouvert : un sujet, son état, et son action s'il y en a une. */
export function ActionRow({
  icon,
  title,
  hint,
  action,
  danger = false,
  disabled = false,
  onPress,
  right,
}: {
  icon: ComponentProps<typeof Ionicons>["name"];
  title: string;
  hint: string;
  action?: string;
  danger?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  right?: ReactNode;
}) {
  const c = useColors();
  return (
    <View style={styles.row}>
      <Ionicons name={icon} size={20} color={danger ? DANGER : c.primary} />
      <View style={styles.texts}>
        <Text style={[styles.title, { color: c.text }]}>{title}</Text>
        <Text style={[styles.hint, { color: c.textMuted }]}>{hint}</Text>
      </View>
      {right}
      {action && onPress ? (
        <Pressable
          onPress={onPress}
          disabled={disabled}
          hitSlop={6}
          style={[
            styles.action,
            danger && { backgroundColor: `${DANGER}26` },
            disabled && { opacity: 0.5 },
          ]}
          accessibilityRole="button"
          accessibilityLabel={`${action} : ${title}`}
        >
          <Text style={[styles.actionText, { color: c.text }]}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  pillText: { fontSize: 11, fontWeight: "700" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: HAIRLINE,
  },
  texts: { flex: 1, minWidth: 0, gap: 1 },
  title: { fontSize: 14, fontWeight: "700" },
  hint: { fontSize: 12, lineHeight: 17 },
  action: {
    minHeight: 40,
    justifyContent: "center",
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: "rgba(127,127,140,0.14)",
  },
  actionText: { fontSize: 13, fontWeight: "800" },
});
