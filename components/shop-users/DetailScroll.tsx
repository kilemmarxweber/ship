import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ErrorState, Loading, TONES } from "@/components/shop-users/ui";
import { Face } from "@/components/ui/Face";
import { IconBackButton } from "@/components/ui/IconBackButton";
import { friendlyError } from "@/src/errors";
import { useTabBarMetrics } from "@/src/tab-bar-metrics";
import { useColors } from "@/src/use-colors";

/** Page de détail : retour, actualisation, chargement et erreur gérés. */
export function DetailScroll<T>({
  query,
  right,
  onRefresh,
  tab,
  children,
}: {
  query: UseQueryResult<T>;
  /** En haut à droite (ex. paramètres). */
  right?: ReactNode;
  /** Autres listes à actualiser en tirant la page. */
  onRefresh?: () => void;
  /** Dans un onglet : pas de retour, place pour la barre du bas. */
  tab?: boolean;
  children: (data: T) => ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { barBody } = useTabBarMetrics();
  const c = useColors();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{
        paddingTop: insets.top + 12,
        paddingBottom: insets.bottom + (tab ? barBody : 0) + 40,
        paddingHorizontal: 16,
        gap: 12,
      }}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={query.isRefetching}
          onRefresh={() => {
            onRefresh?.();
            void query.refetch();
          }}
          tintColor={c.primary}
          colors={[c.primary]}
        />
      }
    >
      <View style={local.top}>
        {tab ? <View /> : <IconBackButton color={c.text} />}
        {right}
      </View>
      {query.isLoading ? (
        <Loading />
      ) : query.isError || query.data === undefined ? (
        <ErrorState
          message={query.error ? friendlyError(query.error) : "Introuvable"}
          onRetry={() => void query.refetch()}
        />
      ) : (
        children(query.data)
      )}
    </ScrollView>
  );
}

/** En-tête de fiche : photo, nom, ligne d'appoint, badges. */
export function Hero({
  name,
  image,
  line,
  badges,
  square,
}: {
  name: string;
  image: string | null;
  line?: string | null;
  badges?: ReactNode;
  square?: boolean;
}) {
  const c = useColors();
  return (
    <View style={local.hero}>
      <View style={square ? local.square : undefined}>
        <Face uri={image} name={name} size={64} fallbackColor={square ? TONES.blue.fg : undefined} />
      </View>
      <View style={local.body}>
        <Text style={[local.name, { color: c.text }]}>{name}</Text>
        {line ? <Text style={[local.line, { color: c.textMuted }]}>{line}</Text> : null}
        {badges ? <View style={local.badges}>{badges}</View> : null}
      </View>
    </View>
  );
}

const local = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  hero: { flexDirection: "row", alignItems: "center", gap: 14 },
  square: { borderRadius: 16, overflow: "hidden" },
  body: { flex: 1, minWidth: 0, gap: 4 },
  name: { fontSize: 22, fontWeight: "800", letterSpacing: -0.3 },
  line: { fontSize: 13, lineHeight: 18, fontWeight: "500" },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 },
});

/** État plein écran (connexion, lien invalide…) avec bouton retour. */
export function ScreenState({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const c = useColors();
  return (
    <View style={{ flex: 1, backgroundColor: c.background, paddingTop: insets.top + 12, paddingHorizontal: 16 }}>
      <IconBackButton color={c.text} />
      {children}
    </View>
  );
}
