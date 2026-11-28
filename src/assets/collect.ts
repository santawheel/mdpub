import fs from 'node:fs';
import path from 'node:path';
import mime from 'mime-types';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import { visit } from 'unist-util-visit';
import type { Root, Image, Code } from 'mdast';
import type { Article, Asset, AssetManifest, AssetKind } from '../core/types.js';
import { sha256 } from '../core/hash.js';
import { semanticHash, assetRef, normalizeSource, PLACEHOLDER_PNG } from './keys.js';

/**
 * 从 Markdown AST 提取素材清单：
 * - 本地图片（![...](./assets/x.png)）：按文件字节哈希
 * - Mermaid 代码块 / LaTeX 公式：按「类型 + 源码」语义哈希，避免占位图内容相同被合并
 */
export function collectAssets(article: Article): AssetManifest {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(article.body) as Root;
  const assets: Asset[] = [];
  const seen = new Set<string>();

  const push = (kind: AssetKind, localPath: string, originalRef: string, hashOverride?: string) => {
    if (!fs.existsSync(localPath)) return;
    const buf = fs.readFileSync(localPath);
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
    });
  };

  const renderedDir = path.join(path.dirname(article.sourcePath), '.rendered');
  const ensurePlaceholder = (out: string) => {
    fs.mkdirSync(renderedDir, { recursive: true });
    if (!fs.existsSync(out)) fs.writeFileSync(out, PLACEHOLDER_PNG);
  };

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
    ensurePlaceholder(out);
    push('mermaid', out, assetRef('mermaid', source), hash);
  });

  // 3. LaTeX 公式（块级 $$ 与行内 $）
  const mathRegex = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let m: RegExpExecArray | null;
  while ((m = mathRegex.exec(article.body)) !== null) {
    const latex = normalizeSource(m[1] ?? m[2] ?? '');
    const hash = semanticHash('math', latex);
    const out = path.join(renderedDir, `math-${hash.slice(0, 12)}.png`);
    ensurePlaceholder(out);
    push('math', out, assetRef('math', latex), hash);
  }

  return { assets };
}
