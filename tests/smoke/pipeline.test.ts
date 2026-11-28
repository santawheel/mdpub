import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseArticle, articleHash, templateFingerprint } from '../../src/core/frontmatter.js';
import { collectAssets } from '../../src/assets/collect.js';
import { runPipeline } from '../../src/core/pipeline.js';
import { getAdapter, implementedPlatforms } from '../../src/adapters/index.js';
import { getRun, getTasks } from '../../src/store/db.js';

const demoPath = path.resolve(process.cwd(), 'articles/demo.md');

describe('mdpub 主干冒烟', () => {
  beforeAll(() => {
    expect(fs.existsSync(demoPath)).toBe(true);
  });

  it('解析 frontmatter 并推断摘要', () => {
    const { article, warnings } = parseArticle(demoPath);
    expect(article.title).toBe('用 Markdown 打通五个发布平台');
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

  it('博客园适配器实现完整接口', () => {
    const adapter = getAdapter('cnblogs');
    expect(adapter).not.toBeNull();
    expect(implementedPlatforms()).toContain('cnblogs');
    expect(adapter!.capabilities.markdown).toBe(false);
    expect(typeof adapter!.validate).toBe('function');
    expect(typeof adapter!.createDraft).toBe('function');
  });

  it('dry-run 端到端：解析 → 渲染 → 草稿 → 落库', async () => {
    const { article } = parseArticle(demoPath);
    const result = await runPipeline(article, {
      dryRun: true,
      force: false,
      platforms: ['cnblogs'],
    });

    expect(result.runId).toMatch(/^run_\d{6}_\d{6}_[a-f0-9]{8}$/);
    expect(result.results.cnblogs?.status).toBe('awaiting_confirm');

    const run = getRun(result.runId);
    expect(run?.status).toBe('awaiting_confirm');
    expect(run?.articlePath).toBe(demoPath);

    const tasks = getTasks(result.runId);
    expect(tasks).toHaveLength(1);
    expect(tasks[0].platform).toBe('cnblogs');
    expect(tasks[0].draftId).toContain('dryrun-cnblogs');

    // manifest 快照
    expect(result.manifest.payloads.cnblogs?.body).toContain('<h2>');
    expect(result.manifest.adapterVersions.cnblogs).toBe('1.0.0');
  });
});
