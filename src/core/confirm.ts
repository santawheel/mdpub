import type { PlatformId } from './types.js';
import { getRun, getTask, updateTask, updateRunStatus } from '../store/db.js';
import { getAdapter } from '../adapters/index.js';
import { parseArticle, writeBackPublished } from './frontmatter.js';

export interface ConfirmResult {
  ok: boolean;
  error?: string;
  results: Record<string, { status: string; message: string; url?: string }>;
}

/**
 * 两阶段发布的第二阶段。三入口（CLI / Web / MCP）共用此实现。
 * - dryRun：只返回将执行的动作，不改动 DB 状态，避免「返回 dryrun 但 DB 标 failed」的矛盾。
 * - 真实发表：publish → verify → 落库，成功后把回执写回 frontmatter。
 * - 公众号永远跳过（最后一步人工）。
 */
export async function confirmRun(
  runId: string,
  platforms: PlatformId[],
  dryRun: boolean,
): Promise<ConfirmResult> {
  if (!runId) return { ok: false, error: '缺少 runId', results: {} };
  const run = getRun(runId);
  if (!run) return { ok: false, error: '运行不存在', results: {} };
  if (platforms.length === 0) return { ok: false, error: '未指定平台', results: {} };

  const results: ConfirmResult['results'] = {};

  for (const platform of platforms) {
    if (platform === 'wechat') {
      results[platform] = { status: 'skipped', message: '公众号需到后台人工发表' };
      continue;
    }
    const adapter = getAdapter(platform);
    if (!adapter) {
      results[platform] = { status: 'skipped', message: '适配器尚未实现' };
      continue;
    }
    const task = getTask(runId, platform);
    if (!task?.draftId) {
      results[platform] = { status: 'skipped', message: '该平台无可用草稿，跳过' };
      continue;
    }
    if (!adapter.publish) {
      results[platform] = { status: 'skipped', message: '该适配器不支持自动发表' };
      continue;
    }

    if (dryRun) {
      results[platform] = {
        status: 'dryrun',
        message: `演练：将对草稿 ${task.draftId} 执行发表（状态未改动）`,
      };
      continue;
    }

    try {
      updateTask(runId, platform, { status: 'publishing' });
      const publishResult = await adapter.publish({ id: task.draftId, platform, dryRun: false });

      // 草稿型平台（掘金/CSDN/知乎）只把内容存进草稿箱，发表需人工。
      // 不能因为 verify.ok 就标 published——那会伪造回执、还会把任务锁成"已发布"。
      if (publishResult.status === 'manual-required') {
        updateTask(runId, platform, {
          status: 'manual-required',
          postId: publishResult.id,
          error: undefined,
        });
        results[platform] = {
          status: 'manual-required',
          message: `草稿已存入 ${platform} 后台，请人工核对后发表（工具不会标记为已发布）`,
        };
        continue;
      }

      updateTask(runId, platform, { status: 'verifying' });
      const verify = await adapter.verify(publishResult);
      // 只有适配器明确返回 published 且回读成功，才算真正发表
      const reallyPublished = publishResult.status === 'published' && verify.ok;
      updateTask(runId, platform, {
        status: reallyPublished ? 'published' : 'failed',
        postId: publishResult.id,
        url: verify.url,
        error: reallyPublished ? undefined : verify.message,
      });
      results[platform] = {
        status: reallyPublished ? 'published' : 'failed',
        message: verify.message,
        url: verify.url,
      };
    } catch (e) {
      const msg = (e as Error).message;
      updateTask(runId, platform, { status: 'failed', error: msg });
      results[platform] = { status: 'failed', message: msg };
    }
  }

  if (!dryRun) {
    // 只把「真正发表」的回执写回源 md；草稿型平台不写，避免虚假台账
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
    // run 状态同样要诚实：只有真的发表了才标 published
    const statuses = Object.values(results).map((r) => r.status);
    if (statuses.includes('published')) {
      updateRunStatus(runId, 'published');
    } else if (statuses.includes('manual-required')) {
      updateRunStatus(runId, 'awaiting_confirm', '草稿已就绪，需到平台后台人工发表');
    }
    // 全部失败/跳过时保持原状态，不谎报成功
  }

  return { ok: true, results };
}
