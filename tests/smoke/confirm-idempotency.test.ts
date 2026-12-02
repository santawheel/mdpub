import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const harness = vi.hoisted(() => ({
  publishCalls: 0,
  publishRefs: [] as unknown[],
  mode: 'published' as 'published' | 'throw',
}));

const { tmp, dbPath, credPath, articlePath } = vi.hoisted(() => {
  const tmp = `/tmp/mdpub-confirm-idem-${process.pid}`;
  return {
    tmp,
    dbPath: `${tmp}/.data/mdpub.db`,
    credPath: `${tmp}/credentials.enc.json`,
    articlePath: `${tmp}/articles/confirm.md`,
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

vi.mock('../../src/adapters/index.js', () => ({
  getAdapter: () => ({
    id: 'cnblogs',
    name: '博客园',
    implemented: true,
    capabilities: { markdown: true },
    validate: () => ({ errors: [], warnings: [] }),
    createDraft: async () => ({ id: 'draft-1', platform: 'cnblogs', dryRun: false }),
    publish: async (ref: unknown) => {
      harness.publishCalls++;
      harness.publishRefs.push(ref);
      if (harness.mode === 'throw') throw new Error('平台拒绝发表');
      return { id: 'post-1', platform: 'cnblogs', dryRun: false, status: 'published' as const };
    },
    verify: async () => ({ ok: true, message: '已发表', url: 'https://example.com/post/1' }),
  }),
}));

process.env.MDPUB_CREDENTIAL_STORE = 'file';

import { confirmRun } from '../../src/core/confirm.js';
import { withArticleLock } from '../../src/core/lock.js';
import { createRun, getTask, updateTask } from '../../src/store/db.js';

function seedRun(id: string, dryRun: boolean): void {
  createRun(id, articlePath, 'hash', ['cnblogs'], dryRun);
  updateTask(id, 'cnblogs', { status: 'rendering' });
  updateTask(id, 'cnblogs', { status: 'drafted' });
  updateTask(id, 'cnblogs', { status: 'awaiting_confirm' });
  updateTask(id, 'cnblogs', { draftId: 'draft-1' });
}

describe('confirmRun 幂等与结果诚实', () => {
  beforeAll(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(articlePath), { recursive: true });
    fs.writeFileSync(articlePath, '---\ntitle: Confirm 测试\n---\n\n正文。\n', 'utf8');
  });

  afterEach(() => {
    harness.publishCalls = 0;
    harness.publishRefs.length = 0;
    harness.mode = 'published';
  });

  it('拒绝演练 run 的真实确认', async () => {
    seedRun('confirm-dry', true);
    const result = await confirmRun('confirm-dry', ['cnblogs'], false);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('演练');
    expect(harness.publishCalls).toBe(0);
  });

  it('重复确认只调用一次 adapter.publish', async () => {
    seedRun('confirm-once', false);
    const first = await confirmRun('confirm-once', ['cnblogs'], false);
    const second = await confirmRun('confirm-once', ['cnblogs'], false);

    expect(first.results.cnblogs?.status).toBe('published');
    expect(second.results.cnblogs?.status).toBe('published');
    expect(harness.publishCalls).toBe(1);
    expect(second.summary.published).toBe(1);
  });

  it('把持久化草稿 URL 传给 adapter.publish 与 verify', async () => {
    seedRun('confirm-url', false);
    updateTask('confirm-url', 'cnblogs', { draftUrl: 'https://example.com/drafts/42' });
    await confirmRun('confirm-url', ['cnblogs'], false);

    expect(harness.publishRefs[0]).toMatchObject({
      id: 'draft-1', platform: 'cnblogs', url: 'https://example.com/drafts/42',
    });
  });

  it('全部失败时 allSucceeded 为 false', async () => {
    harness.mode = 'throw';
    seedRun('confirm-fail', false);
    const result = await confirmRun('confirm-fail', ['cnblogs'], false);
    expect(result.summary.failed).toBe(1);
    expect(result.allSucceeded).toBe(false);
    expect(getTask('confirm-fail', 'cnblogs')?.status).toBe('failed');
  });

  it('长任务期间心跳刷新锁时间戳', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    let release: () => void = () => {};
    const running = withArticleLock('/tmp/heartbeat.md', () => new Promise<void>((resolve) => {
      release = resolve;
    }));
    await Promise.resolve();
    vi.setSystemTime(new Date('2026-01-01T00:01:00.000Z'));
    vi.advanceTimersByTime(60_000);
    const lockDir = path.join(tmp, '.data', 'locks');
    const file = fs.readdirSync(lockDir).find((name) => name.endsWith('.lock'));
    const content = file ? fs.readFileSync(path.join(lockDir, file), 'utf8') : '';
    release();
    await running;
    vi.useRealTimers();
    expect(content).toContain('2026-01-01T00:02:00.000Z');
  });
});
