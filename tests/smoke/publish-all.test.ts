import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Article } from '../../src/core/types.js';

const harness = vi.hoisted(() => ({
  calls: [] as string[],
  runResult: {
    runId: 'publish-r1',
    articlePath: '/tmp/a.md',
    results: {},
  },
  confirmResult: {
    ok: true,
    results: { cnblogs: { status: 'published', message: 'ok' } },
    summary: { published: 1, manualRequired: 0, failed: 0, skipped: 0, dryrun: 0 },
    allSucceeded: true,
  },
  failRun: false,
}));

vi.mock('../../src/core/pipeline.js', () => ({
  runPipeline: vi.fn(async () => {
    harness.calls.push('run');
    if (harness.failRun) throw new Error('草稿生成失败');
    return harness.runResult;
  }),
}));

vi.mock('../../src/core/confirm.js', () => ({
  confirmRun: vi.fn(async () => {
    harness.calls.push('confirm');
    return harness.confirmResult;
  }),
}));

import { publishAll } from '../../src/core/publish.js';

const article = { title: '测试文章' } as Article;

describe('publishAll 编排', () => {
  beforeEach(() => {
    harness.calls.length = 0;
    harness.failRun = false;
  });

  it('先 runPipeline 再 confirmRun，且 confirm 用 dryRun=false', async () => {
    const result = await publishAll(article, ['cnblogs'], { force: true });

    expect(harness.calls).toEqual(['run', 'confirm']);
    const { runPipeline } = await import('../../src/core/pipeline.js');
    const { confirmRun } = await import('../../src/core/confirm.js');
    expect(runPipeline).toHaveBeenCalledWith(article, {
      platforms: ['cnblogs'],
      dryRun: false,
      force: true,
    });
    expect(confirmRun).toHaveBeenCalledWith('publish-r1', ['cnblogs'], false);
    expect(result).toEqual({
      runId: 'publish-r1',
      results: harness.confirmResult.results,
      summary: harness.confirmResult.summary,
      allSucceeded: true,
    });
  });

  it('runPipeline 失败时不调用 confirmRun', async () => {
    harness.failRun = true;
    await expect(publishAll(article, ['cnblogs'], {})).rejects.toThrow('草稿生成失败');
    expect(harness.calls).toEqual(['run']);
  });
});
