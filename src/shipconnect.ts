import { api } from "@/src/api";

export type ShipConnectStatus =
  | "DISCONNECTED"
  | "PENDING"
  | "CONNECTED"
  | "EXPIRED"
  | "REVOKED"
  | "SYNCING"
  | "ERROR"
  | "PENDING_APPROVAL";

export type ShipConnectPlatform = {
  platform: string;
  kind: "LOGIN" | "COMMERCE";
  label: string;
  description: string;
  authProvider?: "google" | "facebook" | "tiktok";
  configured: boolean;
  commerceEnabled: boolean;
  status: ShipConnectStatus;
  connection: {
    id: string;
    platform: string;
    kind: string;
    status: ShipConnectStatus;
    externalAccountId: string | null;
    externalAccountName: string | null;
    scopes: string[];
    lastSyncAt: string | null;
    connectedAt: string | null;
    lastError: string | null;
  } | null;
  loginIdentity: {
    providerId: string;
    accountId: string;
    scope: string | null;
    connectedAt: string;
    expiresAt: string | null;
  } | null;
};

export function fetchShipConnect() {
  return api<{ platforms: ShipConnectPlatform[] }>(
    "/api/shipconnect/connections",
  );
}

export function startShipConnect(body: {
  platform: string;
  kind: "LOGIN" | "COMMERCE";
}) {
  return api<{
    mode: string;
    provider?: string;
    callbackURL?: string;
    message?: string;
    connection?: { id: string; status: string };
  }>("/api/shipconnect/connections/start", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function disconnectShipConnect(id: string) {
  return api(`/api/shipconnect/connections/${id}/disconnect`, {
    method: "POST",
  });
}

export function fetchImportHistory() {
  return api<{
    imports: {
      id: string;
      platform: string;
      status: string;
      importedItems: number;
      totalItems: number;
      createdAt: string;
    }[];
    syncs: {
      id: string;
      status: string;
      mode: string;
      createdAt: string;
    }[];
  }>("/api/shipconnect/history");
}

export function previewImport(body: {
  connectionId: string;
  shopExternalId?: string;
  catalogExternalId?: string;
  cursor?: string | null;
}) {
  return api<{
    items: {
      externalId: string;
      title: string;
      priceCents: number | null;
      currency: string | null;
      images: string[];
      alreadyImported: boolean;
      productId: string | null;
    }[];
    nextCursor: string | null;
  }>("/api/shipconnect/import/preview", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function runImport(body: {
  connectionId: string;
  shopId: string;
  products: Record<string, unknown>[];
  publish?: boolean;
}) {
  return api<{
    job: {
      id: string;
      status: string;
      importedItems: number;
      skippedItems: number;
      totalItems: number;
    };
  }>("/api/shipconnect/import/run", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function syncManual(connectionId: string) {
  return api("/api/shipconnect/sync/manual", {
    method: "POST",
    body: JSON.stringify({ connectionId }),
  });
}

export function fetchExternalShops(connectionId: string) {
  return api<{ shops: { id: string; externalId: string; name: string }[] }>(
    `/api/shipconnect/shops?connectionId=${encodeURIComponent(connectionId)}`,
  );
}

export function fetchExternalCatalogs(connectionId: string) {
  return api<{
    catalogs: { id: string; externalId: string; name: string }[];
  }>(
    `/api/shipconnect/catalogs?connectionId=${encodeURIComponent(connectionId)}`,
  );
}

export function fetchExternalMedia(connectionId: string) {
  return api<{
    items: {
      externalId: string;
      title: string | null;
      thumbnailUrl: string | null;
      embedUrl: string | null;
    }[];
  }>(
    `/api/shipconnect/media?connectionId=${encodeURIComponent(connectionId)}`,
  );
}

export function statusLabel(status: ShipConnectStatus) {
  switch (status) {
    case "CONNECTED":
      return "Connecté";
    case "PENDING":
      return "En attente";
    case "PENDING_APPROVAL":
      return "En attente d’approbation";
    case "EXPIRED":
      return "Expiré";
    case "REVOKED":
      return "Révoqué";
    case "SYNCING":
      return "Synchronisation…";
    case "ERROR":
      return "Erreur";
    default:
      return "Non connecté";
  }
}
