import path from 'node:path';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkStringify from 'remark-stringify';
import remarkRehype from 'remark-rehype';
import rehypeRaw from 'rehype-raw';
import rehypeStringify from 'rehype-stringify';
import { visit } from 'unist-util-visit';
import type { Root, Image, Link, Code, Text } from 'mdast';
import type { Article, PlatformId, RenderedPayload, PlatformOverrides } from './types.js';
import { assetRef, normalizeSource, MATH_RE_SOURCE } from '../assets/keys.js';

export const RENDERER_VERSION = '1.1.0';

/** 合并通用元数据与平台覆盖项 */
export function mergeOverrides(article: Article, platform: PlatformId): PlatformOverrides {
  const base: PlatformOverrides = {
    category: undefined,
    tags: article.tags,
    author: article.author,
    cover: article.cover,
  };
  const override = article.platforms[platform] ?? {};
  return { ...base, ...override };
}

const MATH_RE = new RegExp(MATH_RE_SOURCE);

function nodeText(node: unknown): string {
  if (Array.isArray(node)) return node.map(nodeText).join('');
  const value = node as { value?: string; children?: unknown[] };
  if (typeof value.value === 'string') return value.value;
  return (value.children ?? []).map(nodeText).join('');
}

/**
 * 渲染为 HTML（知乎/公众号等富文本平台）。
 * - 本地图片替换为平台图床 URL
 * - Mermaid 代码块替换为预渲染 PNG
 * - LaTeX 公式替换为预渲染 PNG（AST 层，避免 HTML 转义导致键不匹配）
 * - 脚注由 remark-gfm 生成文末参考资料区
 * - 公众号外链移到「阅读原文」，正文保留文字
 */
