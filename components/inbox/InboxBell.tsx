/** Cloche des notifications, hors de « Pour toi » (espace partenaire). */
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { NotificationsSheet } from "@/components/inbox/NotificationsSheet";
import { compactCount } from "@/src/format";
import { useInbox } from "@/src/inbox";
import { HAIRLINE } from "@/src/theme";
import { useColors } from "@/src/use-colors";

export function InboxBell() {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const badge = useInbox().data?.badge ?? 0;
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={badge > 0 ? `Notifications, ${badge} en attente` : "Notifications"}
        style={[styles.hit, { backgroundColor: c.card, borderColor: HAIRLINE }]}
      >
        <Ionicons name="notifications-outline" size={20} color={c.text} />
        {badge > 0 ? (
          <View style={[styles.badge, { backgroundColor: c.primary }]}>
            <Text style={[styles.badgeText, { color: c.primaryForeground }]}>
              {badge > 9 ? "9+" : compactCount(badge)}
            </Text>
          </View>
        ) : null}
      </Pressable>
      <NotificationsSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  hit: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { fontSize: 10, fontWeight: "800" },
});
