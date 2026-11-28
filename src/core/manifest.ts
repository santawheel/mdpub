import fs from 'node:fs';
import path from 'node:path';
import type { PublishManifest } from './types.js';
import { DATA_DIR } from './paths.js';

function manifestDir(runId: string): string {
  return path.join(DATA_DIR, 'manifests', runId);
}

export function saveManifest(manifest: PublishManifest): string {
  const dir = manifestDir(manifest.runId);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'publish.manifest.json');
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2), 'utf8');
  return file;
}

export function loadManifest(runId: string): PublishManifest | null {
  const file = path.join(manifestDir(runId), 'publish.manifest.json');
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8')) as PublishManifest;
}

/** 生成确认单 HTML 的数据上下文（简化版，Web 单页复用） */
export function manifestToViewModel(manifest: PublishManifest) {
  return {
    runId: manifest.runId,
    articlePath: manifest.articlePath,
    createdAt: manifest.createdAt,
    platforms: manifest.platforms.map((p) => ({
      id: p,
      title: manifest.payloads[p]?.title ?? '',
      summary: manifest.payloads[p]?.summary ?? '',
      body: manifest.payloads[p]?.body ?? '',
      adapterVersion: manifest.adapterVersions[p] ?? '',
    })),
  };
}
