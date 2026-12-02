import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';

const harness = vi.hoisted(() => ({
  cred: { blogName: 'b', username: 'u', token: 't' } as Record<string, string> | null,
  uploadSelectorFound: true,
  responseUrl: 'https://cdn.example.com/a.png',
  responseMethod: 'POST',
  responseResourceType: 'fetch',
  responseBody: 'https://cdn.example.com/a.png',
  waitPredicate: null as null | ((resp: unknown) => boolean),
}));

vi.mock('../../src/core/paths.js', () => ({
  PROJECT_ROOT: '/tmp/mdpub-assets-upload-test',
  ARTICLES_DIR: '/tmp',
  DATA_DIR: '/tmp',
  CONFIG_DIR: '/tmp',
}));

vi.mock('../../src/auth/credentials.js', () => ({
  getCredential: () => harness.cred,
  hasCredential: () => !!harness.cred,
}));

vi.mock('../../src/auth/browser-login.js', () => ({
  findChromePath: () => '/tmp/fake-chrome',
  guideLogin: async () => {},
  getLoginHint: () => 'hint',
}));

vi.mock('playwright-core', () => ({
  chromium: {
    launch: async () => {
      const makeLocator = (selector: string) => ({
        first: () => makeLocator(selector),
        count: async () => (harness.uploadSelectorFound && selector === 'input[type=file]' ? 1 : 0),
        setInputFiles: async () => {},
      });
      const page = {
        goto: async () => {},
        url: () => 'https://juejin.cn/editor',
        locator: (selector: string) => makeLocator(selector),
        waitForResponse: async (predicate: (resp: unknown) => boolean) => {
          harness.waitPredicate = predicate;
          return {
            url: () => harness.responseUrl,
            status: () => 200,
            text: async () => harness.responseBody,
            request: () => ({
              method: () => harness.responseMethod,
              resourceType: () => harness.responseResourceType,
            }),
          };
        },
        close: async () => {},
      };
      return {
        newContext: async () => ({ newPage: async () => page, close: async () => {} }),
        on: () => {}, isConnected: () => true, close: async () => {},
      };
    },
  },
}));

import type { Asset } from '../../src/core/types.js';
import { BrowserAdapter, isUploadResponse, parseUploadResponse, type BrowserAdapterConfig } from '../../src/adapters/browser-base.js';
import { CnblogsAdapter } from '../../src/adapters/cnblogs.js';
import { findOversizedAssets } from '../../src/assets/prerender.js';

function asset(hash: string, localPath: string): Asset {
  return {
    hash, kind: 'image', localPath, originalRef: hash, mimeType: 'image/png', size: 10,
  } as Asset;
}

const config = {
  platform: 'juejin',
  name: '稀土掘金',
  version: '1.0.0',
  capabilities: {
    markdown: true, math: true, mermaid: true, footnotes: false, taskList: false,
    authType: 'storageState', coverRatio: null, maxTitle: 50, maxSummary: 150,
    minSummary: 0, maxBody: 1000000, externalLinkOutsideBody: false,
  },
  editorUrl: 'https://juejin.cn/editor',
  readySelectors: [], titleSelectors: ['#title'], bodySelectors: ['#body'], saveSelectors: ['#save'],
  bodyMode: 'markdown', uploadInputSelectors: ['input[type=file]'],
} as BrowserAdapterConfig;

describe('素材上传失败即阻断', () => {
  beforeEach(() => {
    harness.cred = { storageState: JSON.stringify({ cookies: [{ name: 's', value: 'x' }] }) };
    harness.uploadSelectorFound = true;
    harness.responseUrl = 'https://cdn.example.com/a.png';
    harness.responseMethod = 'POST';
    harness.responseResourceType = 'fetch';
    harness.responseBody = 'https://cdn.example.com/a.png';
    harness.waitPredicate = null;
    fs.writeFileSync('/tmp/a.png', Buffer.from('png'), 'utf8');
  });

  it('上传控件未命中时抛错', async () => {
    harness.uploadSelectorFound = false;
    const adapter = new BrowserAdapter(config);
    await expect(adapter.uploadAssets([asset('abc123', '/tmp/a.png')], {} as never))
      .rejects.toThrow(/上传/);
  });

  it('上传成功时返回捕获到的远程 URL', async () => {
    const result = await new BrowserAdapter(config).uploadAssets([asset('abc123', '/tmp/a.png')], {} as never);
    expect(result.abc123).toBe('https://cdn.example.com/a.png');
  });

  it('博客园单个素材上传失败时抛出汇总错误', async () => {
    harness.cred = { blogName: 'b', username: 'u', token: 't' };
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('<methodResponse><fault><value><string>fail</string></value></fault></methodResponse>', { status: 200 }),
    );

    await expect(new CnblogsAdapter().uploadAssets([asset('hashfail', '/tmp/a.png')]))
      .rejects.toThrow(/hashfail/);
    spy.mockRestore();
  });

  it('findOversizedAssets 找出超过 2MB 的素材', () => {
    const bigPath = '/tmp/mdpub-oversized-asset.png';
    fs.writeFileSync(bigPath, Buffer.alloc(2 * 1024 * 1024 + 1));
    const found = findOversizedAssets([asset('big', bigPath), asset('unreadable', '/tmp/no-such-asset.png')]);
    expect(found.map((a) => a.hash)).toEqual(['big', 'unreadable']);
    fs.rmSync(bigPath, { force: true });
  });

  it('只把 POST/XHR 的图片响应判为上传响应', () => {
    const fake = (method: string, resourceType: string) => ({
      url: () => 'https://cdn.example.com/logo.png',
      status: () => 200,
      request: () => ({ method: () => method, resourceType: () => resourceType }),
    });

    expect(isUploadResponse(fake('GET', 'image') as never, undefined)).toBe(false);
    expect(isUploadResponse(fake('POST', 'fetch') as never, undefined)).toBe(true);
  });

  it('从响应体解析真实图片 URL，而不是使用请求 URL', () => {
    expect(parseUploadResponse('{"url":"https://cdn.example.com/real.png"}')).toBe('https://cdn.example.com/real.png');
    expect(parseUploadResponse('{"data":{"url":"https://cdn.example.com/nested.webp"}}')).toBe('https://cdn.example.com/nested.webp');
    expect(parseUploadResponse('<html><img src="/pixel.gif"></html>')).toBeUndefined();
  });
});
