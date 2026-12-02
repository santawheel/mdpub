import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const harness = vi.hoisted(() => ({
  publishCalls: [] as unknown[][],
  confirmCalls: [] as unknown[][],
  createdRuns: [] as Array<{ id: string; dryRun: boolean }>,
  runStatus: 'planned' as string,
  taskError: '' as string,
  forceFailCalls: [] as unknown[][],
  publishShouldFail: false,
}));

const { tmp, articlePath } = vi.hoisted(() => {
  const tmp = `/tmp/mdpub-web-api-${process.pid}`;
  return { tmp, articlePath: `${tmp}/articles/api.md` };
});

vi.mock('../../src/core/paths.js', () => ({
  PROJECT_ROOT: tmp,
  ARTICLES_DIR: path.join(tmp, 'articles'),
  resolveArticlePath: (name: string) => path.join(tmp, 'articles', path.basename(name)),
  DATA_DIR: path.join(tmp, '.data'),
  CONFIG_DIR: path.join(tmp, 'config'),
  USER_CONFIG_DIR: tmp,
  DB_PATH: `${tmp}/.data/mdpub.db`,
  CREDENTIALS_PATH: `${tmp}/credentials.enc.json`,
}));

vi.mock('../../src/core/pipeline.js', () => ({
  makeRunId: () => 'run_web_000000_test',
  runPipeline: vi.fn(async () => ({ runId: 'run_web_000000_test', results: {} })),
}));

vi.mock('../../src/core/publish.js', () => ({
  publishAll: vi.fn(async (...args: unknown[]) => {
    harness.publishCalls.push(args);
    if (harness.publishShouldFail) throw new Error('文章正在处理中');
    return { runId: 'run_web_000000_test', results: {}, summary: {}, allSucceeded: false };
  }),
}));

vi.mock('../../src/core/confirm.js', () => ({
  confirmRun: vi.fn(async (...args: unknown[]) => {
    harness.confirmCalls.push(args);
    return { ok: true, results: {}, summary: {}, allSucceeded: false };
  }),
}));

vi.mock('../../src/store/db.js', () => ({
  createRun: (id: string, _articlePath: string, _hash: string, _platforms: unknown, dryRun: boolean) => {
    harness.createdRuns.push({ id, dryRun });
    harness.runStatus = 'planned';
  },
  getRun: (id: string) => id === 'dry-run'
    ? { id: 'dry-run', dryRun: true, articlePath }
    : { id, dryRun: false, status: harness.runStatus, articlePath },
  getTasks: () => [{ platform: 'cnblogs', status: harness.runStatus, error: harness.taskError }],
  updateRunStatus: (_id: string, status: string) => { harness.runStatus = status; },
  updateTask: (_id: string, _platform: string, fields: { error?: string }) => {
    harness.taskError = fields.error ?? '';
  },
  forceFailTask: (id: string, platform: string, error: string) => {
    harness.forceFailCalls.push([id, platform, error]);
    harness.taskError = error;
  },
}));

vi.mock('../../src/auth/credentials.js', () => ({
  getCredentialStatus: () => ({ corrupted: false }),
  getCredential: () => null,
  hasCredential: () => false,
  setCredential: () => {},
  clearCredential: () => {},
}));

vi.mock('../../src/adapters/index.js', () => ({
  ALL_PLATFORMS: ['cnblogs'],
  implementedPlatforms: () => ['cnblogs'],
  getAdapter: () => ({
    id: 'cnblogs',
    version: '1.0.0',
    capabilities: {},
    checkAuth: async () => ({ ok: true, message: 'ok' }),
    selfCheck: async () => ({
      ok: true, url: 'https://example.com', matched: { '标题': ['#title'] }, missing: [],
    }),
  }),
}));

import { WebServer } from '../../src/web/server.js';
import { ALL_PLATFORMS } from '../../src/core/types.js';

const port = 43000 + (process.pid % 1000);
const base = `http://127.0.0.1:${port}`;
let server: WebServer;

async function csrf(): Promise<string> {
  const html = await fetch(base + '/').then((r) => r.text());
  return html.match(/name="csrf-token" content="([^"]+)"/)?.[1] ?? '';
}

async function post(url: string, body: unknown, token: string): Promise<Response> {
  return fetch(base + url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-MDPUB-Token': token },
    body: JSON.stringify(body),
  });
}

describe('Web API 异步发布与自检', () => {
  beforeAll(async () => {
    harness.createdRuns.length = 0;
    harness.runStatus = 'planned';
    harness.taskError = '';
    harness.forceFailCalls.length = 0;
    harness.publishShouldFail = false;
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(articlePath), { recursive: true });
    fs.writeFileSync(articlePath, '---\ntitle: API 测试\n---\n\n正文。\n', 'utf8');
    server = new WebServer({ port, openBrowser: false, idleTimeout: 0 });
    void ALL_PLATFORMS;
    await server.start();
  });

  afterAll(() => server.close());

  it('publish 返回 runId 并后台调用 publishAll', async () => {
    const token = await csrf();
    const res = await post('/api/publish', { name: 'api.md', platforms: ['cnblogs'], force: true }, token);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data.runId).toBe('run_web_000000_test');
    expect(harness.createdRuns).toContainEqual({ id: 'run_web_000000_test', dryRun: false });
    expect(harness.publishCalls).toHaveLength(1);
    expect(harness.publishCalls[0][2]).toEqual({ force: true, runId: 'run_web_000000_test' });
  });

  it('后台发布失败时 run 与任务落为 failed 并写入原因', async () => {
    const token = await csrf();
    harness.createdRuns.length = 0;
    harness.publishShouldFail = true;
    const res = await post('/api/publish', { name: 'api.md', platforms: ['cnblogs'] }, token);
    expect(res.status).toBe(200);

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(harness.runStatus).toBe('failed');
    expect(harness.forceFailCalls).toHaveLength(1);
    expect(harness.taskError).toContain('文章正在处理中');
    harness.publishShouldFail = false;
  });

  it('doctor 返回选择器命中与鉴权状态', async () => {
    const token = await csrf();
    const res = await post('/api/doctor', { platforms: ['cnblogs'] }, token);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data[0]).toMatchObject({
      platform: 'cnblogs', ok: true, authStatus: 'valid', missing: [],
    });
    expect(json.data[0].matched['标题']).toContain('#title');
  });

  it('confirm 拒绝演练 run 的真实模式', async () => {
    const token = await csrf();
    const res = await post('/api/confirm', { runId: 'dry-run', platforms: ['cnblogs'], dryRun: false }, token);
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.error).toContain('演练');
    expect(harness.confirmCalls).toHaveLength(0);
  });
});
