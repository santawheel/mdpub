import type { Article, PlatformId } from './types.js';
import type { ConfirmResult, ConfirmSummary } from './confirm.js';
import { runPipeline } from './pipeline.js';
import { confirmRun } from './confirm.js';

export interface PublishAllResult {
  runId: string;
  results: ConfirmResult['results'];
  summary: ConfirmSummary;
  allSucceeded: boolean;
}

/**
 * 一键发布：真实模式生成草稿后立即确认，两个入口共用同一篇文章锁路径。
 * 不在本层重复加锁，锁由 runPipeline 与 confirmRun 各自持有。
 */
export async function publishAll(
  article: Article,
  platforms: PlatformId[],
  options: { force?: boolean; runId?: string } = {},
): Promise<PublishAllResult> {
  const run = await runPipeline(article, {
    platforms,
    dryRun: false,
    force: options.force ?? false,
    ...(options.runId ? { runId: options.runId } : {}),
  });
  const confirm = await confirmRun(run.runId, platforms, false);
  return {
    runId: run.runId,
    results: confirm.results,
    summary: confirm.summary,
    allSucceeded: confirm.allSucceeded,
  };
}
