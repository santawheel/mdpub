import { describe, it, expect } from 'vitest';
import { renderPage } from '../../src/web/page.js';

describe('Web UI 接线结构', () => {
  it('包含一键发布、强制重跑、自检、凭据清除与运行模式徽标', () => {
    const html = renderPage('token');
    for (const id of ['btn-publish-all', 'btn-force', 'btn-doctor', 'cred-clear', 'run-mode']) {
      expect(html).toContain(`id="${id}"`);
    }
  });

  it('页面内 id 全部唯一', () => {
    const html = renderPage('token');
    const ids = [...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('JS 里接了 publish、doctor 与轮询接口', () => {
    const html = renderPage('token');
    expect(html).toContain("'/api/publish'");
    expect(html).toContain("'/api/doctor'");
    expect(html).toContain("'/api/status?runId='");
  });
});
