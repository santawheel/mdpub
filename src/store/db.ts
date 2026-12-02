import fs from 'node:fs';
import { DB_PATH, DATA_DIR } from '../core/paths.js';
import type { RunRecord, TaskRecord, TaskStatus, PlatformId } from '../core/types.js';
import { assertTransition } from '../core/transitions.js';

// 使用 Node 内置 sqlite（22.5+ / 24+ 均支持），不再依赖 better-sqlite3 原生模块。
// 原生模块与 Node ABI 绑定，换 Node 版本即失效（v22 编的模块在 v24 上无法加载）。
//
// 用 process.getBuiltinModule 取模块，避免打包器把 `node:sqlite` 改写成裸 `sqlite`
// 导致 ERR_MODULE_NOT_FOUND。旧版 22.5–22.14 没有该方法，回退到动态 import。
type DatabaseSyncType = InstanceType<typeof import('node:sqlite').DatabaseSync>;
const getSqlite = (): { DatabaseSync: typeof import('node:sqlite').DatabaseSync } => {
  const getter = (process as unknown as {
    getBuiltinModule?: (name: string) => { DatabaseSync: typeof import('node:sqlite').DatabaseSync } | undefined;
  }).getBuiltinModule;
  const builtin = getter?.call(process, 'node:sqlite');
  if (builtin) return builtin;
  throw new Error('当前 Node 版本不支持内置 sqlite，请升级到 Node 22.5+ 或 24+');
};

let db: DatabaseSyncType | null = null;

/** 手动事务：内置 DatabaseSync 没有 transaction() 方法 */
function transaction(fn: () => void): void {
  db!.exec('BEGIN');
  try {
    fn();
    db!.exec('COMMIT');
  } catch (e) {
    db!.exec('ROLLBACK');
    throw e;
  }
}

