import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import fs from 'node:fs';
import { canTransition } from '../../src/core/state.js';

// 凭据测试不触碰系统钥匙串，使用文件派生的兼容模式
process.env.MDPUB_CREDENTIAL_STORE = 'file';

const { credPath, mocks } = vi.hoisted(() => ({
  credPath: `/tmp/mdpub-honesty-creds-${process.pid}.json`,
  mocks: {
  updateTask: vi.fn(),
  updateRunStatus: vi.fn(),
  writeBackPublished: vi.fn(),
  getAdapter: vi.fn(),
  getRun: vi.fn(),
  getTask: vi.fn(),
  },
}));

vi.mock('../../src/core/paths.js', () => ({
  CREDENTIALS_PATH: credPath,
  DATA_DIR: `/tmp/mdpub-honesty-data-${process.pid}`,
}));

vi.mock('../../src/store/db.js', () => ({
  getRun: mocks.getRun,
  getTask: mocks.getTask,
  updateTask: mocks.updateTask,
  updateRunStatus: mocks.updateRunStatus,
  getTasks: () => [],
}));

vi.mock('../../src/adapters/index.js', () => ({
  getAdapter: mocks.getAdapter,
}));

vi.mock('../../src/core/frontmatter.js', () => ({
  parseArticle: () => ({ article: { published: {} } }),
  writeBackPublished: mocks.writeBackPublished,
}));

import { confirmRun } from '../../src/core/confirm.js';
import { saveCredentials, setCredential, clearCredential, hasCredential } from '../../src/auth/credentials.js';

describe('状态诚实性回归', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getRun.mockReturnValue({ id: 'r1', articlePath: '/tmp/dummy.md' });
    mocks.getTask.mockReturnValue({ draftId: 'd1', status: 'awaiting_confirm' });
  });

  afterAll(() => {
    if (fs.existsSync(credPath)) fs.unlinkSync(credPath);
  });

  it('草稿型平台 manual-required 不标 published、不写假回执、run 不谎报成功', async () => {
    mocks.getAdapter.mockReturnValue({
      publish: vi.fn().mockResolvedValue({ id: 'd1', platform: 'juejin', status: 'manual-required' }),
      verify: vi.fn().mockResolvedValue({ ok: true, status: 'draft', message: '草稿已写入' }),
    });

    const r = await confirmRun('r1', ['juejin'], false);
    expect(r.results.juejin?.status).toBe('manual-required');
    const statuses = mocks.updateTask.mock.calls.map((c) => c[2].status);
    expect(statuses).toContain('manual-required');
    expect(statuses).not.toContain('published');
    expect(mocks.writeBackPublished).not.toHaveBeenCalled();
    expect(mocks.updateRunStatus).not.toHaveBeenCalledWith('r1', 'published');
  });

  it('真实发表仍标 published 并回写回执', async () => {
    mocks.getAdapter.mockReturnValue({
      publish: vi.fn().mockResolvedValue({ id: 'd1', platform: 'cnblogs', status: 'published' }),
      verify: vi.fn().mockResolvedValue({ ok: true, status: 'published', message: '回读成功' }),
    });

    const r = await confirmRun('r1', ['cnblogs'], false);
    expect(r.results.cnblogs?.status).toBe('published');
    expect(mocks.writeBackPublished).toHaveBeenCalled();
    expect(mocks.updateRunStatus).toHaveBeenCalledWith('r1', 'published');
  });

  it('清空凭据后 hasCredential 返回 false', () => {
    saveCredentials({ juejin: {} });
    expect(hasCredential('juejin')).toBe(false);
    setCredential('juejin', { token: 'abc' });
    expect(hasCredential('juejin')).toBe(true);
    clearCredential('juejin');
    expect(hasCredential('juejin')).toBe(false);
  });

  it('manual-required 是合法终态，不可再自动发表', () => {
    expect(canTransition('publishing', 'manual-required')).toBe(true);
    expect(canTransition('verifying', 'manual-required')).toBe(true);
    expect(canTransition('manual-required', 'published')).toBe(false);
  });
});
