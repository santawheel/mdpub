import { describe, it, expect } from 'vitest';
import { getLoginHint } from '../../src/auth/browser-login.js';

describe('浏览器引导登录', () => {
  it('每个平台都有登录引导提示', () => {
    for (const p of ['juejin', 'csdn', 'zhihu', 'wechat'] as const) {
      const hint = getLoginHint(p);
      expect(hint).toBeTruthy();
      expect(hint.length).toBeGreaterThan(5);
    }
  });
});
