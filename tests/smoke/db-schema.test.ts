import { describe, it, expect, vi } from 'vitest';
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
  it('旧库缺列时自动补齐默认值', async () => {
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
    old.close();

    store = await import('../../src/store/db.js');
    store.getDb();
    const db = new DatabaseSync(dbPath);
    const runCols = (db.prepare('PRAGMA table_info(runs)').all() as { name: string }[]).map((c) => c.name);
    const taskCols = (db.prepare('PRAGMA table_info(tasks)').all() as { name: string }[]).map((c) => c.name);
    db.close();

    expect(runCols).toContain('dry_run');
    expect(runCols).toContain('confirmed_at');
    expect(taskCols).toContain('attempt');
    expect(taskCols).toContain('superseded');
    expect(taskCols).toContain('draft_url');
  });

  it('transitionTask 只在状态匹配时更新', () => {
    store.createRun('schema-r1', '/tmp/a.md', 'hash', ['cnblogs'], true);
    expect(store.transitionTask('schema-r1', 'cnblogs', 'planned', 'rendering')).toBe(true);
    expect(store.transitionTask('schema-r1', 'cnblogs', 'planned', 'drafted')).toBe(false);
    expect(store.getTask('schema-r1', 'cnblogs')?.status).toBe('rendering');
    expect(store.getRun('schema-r1')?.dryRun).toBe(true);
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
});
