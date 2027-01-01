import type { ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CONTENT_MAX, LARGE_GAP, LARGE_MARGIN } from "@/src/useEcran";

/**
 * Grand écran : `left` reste en place (photo), `children` défile à droite et
 * `footer` (achat) reste visible en bas de ce volet.
 */
export function DeuxVolets({
  left,
  footer,
  children,
}: {
  left: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.page,
        { paddingBottom: Math.max(LARGE_MARGIN, insets.bottom + 8) },
      ]}
    >
      <View style={styles.pane}>{left}</View>
      <View style={styles.pane}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
        {footer}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    flexDirection: "row",
    width: "100%",
    maxWidth: CONTENT_MAX,
    alignSelf: "center",
    gap: LARGE_GAP,
    paddingHorizontal: LARGE_MARGIN,
    paddingTop: LARGE_GAP,
  },
  pane: { flex: 1, minWidth: 0, gap: 12 },
  scroll: { flex: 1 },
  content: { gap: 12 },
});
