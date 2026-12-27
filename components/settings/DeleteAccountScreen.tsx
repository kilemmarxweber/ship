import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useRef, useState, type ComponentProps, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewInstance,
} from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PressableScale } from "@/components/motion/PressableScale";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { ShipButton } from "@/components/ui/ShipButton";
import { haptic } from "@/src/animations/haptics";
import { motion } from "@/src/animations/motion.presets";
import { api } from "@/src/api";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import { safeBack } from "@/src/nav";
import { useRequireSession } from "@/src/require-session";
import { radius } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";

type IconName = ComponentProps<typeof Ionicons>["name"];

type TodoCode =
  | "orders"
  | "issues"
  | "wallet"
  | "payments"
  | "shopOrders"
  | "events"
  | "deliveries"
  | "shop"
  | "tickets";

type DeletionRequest = { requestedAt: string } | null;

type DeletionState = {
  request: DeletionRequest;
  todos: { code: TodoCode; count: number; blocking: boolean }[];
  /** Null : compte créé par téléphone ou réseau social sans e-mail. */
  email: string | null;
};

/** Rouge assez sombre pour porter du texte blanc (contraste AA). */
const DANGER = "#D92D20";

const TODO: Record<
  TodoCode,
  { icon: IconName; label: string; hint: string; href: Href }
> = {
  orders: {
    icon: "receipt",
    label: "Commandes en cours",
    hint: "Attends de les recevoir",
    href: "/orders",
  },
  issues: {
    icon: "alert-circle",
    label: "Litiges ouverts",
    hint: "Attends la réponse du vendeur",
    href: "/orders",
  },
  wallet: {
    icon: "wallet",
    label: "Portefeuille non vide",
    hint: "Retire ou dépense ton solde",
    href: "/wallet",
  },
  payments: {
    icon: "time",
    label: "Paiements en attente",
    hint: "Ils se terminent tout seuls",
    href: "/wallet",
  },
  shopOrders: {
    icon: "cube",
    label: "Ventes à livrer",
    hint: "Termine les commandes de tes clients",
    href: "/shops/orders",
  },
  events: {
    icon: "calendar",
    label: "Événements non terminés",
    hint: "Attends la fin et le versement",
    href: "/profile/ticket-scan",
  },
  deliveries: {
    icon: "bicycle",
    label: "Livraisons en cours",
    hint: "Termine tes courses",
    href: "/courier",
  },
  shop: {
    icon: "storefront",
    label: "Ta boutique sera fermée",
    hint: "Tes articles ne seront plus en vente",
    href: "/shops",
  },
  tickets: {
    icon: "qr-code",
    label: "Billets à venir",
    hint: "Tu ne pourras plus les présenter",
    href: "/tickets",
  },
};

const DELETED: [IconName, string][] = [
  ["person", "Nom, photo, e-mail et téléphone"],
  ["link", "Connexions Google, Facebook et TikTok"],
  ["chatbubble", "Messages, commentaires et publications"],
  ["heart", "J’aime, abonnements et historique"],
  ["card", "Pièces d’identité et numéros Mobile Money"],
];

