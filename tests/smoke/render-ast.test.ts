import { describe, it, expect } from 'vitest';
import type { Article } from '../../src/core/types.js';
import { renderMarkdown, buildPayload } from '../../src/core/render.js';
import { assetRef } from '../../src/assets/keys.js';

function article(body: string, cover?: string): Article {
  return {
    sourcePath: '/tmp/articles/render-ast.md',
    title: '渲染测试',
    summary: '摘要',
    tags: [],
    body,
    cover,
    platforms: {},
    rawFrontmatter: {},
  };
}

describe('AST 渲染、外链与封面', () => {
  it('代码块和行内代码里的美元符号不被替换成公式', () => {
    const key = assetRef('math', '1');
    const assetUrls = { [key]: 'https://cdn.example.com/math.png' };
    const assetHashMap = new Map([[key, key]]);
    const markdown = renderMarkdown(
      article('```js\nconst x = "$1";\n```\n\n`inline $1$`\n\n正文 $1$。'),
      assetUrls,
      assetHashMap,
    );

    expect(markdown).toContain('const x = "$1";');
    expect(markdown).toContain('`inline $1$`');
    expect(markdown).toContain('![公式](https://cdn.example.com/math.png)');
  });

  it('公众号外链写入 externalLink，正文不再保留死链', async () => {
    const payload = await buildPayload(
      article('参见[官方文档](https://example.com/docs)。'),
      'wechat',
      { markdown: false, externalLinkOutsideBody: true },
      {},
      new Map(),
      [],
    ) as { body: string; externalLink?: string };

    expect(payload.externalLink).toBe('https://example.com/docs');
    expect(payload.body).not.toContain('href="#"');
    expect(payload.body).not.toContain('https://example.com/docs');
    expect(payload.body).toContain('官方文档');
  });

  it('多外链只移出第一条，强调文字保留为纯文本', async () => {
    const payload = await buildPayload(
      article('参见[**重要文档**](https://example.com/a)与[备用链接](https://example.com/b)。'),
      'wechat',
      { markdown: false, externalLinkOutsideBody: true },
      {},
      new Map(),
      [],
    ) as { body: string; externalLink?: string };

    expect(payload.externalLink).toBe('https://example.com/a');
    expect(payload.body).toContain('重要文档');
    expect(payload.body).toContain('https://example.com/b');
    expect(payload.body).not.toContain('href="#"');
  });

  it('coverPath 从 article.cover 解析为绝对路径', async () => {
    const payload = await buildPayload(
      article('正文', 'assets/cover.png'),
      'wechat',
      { markdown: false, externalLinkOutsideBody: false },
      {},
      new Map(),
      [],
    ) as { coverPath?: string };

    expect(payload.coverPath).toBe('/tmp/articles/assets/cover.png');
  });
});
