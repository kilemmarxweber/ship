const SCHEMA = 3;
const SNAPSHOT_CAP = 400_000;

export type OutboxRow = {
  id: string;
  kind: string;
  path: string;
  method: string;
  body: string | null;
  createdAt: number;
  tries: number;
};

export type CisOutboxRow = {
  id: string;
  type: string;
  body: string;
  createdAt: number;
  tries: number;
};

export type MediaCacheKind = "image" | "video" | "audio";

export type MediaCacheRow = {
  remoteUrl: string;
  localUri: string;
  kind: MediaCacheKind;
  mimeType: string;
  ext: string;
  bytes: number;
  updatedAt: number;
};

/**
 * Vidéo lue jusqu'au bout, gardée sur l'appareil pour un compte (`owner` :
 * empreinte de la session, jamais le jeton) : relue sans la retélécharger.
 */
export type KeptVideoRow = {
  owner: string;
  remoteUrl: string;
  localUri: string;
  bytes: number;
  keptAt: number;
  playedAt: number;
};

/**
 * Notification déjà affichée sur ce téléphone (clé : `jobId` du serveur).
 * Empêche d'afficher deux fois la même, même après un redémarrage, et garde
 * les accusés à renvoyer si le réseau a coupé entre-temps.
 */
export type ShownNotificationRow = {
  jobId: string;
  deliveryId: string;
  shownAt: number;
};

type SqliteHandle = {
  execSync: (sql: string) => void;
  getAllSync: <T>(sql: string, params?: unknown[]) => T[];
  runSync: (sql: string, params?: unknown[]) => void;
};

const memKv = new Map<string, string>();
const memSnap = new Map<string, string>();
const memOutbox: OutboxRow[] = [];
const memCisOutbox: CisOutboxRow[] = [];
const memMedia = new Map<string, MediaCacheRow>();
const memKept = new Map<string, KeptVideoRow>();
const memShown = new Map<string, ShownNotificationRow & { acked: boolean }>();

let sqlite: SqliteHandle | null = null;
let opened = false;

export async function openOfflineDb() {
  if (opened) return;
  opened = true;
  try {
    // Native-only path; web uses db.web.ts (no wasm).
    const SQLite = await import("expo-sqlite");
    const db = SQLite.openDatabaseSync("shipshop-offline.db");
    db.execSync(`
      CREATE TABLE IF NOT EXISTS kv (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS snapshot (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL,
        updatedAt INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS outbox (
        id TEXT PRIMARY KEY NOT NULL,
        kind TEXT NOT NULL,
        path TEXT NOT NULL,
        method TEXT NOT NULL,
        body TEXT,
        createdAt INTEGER NOT NULL,
        tries INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS media_cache (
        remoteUrl TEXT PRIMARY KEY NOT NULL,
        localUri TEXT NOT NULL,
        kind TEXT NOT NULL,
        mimeType TEXT NOT NULL,
        ext TEXT NOT NULL,
        bytes INTEGER NOT NULL DEFAULT 0,
        updatedAt INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS media_cache_updated
        ON media_cache (updatedAt DESC);
      CREATE TABLE IF NOT EXISTS cis_event_outbox (
        id TEXT PRIMARY KEY NOT NULL,
        type TEXT NOT NULL,
        body TEXT NOT NULL,
        createdAt INTEGER NOT NULL,
        tries INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS cis_event_outbox_created
        ON cis_event_outbox (createdAt ASC);
      CREATE TABLE IF NOT EXISTS kept_video (
        owner TEXT NOT NULL,
        remoteUrl TEXT NOT NULL,
        localUri TEXT NOT NULL,
        bytes INTEGER NOT NULL DEFAULT 0,
        keptAt INTEGER NOT NULL,
        playedAt INTEGER NOT NULL,
        PRIMARY KEY (owner, remoteUrl)
      );
      CREATE INDEX IF NOT EXISTS kept_video_played
        ON kept_video (playedAt DESC);
      CREATE TABLE IF NOT EXISTS notification_shown (
        jobId TEXT PRIMARY KEY NOT NULL,
        deliveryId TEXT NOT NULL,
        shownAt INTEGER NOT NULL,
        acked INTEGER NOT NULL DEFAULT 0
      );
    `);
    sqlite = db as unknown as SqliteHandle;
    const row = sqlite.getAllSync<{ value: string }>(
      "SELECT value FROM kv WHERE key = ?",
      ["schema"],
    )[0];
    const version = Number(row?.value ?? 0);
    if (version && version !== SCHEMA) {
      sqlite.execSync("DELETE FROM snapshot; DELETE FROM outbox;");
    }
    sqlite.runSync("INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)", [
      "schema",
      String(SCHEMA),
    ]);
  } catch {
    sqlite = null;
  }
}

export function kvGet(key: string) {
  try {
    if (sqlite) {
      const row = sqlite.getAllSync<{ value: string }>(
        "SELECT value FROM kv WHERE key = ?",
        [key],
      )[0];
      return row?.value ?? null;
    }
  } catch {
    return memKv.get(key) ?? null;
  }
  return memKv.get(key) ?? null;
}