export async function renderHtml(
  article: Article,
  assetUrls: Record<string, string>,
  assetHashMap: Map<string, string>,
  moveLinksOutside: boolean,
  externalLinksOut?: string[],
): Promise<string> {
  const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(() => (tree: Root) => {
      visit(tree, 'image', (node: Image) => {
        if (/^https?:\/\//.test(node.url)) return;
        const hash = assetHashMap.get(node.url);
        if (hash && assetUrls[hash]) node.url = assetUrls[hash];
      });

      if (moveLinksOutside && externalLinksOut) {
        visit(tree, 'link', (node: Link, index, parent) => {
          if (index === undefined || !parent || externalLinksOut.length > 0) return;
          externalLinksOut.push(node.url);
          (parent.children as unknown as Array<{ type: string; value?: string }>)[index] = {
            type: 'text', value: nodeText(node.children),
          };
        });
      }

      visit(tree, 'code', (node: Code) => {
        if (node.lang?.toLowerCase() !== 'mermaid') return;
        const hash = assetHashMap.get(assetRef('mermaid', normalizeSource(node.value)));
        if (hash && assetUrls[hash]) {
          const img: Image = { type: 'image', url: assetUrls[hash], alt: 'Mermaid 图' };
          Object.assign(node, img, { type: 'image' });
        }
      });

      // LaTeX：把 text 节点中的公式拆成 text + image 序列
      visit(tree, 'text', (node: Text, index, parent) => {
        if (!parent || index === undefined || !node.value.includes('$')) return;
        const value = node.value;
        const parts: Array<Text | Image> = [];
        const re = new RegExp(MATH_RE.source, 'g');
        let last = 0;
        let m: RegExpExecArray | null;
        while ((m = re.exec(value)) !== null) {
          if (m.index > last) parts.push({ type: 'text', value: value.slice(last, m.index) } as Text);
          const latex = normalizeSource(m[1] ?? m[2] ?? '');
          const hash = assetHashMap.get(assetRef('math', latex));
          if (hash && assetUrls[hash]) {
            parts.push({ type: 'image', url: assetUrls[hash], alt: '公式' } as Image);
          } else {
            parts.push({ type: 'text', value: m[0] } as Text);
          }
          last = re.lastIndex;
        }
        if (parts.length === 0) return;
        if (last < value.length) parts.push({ type: 'text', value: value.slice(last) } as Text);
        const siblings = parent.children as unknown as Array<Text | Image>;
        siblings.splice(index, 1, ...parts);
        return index + parts.length;
      });
    })
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(rehypeStringify, { allowDangerousHtml: true });

  const file = await processor.process(article.body);
  return String(file);
}

/**
 * 轻量正文预览渲染（无素材替换、无平台特化处理）。
 * 输出仅用于 Web 预览：前端放入 sandbox iframe（不授予脚本权限）展示，原始 HTML 不会执行脚本。
 */
export async function renderPreviewHtml(body: string): Promise<string> {
  const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(rehypeStringify, { allowDangerousHtml: true });
  const file = await processor.process(body);
  return String(file);
}

/** 渲染为原生 Markdown（掘金/CSDN），在 AST 层替换素材 URL，代码块不参与公式替换 */
export function renderMarkdown(
  article: Article,
  assetUrls: Record<string, string>,
  assetHashMap: Map<string, string>,
): string {
  const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(() => (tree: Root) => {
      visit(tree, 'image', (node: Image) => {
        if (/^https?:\/\//.test(node.url)) return;
        const hash = assetHashMap.get(node.url);
        if (hash && assetUrls[hash]) node.url = assetUrls[hash];
      });

      visit(tree, 'code', (node: Code) => {
        if (node.lang?.toLowerCase() !== 'mermaid') return;
        const hash = assetHashMap.get(assetRef('mermaid', normalizeSource(node.value)));
        if (hash && assetUrls[hash]) {
          const img: Image = { type: 'image', url: assetUrls[hash], alt: 'Mermaid 图' };
          Object.assign(node, img, { type: 'image' });
        }
      });

      visit(tree, 'text', (node: Text, index, parent) => {
        if (!parent || index === undefined || !node.value.includes('$')) return;
        const value = node.value;
        const parts: Array<Text | Image> = [];
        const re = new RegExp(MATH_RE.source, 'g');
        let last = 0;
        let m: RegExpExecArray | null;
        while ((m = re.exec(value)) !== null) {
          if (m.index > last) parts.push({ type: 'text', value: value.slice(last, m.index) } as Text);
          const latex = normalizeSource(m[1] ?? m[2] ?? '');
          const hash = assetHashMap.get(assetRef('math', latex));
          if (hash && assetUrls[hash]) {
            parts.push({ type: 'image', url: assetUrls[hash], alt: '公式' } as Image);
          } else {
            parts.push({ type: 'text', value: m[0] } as Text);
          }
          last = re.lastIndex;
        }
        if (parts.length === 0) return;
        if (last < value.length) parts.push({ type: 'text', value: value.slice(last) } as Text);
        (parent.children as unknown as Array<Text | Image>).splice(index, 1, ...parts);
        return index + parts.length;
      });
    })
    .use(remarkStringify);

  return String(processor.processSync(article.body));
}

/** 构造渲染载荷 */
export function buildPayload(
  article: Article,
  platform: PlatformId,
  capabilities: { markdown: boolean; externalLinkOutsideBody: boolean },
  assetUrls: Record<string, string>,
  assetHashMap: Map<string, string>,
  assetHashes: string[],
): Promise<RenderedPayload> | RenderedPayload {
  const overrides = mergeOverrides(article, platform);
  const title = typeof overrides.title === 'string' ? overrides.title : article.title;
  const summary = typeof overrides.summary === 'string' ? overrides.summary : article.summary;
  const tags = Array.isArray(overrides.tags) ? overrides.tags as string[] : article.tags;

  const coverPath = typeof overrides.cover === 'string' && overrides.cover
    ? path.resolve(path.dirname(article.sourcePath), overrides.cover)
    : undefined;
  const common = {
    platform,
    title,
    summary,
    tags,
    overrides,
    assetHashes,
    rendererVersion: RENDERER_VERSION,
    coverPath,
  };

  if (capabilities.markdown) {
    return { ...common, body: renderMarkdown(article, assetUrls, assetHashMap) };
  }

  const externalLinks: string[] = [];
  return renderHtml(
    article,
    assetUrls,
    assetHashMap,
    capabilities.externalLinkOutsideBody,
    externalLinks,
  ).then((body) => ({
    ...common,
    body,
    ...(externalLinks.length > 0 ? { externalLink: externalLinks[0] } : {}),
  }));
}
