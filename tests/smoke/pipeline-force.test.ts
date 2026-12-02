import { describe, it, expect, vi, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const { tmp, dbPath, credPath, articlePath } = vi.hoisted(() => {
  const tmp = `/tmp/mdpub-pipeline-force-${process.pid}`;
  return {
    tmp,
    dbPath: `${tmp}/.data/mdpub.db`,
    credPath: `${tmp}/credentials.enc.json`,
    articlePath: `${tmp}/articles/force.md`,
  };
});

vi.mock('../../src/core/paths.js', () => ({
  PROJECT_ROOT: tmp,
  ARTICLES_DIR: path.join(tmp, 'articles'),
  DATA_DIR: path.join(tmp, '.data'),
  CONFIG_DIR: path.join(tmp, 'config'),
  USER_CONFIG_DIR: tmp,
  DB_PATH: dbPath,
  CREDENTIALS_PATH: credPath,
}));

process.env.MDPUB_CREDENTIAL_STORE = 'file';

import { parseArticle } from '../../src/core/frontmatter.js';
import { runPipeline } from '../../src/core/pipeline.js';
import { createRun, getRun, getTasks, updateTask } from '../../src/store/db.js';

let seedCount = 0;
function seedActiveRun(): string {
  const id = `force-existing-${++seedCount}`;
  createRun(id, articlePath, 'existing-hash', ['cnblogs'], true);
  updateTask(id, 'cnblogs', { status: 'rendering' });
  updateTask(id, 'cnblogs', { status: 'drafted' });
  updateTask(id, 'cnblogs', { status: 'awaiting_confirm' });
  return id;
}

function separateArticle(name: string): string {
  const file = path.join(path.dirname(articlePath), `${name}.md`);
  fs.writeFileSync(file, '---\ntitle: Force 测试文章\n---\n\n正文。\n', 'utf8');
  return file;
}

function seedRunToStatus(target: 'published' | 'verifying', file = articlePath): string {
  const id = `force-${target}-${++seedCount}`;
  createRun(id, file, 'existing-hash', ['cnblogs'], false);
  updateTask(id, 'cnblogs', { status: 'rendering' });
  updateTask(id, 'cnblogs', { status: 'drafted' });
  updateTask(id, 'cnblogs', { status: 'awaiting_confirm' });
  updateTask(id, 'cnblogs', { status: 'publishing' });
  updateTask(id, 'cnblogs', { status: 'verifying' });
  if (target === 'published') updateTask(id, 'cnblogs', { status: 'published' });
  return id;
}

describe('runPipeline 跨 run 锁定与 force', () => {
  beforeAll(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(articlePath), { recursive: true });
    fs.writeFileSync(articlePath, '---\ntitle: Force 测试文章\n---\n\n正文。\n', 'utf8');
  });

  it('非 force 时跳过同一文章已锁定的平台', async () => {
    seedActiveRun();
    const { article } = parseArticle(articlePath);
    const result = await runPipeline(article, { dryRun: true, force: false, platforms: ['cnblogs'] });

    expect(result.results.cnblogs?.status).toBe('skipped');
    expect(result.results.cnblogs?.message).toContain('已锁定');
    expect(getTasks(result.runId)[0].status).toBe('skipped');
  });

  it('force 时把旧任务标记 superseded 并继续', async () => {
    const existingId = seedActiveRun();
    const { article } = parseArticle(articlePath);
    const result = await runPipeline(article, { dryRun: true, force: true, platforms: ['cnblogs'] });

    const oldTask = getTasks(existingId).find((t) => t.platform === 'cnblogs');
    expect(oldTask?.superseded).toBe(true);
    expect(oldTask?.status).toBe('failed');
    expect(result.results.cnblogs?.status).toBe('awaiting_confirm');
  });

  it('force 遇到已 published 的平台时跳过，且不覆盖旧回执', async () => {
    const file = separateArticle('published-force');
    const existingId = seedRunToStatus('published', file);
    const { article } = parseArticle(file);
    const result = await runPipeline(article, { dryRun: true, force: true, platforms: ['cnblogs'] });

    expect(result.results.cnblogs?.status).toBe('skipped');
    expect(result.results.cnblogs?.message).toContain('已发表');
    expect(getTasks(existingId)[0].status).toBe('published');
    expect(getTasks(existingId)[0].superseded).toBe(false);
  });

  it('verifying 任务会被非 force 重跑锁定', async () => {
    seedRunToStatus('verifying');
    const { article } = parseArticle(articlePath);
    const result = await runPipeline(article, { dryRun: true, force: false, platforms: ['cnblogs'] });

    expect(result.results.cnblogs?.status).toBe('skipped');
    expect(result.results.cnblogs?.message).toContain('已锁定');
  });

  it('force 遇到 verifying 任务时跳过，避免重复发表', async () => {
    const file = separateArticle('verifying-force');
    const existingId = seedRunToStatus('verifying', file);
    const { article } = parseArticle(file);
    const result = await runPipeline(article, { dryRun: true, force: true, platforms: ['cnblogs'] });

    expect(result.results.cnblogs?.status).toBe('skipped');
    expect(result.results.cnblogs?.message).toContain('已发表');
    expect(getTasks(existingId)[0].status).toBe('verifying');
    expect(getTasks(existingId)[0].superseded).toBe(false);
  });

  it('dryRun 写入 run 记录', async () => {
    const { article } = parseArticle(articlePath);
    const result = await runPipeline(article, { dryRun: true, force: true, platforms: ['cnblogs'] });
    expect(getRun(result.runId)?.dryRun).toBe(true);
  });
});