export function getDb(): DatabaseSyncType {
  if (db) return db;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  db = new (getSqlite().DatabaseSync)(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY,
      article_path TEXT NOT NULL,
      article_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      status TEXT NOT NULL,
      note TEXT
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id TEXT NOT NULL,
      platform TEXT NOT NULL,
      status TEXT NOT NULL,
      draft_id TEXT,
      post_id TEXT,
      url TEXT,
      error TEXT,
      receipt TEXT,
      adapter_version TEXT,
      renderer_version TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(run_id, platform)
    );

    CREATE TABLE IF NOT EXISTS assets (
      hash TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      local_path TEXT NOT NULL,
      original_ref TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id TEXT,
      platform TEXT,
      level TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS trust_baseline (
      fingerprint TEXT PRIMARY KEY,
      adapter_versions TEXT NOT NULL,
      last_verified_at TEXT NOT NULL,
      result TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_run ON tasks(run_id);
    CREATE INDEX IF NOT EXISTS idx_logs_run ON logs(run_id);
  `);

  const hasColumn = (table: string, column: string): boolean => {
    const rows = db!.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    return rows.some((row) => row.name === column);
  };
  if (!hasColumn('runs', 'dry_run')) db!.exec('ALTER TABLE runs ADD COLUMN dry_run INTEGER NOT NULL DEFAULT 0');
  if (!hasColumn('runs', 'confirmed_at')) db!.exec('ALTER TABLE runs ADD COLUMN confirmed_at TEXT');
  if (!hasColumn('tasks', 'attempt')) db!.exec('ALTER TABLE tasks ADD COLUMN attempt INTEGER NOT NULL DEFAULT 0');
  if (!hasColumn('tasks', 'superseded')) db!.exec('ALTER TABLE tasks ADD COLUMN superseded INTEGER NOT NULL DEFAULT 0');
  if (!hasColumn('tasks', 'draft_url')) db!.exec('ALTER TABLE tasks ADD COLUMN draft_url TEXT');
  return db;
}

const now = () => new Date().toISOString();

/** 创建 run 及其平台任务 */
export function createRun(
  runId: string,
  articlePath: string,
  articleHash: string,
  platforms: PlatformId[],
  dryRun = false,
): void {
  const database = getDb();
  const ts = now();
  const insertRun = database.prepare(`
    INSERT INTO runs (id, article_path, article_hash, created_at, updated_at, status, dry_run)
    VALUES (?, ?, ?, ?, ?, 'planned', ?)
  `);
  const insertTask = database.prepare(`
    INSERT INTO tasks (run_id, platform, status, created_at, updated_at)
    VALUES (?, ?, 'planned', ?, ?)
  `);
  transaction(() => {
    insertRun.run(runId, articlePath, articleHash, ts, ts, dryRun ? 1 : 0);
    for (const p of platforms) insertTask.run(runId, p, ts, ts);
  });
}

export function getRun(runId: string): RunRecord | undefined {
  const row = getDb().prepare('SELECT * FROM runs WHERE id = ?').get(runId) as Record<string, unknown> | undefined;
  if (!row) return undefined;
  return {
    id: row.id as string,
    articlePath: row.article_path as string,
    articleHash: row.article_hash as string,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    status: row.status as string,
    note: row.note as string | undefined,
    dryRun: Number(row.dry_run ?? 0) === 1,
    confirmedAt: row.confirmed_at as string | undefined,
  };
}

export function updateRunStatus(runId: string, status: string, note?: string): void {
  getDb().prepare('UPDATE runs SET status = ?, note = ?, updated_at = ? WHERE id = ?')
    .run(status, note ?? null, now(), runId);
}

function rowToTask(row: Record<string, unknown>): TaskRecord {
  return {
    id: row.id as number,
    runId: row.run_id as string,
    platform: row.platform as PlatformId,
    status: row.status as TaskStatus,
    draftId: row.draft_id as string | undefined,
    draftUrl: row.draft_url as string | undefined,
    postId: row.post_id as string | undefined,
    url: row.url as string | undefined,
    error: row.error as string | undefined,
    receipt: row.receipt as string | undefined,
    adapterVersion: row.adapter_version as string | undefined,
    rendererVersion: row.renderer_version as string | undefined,
    attempt: Number(row.attempt ?? 0),
    superseded: Number(row.superseded ?? 0) === 1,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

export function getTasks(runId: string): TaskRecord[] {
  const rows = getDb().prepare('SELECT * FROM tasks WHERE run_id = ? ORDER BY id').all(runId) as Record<string, unknown>[];
  return rows.map(rowToTask);
}

export function getTask(runId: string, platform: PlatformId): TaskRecord | undefined {
  const row = getDb().prepare('SELECT * FROM tasks WHERE run_id = ? AND platform = ?')
    .get(runId, platform) as Record<string, unknown> | undefined;
  return row ? rowToTask(row) : undefined;
}

export interface TaskUpdate {
  status?: TaskStatus;
  draftId?: string;
  draftUrl?: string;
  postId?: string;
  url?: string;
  error?: string;
  receipt?: string;
  adapterVersion?: string;
  rendererVersion?: string;
  attempt?: number;
  superseded?: boolean;
}

const TASK_COLUMNS: Record<keyof TaskUpdate, string> = {
  status: 'status',
  draftId: 'draft_id',
  draftUrl: 'draft_url',
  postId: 'post_id',
  url: 'url',
  error: 'error',
  receipt: 'receipt',
  adapterVersion: 'adapter_version',
  rendererVersion: 'renderer_version',
  attempt: 'attempt',
  superseded: 'superseded',
};

export function updateTask(runId: string, platform: PlatformId, update: TaskUpdate): void {
  if (update.status) {
    const current = getTask(runId, platform)?.status ?? 'planned';
    // 相同状态重复写入是幂等操作，不视为迁移
    if (current !== update.status) assertTransition(current, update.status);
  }
  const fields: string[] = [];
  const values: unknown[] = [];
  for (const [key, column] of Object.entries(TASK_COLUMNS)) {
    const keyName = key as keyof TaskUpdate;
    const value = update[keyName];
    if (value !== undefined) {
      fields.push(`${column} = ?`);
      values.push(keyName === 'superseded' ? (value ? 1 : 0) : value);
    }
  }
  if (fields.length === 0) return;
  fields.push('updated_at = ?');
  values.push(now(), runId, platform);
  getDb().prepare(`UPDATE tasks SET ${fields.join(', ')} WHERE run_id = ? AND platform = ?`)
    .run(...(values as Parameters<ReturnType<DatabaseSyncType['prepare']>['run']>));
}

/** 后台兜底写入失败状态：不校验迁移，避免 skipped/published 等终态阻断错误落库 */
export function forceFailTask(runId: string, platform: PlatformId, error: string): void {
  getDb().prepare(`
    UPDATE tasks SET status = 'failed', error = ?, updated_at = ?
    WHERE run_id = ? AND platform = ?
  `).run(error, now(), runId, platform);
}

/** 比较并交换：只有当前状态等于 from 时才写入，返回是否命中 */
export function transitionTask(
  runId: string,
  platform: PlatformId,
  from: TaskStatus,
  to: TaskStatus,
  fields: TaskUpdate = {},
): boolean {
  if (from === 'published' || from === to) return false;
  const merged: TaskUpdate = { ...fields, status: to };
  const assignments: string[] = [];
  const values: unknown[] = [];
  for (const [key, column] of Object.entries(TASK_COLUMNS)) {
    const keyName = key as keyof TaskUpdate;
    const value = merged[keyName];
    if (value !== undefined) {
      assignments.push(`${column} = ?`);
      values.push(keyName === 'superseded' ? (value ? 1 : 0) : value);
    }
  }
  assignments.push('updated_at = ?');
  values.push(now(), runId, platform, from);
  const info = getDb().prepare(
    `UPDATE tasks SET ${assignments.join(', ')} WHERE run_id = ? AND platform = ? AND status = ?`,
  ).run(...(values as Parameters<ReturnType<DatabaseSyncType['prepare']>['run']>));
  return Number(info.changes ?? 0) > 0;
}

/** 同一篇文章尚未完结的任务，用于 force 重跑时标记 superseded */
export function getActiveTasksByArticle(articlePath: string): TaskRecord[] {
  const rows = getDb().prepare(`
    SELECT t.* FROM tasks t JOIN runs r ON r.id = t.run_id
    WHERE r.article_path = ? AND t.status IN ('drafted', 'awaiting_confirm', 'publishing')
    ORDER BY t.id
  `).all(articlePath) as Record<string, unknown>[];
  return rows.map(rowToTask);
}

/** 同一篇文章中阻止重跑的任务：草稿、待确认、发表中、验证中、已发表、待人工 */
export function getBlockingTasksByArticle(articlePath: string): TaskRecord[] {
  const rows = getDb().prepare(`
    SELECT t.* FROM tasks t JOIN runs r ON r.id = t.run_id
    WHERE r.article_path = ? AND t.status IN (
      'drafted', 'awaiting_confirm', 'publishing', 'verifying', 'published', 'manual-required'
    )
    ORDER BY t.id
  `).all(articlePath) as Record<string, unknown>[];
  return rows.map(rowToTask);
}

/** 资产缓存：命中返回本地路径 */
export function getAsset(hash: string): { local_path: string } | undefined {
  return getDb().prepare('SELECT local_path FROM assets WHERE hash = ?').get(hash) as { local_path: string } | undefined;
}

export function putAsset(
  hash: string,
  kind: string,
  localPath: string,
  originalRef: string,
  mimeType: string,
  size: number,
): void {
  getDb().prepare(`
    INSERT OR IGNORE INTO assets (hash, kind, local_path, original_ref, mime_type, size, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(hash, kind, localPath, originalRef, mimeType, size, now());
}

export function log(runId: string | null, platform: string | null, level: string, message: string): void {
  getDb().prepare(`
    INSERT INTO logs (run_id, platform, level, message, created_at) VALUES (?, ?, ?, ?, ?)
  `).run(runId, platform, level, message, now());
}

/** 信任基线：读取已核对的适配器版本 */
export function getTrustBaseline(fingerprint: string): string[] | null {
  const row = getDb().prepare('SELECT adapter_versions FROM trust_baseline WHERE fingerprint = ?')
    .get(fingerprint) as { adapter_versions: string } | undefined;
  return row ? JSON.parse(row.adapter_versions) : null;
}

export function setTrustBaseline(fingerprint: string, adapterVersions: string[], result: string): void {
  getDb().prepare(`
    INSERT INTO trust_baseline (fingerprint, adapter_versions, last_verified_at, result)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(fingerprint) DO UPDATE SET
      adapter_versions = excluded.adapter_versions,
      last_verified_at = excluded.last_verified_at,
      result = excluded.result
  `).run(fingerprint, JSON.stringify(adapterVersions), now(), result);
}

/** 素材 URL 缓存（跨 run 复用）：用 assets 表的 original_ref 存 JSON 映射不可靠，单独建表 */
export function ensureAssetUrlsTable(): void {
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS asset_urls (
      platform TEXT NOT NULL,
      hash TEXT NOT NULL,
      url TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (platform, hash)
    );
  `);
}

/** 图床 URL 缓存有效期：过期后强制重新上传，避免永久使用失效链接（0 表示永不过期） */
const ASSET_TTL_MS = (() => {
  const raw = process.env.MDPUB_ASSET_TTL_MS;
  if (raw === undefined) return 30 * 24 * 60 * 60 * 1000;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : 30 * 24 * 60 * 60 * 1000;
})();

export function getAssetUrl(platform: PlatformId, hash: string): string | null {
  ensureAssetUrlsTable();
  const row = getDb().prepare('SELECT url, created_at FROM asset_urls WHERE platform = ? AND hash = ?')
    .get(platform, hash) as { url: string; created_at: string } | undefined;
  if (!row) return null;
  // 兼容历史行时间格式异常：解析失败视为过期，重新上传
  const age = Date.now() - Date.parse(row.created_at);
  if (ASSET_TTL_MS > 0 && (!Number.isFinite(age) || age > ASSET_TTL_MS)) return null;
  return row.url;
}

export function putAssetUrl(platform: PlatformId, hash: string, url: string): void {
  ensureAssetUrlsTable();
  getDb().prepare(`
    INSERT INTO asset_urls (platform, hash, url, created_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(platform, hash) DO UPDATE SET url = excluded.url, created_at = excluded.created_at
  `).run(platform, hash, url, now());
}

export function closeDb(): void {
  if (db) {
    db.close();
    db = null;
  }
}
