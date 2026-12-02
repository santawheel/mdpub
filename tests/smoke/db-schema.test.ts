import { describe, it, expect, vi, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const { tmp, dbPath, credPath } = vi.hoisted(() => {
  const tmp = `/tmp/mdpub-db-schema-${process.pid}`;
  return {
    tmp,
    dbPath: `${tmp}/.data/mdpub.db`,
    credPath: `${tmp}/credentials.enc.json`,
  };
});

vi.mock('../../src/core/paths.js', () => ({
  PROJECT_ROOT: tmp,
  ARTICLES_DIR: path.join(tmp, 'articles'),
  DATA_DIR: path.join(tmp, '.data'),
  CONFIG_DIR: path.join(tmp, 'config'),
  USER_CONFIG_DIR: tmp,
  DB_PATH: dbPath,
  CREDENTIALS_PATH: credPath,
}));

process.env.MDPUB_CREDENTIAL_STORE = 'file';

let store: typeof import('../../src/store/db.js');

describe('数据模型与 CAS 迁移', () => {
  beforeAll(async () => {
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const old = new DatabaseSync(dbPath);
    old.exec(`
      CREATE TABLE runs (
        id TEXT PRIMARY KEY, article_path TEXT NOT NULL, article_hash TEXT NOT NULL,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL, status TEXT NOT NULL, note TEXT
      );
      CREATE TABLE tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL, platform TEXT NOT NULL,
        status TEXT NOT NULL, draft_id TEXT, post_id TEXT, url TEXT, error TEXT,
        receipt TEXT, adapter_version TEXT, renderer_version TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(run_id, platform)
      );
    `);
    old.prepare('INSERT INTO runs (id, article_path, article_hash, created_at, updated_at, status) VALUES (?, ?, ?, ?, ?, ?)')
      .run('legacy-run', '/tmp/legacy.md', 'lh', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 'planned');
    old.prepare('INSERT INTO tasks (run_id, platform, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run('legacy-run', 'cnblogs', 'planned', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
    old.close();

    store = await import('../../src/store/db.js');
    store.getDb();
  });

  it('旧库缺列时自动补齐默认值', () => {
    const db = new DatabaseSync(dbPath);
    const runCols = (db.prepare('PRAGMA table_info(runs)').all() as { name: string }[]).map((c) => c.name);
    const taskCols = (db.prepare('PRAGMA table_info(tasks)').all() as { name: string }[]).map((c) => c.name);
    const legacyRun = db.prepare('SELECT dry_run, confirmed_at FROM runs WHERE id = ?').get('legacy-run') as { dry_run: number; confirmed_at: string | null };
    const legacyTask = db.prepare('SELECT attempt, superseded, draft_url FROM tasks WHERE run_id = ?').get('legacy-run') as { attempt: number; superseded: number; draft_url: string | null };
    db.close();

    expect(runCols).toContain('dry_run');
    expect(runCols).toContain('confirmed_at');
    expect(taskCols).toContain('attempt');
    expect(taskCols).toContain('superseded');
    expect(taskCols).toContain('draft_url');
    expect(legacyRun.dry_run).toBe(0);
    expect(legacyRun.confirmed_at).toBeNull();
    expect(legacyTask.attempt).toBe(0);
    expect(legacyTask.superseded).toBe(0);
    expect(legacyTask.draft_url).toBeNull();
  });

  it('transitionTask 只在状态匹配时更新，且不回滚终态', () => {
    store.createRun('schema-r1', '/tmp/a.md', 'hash', ['cnblogs'], true);
    expect(store.transitionTask('schema-r1', 'cnblogs', 'planned', 'rendering')).toBe(true);
    expect(store.transitionTask('schema-r1', 'cnblogs', 'planned', 'drafted')).toBe(false);
    expect(store.transitionTask('schema-r1', 'cnblogs', 'rendering', 'rendering')).toBe(false);
    expect(store.getTask('schema-r1', 'cnblogs')?.status).toBe('rendering');
    expect(store.getRun('schema-r1')?.dryRun).toBe(true);

    store.createRun('schema-pub', '/tmp/pub.md', 'ph', ['zhihu'], false);
    store.updateTask('schema-pub', 'zhihu', { status: 'rendering' });
    store.updateTask('schema-pub', 'zhihu', { status: 'drafted' });
    store.updateTask('schema-pub', 'zhihu', { status: 'awaiting_confirm' });
    store.updateTask('schema-pub', 'zhihu', { status: 'publishing' });
    store.updateTask('schema-pub', 'zhihu', { status: 'verifying' });
    store.updateTask('schema-pub', 'zhihu', { status: 'published' });
    expect(store.transitionTask('schema-pub', 'zhihu', 'published', 'planned')).toBe(false);
    expect(store.getTask('schema-pub', 'zhihu')?.status).toBe('published');
  });

  it('getActiveTasksByArticle 按文章路径找出未完结任务', () => {
    store.createRun('schema-r2', '/tmp/active.md', 'h2', ['cnblogs'], false);
    store.updateTask('schema-r2', 'cnblogs', { status: 'rendering' });
    store.updateTask('schema-r2', 'cnblogs', { status: 'drafted' });
    store.updateTask('schema-r2', 'cnblogs', { status: 'awaiting_confirm' });
    store.createRun('schema-r3', '/tmp/done.md', 'h3', ['zhihu'], false);
    store.updateTask('schema-r3', 'zhihu', { status: 'rendering' });
    store.updateTask('schema-r3', 'zhihu', { status: 'drafted' });
    store.updateTask('schema-r3', 'zhihu', { status: 'awaiting_confirm' });
    store.updateTask('schema-r3', 'zhihu', { status: 'publishing' });
    store.updateTask('schema-r3', 'zhihu', { status: 'verifying' });
    store.updateTask('schema-r3', 'zhihu', { status: 'published' });

    const active = store.getActiveTasksByArticle('/tmp/active.md');
    expect(active).toHaveLength(1);
    expect(active[0].runId).toBe('schema-r2');
    expect(store.getActiveTasksByArticle('/tmp/done.md')).toHaveLength(0);
  });

  it('getBlockingTasksByArticle 包含 published、verifying 与 manual-required', () => {
    store.createRun('schema-block-pub', '/tmp/block-pub.md', 'bp', ['zhihu'], false);
    store.updateTask('schema-block-pub', 'zhihu', { status: 'rendering' });
    store.updateTask('schema-block-pub', 'zhihu', { status: 'drafted' });
    store.updateTask('schema-block-pub', 'zhihu', { status: 'awaiting_confirm' });
    store.updateTask('schema-block-pub', 'zhihu', { status: 'publishing' });
    store.updateTask('schema-block-pub', 'zhihu', { status: 'verifying' });
    store.updateTask('schema-block-pub', 'zhihu', { status: 'published' });

    store.createRun('schema-block-verify', '/tmp/block-verify.md', 'bv', ['juejin'], false);
    store.updateTask('schema-block-verify', 'juejin', { status: 'rendering' });
    store.updateTask('schema-block-verify', 'juejin', { status: 'drafted' });
    store.updateTask('schema-block-verify', 'juejin', { status: 'awaiting_confirm' });
    store.updateTask('schema-block-verify', 'juejin', { status: 'publishing' });
    store.updateTask('schema-block-verify', 'juejin', { status: 'verifying' });

    store.createRun('schema-block-manual', '/tmp/block-manual.md', 'bm', ['csdn'], false);
    store.updateTask('schema-block-manual', 'csdn', { status: 'rendering' });
    store.updateTask('schema-block-manual', 'csdn', { status: 'drafted' });
    store.updateTask('schema-block-manual', 'csdn', { status: 'awaiting_confirm' });
    store.updateTask('schema-block-manual', 'csdn', { status: 'publishing' });
    store.updateTask('schema-block-manual', 'csdn', { status: 'manual-required' });

    expect(store.getBlockingTasksByArticle('/tmp/block-pub.md').map((t) => t.status)).toEqual(['published']);
    expect(store.getBlockingTasksByArticle('/tmp/block-verify.md').map((t) => t.status)).toEqual(['verifying']);
    expect(store.getBlockingTasksByArticle('/tmp/block-manual.md').map((t) => t.status)).toEqual(['manual-required']);
    expect(store.getActiveTasksByArticle('/tmp/block-pub.md')).toHaveLength(0);
  });
});
