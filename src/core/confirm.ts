import type { PlatformId, RunRecord } from './types.js';
import { getRun, getTask, updateTask, updateRunStatus } from '../store/db.js';
import { getAdapter } from '../adapters/index.js';
import { parseArticle, writeBackPublished } from './frontmatter.js';
import { withArticleLock } from './lock.js';

export interface ConfirmSummary {
  published: number;
  manualRequired: number;
  failed: number;
  skipped: number;
  dryrun: number;
}

export interface ConfirmResult {
  ok: boolean;
  error?: string;
  results: Record<string, { status: string; message: string; url?: string }>;
  summary: ConfirmSummary;
  allSucceeded: boolean;
}

type PlatformResult = ConfirmResult['results'][string];

function summarize(results: ConfirmResult['results']): ConfirmSummary {
  const summary: ConfirmSummary = {
    published: 0,
    manualRequired: 0,
    failed: 0,
    skipped: 0,
    dryrun: 0,
  };
  for (const result of Object.values(results)) {
    if (result.status === 'manual-required') summary.manualRequired++;
    else if (result.status === 'dryrun') summary.dryrun++;
    else if (result.status in summary) {
      summary[result.status as keyof ConfirmSummary]++;
    }
  }
  return summary;
}

function allSucceeded(summary: ConfirmSummary): boolean {
  return summary.failed === 0
    && summary.skipped === 0
    && summary.manualRequired === 0
    && summary.published + summary.dryrun > 0;
}

function storedResult(task: ReturnType<typeof getTask>): PlatformResult | null {
  if (!task?.receipt) return null;
  try {
    const parsed = JSON.parse(task.receipt) as PlatformResult;
    return parsed && typeof parsed.status === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * 两阶段发布的第二阶段。三入口（CLI / Web / MCP）共用此实现。
 * - 整段持文章锁，配合 task 上的 CAS 状态迁移保证幂等。
 * - dryRun 只返回动作预览；演练 run 永不真实确认。
 * - 只有适配器返回 published 且回读成功才落 published；其余如实返回。
 */
export async function confirmRun(
  runId: string,
  platforms: PlatformId[],
  dryRun: boolean,
): Promise<ConfirmResult> {
  if (!runId) {
    return { ok: false, error: '缺少 runId', results: {}, summary: summarize({}), allSucceeded: false };
  }
  const run = getRun(runId);
  if (!run) {
    return { ok: false, error: '运行不存在', results: {}, summary: summarize({}), allSucceeded: false };
  }
  if (platforms.length === 0) {
    return { ok: false, error: '未指定平台', results: {}, summary: summarize({}), allSucceeded: false };
  }
  if (run.dryRun && !dryRun) {
    return {
      ok: false,
      error: '演练运行不能真实确认，请用真实模式重新生成草稿',
      results: {},
      summary: summarize({}),
      allSucceeded: false,
    };
  }

  return withArticleLock(run.articlePath, () => confirmRunInner(run, runId, platforms, dryRun));
}

async function confirmRunInner(
  run: RunRecord,
  runId: string,
  platforms: PlatformId[],
  dryRun: boolean,
): Promise<ConfirmResult> {
  const results: ConfirmResult['results'] = {};

  const finish = (platform: PlatformId, result: PlatformResult): void => {
    results[platform] = result;
    const task = getTask(runId, platform);
    if (task) {
      updateTask(runId, platform, { receipt: JSON.stringify(result) });
    }
  };

  for (const platform of platforms) {
    const task = getTask(runId, platform);
    if (task?.status === 'published' || task?.status === 'manual-required') {
      const previous = storedResult(task);
      if (previous) {
        finish(platform, previous);
        continue;
      }
    }

    const adapter = getAdapter(platform);
    if (!adapter) {
      finish(platform, { status: 'skipped', message: '适配器尚未实现' });
      continue;
    }
    if (!task?.draftId) {
      finish(platform, { status: 'skipped', message: '该平台无可用草稿，跳过' });
      continue;
    }
    if (!adapter.publish) {
      finish(platform, { status: 'skipped', message: '该适配器不支持自动发表' });
      continue;
    }

    if (dryRun) {
      finish(platform, {
        status: 'dryrun',
        message: `演练：将对草稿 ${task.draftId} 执行发表（状态未改动）`,
      });
      continue;
    }

    try {
      updateTask(runId, platform, { status: 'publishing' });
      const publishResult = await adapter.publish({
        id: task.draftId, platform, dryRun: false,
        ...(task.draftUrl ? { url: task.draftUrl } : {}),
      });

      if (publishResult.status === 'manual-required') {
        updateTask(runId, platform, {
          status: 'manual-required',
          postId: publishResult.id,
          error: undefined,
        });
        finish(platform, {
          status: 'manual-required',
          message: `草稿已存入 ${platform} 后台，请人工核对后发表（工具不会标记为已发布）`,
        });
        continue;
      }

      updateTask(runId, platform, { status: 'verifying' });
      const verify = await adapter.verify(publishResult);
      const reallyPublished = publishResult.status === 'published' && verify.ok;
      updateTask(runId, platform, {
        status: reallyPublished ? 'published' : 'failed',
        postId: publishResult.id,
        url: verify.url,
        error: reallyPublished ? undefined : verify.message,
      });
      finish(platform, {
        status: reallyPublished ? 'published' : 'failed',
        message: verify.message,
        url: verify.url,
      });
    } catch (e) {
      const msg = (e as Error).message;
      updateTask(runId, platform, { status: 'failed', error: msg });
      finish(platform, { status: 'failed', message: msg });
    }
  }

  if (!dryRun) {
    try {
      const { article } = parseArticle(run.articlePath);
      let changed = false;
      for (const [p, r] of Object.entries(results)) {
        if (r.status === 'published') {
          article.published = article.published ?? {};
          article.published[p as PlatformId] = {
            id: r.url ?? '',
            url: r.url,
            at: new Date().toISOString(),
            status: 'published',
          };
          changed = true;
        }
      }
      if (changed) writeBackPublished(article);
    } catch {
      // 回写失败不影响发布结果
    }

    const statuses = Object.values(results).map((r) => r.status);
    if (statuses.includes('published')) {
      updateRunStatus(runId, 'published');
    } else if (statuses.includes('manual-required')) {
      updateRunStatus(runId, 'awaiting_confirm', '草稿已就绪，需到平台后台人工发表');
    }
  }

  const summary = summarize(results);
  return { ok: true, results, summary, allSucceeded: allSucceeded(summary) };
}
