import { describe, it, expect, vi, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const { tmp, dbPath, credPath, demoPath } = vi.hoisted(() => {
  const tmp = `/tmp/mdpub-pipeline-smoke-${process.pid}`;
  return {
    tmp,
    dbPath: `${tmp}/.data/mdpub.db`,
    credPath: `${tmp}/credentials.enc.json`,
    demoPath: `${tmp}/articles/demo.md`,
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

import { parseArticle, articleHash, templateFingerprint } from '../../src/core/frontmatter.js';
import { runPipeline } from '../../src/core/pipeline.js';
import { getAdapter, implementedPlatforms } from '../../src/adapters/index.js';
import { getRun, getTasks } from '../../src/store/db.js';

describe('mdpub 主干冒烟', () => {
  beforeAll(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(demoPath), { recursive: true });
    fs.copyFileSync(path.resolve(process.cwd(), 'articles/demo.md'), demoPath);
  });

  it('解析 frontmatter 并推断摘要', () => {
    const { article, warnings } = parseArticle(demoPath);
    expect(article.title).toBe('用 Markdown 打通四个发布平台');
    expect(article.tags).toEqual(['Python', '自动化', 'Markdown']);
    expect(article.summary.length).toBeGreaterThan(0);
    expect(warnings.some((w) => w.includes('摘要未填写'))).toBe(true);
  });

  it('生成稳定的文章哈希与模板指纹', () => {
    const { article } = parseArticle(demoPath);
    expect(articleHash(article)).toMatch(/^[a-f0-9]{64}$/);
    expect(articleHash(article)).toBe(articleHash(parseArticle(demoPath).article));
    expect(templateFingerprint(article)).toMatch(/^[a-f0-9]{64}$/);
  });

  it('浏览器适配器实现完整接口', () => {
    const adapter = getAdapter('juejin');
    expect(adapter).not.toBeNull();
    expect(implementedPlatforms()).toContain('juejin');
    expect(adapter!.capabilities.markdown).toBe(true);
    expect(typeof adapter!.validate).toBe('function');
    expect(typeof adapter!.createDraft).toBe('function');
  });

  it('dry-run 端到端：解析 → 渲染 → 草稿 → 落库', async () => {
    const { article } = parseArticle(demoPath);
    const result = await runPipeline(article, {
      dryRun: true,
      force: true,
      platforms: ['juejin'],
    });

    expect(result.runId).toMatch(/^run_\d{6}_\d{6}_[a-f0-9]{8}$/);
    expect(result.results.juejin?.status).toBe('awaiting_confirm');

    const run = getRun(result.runId);
    expect(run?.status).toBe('awaiting_confirm');
    expect(run?.articlePath).toBe(demoPath);

    const tasks = getTasks(result.runId);
    expect(tasks).toHaveLength(1);
    expect(tasks[0].platform).toBe('juejin');
    expect(tasks[0].draftId).toContain('dryrun-juejin');

    // 掘金是原生 Markdown 平台，载荷正文保留 Markdown 原文
    expect(result.manifest.payloads.juejin?.body).toContain('## ');
    expect(result.manifest.adapterVersions.juejin).toBe('1.0.0');
  });
});
