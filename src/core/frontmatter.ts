import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { z } from 'zod';
import type { Article, PlatformId, PlatformOverrides, PublishedRef } from './types.js';
import { ALL_PLATFORMS } from './types.js';
import { sha256 } from './hash.js';

const publishedRefSchema = z.object({
  id: z.string(),
  url: z.string().optional(),
  at: z.string(),
  status: z.string().optional(),
});

const frontmatterSchema = z.object({
  title: z.string().min(1, '标题不能为空').max(100, '标题不能超过 100 字'),
  summary: z.string().optional().default(''),
  tags: z.array(z.string()).optional().default([]),
  cover: z.string().optional(),
  author: z.string().optional(),
  platforms: z.record(z.string(), z.record(z.string(), z.unknown())).optional().default({}),
  published: z.record(z.string(), z.unknown()).optional().default({}),
});

export interface ParseResult {
  article: Article;
  warnings: string[];
}

/**
 * 解析 markdown 文件为 Article。
 * 推断规则：摘要缺省则从正文首段截取到 100 字；封面缺省则取第一张本地图片。
 */
export function parseArticle(filePath: string): ParseResult {
  const absPath = path.resolve(filePath);
  if (!fs.existsSync(absPath)) {
    throw new Error(`文章文件不存在：${absPath}`);
  }
  const raw = fs.readFileSync(absPath, 'utf8');
  const { data, content } = matter(raw);

  const parsed = frontmatterSchema.safeParse(data);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`frontmatter 校验失败：${issues}`);
  }

  const warnings: string[] = [];
  const fm = parsed.data;

  // 摘要推断：取正文首个非空段落，去掉 markdown 标记，截到 100 字
  let summary = fm.summary;
  if (!summary) {
    const firstParagraph = content
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line.length > 0 && !line.startsWith('#') && !line.startsWith('```') && !line.startsWith('!['));
    summary = firstParagraph ? stripMarkdown(firstParagraph).slice(0, 100) : '';
    if (summary) warnings.push(`摘要未填写，已从正文首段推断：${summary.slice(0, 40)}…`);
    else warnings.push('摘要为空且无法从正文推断，建议填写 summary');
  }

  // 封面推断：第一张本地图片
  let cover = fm.cover;
  if (!cover) {
    const imgMatch = content.match(/!\[[^\]]*\]\(([^)]+)\)/);
    if (imgMatch && !/^https?:\/\//.test(imgMatch[1])) {
      const absImg = path.resolve(path.dirname(absPath), imgMatch[1]);
      if (fs.existsSync(absImg)) {
        cover = imgMatch[1];
        warnings.push(`封面未填写，已推断为正文第一张图：${cover}`);
      } else {
        warnings.push(`正文首图不存在，封面留空：${imgMatch[1]}`);
      }
    }
  }

  // 平台覆盖项：只保留已知平台
  const platforms: Partial<Record<PlatformId, PlatformOverrides>> = {};
  for (const [key, value] of Object.entries(fm.platforms)) {
    if (ALL_PLATFORMS.includes(key as PlatformId)) {
      platforms[key as PlatformId] = value as PlatformOverrides;
    } else {
      warnings.push(`未知平台配置项已忽略：platforms.${key}`);
    }
  }

  // 已发布回执
  const published: Partial<Record<PlatformId, PublishedRef>> = {};
  for (const [key, value] of Object.entries(fm.published)) {
    if (ALL_PLATFORMS.includes(key as PlatformId)) {
      const result = publishedRefSchema.safeParse(value);
      if (result.success) published[key as PlatformId] = result.data;
    }
  }

  return {
    article: {
      sourcePath: absPath,
      title: fm.title,
      summary,
      tags: fm.tags,
      cover,
      author: fm.author,
      body: content,
      platforms,
      published,
      rawFrontmatter: data as Record<string, unknown>,
    },
    warnings,
  };
}

/** 计算文章稳定的内容哈希（frontmatter 的 published 字段不参与，避免回写后哈希变化） */
export function articleHash(article: Article): string {
  const stable = {
    title: article.title,
    summary: article.summary,
    tags: article.tags,
    cover: article.cover,
    author: article.author,
    body: article.body,
    platforms: article.platforms,
  };
  return sha256(JSON.stringify(stable));
}

/** 模板指纹：frontmatter 结构 + 正文元素集合，用于信任基线 */
export function templateFingerprint(article: Article): string {
  const elementKinds = [
    /```[\s\S]*?```/.test(article.body) ? 'code' : null,
    /\|.*\|/.test(article.body) ? 'table' : null,
    /\$\$[\s\S]*?\$\$|\$[^$]+\$/.test(article.body) ? 'math' : null,
    /```mermaid[\s\S]*?```/.test(article.body) ? 'mermaid' : null,
    /\[[ xX]\]/.test(article.body) ? 'task' : null,
    /\[\^.+\]/.test(article.body) ? 'footnote' : null,
  ].filter(Boolean);
  return sha256(JSON.stringify({
    fmKeys: Object.keys(article.rawFrontmatter).sort(),
    tags: [...article.tags].sort(),
    elements: elementKinds.sort(),
  }));
}

function stripMarkdown(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 把 published 回执写回源 markdown 的 frontmatter */
export function writeBackPublished(article: Article): void {
  const raw = fs.readFileSync(article.sourcePath, 'utf8');
  const { data, content } = matter(raw);
  data.published = article.published ?? {};
  const output = matter.stringify(content, data);
  fs.writeFileSync(article.sourcePath, output, 'utf8');
}
