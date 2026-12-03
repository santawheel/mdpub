import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const harness = vi.hoisted(() => ({
  cred: { storageState: JSON.stringify({ cookies: [{ name: 's', value: 'x' }] }) } as Record<string, string> | null,
  gotoUrl: 'https://juejin.cn/editor/drafts/new',
  afterClickUrl: 'https://juejin.cn/article/123',
  clicks: [] as string[],
  fills: [] as Array<[string, string]>,
  fileUploads: [] as Array<[string, string]>,
  bodyText: '草稿已保存',
}));

vi.mock('../../src/core/paths.js', () => ({
  PROJECT_ROOT: '/tmp/mdpub-browser-publish-test',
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
      let currentUrl = harness.gotoUrl;
      const makeLocator = (selector: string) => ({
        first: () => makeLocator(selector),
        count: async () => 1,
        click: async () => {
          harness.clicks.push(selector);
          if (selector === 'button:has-text("发布")') currentUrl = harness.afterClickUrl;
        },
        fill: async (value: string) => { harness.fills.push([selector, value]); },
        setInputFiles: async (file: string) => { harness.fileUploads.push([selector, file]); },
        innerText: async () => harness.bodyText,
        waitFor: async () => {},
        boundingBox: async () => null,
      });
      const page = {
        goto: async (_url: string) => { currentUrl = harness.gotoUrl; },
        url: () => currentUrl,
        locator: (selector: string) => makeLocator(selector),
        keyboard: { press: async () => {}, insertText: async () => {} },
        evaluate: async () => {},
        on: () => {},
        isClosed: () => false,
        close: async () => {},
      };
      return {
        newContext: async () => ({ newPage: async () => page, close: async () => {} }),
        on: () => {},
        isConnected: () => true,
        close: async () => {},
      };
    },
  },
}));

import { BrowserAdapter, type BrowserAdapterConfig } from '../../src/adapters/browser-base.js';
import { applyConfigOverrides } from '../../src/adapters/config-overrides.js';
import { WechatAdapter } from '../../src/adapters/wechat.js';
import type { RenderedPayload } from '../../src/core/types.js';

const config: BrowserAdapterConfig = {
  platform: 'juejin',
  name: '稀土掘金',
  version: '1.0.0',
  capabilities: {
    markdown: true, math: true, mermaid: true, footnotes: false, taskList: false,
    authType: 'storageState', coverRatio: null, maxTitle: 50, maxSummary: 150,
    minSummary: 0, maxBody: 1000000, externalLinkOutsideBody: false,
  },
  editorUrl: 'https://juejin.cn/editor/drafts/new',
  readySelectors: [],
  titleSelectors: ['#title'],
  bodySelectors: ['#body'],
  saveSelectors: ['button:has-text("保存草稿")'],
  bodyMode: 'markdown',
  publishSelectors: ['button:has-text("发布")'],
  savedUrlPattern: /\/drafts\/\d+/,
  publishedUrlPattern: /\/article\/\d+/,
};

const payload = {
  title: '测试文章', body: '正文', summary: '摘要', tags: [],
  platform: 'juejin', overrides: {}, assetHashes: [], rendererVersion: 'test',
} as RenderedPayload;

describe('浏览器平台自动发表', () => {
  beforeEach(() => {
    harness.cred = { storageState: JSON.stringify({ cookies: [{ name: 's', value: 'x' }] }) };
    harness.gotoUrl = 'https://juejin.cn/editor/drafts/new';
    harness.afterClickUrl = 'https://juejin.cn/article/123';
    harness.clicks.length = 0;
    harness.fills.length = 0;
    harness.fileUploads.length = 0;
    harness.bodyText = '草稿已保存';
  });

  it('命中发布成功信号时返回 published', async () => {
    const result = await new BrowserAdapter(config).publish({ id: 'd1', platform: 'juejin', dryRun: false });
    expect(result.status).toBe('published');
    expect(harness.clicks).toContain('button:has-text("发布")');
  });

  it('未命中成功信号时返回 manual-required 并说明原因', async () => {
    harness.afterClickUrl = 'https://juejin.cn/editor/drafts/new';
    harness.bodyText = '编辑中';
    const result = await new BrowserAdapter(config).publish({ id: 'd1', platform: 'juejin', dryRun: false });
    expect(result.status).toBe('manual-required');
    expect(result.message).toContain('未捕获');
  });

  it('跳登录页时抛出可恢复错误', async () => {
    harness.gotoUrl = 'https://juejin.cn/login';
    await expect(new BrowserAdapter(config).publish({ id: 'd1', platform: 'juejin', dryRun: false }))
      .rejects.toThrow(/登录/);
  });

  it('真实公众号配置会点击二次确认弹窗', async () => {
    const adapter = new WechatAdapter();
    expect(adapter.getConfig().confirmSelectors?.length).toBeGreaterThan(0);
    await adapter.publish({ id: 'd1', platform: 'wechat', dryRun: false });
    expect(harness.clicks).toContain(adapter.getConfig().confirmSelectors![0]);
  });

  it('出现验证页面时抛错且不绕过', async () => {
    harness.bodyText = '请输入验证码完成安全验证';
    await expect(new BrowserAdapter(config).publish({ id: 'd1', platform: 'juejin', dryRun: false }))
      .rejects.toThrow(/验证页面/);
  });

  it('selfCheck 报告发布与确认选择器', async () => {
    const check = await new WechatAdapter().selfCheck();
    expect(check.matched['发布按钮']).toContain('button:has-text("发表")');
    expect(check.matched['确认弹窗']).toContain('button:has-text("确认")');
  });

  it('配置覆盖把 publishedUrlPattern 字符串转成正则', () => {
    const configDir = '/tmp/mdpub-browser-publish-test/config';
    fs.mkdirSync(configDir, { recursive: true });
    fs.writeFileSync(path.join(configDir, 'adapters.json'), JSON.stringify({
      juejin: { publishedUrlPattern: 'success/\\d+' },
    }), 'utf8');

    const overridden = applyConfigOverrides(config);
    expect(overridden.publishedUrlPattern).toBeInstanceOf(RegExp);
    expect(overridden.publishedUrlPattern!.test('https://juejin.cn/success/9')).toBe(true);
    fs.rmSync(path.join(configDir, 'adapters.json'), { force: true });
  });

  it('公众号建草稿时填写阅读原文并上传封面', async () => {
    const adapter = new WechatAdapter();
    const cfg = adapter.getConfig();
    const wechatPayload = {
      ...payload, platform: 'wechat',
      externalLink: 'https://example.com/source',
      coverPath: '/tmp/articles/assets/cover.png',
    } as RenderedPayload;

    await adapter.createDraft(wechatPayload, {}, false);

    expect(harness.fills).toContainEqual([cfg.externalLinkSelectors![0], 'https://example.com/source']);
    expect(harness.fileUploads).toContainEqual([cfg.coverInputSelectors![0], '/tmp/articles/assets/cover.png']);
  });

  it('createDraft 返回真实草稿 URL', async () => {
    harness.gotoUrl = 'https://juejin.cn/editor/drafts/456';
    const ref = await new BrowserAdapter(config).createDraft(payload, {}, false);
    expect(ref.url).toBe('https://juejin.cn/editor/drafts/456');
  });
});
