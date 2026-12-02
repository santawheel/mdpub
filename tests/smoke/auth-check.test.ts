import { describe, it, expect, vi, beforeEach } from 'vitest';

const harness = vi.hoisted(() => ({
  cred: null as Record<string, string> | null,
  url: 'https://juejin.cn/editor',
  callArgs: [] as unknown[][],
}));

vi.mock('../../src/auth/credentials.js', () => ({
  getCredential: () => harness.cred,
  hasCredential: () => !!harness.cred,
  getCredentialStatus: () => ({ corrupted: false, message: undefined }),
  setCredential: () => {},
  clearCredential: () => {},
}));

vi.mock('../../src/auth/browser-login.js', () => ({
  findChromePath: () => '/tmp/fake-chrome',
  guideLogin: async () => {},
  getLoginHint: () => 'hint',
}));

vi.mock('playwright-core', () => ({
  chromium: {
    launch: async () => ({
      newContext: async () => ({
        newPage: async () => ({
          goto: async () => {},
          url: () => harness.url,
          close: async () => {},
        }),
        close: async () => {},
      }),
      close: async () => {},
    }),
  },
}));

import { clearAuthCache } from '../../src/auth/auth-cache.js';
import { CnblogsAdapter } from '../../src/adapters/cnblogs.js';
import { getAdapter } from '../../src/adapters/index.js';

describe('凭据有效性实测', () => {
  beforeEach(() => {
    harness.cred = null;
    harness.url = 'https://juejin.cn/editor';
    harness.callArgs.length = 0;
  });

  it('博客园 checkAuth 传入真实 username 和 token', async () => {
    harness.cred = { blogName: 'myblog', username: 'real-user', token: 'real-token' };
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('<methodResponse><value><string>ok</string></value></methodResponse>', { status: 200 }),
    );

    const result = await new CnblogsAdapter().checkAuth();
    const body = fetchSpy.mock.calls[0][1]?.body as string;

    expect(result.ok).toBe(true);
    expect(body).toContain('<![CDATA[real-user]]>');
    expect(body).toContain('<![CDATA[real-token]]>');
    fetchSpy.mockRestore();
  });

  it('浏览器 checkAuth 检测到跳登录页返回失效', async () => {
    harness.cred = { storageState: JSON.stringify({ cookies: [{ name: 'session', value: 'x' }] }) };
    harness.url = 'https://juejin.cn/login?redirect=/editor';

    const adapter = getAdapter('juejin');
    const result = await adapter!.checkAuth!();

    expect(result.ok).toBe(false);
    expect(result.message).toContain('失效');
    expect(result.recovery).toContain('login juejin');
  });

  it('platformAuthStatus 返回 invalid 与恢复动作', async () => {
    harness.cred = { storageState: JSON.stringify({ cookies: [{ name: 'session', value: 'x' }] }) };
    harness.url = 'https://juejin.cn/login?redirect=/editor';

    const status = await import('../../src/web/server.js').then((m) => m.platformAuthStatus('juejin'));

    expect(status.authStatus).toBe('invalid');
    expect(status.recovery).toContain('login juejin');
  });

  it('凭据清除后鉴权缓存立即失效', async () => {
    harness.cred = { storageState: JSON.stringify({ cookies: [{ name: 'session', value: 'x' }] }) };
    const adapter = getAdapter('juejin')!;
    expect((await adapter.checkAuth!()).ok).toBe(true);

    harness.cred = null;
    clearAuthCache('juejin');
    const result = await adapter.checkAuth!();

    expect(result.ok).toBe(false);
    expect(result.message).not.toContain('缓存');
  });

  it('浏览器 checkAuth 成功结果缓存 5 分钟', async () => {
    harness.cred = { storageState: JSON.stringify({ cookies: [{ name: 'session', value: 'x' }] }) };
    const adapter = getAdapter('juejin')!;
    const first = await adapter.checkAuth!();
    harness.cred = null;
    const second = await adapter.checkAuth!();

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(second.message).toContain('缓存');
  });
});
