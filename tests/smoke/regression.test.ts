import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { parseArticle } from '../../src/core/frontmatter.js';
import { collectAssets } from '../../src/assets/collect.js';
import { buildPayload } from '../../src/core/render.js';
import { PLACEHOLDER_PNG } from '../../src/assets/keys.js';
import { confirmRun } from '../../src/core/confirm.js';
import { runPipeline } from '../../src/core/pipeline.js';
import { getTasks } from '../../src/store/db.js';
import { canTransition } from '../../src/core/state.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mdpub-regression-'));
const assetsDir = path.join(tmp, 'assets');
fs.mkdirSync(assetsDir, { recursive: true });
fs.writeFileSync(path.join(assetsDir, 'arch.png'), PLACEHOLDER_PNG);

const richPath = path.join(tmp, 'rich.md');
fs.writeFileSync(richPath, [
  '---',
  'title: 富文本回归测试',
  '---',
  '',
  '## 公式',
  '',
  '行内 $E = mc^2$，块级：',
  '',
  '$$',
  '\\int_0^1 x^2 dx = \\frac{1}{3}',
  '$$',
  '',
  '## 图',
  '',
  '```mermaid',
  'graph TD',
  '  A --> B',
  '```',
  '',
  '![架构图](./assets/arch.png)',
  '',
].join('\n'), 'utf8');

const missingImgPath = path.join(tmp, 'missing.md');
fs.writeFileSync(missingImgPath, '---\ntitle: 图片缺失\n---\n\n![没有](./assets/nope.png)\n', 'utf8');

describe('三轮功能测试回归', () => {
  beforeAll(() => {
    expect(fs.existsSync(richPath)).toBe(true);
  });

  it('R1 公式/Mermaid 按语义去重，不会被占位图内容相同合并', () => {
    const { article } = parseArticle(richPath);
    const manifest = collectAssets(article);
    const kinds = manifest.assets.map((a) => a.kind);
    expect(kinds.filter((k) => k === 'image')).toHaveLength(1);
    expect(kinds.filter((k) => k === 'math')).toHaveLength(2);
    expect(kinds.filter((k) => k === 'mermaid')).toHaveLength(1);
    expect(new Set(manifest.assets.map((a) => a.hash)).size).toBe(manifest.assets.length);
  });

  it('R2 收集阶段不再写入 1×1 占位图，素材保留原始源码供真实渲染', () => {
    const { article } = parseArticle(richPath);
    const manifest = collectAssets(article);
    const rendered = path.join(tmp, '.rendered');
    // 收集阶段不产生占位文件：真实 PNG 只在 prerender 成功时写入
    expect(fs.existsSync(rendered) ? fs.readdirSync(rendered).filter((f) => f.endsWith('.png')) : []).toHaveLength(0);
    for (const a of manifest.assets.filter((x) => x.kind === 'math' || x.kind === 'mermaid')) {
      expect(a.source && a.source.length > 0).toBe(true);
      expect(fs.existsSync(a.localPath)).toBe(false);
    }
  });

  it('R3 Mermaid 与 LaTeX 在 HTML/Markdown 渲染中都被替换为图片 URL', async () => {
    const { article } = parseArticle(richPath);
    const manifest = collectAssets(article);
    const hashMap = new Map(manifest.assets.map((a) => [a.originalRef, a.hash]));
    const urls = Object.fromEntries(
      manifest.assets.map((a) => [a.hash, `https://cdn.test/${a.hash.slice(0, 8)}.png`]),
    );
    const hashes = manifest.assets.map((a) => a.hash);

    const html = await Promise.resolve(buildPayload(
      article, 'cnblogs', { markdown: false, externalLinkOutsideBody: false }, urls, hashMap, hashes,
    ));
    const md = await Promise.resolve(buildPayload(
      article, 'juejin', { markdown: true, externalLinkOutsideBody: false }, urls, hashMap, hashes,
    ));

    for (const body of [html.body, md.body]) {
      expect(body).toContain('https://cdn.test/');
      expect(body).not.toContain('./assets/arch.png');
      expect(body).not.toContain('graph TD');
      expect(body).not.toContain('E = mc^2');
    }
    expect(html.body).toContain('<img');
    expect(md.body).toContain('![公式]');
    expect(md.body).toContain('![Mermaid 图]');
  });

  it('R4 封面推断不会指向不存在的图片，且给出警告', () => {
    const { article, warnings } = parseArticle(missingImgPath);
    expect(article.cover).toBeUndefined();
    expect(warnings.some((w) => w.includes('首图不存在'))).toBe(true);
  });

  it('R5 空平台列表被拒绝，不静默创建空 run', async () => {
    const { article } = parseArticle(richPath);
    await expect(runPipeline(article, { dryRun: true, force: false, platforms: [] }))
      .rejects.toThrow(/未指定平台/);
  });

  it('R6 confirm 缺 runId / 不存在的 run 返回明确错误', async () => {
    expect((await confirmRun('', ['cnblogs'], true)).ok).toBe(false);
    const r = await confirmRun('run_definitely_missing_000', ['cnblogs'], true);
    expect(r.ok).toBe(false);
    expect(r.error).toContain('运行不存在');
  });

  it('R7 confirm 演练不改动 DB 状态，公众号自动跳过', async () => {
    const { article } = parseArticle(richPath);
    const run = await runPipeline(article, { dryRun: true, force: false, platforms: ['cnblogs'] });
    const result = await confirmRun(run.runId, ['cnblogs', 'wechat'], true);

    expect(result.ok).toBe(true);
    expect(result.results.wechat?.status).toBe('skipped');
    expect(result.results.cnblogs?.status).toBe('dryrun');

    const task = getTasks(run.runId).find((t) => t.platform === 'cnblogs');
    expect(task?.status).toBe('awaiting_confirm'); // 演练后状态不变
  }, 15_000);

  it('R8 状态机迁移表基本规则', () => {
    expect(canTransition('planned', 'rendering')).toBe(true);
    expect(canTransition('drafted', 'awaiting_confirm')).toBe(true);
    expect(canTransition('published', 'rendering')).toBe(false);
  });
});
