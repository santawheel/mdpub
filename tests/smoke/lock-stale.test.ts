import { describe, it, expect, vi } from 'vitest';

const { tmp } = vi.hoisted(() => {
  const tmp = `/tmp/mdpub-lock-stale-${process.pid}`;
  return { tmp };
});

vi.mock('../../src/core/paths.js', () => ({
  PROJECT_ROOT: tmp,
  ARTICLES_DIR: `${tmp}/articles`,
  DATA_DIR: `${tmp}/.data`,
  CONFIG_DIR: `${tmp}/config`,
  USER_CONFIG_DIR: tmp,
}));

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { withArticleLock } from '../../src/core/lock.js';

describe('文章锁恢复', () => {
  it('锁文件进程已退出时立即视为陈旧并可获取', async () => {
    const articlePath = '/tmp/mdpub-dead-owner.md';
    const key = crypto.createHash('sha256').update(path.resolve(articlePath)).digest('hex').slice(0, 24);
    const lockDir = path.join(tmp, '.data', 'locks');
    fs.mkdirSync(lockDir, { recursive: true });
    fs.writeFileSync(
      path.join(lockDir, `${key}.lock`),
      `pid=99999999 at=${new Date().toISOString()}`,
      'utf8',
    );

    let ran = false;
    await withArticleLock(articlePath, async () => { ran = true; });
    expect(ran).toBe(true);
  });
});
