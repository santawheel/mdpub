import { sha256 } from '../core/hash.js';

/**
 * 素材语义键：公式与 Mermaid 的产物是占位图，内容字节完全相同，
 * 不能按产物字节做哈希，否则不同公式/图会被去重合并成同一项。
 * 这里统一按「类型 + 源码」计算，collect 与 render 必须共用此函数。
 */
export function semanticHash(kind: 'math' | 'mermaid', source: string): string {
  return sha256(`${kind}:${source}`);
}

/** 素材在 Markdown 中的逻辑引用键（collect 登记 / render 查找共用） */
export function assetRef(kind: 'math' | 'mermaid', source: string): string {
  return `${kind}:${semanticHash(kind, source).slice(0, 12)}`;
}

/** 公式识别规则：collect 与 render 必须共用，避免幽灵素材 */
export const MATH_RE_SOURCE = String.raw`\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$`;

/** 归一化源码：collect 与 render 必须一致，避免 trim 差异导致查表 miss */
export function normalizeSource(source: string): string {
  return source.trim();
}

/** 1x1 透明 PNG：占位图必须是真正的 PNG 字节，不能是 .png 名 + SVG 文本 */
export const PLACEHOLDER_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
