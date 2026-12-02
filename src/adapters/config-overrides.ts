/**
 * 选择器外置覆盖：平台改版后只需改 config/adapters.json，不必改代码重新发版。
 * 未配置或格式错误时静默使用内置默认值，并在 stderr 给出提示。
 */
import fs from 'node:fs';
import path from 'node:path';
import { PROJECT_ROOT } from '../core/paths.js';
import type { PlatformId } from '../core/types.js';
import type { BrowserAdapterConfig } from './browser-base.js';

type Override = Partial<Omit<BrowserAdapterConfig, 'savedUrlPattern' | 'publishedUrlPattern' | 'draftUrlPattern' | 'uploadUrlPattern'>> & {
  /** 用字符串声明，加载时转成 RegExp */
  savedUrlPattern?: string;
  publishedUrlPattern?: string;
  draftUrlPattern?: string;
  uploadUrlPattern?: string;
};

export function adapterConfigPath(): string {
  return path.join(PROJECT_ROOT, 'config', 'adapters.json');
}

export function applyConfigOverrides(cfg: BrowserAdapterConfig): BrowserAdapterConfig {
  const file = adapterConfigPath();
  if (!fs.existsSync(file)) return cfg;
  try {
    const all = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<Record<PlatformId, Override>>;
    const override = all[cfg.platform];
    if (!override) return cfg;
    const { savedUrlPattern, publishedUrlPattern, draftUrlPattern, uploadUrlPattern, ...rest } = override;
    return {
      ...cfg,
      ...rest,
      ...(savedUrlPattern ? { savedUrlPattern: new RegExp(savedUrlPattern) } : {}),
      ...(publishedUrlPattern ? { publishedUrlPattern: new RegExp(publishedUrlPattern) } : {}),
      ...(draftUrlPattern ? { draftUrlPattern: new RegExp(draftUrlPattern) } : {}),
      ...(uploadUrlPattern ? { uploadUrlPattern: new RegExp(uploadUrlPattern) } : {}),
    };
  } catch (e) {
    console.warn(`[mdpub] ${path.basename(file)} 解析失败，使用内置选择器：${(e as Error).message}`);
    return cfg;
  }
}
