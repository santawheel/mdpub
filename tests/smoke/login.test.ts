import { describe, it, expect } from 'vitest';
import { parseCnblogsCredentials, getLoginHint } from '../../src/auth/browser-login.js';

describe('浏览器引导登录', () => {
  it('博客园：从设置页文本提取 blogName/token/username', () => {
    const text = [
      'MetaWeblog 设置',
      '允许 MetaWeblog 博客客户端访问',
      'MetaWeblog 访问地址：https://rpc.cnblogs.com/metaweblog/myblog',
      '访问令牌：a1b2c3d4e5f60718293a4b5c6d7e8f90',
      '用户名：myaccount',
    ].join('\n');
    const r = parseCnblogsCredentials(text);
    expect(r.blogName).toBe('myblog');
    expect(r.token).toBe('a1b2c3d4e5f60718293a4b5c6d7e8f90');
    expect(r.username).toBe('myaccount');
  });

  it('博客园：无用户名时用 blogName 兜底', () => {
    const text = 'MetaWeblog 访问地址：https://rpc.cnblogs.com/metaweblog/foo\nToken: abcdef0123456789abcdef0123456789';
    const r = parseCnblogsCredentials(text);
    expect(r.blogName).toBe('foo');
    expect(r.username).toBe('foo');
    expect(r.token).toMatch(/^[0-9a-f]{32}$/);
  });

  it('博客园：缺信息时返回空串以便上层提示人工兜底', () => {
    const r = parseCnblogsCredentials('页面改版了，什么都没有');
    expect(r.blogName).toBe('');
    expect(r.token).toBe('');
  });

  it('每个平台都有登录引导提示', () => {
    for (const p of ['cnblogs', 'juejin', 'csdn', 'zhihu', 'wechat'] as const) {
      const hint = getLoginHint(p);
      expect(hint).toBeTruthy();
      expect(hint.length).toBeGreaterThan(5);
    }
  });
});
