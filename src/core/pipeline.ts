import crypto from 'node:crypto';
import type {
  Article, PlatformId, PublishManifest, RenderedPayload, Asset,
} from './types.js';
import { articleHash } from './frontmatter.js';

import { buildPayload } from './render.js';
import { collectAssets } from '../assets/collect.js';
import {
  resolveAssetUrls, needsPrerender, prerenderMath, prerenderMermaid, localAssetUrls,
  findOversizedAssets,
} from '../assets/prerender.js';
import { getAdapter } from '../adapters/index.js';
import {
  createRun, getRun, updateRunStatus, updateTask, getTask, putAsset, log,
  getActiveTasksByArticle, getBlockingTasksByArticle, transitionTask,
} from '../store/db.js';
import { saveManifest } from './manifest.js';
import { shortHash } from './hash.js';
import { withArticleLock } from './lock.js';

export interface RunOptions {
  dryRun: boolean;
  force: boolean;
  runId?: string;
  platforms: PlatformId[];
}

export interface RunResult {
  runId: string;
  article: Article;
  manifest: PublishManifest;
  results: Partial<Record<PlatformId, { status: string; message: string; url?: string }>>;
}

/** 生成 runId：时间 + 文章哈希短码 + 随机后缀（避免同分钟内重复运行碰撞） */
export function makeRunId(hash: string): string {
  const d = new Date();
  const stamp = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`;
  const random = crypto.randomBytes(2).toString('hex');
  return `run_${stamp}_${shortHash(hash, 4)}${random}`;
}

/** 主干：文章级互斥 → 解析 → 素材 → 渲染 → 建草稿 → 落库 → manifest */
export function runPipeline(article: Article, options: RunOptions): Promise<RunResult> {
  return withArticleLock(article.sourcePath, () => runPipelineInner(article, options));
}

async function runPipelineInner(article: Article, options: RunOptions): Promise<RunResult> {
  if (options.platforms.length === 0) {
    throw new Error('未指定平台：至少选择一个平台');
  }
  const hash = articleHash(article);
  const runId = options.runId ?? makeRunId(hash);

  if (!getRun(runId)) {
    createRun(runId, article.sourcePath, hash, options.platforms, options.dryRun);
  }
  updateRunStatus(runId, 'rendering');

  const activeTasks = getActiveTasksByArticle(article.sourcePath);
  const blockingTasks = getBlockingTasksByArticle(article.sourcePath);
  const hardLockedStatuses = ['verifying', 'published', 'manual-required'];
  if (options.force) {
    for (const active of activeTasks) {
      transitionTask(active.runId, active.platform, active.status, 'failed', {
        superseded: true,
        error: '被 force 重跑取代',
      });
    }
  }
  log(runId, null, 'info', `开始处理：${article.title}`);

  // 1. 素材收集与缓存登记
  const manifest = collectAssets(article);
  for (const asset of manifest.assets) {
    putAsset(asset.hash, asset.kind, asset.localPath, asset.originalRef, asset.mimeType, asset.size);
  }
  log(runId, null, 'info', `收集素材 ${manifest.assets.length} 项`);

  // 2. 真实预渲染（公式/Mermaid → PNG）。失败时真实模式直接拒绝，dry-run 仅警告
  const renderFailures: string[] = [];
  for (const asset of manifest.assets) {
    if (asset.kind === 'math') {
      const r = await prerenderMath(asset);
      log(runId, null, r.ok ? 'info' : 'error', r.message);
      if (!r.ok) renderFailures.push(r.message);
    } else if (asset.kind === 'mermaid') {
      const r = await prerenderMermaid(asset);
      log(runId, null, r.ok ? 'info' : 'error', r.message);
      if (!r.ok) renderFailures.push(r.message);
    }
  }
  if (renderFailures.length > 0 && !options.dryRun) {
    updateRunStatus(runId, 'failed', '素材真实渲染失败');
    throw new Error(`素材真实渲染失败，已拒绝发布（不使用占位图）：${renderFailures.join('；')}`);
  }

  // 构建 originalRef → hash 映射，供 renderer 替换
  const assetHashMap = new Map<string, string>();
  for (const asset of manifest.assets) assetHashMap.set(asset.originalRef, asset.hash);

  const publishManifest: PublishManifest = {
    runId,
    articlePath: article.sourcePath,
    articleHash: hash,
    createdAt: new Date().toISOString(),
    platforms: options.platforms,
    payloads: {},
    assetUrls: {},
    adapterVersions: {},
  };

  const results: RunResult['results'] = {};

  for (const platform of options.platforms) {
    const adapter = getAdapter(platform);
    if (!adapter) {
      updateTask(runId, platform, { status: 'skipped', error: '适配器尚未实现' });
      results[platform] = { status: 'skipped', message: '适配器尚未实现' };
      log(runId, platform, 'warn', '适配器尚未实现，已跳过');
      continue;
    }

    const task = getTask(runId, platform);
    const locked = blockingTasks.find((t) => t.platform === platform && (
      options.force ? hardLockedStatuses.includes(t.status) : true
    ));
    if (locked) {
      const hardStatusLabels: Record<string, string> = {
        verifying: '已发表待回读',
        published: '已发表',
        'manual-required': '待人工发表',
      };
      const message = options.force
        ? `平台已有${hardStatusLabels[locked.status] ?? locked.status}任务，force 不重跑：请人工核对后再发`
        : `任务已锁定，跳过（force 可重跑）：${locked.status}`;
      updateTask(runId, platform, { status: 'skipped', error: message });
      results[platform] = { status: 'skipped', message };
      log(runId, platform, 'warn', message);
      continue;
    }

    try {
      // 失败/跳过后的重跑先回到 planned，满足状态机迁移约束
      if (task && (task.status === 'failed' || task.status === 'skipped')) {
        updateTask(runId, platform, { status: 'planned', error: undefined });
      }
      updateTask(runId, platform, {
        status: 'rendering',
        adapterVersion: adapter.version,
      });

      // 校验
      const validation = adapter.validate(article);
      if (validation.errors.length > 0) {
        throw new Error(`校验失败：${validation.errors.join('; ')}`);
      }
      for (const w of validation.warnings) log(runId, platform, 'warn', w);

      // 平台侧查重：dry-run 绝不能发真实网络请求（"演练无副作用"的承诺）
      const existing = options.dryRun ? null : await adapter.findExisting(article);
      if (existing && !options.force) {
        updateTask(runId, platform, {
          status: 'skipped',
          url: existing.url,
          error: `平台侧已存在同名文章（${existing.matchedBy}），跳过`,
        });
        results[platform] = { status: 'skipped', message: '平台侧已存在同名文章', url: existing.url };
        continue;
      }

      // 需要预渲染的素材（该平台不支持原生公式/Mermaid）
      const platformAssets: Asset[] = manifest.assets.filter((a) =>
        a.kind === 'image' || needsPrerender(a, adapter.capabilities),
      );

      const oversized = findOversizedAssets(platformAssets);
      if (options.dryRun) {
        if (oversized.length > 0) {
          log(runId, platform, 'warn', `演练模式跳过超过 2MB 的素材：${oversized.map((a) => a.hash).join('、')}`);
        }
      } else if (oversized.length > 0) {
        throw new Error(`素材超过 2MB，真实模式拒绝发布：${oversized.map((a) => a.hash).join('、')}`);
      }

      // 素材：dry-run 用本地 data URI 内联（不发网络）；真实模式才上传并走跨 run 缓存
      const assetUrls = options.dryRun
        ? localAssetUrls(platformAssets)
        : await resolveAssetUrls(platform, platformAssets, (assets) =>
          adapter.uploadAssets(assets, article),
        );
      publishManifest.assetUrls[platform] = assetUrls;

      // 渲染载荷
      const payload = await Promise.resolve(buildPayload(
        article,
        platform,
        adapter.capabilities,
        assetUrls,
        assetHashMap,
        platformAssets.map((a) => a.hash),
      )) as RenderedPayload;
      publishManifest.payloads[platform] = payload;
      publishManifest.adapterVersions[platform] = adapter.version;

      // 建草稿
      updateTask(runId, platform, { status: 'drafted', rendererVersion: payload.rendererVersion });
      const draftRef = await adapter.createDraft(payload, assetUrls, options.dryRun);
      updateTask(runId, platform, {
        status: 'awaiting_confirm',
        draftId: draftRef.id,
        draftUrl: draftRef.url,
        receipt: draftRef.note,
      });
      log(runId, platform, 'info', `草稿已创建：${draftRef.id}${draftRef.note ? ` (${draftRef.note})` : ''}`);

      results[platform] = {
        status: 'awaiting_confirm',
        message: draftRef.note ?? '草稿已就绪，等待确认',
      };
    } catch (e) {
      const err = (e as Error).message;
      updateTask(runId, platform, { status: 'failed', error: err });
      log(runId, platform, 'error', err);
      results[platform] = { status: 'failed', message: err };
    }
  }

  updateRunStatus(runId, 'awaiting_confirm');
  const manifestPath = saveManifest(publishManifest);
  log(runId, null, 'info', `manifest 已保存：${manifestPath}`);

  return { runId, article, manifest: publishManifest, results };
}
