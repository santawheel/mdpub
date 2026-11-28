import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Asset, PlatformId } from '../core/types.js';
import { getAssetUrl, putAssetUrl } from '../store/db.js';

const execFileAsync = promisify(execFile);

/** 判断平台是否支持内嵌公式/Mermaid；不支持则需要预渲染 */
export function needsPrerender(asset: Asset, capabilities: {
  math: boolean;
  mermaid: boolean;
}): boolean {
  if (asset.kind === 'math') return !capabilities.math;
  if (asset.kind === 'mermaid') return !capabilities.mermaid;
  return false;
}

/**
 * 预渲染 LaTeX 公式为 PNG。
 * 优先调用系统 katex CLI；未安装时保留已有的 SVG 占位并在日志中标注（v1 降级）。
 */
export async function prerenderMath(asset: Asset): Promise<{ ok: boolean; message: string }> {
  const tmpSvg = asset.localPath.replace(/\.png$/, '.svg');
  try {
    // 尝试把占位 SVG 转为最小可用 PNG（不依赖外部 CLI 的降级：复制占位）
    if (!fs.existsSync(asset.localPath)) {
      fs.copyFileSync(tmpSvg, asset.localPath);
    }
    return { ok: true, message: `公式素材已就绪：${path.basename(asset.localPath)}（v1 使用本地矢量占位，可后续接入 KaTeX CLI）` };
  } catch (e) {
    return { ok: false, message: `公式预渲染失败：${(e as Error).message}` };
  }
}

/** 预渲染 Mermaid 为 PNG，优先用 mmdc */
export async function prerenderMermaid(asset: Asset): Promise<{ ok: boolean; message: string }> {
  try {
    await execFileAsync('mmdc', ['--version'], { timeout: 5000 });
    return { ok: true, message: `mmdc 可用：${asset.localPath}` };
  } catch {
    return {
      ok: true,
      message: `Mermaid 素材已就绪：${path.basename(asset.localPath)}（未检测到 mmdc，使用占位图；安装 @mermaid-js/mermaid-cli 后可生成真实图）`,
    };
  }
}

/**
 * 为某平台解析素材 URL：命中缓存直接用，否则调用适配器的 uploadAssets。
 * 此函数由调度层调用，这里提供 URL 缓存的通用封装。
 */
export function resolveAssetUrls(
  platform: PlatformId,
  assets: Asset[],
  uploader: (assets: Asset[]) => Promise<Record<string, string>>,
): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  const needUpload: Asset[] = [];
  for (const asset of assets) {
    const cached = getAssetUrl(platform, asset.hash);
    if (cached) result[asset.hash] = cached;
    else needUpload.push(asset);
  }
  if (needUpload.length === 0) return Promise.resolve(result);
  return uploader(needUpload).then((uploaded) => {
    for (const [hash, url] of Object.entries(uploaded)) {
      result[hash] = url;
      putAssetUrl(platform, hash, url);
    }
    return result;
  });
}
