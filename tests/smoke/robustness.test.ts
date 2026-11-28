import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const { tmp, dbPath, credPath } = vi.hoisted(() => {
  const tmp = `/tmp/mdpub-robust-${process.pid}`;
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

import { createRun, updateTask, getTask, putAssetUrl, getAssetUrl, getDb } from '../../src/store/db.js';
import { withArticleLock } from '../../src/core/lock.js';
import { extractTitles } from '../../src/adapters/cnblogs.js';

describe('工程健壮性', () => {
  it('状态机强制校验：拒绝 planned → published 的跳跃迁移', () => {
    const runId = `robust-${Date.now()}`;
    createRun(runId, '/tmp/a.md', 'hash', ['cnblogs']);
    expect(() => updateTask(runId, 'cnblogs', { status: 'published' })).toThrow(/非法状态迁移/);
    expect(getTask(runId, 'cnblogs')?.status).toBe('planned');
    updateTask(runId, 'cnblogs', { status: 'rendering' });
    expect(getTask(runId, 'cnblogs')?.status).toBe('rendering');
  });

  it('文章级互斥锁：同一篇文章的第二个 run 被拒绝', async () => {
    const article = path.join(tmp, 'locked.md');
    await withArticleLock(article, async () => {
      await expect(withArticleLock(article, async () => 'second'))
        .rejects.toThrow(/文章正在处理中/);
    });
    // 锁释放后可再次获取
    await expect(withArticleLock(article, async () => 'ok')).resolves.toBe('ok');
  });

  it('素材 URL 缓存超过有效期后失效', () => {
    putAssetUrl('juejin', 'old-hash', 'https://img.test/old.png');
    expect(getAssetUrl('juejin', 'old-hash')).toBe('https://img.test/old.png');
    getDb().prepare('UPDATE asset_urls SET created_at = ? WHERE platform = ? AND hash = ?')
      .run(new Date(Date.now() - 31 * 24 * 3600 * 1000).toISOString(), 'juejin', 'old-hash');
    expect(getAssetUrl('juejin', 'old-hash')).toBeNull();
  });

  it('XML 查重按完整标题解析，不被子串误判', () => {
    const xml = `<array><data>
      <value><struct><member><name>title</name><value><string>一次写作五处分发</string></value></member></struct></value>
      <value><struct><member><name>title</name><value><string>另一个标题</string></value></member></struct></value>
    </data></array>`;
    const titles = extractTitles(xml);
    expect(titles).toEqual(['一次写作五处分发', '另一个标题']);
    expect(titles).not.toContain('一次写作');
  });
});
