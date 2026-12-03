import { describe, it, expect } from 'vitest';
import vm from 'node:vm';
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

  it('JS 里接了 publish、doctor、retry、轮询与凭据清除接口', () => {
    const html = renderPage('token');
    expect(html).toContain("'/api/publish'");
    expect(html).toContain("'/api/doctor'");
    expect(html).toContain("'/api/retry'");
    expect(html).toContain("'/api/status?runId='");
    expect(html).toContain("'/api/credential'");
    expect(html).toContain("method:'DELETE'");
  });

  it('生产级增强：文章搜索、逐平台确认勾选、重试与骨架屏', () => {
    const html = renderPage('token');
    expect(html).toContain('id="article-search"');
    expect(html).toContain('id="btn-retry"');
    expect(html).toContain('pick-plat');
    expect(html).toContain('pick-all');
    expect(html).toContain('skel-item');
    expect(html).toContain('data-retry=');
  });

  it('生产级增强：预览、防丢稿、主题、通知与统计', () => {
    const html = renderPage('token');
    expect(html).toContain("'/api/render'");
    expect(html).toContain("'/api/retry'");
    expect(html).toContain('id="preview-frame"');
    expect(html).toContain('sandbox=""');
    expect(html).toContain('mdpub-draft:');
    expect(html).toContain('draft-restore');
    expect(html).toContain("data-theme");
    expect(html).toContain('Notification');
    expect(html).toContain('id="stat-grid"');
    expect(html).toContain('btn-export-log');
  });

  it('一键发布闭环覆盖轮询竞态、force 透传与状态汇总', () => {
    const html = renderPage('token');
    expect(html).toContain("indexOf('不存在')>=0");
    expect(html).toContain('force:!!force');
    expect(html).toContain("$('#btn-publish-all').onclick=publishAll");
    expect(html).toContain("$('#btn-force').onclick=function(){run(false,true)}");
    expect(html).toContain('汇总：已发表');
    expect(html).toContain("'manual-required'");
  });

  it('轮询会取消旧任务、校验 runId 并按 run.dryRun 显示模式', () => {
    const html = renderPage('token');
    expect(html).toContain('pollTimer:null');
    expect(html).toContain('state.runId!==runId');
    expect(html).toContain('state.pollTimer!==timer');
    expect(html).toContain('s.data.run.dryRun');
  });

  it('页面内联 JS 语法有效', () => {
    const html = renderPage('token');
    const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
    expect(scripts.length).toBeGreaterThan(0);
    scripts.forEach((script, index) => {
      expect(() => new vm.Script(script), `inline script ${index}`).not.toThrow();
    });
  });
});
