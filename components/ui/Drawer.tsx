import { Ionicons } from "@expo/vector-icons";
import { useState, type ComponentProps, type ComponentRef, type ReactNode, type Ref } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

/**
 * Tiroir : une ligne (icône, titre, résumé) qui ouvre son contenu au toucher.
 * Le contenu n'est monté qu'à la première ouverture, puis gardé : refermer un
 * tiroir par erreur ne perd pas la saisie.
 */
export function Drawer({
  icon,
  title,
  hint,
  warning = false,
  first = false,
  right,
  open,
  onToggle,
  headRef,
  children,
}: {
  icon: ComponentProps<typeof Ionicons>["name"];
  title: string;
  hint?: string;
  /** Le résumé signale un manque. */
  warning?: boolean;
  /** Pas de trait au-dessus. */
  first?: boolean;
  /** À droite du titre, avant la flèche (ex. logo à choisir). */
  right?: ReactNode;
  open: boolean;
  onToggle: () => void;
  headRef?: Ref<ComponentRef<typeof View>>;
  children: ReactNode;
}) {
  const c = useColors();
  const [seen, setSeen] = useState(open);
  if (open && !seen) setSeen(true);
  const arrow = (
    <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={c.textMuted} />
  );
  return (
    <View style={!first && styles.line}>
      {/* `right` se touche tout seul : à côté du bouton du titre, pas dedans. */}
      <View style={styles.bar}>
        <Pressable
          ref={headRef}
          onPress={onToggle}
          style={[styles.head, right ? styles.headBeside : null]}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={hint ? `${title}, ${hint}` : title}
        >
          <Ionicons name={icon} size={20} color={c.primary} />
          <View style={styles.texts}>
            <Text style={[styles.title, { color: c.text }]}>{title}</Text>
            {hint ? (
              <Text
                style={[styles.hint, { color: warning ? c.text : c.textMuted }]}
                numberOfLines={open ? undefined : 1}
              >
                {hint}
              </Text>
            ) : null}
          </View>
          {warning ? <Ionicons name="alert-circle" size={18} color="#f5a524" /> : null}
          {right ? null : arrow}
        </Pressable>
        {right}
        {right ? (
          <Pressable
            onPress={onToggle}
            style={styles.arrow}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            {arrow}
          </Pressable>
        ) : null}
      </View>
      {seen ? (
        <View style={[styles.body, !open && styles.hidden]}>{children}</View>
      ) : null}
    </View>
  );
}

/** Bas d'un tiroir de formulaire : « Annuler » n'apparaît qu'après une saisie. */
export function DrawerActions({
  dirty,
  saving,
  blocked = false,
  label,
  onCancel,
  onSave,
}: {
  dirty: boolean;
  saving: boolean;
  /** Attente d'un envoi de photo. */
  blocked?: boolean;
  label: string;
  onCancel: () => void;
  onSave: () => void;
}) {
  const c = useColors();
  const off = !dirty || saving || blocked;
  return (
    <View style={styles.actions}>
      {dirty ? (
        <Pressable
          disabled={saving}
          onPress={onCancel}
          style={[styles.btn, styles.ghost]}
          accessibilityRole="button"
        >
          <Text style={[styles.btnText, { color: c.text }]}>Annuler</Text>
        </Pressable>
      ) : null}
      <Pressable
        disabled={off}
        onPress={onSave}
        style={[
          styles.btn,
          styles.save,
          { backgroundColor: c.primary },
          off && { opacity: 0.45 },
        ]}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: off, busy: saving }}
      >
        <Text style={[styles.btnText, { color: c.primaryForeground }]}>
          {saving ? "Enregistrement…" : "Enregistrer"}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { borderTopWidth: 1, borderTopColor: HAIRLINE },
  bar: { flexDirection: "row", alignItems: "center" },
  headBeside: { paddingRight: 12 },
  arrow: {
    alignSelf: "stretch",
    justifyContent: "center",
    paddingLeft: 12,
    paddingRight: 14,
  },
  head: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  texts: { flex: 1, minWidth: 0, gap: 1 },
  title: { fontSize: 14, fontWeight: "700" },
  hint: { fontSize: 12, lineHeight: 17 },
  body: { gap: 12, paddingHorizontal: 14, paddingTop: 4, paddingBottom: 16 },
  hidden: { display: "none" },
  actions: { flexDirection: "row", gap: 8, marginTop: 2 },
  btn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  save: { flex: 2 },
  ghost: { backgroundColor: "rgba(127,127,140,0.14)" },
  btnText: { fontSize: 14, fontWeight: "800" },
});