export function kvSet(key: string, value: string) {
  memKv.set(key, value);
  try {
    sqlite?.runSync("INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)", [
      key,
      value,
    ]);
  } catch {
    /* memory only */
  }
}

export function snapshotGet<T>(key: string): T | null {
  let raw: string | null = null;
  try {
    if (sqlite) {
      raw =
        sqlite.getAllSync<{ value: string }>(
          "SELECT value FROM snapshot WHERE key = ?",
          [key],
        )[0]?.value ?? null;
    } else {
      raw = memSnap.get(key) ?? null;
    }
  } catch {
    raw = memSnap.get(key) ?? null;
  }
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function snapshotSet(key: string, value: unknown) {
  let raw = "";
  try {
    raw = JSON.stringify(value);
  } catch {
    return;
  }
  if (raw.length > SNAPSHOT_CAP) return;
  memSnap.set(key, raw);
  try {
    sqlite?.runSync(
      "INSERT OR REPLACE INTO snapshot (key, value, updatedAt) VALUES (?, ?, ?)",
      [key, raw, Date.now()],
    );
  } catch {
    /* memory only */
  }
}

export function snapshotDeletePrefix(prefix: string) {
  for (const key of [...memSnap.keys()]) {
    if (key.startsWith(prefix) || key === prefix) memSnap.delete(key);
  }
  try {
    sqlite?.runSync("DELETE FROM snapshot WHERE key LIKE ?", [`${prefix}%`]);
  } catch {
    /* memory only */
  }
}

export function outboxEnqueue(
  row: Omit<OutboxRow, "tries"> & { tries?: number },
) {
  const next: OutboxRow = { tries: 0, ...row };
  memOutbox.push(next);
  try {
    sqlite?.runSync(
      "INSERT OR REPLACE INTO outbox (id, kind, path, method, body, createdAt, tries) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [
        next.id,
        next.kind,
        next.path,
        next.method,
        next.body,
        next.createdAt,
        next.tries,
      ],
    );
  } catch {
    /* memory only */
  }
}

export function outboxList(): OutboxRow[] {
  try {
    if (sqlite) {
      return sqlite.getAllSync<OutboxRow>(
        "SELECT id, kind, path, method, body, createdAt, tries FROM outbox ORDER BY createdAt ASC",
      );
    }
  } catch {
    return [...memOutbox];
  }
  return [...memOutbox];
}

export function outboxBump(id: string, tries: number) {
  const row = memOutbox.find((item) => item.id === id);
  if (row) row.tries = tries;
  try {
    sqlite?.runSync("UPDATE outbox SET tries = ? WHERE id = ?", [tries, id]);
  } catch {
    /* memory only */
  }
}

export function outboxRemove(id: string) {
  const index = memOutbox.findIndex((item) => item.id === id);
  if (index >= 0) memOutbox.splice(index, 1);
  try {
    sqlite?.runSync("DELETE FROM outbox WHERE id = ?", [id]);
  } catch {
    /* memory only */
  }
}

export function cisOutboxEnqueue(
  row: Omit<CisOutboxRow, "tries"> & { tries?: number },
) {
  const next: CisOutboxRow = { tries: 0, ...row };
  memCisOutbox.push(next);
  try {
    sqlite?.runSync(
      "INSERT OR REPLACE INTO cis_event_outbox (id, type, body, createdAt, tries) VALUES (?, ?, ?, ?, ?)",
      [next.id, next.type, next.body, next.createdAt, next.tries],
    );
  } catch {
    /* memory only */
  }
}

export function cisOutboxList(): CisOutboxRow[] {
  try {
    if (sqlite) {
      return sqlite.getAllSync<CisOutboxRow>(
        "SELECT id, type, body, createdAt, tries FROM cis_event_outbox ORDER BY createdAt ASC",
      );
    }
  } catch {
    return [...memCisOutbox];
  }
  return [...memCisOutbox];
}

export function cisOutboxBump(id: string, tries: number) {
  const row = memCisOutbox.find((item) => item.id === id);
  if (row) row.tries = tries;
  try {
    sqlite?.runSync("UPDATE cis_event_outbox SET tries = ? WHERE id = ?", [
      tries,
      id,
    ]);
  } catch {
    /* memory only */
  }
}

export function cisOutboxRemove(id: string) {
  const index = memCisOutbox.findIndex((item) => item.id === id);
  if (index >= 0) memCisOutbox.splice(index, 1);
  try {
    sqlite?.runSync("DELETE FROM cis_event_outbox WHERE id = ?", [id]);
  } catch {
    /* memory only */
  }
}

export function mediaCacheUpsert(row: MediaCacheRow) {
  memMedia.set(row.remoteUrl, row);
  try {
    sqlite?.runSync(
      "INSERT OR REPLACE INTO media_cache (remoteUrl, localUri, kind, mimeType, ext, bytes, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [
        row.remoteUrl,
        row.localUri,
        row.kind,
        row.mimeType,
        row.ext,
        row.bytes,
        row.updatedAt,
      ],
    );
  } catch {
    /* memory only */
  }
}

