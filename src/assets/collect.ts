import fs from 'node:fs';
import path from 'node:path';
import mime from 'mime-types';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import { visit } from 'unist-util-visit';
import type { Root, Image, Code, Text } from 'mdast';
import type { Article, Asset, AssetManifest, AssetKind } from '../core/types.js';
import { sha256 } from '../core/hash.js';
import { semanticHash, assetRef, normalizeSource, MATH_RE_SOURCE } from './keys.js';

/**
 * 从 Markdown AST 提取素材清单：
 * - 本地图片（![...](./assets/x.png)）：按文件字节哈希
 * - Mermaid 代码块 / LaTeX 公式：按「类型 + 源码」语义哈希，避免占位图内容相同被合并
 */
export function collectAssets(article: Article): AssetManifest {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(article.body) as Root;
  const assets: Asset[] = [];
  const seen = new Set<string>();

  const push = (
    kind: AssetKind,
    localPath: string,
    originalRef: string,
    hashOverride?: string,
    source?: string,
    virtual = false,
  ) => {
    // math/mermaid 的 PNG 由真实渲染阶段生成，收集时文件尚不存在，不能因此丢弃
    if (!virtual && !fs.existsSync(localPath)) return;
    const buf = virtual ? Buffer.alloc(0) : fs.readFileSync(localPath);
    const hash = hashOverride ?? sha256(buf);
    if (seen.has(hash)) return;
    seen.add(hash);
    assets.push({
      hash,
      kind,
      localPath,
      originalRef,
      mimeType: mime.lookup(localPath) || 'application/octet-stream',
      size: buf.length,
      ...(source !== undefined ? { source } : {}),
    });
  };

  const renderedDir = path.join(path.dirname(article.sourcePath), '.rendered');

  // 1. 图片节点
  visit(tree, 'image', (node: Image) => {
    if (/^https?:\/\//.test(node.url)) return; // 外链保留
    const abs = path.resolve(path.dirname(article.sourcePath), node.url);
    push('image', abs, node.url);
  });

  // 2. Mermaid 代码块
  visit(tree, 'code', (node: Code) => {
    if (node.lang?.toLowerCase() !== 'mermaid') return;
    const source = normalizeSource(node.value);
    const hash = semanticHash('mermaid', source);
    const out = path.join(renderedDir, `mermaid-${hash.slice(0, 12)}.png`);
    push('mermaid', out, assetRef('mermaid', source), hash, source, true);
  });

  // 3. LaTeX 公式：只识别 AST 文本节点，代码块与行内代码不参与
  const mathRegex = new RegExp(MATH_RE_SOURCE, 'g');
  visit(tree, 'text', (node: Text) => {
    if (!node.value.includes('$')) return;
    let m: RegExpExecArray | null;
    mathRegex.lastIndex = 0;
    while ((m = mathRegex.exec(node.value)) !== null) {
      const latex = normalizeSource(m[1] ?? m[2] ?? '');
      const hash = semanticHash('math', latex);
      const out = path.join(renderedDir, `math-${hash.slice(0, 12)}.png`);
      push('math', out, assetRef('math', latex), hash, latex, true);
    }
  });

  return { assets };
}
