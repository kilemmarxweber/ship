import { useQuery } from "@tanstack/react-query";
import { Redirect, useLocalSearchParams, type Href } from "expo-router";
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { WantedFlow } from "@/components/publish/WantedFlow";
import { useWantedTheme } from "@/components/wanted/wanted-theme";
import { api } from "@/src/api";
import { safeBack } from "@/src/nav";
import { useRequireSession } from "@/src/require-session";
import type { WantedListItem } from "@/src/wanted";

/** Même adresse que le site : /wanted/:id/edit. */
export default function WantedEditRoute() {
  const { T } = useWantedTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const { token, allowed } = useRequireSession();
  // Lue une fois : une saisie en cours n'est jamais remplacée.
  const { data, isError } = useQuery({
    queryKey: ["wanted-edit", id, token],
    enabled: Boolean(id && allowed),
    staleTime: Infinity,
    gcTime: 0,
    refetchOnReconnect: false,
    queryFn: () => api<{ request?: WantedListItem }>(`/api/wanted/${id}`),
  });

  const detail = `/wanted/${id}` as Href;
  if (!id) return <Redirect href="/" />;
  // Pas l'auteur, ou une offre reçue : la fiche explique ce qui reste possible.
  if (isError || (data && !data.request?.canEdit)) return <Redirect href={detail} />;

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: T.bg }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View
        style={[styles.flex, styles.wrap, { paddingTop: insets.top + 16, paddingBottom: Math.max(insets.bottom, 16) }]}
      >
        {data?.request ? (
          <WantedFlow edit={data.request} onBack={() => safeBack(detail)} />
        ) : (
          <View style={styles.center}>
            <ActivityIndicator color={T.orange} />
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { paddingHorizontal: 16 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
});