export function mediaCacheList(): MediaCacheRow[] {
  try {
    if (sqlite) {
      return sqlite.getAllSync<MediaCacheRow>(
        "SELECT remoteUrl, localUri, kind, mimeType, ext, bytes, updatedAt FROM media_cache ORDER BY updatedAt DESC",
      );
    }
  } catch {
    return [...memMedia.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  }
  return [...memMedia.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function mediaCacheRemove(remoteUrl: string) {
  memMedia.delete(remoteUrl);
  try {
    sqlite?.runSync("DELETE FROM media_cache WHERE remoteUrl = ?", [remoteUrl]);
  } catch {
    /* memory only */
  }
}

export function mediaCacheClear() {
  memMedia.clear();
  try {
    sqlite?.execSync("DELETE FROM media_cache;");
  } catch {
    /* memory only */
  }
}

const keptKey = (owner: string, remoteUrl: string) => `${owner}\n${remoteUrl}`;

export function keptVideoUpsert(row: KeptVideoRow) {
  memKept.set(keptKey(row.owner, row.remoteUrl), row);
  try {
    sqlite?.runSync(
      "INSERT OR REPLACE INTO kept_video (owner, remoteUrl, localUri, bytes, keptAt, playedAt) VALUES (?, ?, ?, ?, ?, ?)",
      [row.owner, row.remoteUrl, row.localUri, row.bytes, row.keptAt, row.playedAt],
    );
  } catch {
    /* memory only */
  }
}

export function keptVideoList(): KeptVideoRow[] {
  try {
    if (sqlite) {
      return sqlite.getAllSync<KeptVideoRow>(
        "SELECT owner, remoteUrl, localUri, bytes, keptAt, playedAt FROM kept_video ORDER BY playedAt DESC",
      );
    }
  } catch {
    /* memory only */
  }
  return [...memKept.values()].sort((a, b) => b.playedAt - a.playedAt);
}

export function keptVideoRemove(owner: string, remoteUrl: string) {
  memKept.delete(keptKey(owner, remoteUrl));
  try {
    sqlite?.runSync(
      "DELETE FROM kept_video WHERE owner = ? AND remoteUrl = ?",
      [owner, remoteUrl],
    );
  } catch {
    /* memory only */
  }
}

export function keptVideoClear() {
  memKept.clear();
  try {
    sqlite?.execSync("DELETE FROM kept_video;");
  } catch {
    /* memory only */
  }
}

export function notificationShown(jobId: string) {
  if (memShown.has(jobId)) return true;
  try {
    return Boolean(
      sqlite?.getAllSync("SELECT jobId FROM notification_shown WHERE jobId = ?", [jobId])
        .length,
    );
  } catch {
    return false;
  }
}

/** Retient la notification affichée (accusé à envoyer) et oublie les anciennes. */
export function notificationRemember(row: ShownNotificationRow, keepMs: number) {
  memShown.set(row.jobId, { ...row, acked: false });
  const before = Date.now() - keepMs;
  for (const [id, item] of memShown) {
    if (item.acked && item.shownAt < before) memShown.delete(id);
  }
  try {
    sqlite?.runSync(
      "INSERT OR REPLACE INTO notification_shown (jobId, deliveryId, shownAt, acked) VALUES (?, ?, ?, 0)",
      [row.jobId, row.deliveryId, row.shownAt],
    );
    sqlite?.runSync("DELETE FROM notification_shown WHERE acked = 1 AND shownAt < ?", [before]);
  } catch {
    /* memory only */
  }
}

/** Livraisons affichées que le serveur n'a pas encore enregistrées. */
export function notificationAcksPending(limit = 100): string[] {
  try {
    if (sqlite) {
      return sqlite
        .getAllSync<{ deliveryId: string }>(
          "SELECT deliveryId FROM notification_shown WHERE acked = 0 ORDER BY shownAt ASC LIMIT ?",
          [limit],
        )
        .map((row) => row.deliveryId);
    }
  } catch {
    /* memory only */
  }
  return [...memShown.values()]
    .filter((row) => !row.acked)
    .slice(0, limit)
    .map((row) => row.deliveryId);
}

export function notificationAcked(deliveryIds: string[]) {
  for (const row of memShown.values()) {
    if (deliveryIds.includes(row.deliveryId)) row.acked = true;
  }
  for (const id of deliveryIds) {
    try {
      sqlite?.runSync("UPDATE notification_shown SET acked = 1 WHERE deliveryId = ?", [id]);
    } catch {
      /* memory only */
    }
  }
}

export function notificationShownClear() {
  memShown.clear();
  try {
    sqlite?.execSync("DELETE FROM notification_shown;");
  } catch {
    /* memory only */
  }
}

export function wipeUserCache() {
  notificationShownClear();
  memSnap.clear();
  memOutbox.length = 0;
  memCisOutbox.length = 0;
  try {
    sqlite?.execSync(
      "DELETE FROM snapshot; DELETE FROM outbox; DELETE FROM cis_event_outbox;",
    );
  } catch {
    /* memory only */
  }
  void import("@/src/offline/media-cache")
    .then((mod) => mod.clearMediaCacheFiles())
    .catch(() => {
      mediaCacheClear();
      keptVideoClear();
    });
}
