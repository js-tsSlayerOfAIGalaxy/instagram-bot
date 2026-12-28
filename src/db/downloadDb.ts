import initSqlJs, { Database, SqlJsStatic } from 'sql.js';
import sqlWasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { ActionMode, DownloadCounts, PresetId, TargetBrowser } from '../extension/types';

export interface DownloadRow {
  id: number;
  browser: TargetBrowser;
  preset: PresetId;
  mode: ActionMode;
  downloadedAt: string;
}

const IDB_NAME = 'cadence_sqlite_store';
const IDB_STORE = 'databases';
const IDB_KEY = 'cadence_downloads.sqlite';
const LEGACY_STORAGE_KEY = 'cadence_download_counts_v1';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS downloads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  browser TEXT NOT NULL CHECK (browser IN ('edge', 'chrome', 'firefox')),
  preset TEXT NOT NULL,
  mode TEXT NOT NULL,
  downloaded_at TEXT NOT NULL
);
`;

let sqlPromise: Promise<SqlJsStatic> | null = null;
let dbPromise: Promise<Database> | null = null;

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const idb = req.result;
      if (!idb.objectStoreNames.contains(IDB_STORE)) {
        idb.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readPersistedBytes(): Promise<Uint8Array | null> {
  try {
    const idb = await openIdb();
    return await new Promise<Uint8Array | null>((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const getReq = store.get(IDB_KEY);
      getReq.onsuccess = () => {
        const val = getReq.result;
        if (val instanceof Uint8Array) resolve(val);
        else if (val instanceof ArrayBuffer) resolve(new Uint8Array(val));
        else resolve(null);
      };
      getReq.onerror = () => reject(getReq.error);
      tx.oncomplete = () => idb.close();
    });
  } catch {
    return null;
  }
}

async function writePersistedBytes(bytes: Uint8Array): Promise<void> {
  try {
    const idb = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      // Copy into a standalone ArrayBuffer so IndexedDB structured clone stays clean
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      store.put(copy, IDB_KEY);
      tx.oncomplete = () => {
        idb.close();
        resolve();
      };
      tx.onerror = () => {
        idb.close();
        reject(tx.error);
      };
    });
  } catch {
    // IndexedDB unavailable in restricted browsing modes; DB remains active in memory
  }
}

function migrateLegacyCountsIfEmpty(db: Database): boolean {
  try {
    const countRes = db.exec('SELECT COUNT(*) FROM downloads;');
    const existing = Number(countRes[0]?.values[0]?.[0] ?? 0);
    if (existing > 0) return false;

    const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return false;

    const parsed = JSON.parse(raw) as Partial<DownloadCounts>;
    const targets: TargetBrowser[] = ['edge', 'chrome', 'firefox'];
    const stmt = db.prepare(
      'INSERT INTO downloads (browser, preset, mode, downloaded_at) VALUES (?, ?, ?, ?);'
    );
    let inserted = false;
    const nowIso = new Date().toISOString();

    for (const browser of targets) {
      const count = Math.min(200, Math.max(0, Number(parsed[browser]) || 0));
      for (let i = 0; i < count; i++) {
        stmt.run([browser, 'migrated', 'like_and_follow', nowIso]);
        inserted = true;
      }
    }
    stmt.free();

    if (inserted) {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    }
    return inserted;
  } catch {
    return false;
  }
}

async function getDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = (async () => {
      if (!sqlPromise) {
        sqlPromise = initSqlJs({
          locateFile: () => sqlWasmUrl,
        });
      }
      const SQL = await sqlPromise;
      const savedBytes = await readPersistedBytes();
      const db = savedBytes ? new SQL.Database(savedBytes) : new SQL.Database();
      db.run(SCHEMA_SQL);

      const migrated = migrateLegacyCountsIfEmpty(db);
      if (!savedBytes || migrated) {
        await writePersistedBytes(db.export());
      }
      return db;
    })();
  }
  return dbPromise;
}

function queryCounts(db: Database): DownloadCounts {
  const counts: DownloadCounts = { total: 0, edge: 0, chrome: 0, firefox: 0 };
  const result = db.exec('SELECT browser, COUNT(*) AS cnt FROM downloads GROUP BY browser;');
  const rows = result[0]?.values ?? [];
  for (const [browserRaw, countRaw] of rows) {
    const cnt = Number(countRaw) || 0;
    if (browserRaw === 'edge' || browserRaw === 'chrome' || browserRaw === 'firefox') {
      counts[browserRaw] = cnt;
      counts.total += cnt;
    }
  }
  return counts;
}

function queryRecent(db: Database, limit = 5): DownloadRow[] {
  const stmt = db.prepare(
    'SELECT id, browser, preset, mode, downloaded_at FROM downloads ORDER BY id DESC LIMIT ?;'
  );
  const items: DownloadRow[] = [];
  stmt.bind([limit]);
  while (stmt.step()) {
    const row = stmt.get();
    items.push({
      id: Number(row[0]),
      browser: row[1] as TargetBrowser,
      preset: row[2] as PresetId,
      mode: row[3] as ActionMode,
      downloadedAt: String(row[4]),
    });
  }
  stmt.free();
  return items;
}

export async function loadDownloadSnapshot(): Promise<{
  counts: DownloadCounts;
  recent: DownloadRow[];
}> {
  const db = await getDb();
  return {
    counts: queryCounts(db),
    recent: queryRecent(db, 5),
  };
}

export async function recordDownload(
  browser: TargetBrowser,
  preset: PresetId,
  mode: ActionMode
): Promise<{ counts: DownloadCounts; recent: DownloadRow[] }> {
  const db = await getDb();
  const stmt = db.prepare(
    'INSERT INTO downloads (browser, preset, mode, downloaded_at) VALUES (?, ?, ?, ?);'
  );
  stmt.run([browser, preset, mode, new Date().toISOString()]);
  stmt.free();

  await writePersistedBytes(db.export());
  return {
    counts: queryCounts(db),
    recent: queryRecent(db, 5),
  };
}

export async function exportSqliteDatabase(): Promise<void> {
  const db = await getDb();
  const exported = db.export();
  const copy = new Uint8Array(exported.byteLength);
  copy.set(exported);
  const blob = new Blob([copy.buffer], { type: 'application/x-sqlite3' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'cadence-downloads.sqlite';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