function Section({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  const c = useColors();
  return (
    <View style={styles.group}>
      <Text
        accessibilityRole="header"
        style={[styles.groupTitle, { color: c.textMuted }]}
      >
        {title}
      </Text>
      <View style={[styles.card, { backgroundColor: c.card }]}>{children}</View>
      {note ? (
        <Text style={[styles.note, { color: c.textMuted }]}>{note}</Text>
      ) : null}
    </View>
  );
}

/** Ligne d'un point ouvert : mène à l'écran où on peut le régler. */
function TodoRow({ code, count }: { code: TodoCode; count: number }) {
  const c = useColors();
  const { icon, label, hint, href } = TODO[code];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${hint}`}
      android_ripple={{ color: "rgba(127,127,140,0.18)" }}
      onPress={() => router.push(href)}
      style={({ pressed }) => [
        styles.row,
        pressed ? { backgroundColor: "rgba(127,127,140,0.10)" } : null,
      ]}
    >
      <Ionicons name={icon} size={20} color={c.primary} style={styles.icon} />
      <View style={styles.copy}>
        <Text style={[styles.label, { color: c.text }]}>{label}</Text>
        <Text style={[styles.hint, { color: c.textMuted }]}>{hint}</Text>
      </View>
      {count > 1 ? (
        <Text style={[styles.count, { color: c.textMuted }]}>{count}</Text>
      ) : null}
      <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
    </Pressable>
  );
}

/**
 * Supprimer mon compte : ce qui part, ce qui reste, ce qu'il faut régler,
 * puis la demande. Elle reste annulable tant qu'elle n'est pas traitée.
 */
export function DeleteAccountScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const scroll = useRef<ScrollViewInstance>(null);
  const { token, allowed } = useRequireSession("/profile");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const key = ["account-deletion", token ?? "guest"];
  const state = useQuery({
    queryKey: key,
    enabled: Boolean(token),
    // Toujours relu : une commande a pu se terminer entre deux visites.
    staleTime: 0,
    queryFn: () => api<DeletionState>("/api/account/deletion"),
  });
  const data = state.data;
  const request = data?.request ?? null;
  // La liste des codes peut grandir côté serveur avant l'app.
  const todos = (data?.todos ?? []).filter((todo) => TODO[todo.code]);
  const blocking = todos.filter((todo) => todo.blocking);
  const notices = todos.filter((todo) => !todo.blocking);

  async function send(method: "POST" | "DELETE") {
    setBusy(true);
    try {
      const next = await api<{ request: DeletionRequest }>(
        "/api/account/deletion",
        { method },
      );
      queryClient.setQueryData<DeletionState>(key, (before) =>
        before ? { ...before, request: next.request } : before,
      );
      setConfirming(false);
      haptic("success");
      if (method === "POST") scroll.current?.scrollTo({ y: 0, animated: true });
      else showToast("Demande annulée, ton compte reste actif", "success");
    } catch (cause) {
      setConfirming(false);
      haptic("error");
      showToast(
        friendlyError(
          cause,
          method === "POST"
            ? "Demande non envoyée, réessaie"
            : "Annulation impossible, réessaie",
        ),
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <ScrollView
        ref={scroll}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 8, paddingBottom: 32 },
          request ? { paddingBottom: insets.bottom + 32 } : null,
        ]}
      >
        <View style={styles.header}>
          <IconBackButton color={c.text} onPress={() => safeBack("/profile")} />
          <Text
            accessibilityRole="header"
            style={[styles.title, { color: c.text }]}
          >
            Supprimer mon compte
          </Text>
        </View>

        {state.isError && !data ? (
          <View style={styles.center}>
            <Text style={[styles.hint, styles.centerText, { color: c.textMuted }]}>
              {friendlyError(state.error)}
            </Text>
            <ShipButton
              variant="ghost"
              label="Réessayer"
              busy={state.isFetching}
              onPress={() => void state.refetch()}
            />
          </View>
        ) : !allowed || !data ? (
          <ActivityIndicator color={c.primary} style={styles.center} />
        ) : (
          <>
            {request ? (
              <Animated.View
                entering={motion.fadeInDown()}
                accessibilityLiveRegion="polite"
                style={[styles.status, { backgroundColor: c.card }]}
              >
                <View style={styles.statusHead}>
                  <View
                    style={[
                      styles.statusIcon,
                      { backgroundColor: `${c.primary}22` },
                    ]}
                  >
                    <Ionicons name="hourglass" size={20} color={c.primary} />
                  </View>
                  <View style={styles.copy}>
                    <Text style={[styles.statusTitle, { color: c.text }]}>
                      Demande envoyée
                    </Text>
                    <Text style={[styles.hint, { color: c.textMuted }]}>
                      Le{" "}
                      {new Date(request.requestedAt).toLocaleDateString(
                        "fr-FR",
                        { day: "numeric", month: "long", year: "numeric" },
                      )}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.body, { color: c.text }]}>
                  {data.email
                    ? `Nous t’écrirons à ${data.email} quand ton compte sera supprimé.`
                    : "Tu seras déconnecté quand ton compte sera supprimé."}{" "}
                  D’ici là, tu peux encore l’utiliser.
                </Text>
                <ShipButton
                  variant="ghost"
                  label="Annuler ma demande"
                  busy={busy}
                  onPress={() =>
                    void askConfirm({
                      title: "Annuler ta demande ?",
                      message: "Ton compte ne sera pas supprimé.",
                      confirmLabel: "Annuler la demande",
                      destructive: false,
                    }).then((sure) => {
                      if (sure) void send("DELETE");
                    })
                  }
                />
              </Animated.View>
            ) : (
              <Text style={[styles.lead, { color: c.textMuted }]}>
                Ton compte et tes données seront effacés pour de bon.
              </Text>
            )}

            {blocking.length > 0 ? (
              <Section
                title="À régler avant"
                note={
                  request
                    ? "Ton compte sera supprimé une fois ces points réglés."
                    : "Tu peux envoyer ta demande maintenant. Ton compte sera supprimé une fois ces points réglés."
                }
              >
                {blocking.map((todo) => (
                  <TodoRow key={todo.code} code={todo.code} count={todo.count} />
                ))}
              </Section>
            ) : null}

            {notices.length > 0 ? (
              <Section title="À savoir">
                {notices.map((todo) => (
                  <TodoRow key={todo.code} code={todo.code} count={todo.count} />
                ))}
              </Section>
            ) : null}

            <Section title="Ce qui est effacé">
              {DELETED.map(([icon, label]) => (
                <View key={label} style={styles.row}>
                  <Ionicons
                    name={icon}
                    size={20}
                    color={c.textMuted}
                    style={styles.icon}
                  />
                  <Text style={[styles.label, styles.copy, { color: c.text }]}>
                    {label}
                  </Text>
                </View>
              ))}
            </Section>

            <Section title="Ce qui est conservé">
              <View style={styles.row}>
                <Ionicons
                  name="receipt"
                  size={20}
                  color={c.textMuted}
                  style={styles.icon}
                />
                <View style={styles.copy}>
                  <Text style={[styles.label, { color: c.text }]}>
                    Commandes et paiements
                  </Text>
                  <Text style={[styles.hint, { color: c.textMuted }]}>
                    Sans ton nom ni tes coordonnées, pour les litiges et la
                    comptabilité
                  </Text>
                </View>
              </View>
            </Section>
          </>
        )}
      </ScrollView>

      {allowed && data && !request ? (
        <View
          style={[
            styles.footer,
            {
              backgroundColor: c.background,
              borderTopColor: c.cardBorder,
              paddingBottom: insets.bottom + 12,
            },
          ]}
        >
          <PressableScale
            accessibilityRole="button"
            onPress={() => {
              haptic("warning");
              setConfirming(true);
            }}
            style={styles.danger}
          >
            <Text maxFontSizeMultiplier={1.3} style={styles.dangerText}>
              Demander la suppression
            </Text>
          </PressableScale>
        </View>
      ) : null}

      <ConfirmDialog
        open={confirming}
        title="Supprimer ton compte ?"
        message="Nous recevrons ta demande tout de suite. Tu peux l’annuler ici tant que ton compte n’est pas supprimé."
        confirmLabel="Demander"
        cancelLabel="Annuler"
        busy={busy}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void send("POST")}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 18 },
  header: { gap: 14 },
  title: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "800",
    paddingHorizontal: 12,
  },
  lead: { fontSize: 15, lineHeight: 21, paddingHorizontal: 12, marginTop: -8 },
  center: { marginTop: 40, gap: 16, paddingHorizontal: 12 },
  centerText: { textAlign: "center" },
  group: { gap: 8 },
  groupTitle: { fontSize: 14, fontWeight: "600", marginLeft: 12 },
  card: { borderRadius: 14, overflow: "hidden" },
  note: { fontSize: 13, lineHeight: 18, paddingHorizontal: 12 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  icon: { width: 22, textAlign: "center" },
  copy: { flex: 1, minWidth: 0 },
  label: { fontSize: 15, lineHeight: 20, fontWeight: "700" },
  hint: { fontSize: 13, lineHeight: 18 },
  count: { fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
  status: { borderRadius: 14, padding: 16, gap: 14 },
  statusHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  statusIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  statusTitle: { fontSize: 17, lineHeight: 22, fontWeight: "800" },
  body: { fontSize: 14, lineHeight: 20 },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  danger: {
    minHeight: 50,
    borderRadius: radius.pill,
    backgroundColor: DANGER,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  dangerText: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
});
