import fs from 'node:fs';
import path from 'node:path';
import type { Asset, PlatformId } from '../core/types.js';
import { getAssetUrl, putAssetUrl } from '../store/db.js';
import { renderMathPng, renderMermaidPng } from './diagram.js';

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
 * 真实预渲染 LaTeX 公式为 PNG（KaTeX + 本机 Chrome）。
 * 失败返回 ok:false，由 pipeline 决定是否拒绝发布——绝不静默使用占位图。
 */
export async function prerenderMath(asset: Asset): Promise<{ ok: boolean; message: string }> {
  try {
    const png = await renderMathPng(asset.source ?? '');
    fs.mkdirSync(path.dirname(asset.localPath), { recursive: true });
    fs.writeFileSync(asset.localPath, png);
    return { ok: true, message: `公式真实渲染完成：${path.basename(asset.localPath)}（${png.length} 字节）` };
  } catch (e) {
    return { ok: false, message: `公式真实渲染失败（${asset.source?.slice(0, 60) ?? '?'}）：${(e as Error).message}` };
  }
}

/** 真实预渲染 Mermaid 为 PNG；失败不返回 ok:true */
export async function prerenderMermaid(asset: Asset): Promise<{ ok: boolean; message: string }> {
  try {
    const png = await renderMermaidPng(asset.source ?? '');
    fs.mkdirSync(path.dirname(asset.localPath), { recursive: true });
    fs.writeFileSync(asset.localPath, png);
    return { ok: true, message: `Mermaid 真实渲染完成：${path.basename(asset.localPath)}（${png.length} 字节）` };
  } catch (e) {
    return { ok: false, message: `Mermaid 真实渲染失败：${(e as Error).message}` };
  }
}

/** dry-run 用本地文件生成 data URI，保证预览能看到真实图且不发网络请求 */
export function findOversizedAssets(assets: Asset[]): Asset[] {
  return assets.filter((asset) => {
    try {
      return fs.statSync(asset.localPath).size > 2 * 1024 * 1024;
    } catch {
      return true;
    }
  });
}

export function localAssetUrls(assets: Asset[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const asset of assets) {
    if (!fs.existsSync(asset.localPath)) continue;
    const buf = fs.readFileSync(asset.localPath);
    if (buf.length > 2 * 1024 * 1024) continue; // 超大图不内联，避免 manifest 爆炸
    result[asset.hash] = `data:${asset.mimeType};base64,${buf.toString('base64')}`;
  }
  return result;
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
