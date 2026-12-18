import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useState } from "react";
import {
    ActivityIndicator,
    Pressable,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconBackButton } from "@/components/ui/IconBackButton";
import { safeBack } from "@/src/nav";
import { useRequireSession } from "@/src/require-session";
import { useSession } from "@/src/session";
import {
    disconnectShipConnect,
    fetchShipConnect,
    startShipConnect,
    statusLabel,
    syncManual,
    type ShipConnectPlatform,
} from "@/src/shipconnect";
import {
    linkSocialProvider,
    signInWithSocial,
    type SocialProvider,
} from "@/src/social-auth";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { friendlyError } from "@/src/errors";

function PlatformRow({
  item,
  busy,
  onConnect,
  onDisconnect,
  onSync,
  onImport,
  onMedia,
}: {
  item: ShipConnectPlatform;
  busy: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  onSync: () => void;
  onImport: () => void;
  onMedia: () => void;
}) {
  const c = useColors();
  const connected = item.status === "CONNECTED";
  const pendingApproval = item.status === "PENDING_APPROVAL";

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: c.card, borderColor: c.cardBorder },
      ]}
    >
      <View style={styles.cardHead}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[styles.cardTitle, { color: c.text }]}>
            {item.label}
          </Text>
          <Text style={[styles.cardDesc, { color: c.textMuted }]}>
            {item.description}
          </Text>
          <Text style={[styles.kind, { color: c.textMuted }]}>
            {item.kind === "LOGIN" ? "Identité" : "Commerce"} ·{" "}
            {statusLabel(item.status)}
          </Text>
          {item.loginIdentity ? (
            <Text style={[styles.meta, { color: c.textMuted }]}>
              ID {item.loginIdentity.accountId.slice(0, 16)}…
            </Text>
          ) : null}
          {item.connection?.externalAccountName ? (
            <Text style={[styles.meta, { color: c.textMuted }]}>
              {item.connection.externalAccountName}
            </Text>
          ) : null}
          {item.connection?.lastSyncAt ? (
            <Text style={[styles.meta, { color: c.textMuted }]}>
              Sync{" "}
              {new Date(item.connection.lastSyncAt).toLocaleString("fr-FR")}
            </Text>
          ) : null}
          {pendingApproval ? (
            <Text style={[styles.warn, { color: "#F59E0B" }]}>
              App Review / Partner requis — aucun appel API catalogue.
            </Text>
          ) : null}
          {item.connection?.lastError ? (
            <Text style={[styles.warn, { color: "#F87171" }]}>
              {item.connection.lastError}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.actions}>
        {!connected && !pendingApproval ? (
          <Pressable
            style={[styles.btn, { backgroundColor: c.emerald }]}
            onPress={onConnect}
            disabled={busy || !item.configured}
          >
            <Text style={styles.btnDark}>Connecter</Text>
          </Pressable>
        ) : null}
        {connected && item.kind === "COMMERCE" && item.commerceEnabled ? (
          <>
            <Pressable
              style={[styles.btn, { backgroundColor: c.primary }]}
              onPress={onImport}
              disabled={busy}
            >
              <Text style={styles.btnDark}>Importer</Text>
            </Pressable>
            <Pressable
              style={[styles.btnGhost, { borderColor: c.cardBorder }]}
              onPress={onSync}
              disabled={busy}
            >
              <Text style={[styles.btnGhostText, { color: c.text }]}>
                Synchroniser
              </Text>
            </Pressable>
          </>
        ) : null}
        {connected &&
        (item.platform === "TIKTOK" ||
          item.platform === "INSTAGRAM_BUSINESS") ? (
          <Pressable
            style={[styles.btnGhost, { borderColor: c.cardBorder }]}
            onPress={onMedia}
            disabled={busy}
          >
            <Text style={[styles.btnGhostText, { color: c.text }]}>Médias</Text>
          </Pressable>
        ) : null}
        {(connected || item.connection) && !pendingApproval ? (
          <Pressable
            style={[styles.btnGhost, { borderColor: c.cardBorder }]}
            onPress={onDisconnect}
            disabled={busy}
          >
            <Text style={[styles.btnGhostText, { color: "#F87171" }]}>
              Déconnecter
            </Text>
          </Pressable>
        ) : null}
        {pendingApproval ? (
          <Pressable
            style={[styles.btnGhost, { borderColor: c.cardBorder }]}
            onPress={onConnect}
            disabled={busy}
          >
            <Text style={[styles.btnGhostText, { color: c.textMuted }]}>
              Voir le statut
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function ShipConnectScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const { token, allowed } = useRequireSession();
  const setToken = useSession((s) => s.setToken);
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);

  const query = useQuery({
    queryKey: ["shipconnect", token ?? "guest"],
    enabled: Boolean(token) && allowed,
    queryFn: fetchShipConnect,
  });

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["shipconnect"] });
  }

  async function onConnect(item: ShipConnectPlatform) {
    setBusy(true);
    try {
      if (item.kind === "LOGIN" && item.authProvider) {
        const provider = item.authProvider as SocialProvider;
        if (token) {
          const linked = await linkSocialProvider(provider);
          if (linked.token) await setToken(linked.token);
          showToast(`${item.label} lié`, "success");
        } else {
          const { token: next } = await signInWithSocial(provider);
          await setToken(next);
        }
        await refresh();
        return;
      }

      const res = await startShipConnect({
        platform: item.platform,
        kind: item.kind,
      });

      if (res.mode === "oauth_login" && res.provider) {
        const provider = res.provider as SocialProvider;
        if (token) {
          const linked = await linkSocialProvider(provider);
          if (linked.token) await setToken(linked.token);
        } else {
          const { token: next } = await signInWithSocial(provider);
          await setToken(next);
        }
        // Retry commerce attach after login
        if (item.kind === "COMMERCE") {
          await startShipConnect({
            platform: item.platform,
            kind: item.kind,
          });
        }
      } else if (res.mode === "pending_approval") {
        showToast(res.message ?? "En attente d’approbation", "error");
      } else if (res.mode === "connected") {
        showToast(`${item.label} connecté`, "success");
      } else {
        showToast(res.message ?? "Connexion initiée", "success");
      }
      await refresh();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Connexion impossible",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  async function onDisconnect(item: ShipConnectPlatform) {
    if (!item.connection?.id) {
      showToast("Rien à déconnecter", "error");
      return;
    }
    setBusy(true);
    try {
      await disconnectShipConnect(item.connection.id);
      showToast("Déconnecté", "success");
      await refresh();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Déconnexion impossible",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  async function onSync(item: ShipConnectPlatform) {
    if (!item.connection?.id) return;
    setBusy(true);
    try {
      await syncManual(item.connection.id);
      showToast("Synchronisation terminée", "success");
      await refresh();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Sync impossible",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  if (!allowed) return null;

  const platforms = query.data?.platforms ?? [];

  return (
    <View style={[styles.screen, { backgroundColor: c.background }]}>
      <View
        style={[
          styles.top,
          { paddingTop: insets.top + 8, borderBottomColor: c.cardBorder },
        ]}
      >
        <IconBackButton onPress={() => safeBack("/profile")} />
        <Text style={[styles.title, { color: c.text }]}>ShipConnect</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={{
          padding: 16,
          paddingBottom: insets.bottom + 32,
          gap: 12,
        }}
        refreshControl={
          <RefreshControl
            refreshing={query.isRefetching}
            onRefresh={() => void refresh()}
            tintColor={c.emerald}
          />
        }
      >
        <Text style={[styles.intro, { color: c.textMuted }]}>
          Identités de connexion et boutiques externes. Login ≠ import commerce.
        </Text>

        <Pressable
          style={[styles.historyBtn, { borderColor: c.cardBorder }]}
          onPress={() => router.push("/profile/shipconnect-history" as Href)}
        >
          <Ionicons name="time-outline" size={18} color={c.emerald} />
          <Text style={[styles.historyText, { color: c.text }]}>
            Historique des importations
          </Text>
          <Ionicons name="chevron-forward" size={16} color={c.textMuted} />
        </Pressable>

        {query.isLoading ? (
          <ActivityIndicator color={c.emerald} style={{ marginTop: 24 }} />
        ) : null}

        {platforms.map((item) => (
          <PlatformRow
            key={`${item.platform}-${item.kind}`}
            item={item}
            busy={busy}
            onConnect={() => void onConnect(item)}
            onDisconnect={() => void onDisconnect(item)}
            onSync={() => void onSync(item)}
            onImport={() => {
              if (!item.connection?.id) return;
              router.push(
                `/profile/shipconnect-import?connectionId=${item.connection.id}&platform=${item.platform}` as Href,
              );
            }}
            onMedia={() => {
              if (!item.connection?.id) return;
              router.push(
                `/profile/shipconnect-media?connectionId=${item.connection.id}` as Href,
              );
            }}
          />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 18, fontWeight: "800" },
  intro: { fontSize: 13, lineHeight: 18 },
  historyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  historyText: { flex: 1, fontWeight: "700", fontSize: 14 },
  card: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 12,
  },
  cardHead: { flexDirection: "row", gap: 10 },
  cardTitle: { fontSize: 16, fontWeight: "800" },
  cardDesc: { fontSize: 13, lineHeight: 18 },
  kind: { fontSize: 12, fontWeight: "600", marginTop: 2 },
  meta: { fontSize: 11 },
  warn: { fontSize: 12, marginTop: 4 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  btn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    minHeight: 44,
    justifyContent: "center",
  },
  btnDark: { color: "#04281c", fontWeight: "800", fontSize: 13 },
  btnGhost: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 44,
    justifyContent: "center",
  },
  btnGhostText: { fontWeight: "700", fontSize: 13 },
});
