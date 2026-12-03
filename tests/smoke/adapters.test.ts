import { describe, it, expect, vi } from 'vitest';

// 本文件只验证注册与配置，不应因本机存在真实凭据而启动真实浏览器实测会话
vi.mock('../../src/auth/credentials.js', () => ({
  getCredential: () => null,
  hasCredential: () => false,
}));

import { getAdapter, implementedPlatforms, listAdapters } from '../../src/adapters/index.js';
import { detectSaved } from '../../src/adapters/browser-base.js';
import { JUEJIN_CONFIG } from '../../src/adapters/juejin.js';
import { CSDN_CONFIG } from '../../src/adapters/csdn.js';
import { ZHIHU_CONFIG } from '../../src/adapters/zhihu.js';
import { WECHAT_CONFIG } from '../../src/adapters/wechat.js';
import type { PlatformId, RenderedPayload } from '../../src/core/types.js';

const BROWSER_PLATFORMS: PlatformId[] = ['juejin', 'csdn', 'zhihu', 'wechat'];

describe('平台适配器注册', () => {
  it('全部平台注册', () => {
    const impl = implementedPlatforms();
    for (const p of ['juejin' as PlatformId, ...BROWSER_PLATFORMS]) {
      expect(impl).toContain(p);
      expect(getAdapter(p)).not.toBeNull();
    }
    expect(listAdapters()).toHaveLength(4);
  });

  it('浏览器平台 capabilities 合理', () => {
    for (const p of BROWSER_PLATFORMS) {
      const a = getAdapter(p)!;
      expect(a.capabilities.authType).toBe('storageState');
      expect(a.capabilities.maxTitle).toBeGreaterThan(0);
      expect(a.capabilities.maxBody).toBeGreaterThan(0);
      expect(typeof a.validate).toBe('function');
      expect(typeof a.checkAuth).toBe('function');
      expect(typeof a.createDraft).toBe('function');
      expect(typeof a.verify).toBe('function');
    }
  });

  it('未登录时 checkAuth 给出恢复动作', async () => {
    for (const p of BROWSER_PLATFORMS) {
      const r = await getAdapter(p)!.checkAuth();
      expect(r.ok).toBe(false);
      expect(r.message).toContain('未登录');
      expect(r.recovery).toContain('--browser');
    }
  });

  it('dry-run 建草稿不启动浏览器', async () => {
    const payload: RenderedPayload = {
      platform: 'juejin', title: '测试标题', summary: '摘要', tags: ['测试'],
      body: '# 正文', overrides: {}, assetHashes: [], rendererVersion: '1.1.0',
    };
    for (const p of BROWSER_PLATFORMS) {
      const ref = await getAdapter(p)!.createDraft({ ...payload, platform: p }, {}, true);
      expect(ref.dryRun).toBe(true);
      expect(ref.id).toContain(`dryrun-${p}`);
      expect(ref.note).toContain('dry-run');
    }
  });

  it('每个浏览器平台配置的选择器齐全', () => {
    for (const cfg of [JUEJIN_CONFIG, CSDN_CONFIG, ZHIHU_CONFIG, WECHAT_CONFIG]) {
      expect(cfg.editorUrl).toMatch(/^https:\/\//);
      expect(cfg.titleSelectors.length).toBeGreaterThan(0);
      expect(cfg.bodySelectors.length).toBeGreaterThan(0);
      expect(cfg.saveSelectors.length).toBeGreaterThan(0);
      expect(cfg.readySelectors.length).toBeGreaterThan(0);
      expect(['markdown', 'html-clipboard', 'html-text']).toContain(cfg.bodyMode);
    }
  });

  it('CSDN 配置包含已知页面坑的对策', () => {
    expect(CSDN_CONFIG.activateTitle).toBe(true);   // 隐藏标题 input
    expect(CSDN_CONFIG.mouseClick).toBe(true);      // Vue 不响应 JS click
    expect(CSDN_CONFIG.removeMask).toBeTruthy();    // 遮罩层拦截
  });
});

describe('保存草稿信号检测', () => {
  it('命中文本提示时返回 true', () => {
    expect(detectSaved('文章已保存至草稿箱', '草稿')).toBe(true);
  });
  it('未命中返回 false', () => {
    expect(detectSaved('发布成功', '草稿')).toBe(false);
  });
  it('无提示词时始终 false', () => {
    expect(detectSaved('草稿', undefined)).toBe(false);
  });
});
